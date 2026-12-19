import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import {
  acquireStoreLock,
  exportToFile,
  isNote,
  readStore,
  syncNotes,
  writeStore,
  type Layout,
  type Store,
} from "./core.ts"
import {
  SYNC_ENCRYPTED_FILE_NAME,
  SYNC_PLAIN_FILE_NAME,
  decryptSyncSnapshot,
  encryptSyncSnapshot,
  formatRecoveryKey,
  generateRecoveryKey,
  mergeSnapshots,
  parsePlainSnapshot,
  parseRecoveryKey,
  serializePlainSnapshot,
  validateSyncSnapshot,
  type MergeResult,
  type MergeStats,
  type SyncConflict,
} from "./sync.ts"
import {
  FolderSyncProvider,
  GoogleDriveSyncProvider,
  pollGoogleDeviceFlow,
  revokeGoogleToken,
  startGoogleDeviceFlow,
  type GoogleClientConfig,
  type GoogleToken,
  type GoogleTokenStore,
  type SyncProvider,
} from "./sync-provider.ts"

// Sync engine: orchestrates provider + local store + on-disk sync state.
// See SYNC-DESIGN.md. Standard mode is plain JSON protected by the Google
// account (not E2EE); private mode encrypts with the recovery-key envelope.
// Local storage remains the source of truth — every remote application is
// preceded by a rolling pre-sync backup and goes through the store lock.

export type SyncMode = "standard" | "private"
export type SyncProviderKind = "folder" | "google"

export type SyncEngineConfig = {
  /** Directory holding the snapshot file (Drive desktop/OneDrive/...). */
  folder?: string
  googleClient?: GoogleClientConfig
  /** Injectable fetch for tests; defaults to the global fetch. */
  fetchFn?: typeof fetch
}

export type SyncState = {
  mode: SyncMode
  auto: boolean
  /** Folder chosen with `/memory cloud folder <path>` (runtime state). */
  folder?: string
  etag?: string
  lastSyncAt?: number
  lastError?: string
  pendingDeviceCode?: string
  pendingExpiresAt?: number
}

export type SyncOutcome = {
  action: "sync" | "push" | "pull"
  conflicts: SyncConflict[]
  stats?: MergeStats
  etag?: string
}

export type SyncStatus = {
  configured: boolean
  kind?: SyncProviderKind
  configError?: string
  /** Effective sync folder (config or chat-chosen) when kind is "folder". */
  folder?: string
  mode: SyncMode
  auto: boolean
  signedIn: boolean
  hasBase: boolean
  hasKey: boolean
  conflicts: number
  lastSyncAt?: number
  lastError?: string
}

export class SyncEngineError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "SyncEngineError"
  }
}

// ---------- on-disk state (<dataDir>/sync/) ----------

export function syncDirOf(layout: Layout): string {
  return path.join(layout.dataDir, "sync")
}

const stateFile = (l: Layout) => path.join(syncDirOf(l), "state.json")
const tokenFile = (l: Layout) => path.join(syncDirOf(l), "token.json")
const baseFile = (l: Layout) => path.join(syncDirOf(l), "base.json")
const conflictsFile = (l: Layout) => path.join(syncDirOf(l), "conflicts.json")
const keyFile = (l: Layout) => path.join(syncDirOf(l), "key")

function writeJsonAtomic(file: string, value: unknown, mode?: number): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), {
    encoding: "utf8",
    mode,
  })
  fs.renameSync(tmp, file)
}

function readJsonFile(file: string): any | null {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"))
  } catch {
    return null
  }
}

export function loadSyncState(layout: Layout): SyncState {
  const raw = readJsonFile(stateFile(layout))
  return {
    mode: raw?.mode === "private" ? "private" : "standard",
    auto: raw?.auto === true,
    folder:
      typeof raw?.folder === "string" && raw.folder ? raw.folder : undefined,
    etag:
      typeof raw?.etag === "string" && raw.etag ? raw.etag : undefined,
    lastSyncAt:
      typeof raw?.lastSyncAt === "number" ? raw.lastSyncAt : undefined,
    lastError:
      typeof raw?.lastError === "string" && raw.lastError
        ? raw.lastError
        : undefined,
    pendingDeviceCode:
      typeof raw?.pendingDeviceCode === "string" && raw.pendingDeviceCode
        ? raw.pendingDeviceCode
        : undefined,
    pendingExpiresAt:
      typeof raw?.pendingExpiresAt === "number"
        ? raw.pendingExpiresAt
        : undefined,
  }
}

export function saveSyncState(layout: Layout, state: SyncState): void {
  writeJsonAtomic(stateFile(layout), state)
}

export function setSyncAuto(layout: Layout, auto: boolean): SyncState {
  const next = { ...loadSyncState(layout), auto }
  saveSyncState(layout, next)
  return next
}

/** Set (or clear, with null) the chat-chosen sync folder in runtime state. */
export function setSyncFolder(
  layout: Layout,
  folder: string | null,
): SyncState {
  const next = { ...loadSyncState(layout), folder: folder ?? undefined }
  saveSyncState(layout, next)
  return next
}

export type DetectedSyncFolder = {
  kind: "google-drive" | "onedrive" | "dropbox"
  path: string
}

/**
 * Best-effort discovery of well-known cloud-drive folders on this machine,
 * so `/memory cloud folder` can offer a zero-configuration choice. Pure
 * existence checks; nothing is created or modified.
 */
export function detectSyncFolders(
  opts: {
    home?: string
    env?: Record<string, string | undefined>
  } = {},
): DetectedSyncFolder[] {
  const home = opts.home ?? os.homedir()
  const env = opts.env ?? process.env
  const found: DetectedSyncFolder[] = []
  const seen = new Set<string>()
  const offer = (kind: DetectedSyncFolder["kind"], candidate?: string) => {
    if (!candidate) return
    const normalized = path.resolve(candidate)
    const dedupeKey = normalized.toLowerCase()
    if (seen.has(dedupeKey)) return
    try {
      if (!fs.statSync(normalized).isDirectory()) return
    } catch {
      return
    }
    seen.add(dedupeKey)
    found.push({ kind, path: normalized })
  }
  offer("google-drive", path.join(home, "Google Drive"))
  if (env.OneDrive) offer("onedrive", env.OneDrive)
  offer("onedrive", path.join(home, "OneDrive"))
  // Dropbox records its folder path in info.json (APPDATA on Windows,
  // ~/.dropbox elsewhere).
  const dropboxInfo = env.APPDATA
    ? path.join(env.APPDATA, "Dropbox", "info.json")
    : path.join(home, ".dropbox", "info.json")
  try {
    const info = JSON.parse(fs.readFileSync(dropboxInfo, "utf8"))
    const p = info?.personal?.path
    if (typeof p === "string" && p) offer("dropbox", p)
  } catch {}
  return found
}

/** Record a background-sync failure for `cloud status` (best effort). */
export function noteSyncError(layout: Layout, err: unknown): void {
  try {
    saveSyncState(layout, {
      ...loadSyncState(layout),
      lastError: err instanceof Error ? err.message : String(err),
    })
  } catch {}
}

export function loadBase(layout: Layout): Store | null {
  const file = baseFile(layout)
  if (!fs.existsSync(file)) return null
  let raw: any
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"))
  } catch {
    throw new SyncEngineError(
      "The local sync base is corrupt (unreadable). Run /memory cloud purge to reset sync, then sync again.",
    )
  }
  try {
    return validateSyncSnapshot(raw)
  } catch {
    throw new SyncEngineError(
      "The local sync base is corrupt (invalid snapshot). Run /memory cloud purge to reset sync, then sync again.",
    )
  }
}

export function saveBase(layout: Layout, store: Store): void {
  writeJsonAtomic(baseFile(layout), {
    version: 2,
    memories: store.memories,
  })
}

function resetBase(layout: Layout): void {
  try {
    fs.unlinkSync(baseFile(layout))
  } catch {}
  saveConflicts(layout, [])
}

export function loadConflicts(layout: Layout): SyncConflict[] {
  const raw = readJsonFile(conflictsFile(layout))
  return Array.isArray(raw) ? (raw as SyncConflict[]) : []
}

function saveConflicts(layout: Layout, conflicts: SyncConflict[]): void {
  writeJsonAtomic(conflictsFile(layout), conflicts)
}

// ---------- Google token + recovery key files ----------

function coerceToken(raw: any): GoogleToken | null {
  if (
    !raw ||
    typeof raw !== "object" ||
    typeof raw.accessToken !== "string" ||
    !raw.accessToken
  )
    return null
  return {
    accessToken: raw.accessToken,
    refreshToken:
      typeof raw.refreshToken === "string" && raw.refreshToken
        ? raw.refreshToken
        : undefined,
    expiresAt: typeof raw.expiresAt === "number" ? raw.expiresAt : 0,
    scope: typeof raw.scope === "string" ? raw.scope : undefined,
    tokenType: typeof raw.tokenType === "string" ? raw.tokenType : undefined,
  }
}

export function loadGoogleToken(layout: Layout): GoogleToken | null {
  return coerceToken(readJsonFile(tokenFile(layout)))
}

export function saveGoogleToken(layout: Layout, token: GoogleToken): void {
  writeJsonAtomic(tokenFile(layout), token, 0o600)
}

export function clearGoogleToken(layout: Layout): void {
  try {
    fs.unlinkSync(tokenFile(layout))
  } catch {}
}

function fileTokenStore(layout: Layout): GoogleTokenStore {
  return {
    load: () => loadGoogleToken(layout),
    save: (t) => saveGoogleToken(layout, t),
  }
}

export function saveSyncKey(layout: Layout, recoveryKeyText: string): void {
  const file = keyFile(layout)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, recoveryKeyText + "\n", {
    encoding: "utf8",
    mode: 0o600,
  })
  fs.renameSync(tmp, file)
}

export function loadSyncKey(layout: Layout): Buffer | null {
  let text: string
  try {
    text = fs.readFileSync(keyFile(layout), "utf8")
  } catch {
    return null
  }
  try {
    return parseRecoveryKey(text)
  } catch {
    throw new SyncEngineError(
      "The stored recovery key on this device is invalid. Run /memory cloud private setup to generate a new one.",
    )
  }
}

export function clearSyncKey(layout: Layout): void {
  try {
    fs.unlinkSync(keyFile(layout))
  } catch {}
}

// ---------- provider + mode helpers ----------

export function resolveSyncProvider(
  layout: Layout,
  config: SyncEngineConfig,
  mode: SyncMode,
): { provider: SyncProvider; kind: SyncProviderKind } {
  const fileName =
    mode === "private" ? SYNC_ENCRYPTED_FILE_NAME : SYNC_PLAIN_FILE_NAME
  // Precedence: config syncFolder, then the chat-chosen state folder, then
  // Google sign-in.
  const folder = config.folder ?? loadSyncState(layout).folder
  if (folder)
    return {
      kind: "folder",
      provider: new FolderSyncProvider(folder, fileName),
    }
  if (config.googleClient)
    return {
      kind: "google",
      provider: new GoogleDriveSyncProvider(
        config.googleClient,
        fileTokenStore(layout),
        { fetchFn: config.fetchFn, fileName },
      ),
    }
  throw new SyncEngineError(
    'Cloud sync is not configured on this device. Easiest zero-setup path: /memory cloud folder <path> (try /memory cloud folder with no path to see folders detected on this machine). Or set the plugin option "syncFolder", or configure Google sign-in ("googleClientId"/"googleClientSecret" options or OPENCODE_MEMORY_GOOGLE_CLIENT_ID / OPENCODE_MEMORY_GOOGLE_CLIENT_SECRET env vars).',
  )
}

function requireModeKey(
  layout: Layout,
  mode: SyncMode,
): Buffer | undefined {
  if (mode !== "private") return undefined
  const key = loadSyncKey(layout)
  if (!key)
    throw new SyncEngineError(
      "Private mode needs a recovery key on this device. Run /memory cloud private setup (new key) or /memory cloud private join <key> (existing key).",
    )
  return key
}

function serializeForMode(
  store: Store,
  mode: SyncMode,
  key?: Buffer,
): string {
  return mode === "private"
    ? encryptSyncSnapshot(store, key!)
    : serializePlainSnapshot(store)
}

function parseForMode(
  raw: string,
  mode: SyncMode,
  key?: Buffer,
): Store {
  return mode === "private"
    ? decryptSyncSnapshot(raw, key!)
    : parsePlainSnapshot(raw)
}

function markSynced(layout: Layout, etag?: string): void {
  const state = loadSyncState(layout)
  saveSyncState(layout, {
    ...state,
    etag: etag ?? state.etag,
    lastSyncAt: Date.now(),
    lastError: undefined,
  })
}

// ---------- notes materialization ----------

/**
 * Write pulled note records back to Markdown files so the notes folder (and
 * anything reading it directly) matches the merged store. Only plain
 * `notes/<file>.md` names are materialized; anything else is left alone.
 */
export function materializeNotes(layout: Layout, store: Store): number {
  let written = 0
  for (const memory of store.memories) {
    if (!isNote(memory) || !memory.source) continue
    const file = memory.source.replace(/^notes\//, "")
    if (
      !file ||
      file.includes("/") ||
      file.includes("\\") ||
      file.includes("..") ||
      !file.toLowerCase().endsWith(".md")
    )
      continue
    const target = path.join(layout.notesDir, file)
    let existing: string | undefined
    try {
      existing = fs.readFileSync(target, "utf8")
    } catch {}
    if (existing === memory.text) continue
    fs.mkdirSync(layout.notesDir, { recursive: true })
    fs.writeFileSync(target, memory.text, "utf8")
    written++
  }
  return written
}

// ---------- merge application (local critical section) ----------

function applyRemote(layout: Layout, remoteStore: Store): MergeResult {
  const release = acquireStoreLock(layout)
  try {
    const local = readStore(layout)
    syncNotes(layout, local)
    const merged = mergeSnapshots(loadBase(layout), local, remoteStore)
    exportToFile(
      layout,
      local,
      path.join(syncDirOf(layout), "pre-sync-backup.json"),
    )
    materializeNotes(layout, merged.store)
    writeStore(layout, merged.store)
    saveConflicts(layout, merged.conflicts)
    // Deliberately no saveBase here: the base must become the merged store
    // only after a successful push (sync), or the remote store after a pull.
    // Saving merged early would make local-only records look like remote
    // deletions on the next sync.
    return merged
  } finally {
    release()
  }
}

// ---------- operations ----------

export async function cloudSync(
  layout: Layout,
  config: SyncEngineConfig,
): Promise<SyncOutcome> {
  const state = loadSyncState(layout)
  const { provider } = resolveSyncProvider(layout, config, state.mode)
  const key = requireModeKey(layout, state.mode)
  const remote = await provider.read()
  if (!remote) {
    if (loadBase(layout))
      throw new SyncEngineError(
        "Remote sync snapshot is missing but a local sync base exists. Not treating this as a full deletion — run /memory cloud push to re-upload the local store, or /memory cloud purge to reset sync.",
      )
    const local = readStore(layout)
    syncNotes(layout, local)
    const written = await provider.write(
      serializeForMode(local, state.mode, key),
    )
    saveBase(layout, local)
    markSynced(layout, written.etag)
    return { action: "sync", conflicts: [], etag: written.etag }
  }
  const remoteStore = parseForMode(remote.data, state.mode, key)
  const merged = applyRemote(layout, remoteStore)
  const written = await provider.write(
    serializeForMode(merged.store, state.mode, key),
    remote.etag ? { ifMatch: remote.etag } : undefined,
  )
  saveBase(layout, merged.store)
  markSynced(layout, written.etag ?? remote.etag)
  return {
    action: "sync",
    conflicts: merged.conflicts,
    stats: merged.stats,
    etag: written.etag,
  }
}

export async function cloudPush(
  layout: Layout,
  config: SyncEngineConfig,
): Promise<SyncOutcome> {
  const state = loadSyncState(layout)
  const { provider } = resolveSyncProvider(layout, config, state.mode)
  const key = requireModeKey(layout, state.mode)
  const local = readStore(layout)
  syncNotes(layout, local)
  const written = await provider.write(
    serializeForMode(local, state.mode, key),
    state.etag ? { ifMatch: state.etag } : undefined,
  )
  saveBase(layout, local)
  markSynced(layout, written.etag)
  return { action: "push", conflicts: [], etag: written.etag }
}

export async function cloudPull(
  layout: Layout,
  config: SyncEngineConfig,
): Promise<SyncOutcome> {
  const state = loadSyncState(layout)
  const { provider } = resolveSyncProvider(layout, config, state.mode)
  const key = requireModeKey(layout, state.mode)
  const remote = await provider.read()
  if (!remote)
    throw new SyncEngineError(
      "No remote snapshot to pull yet. Run /memory cloud push or sync first.",
    )
  const remoteStore = parseForMode(remote.data, state.mode, key)
  const merged = applyRemote(layout, remoteStore)
  saveBase(layout, remoteStore)
  markSynced(layout, remote.etag)
  return {
    action: "pull",
    conflicts: merged.conflicts,
    stats: merged.stats,
    etag: remote.etag,
  }
}

export async function cloudPurge(
  layout: Layout,
  config: SyncEngineConfig,
): Promise<void> {
  const state = loadSyncState(layout)
  const { provider } = resolveSyncProvider(layout, config, state.mode)
  await provider.remove()
  resetBase(layout)
  saveSyncState(layout, {
    ...loadSyncState(layout),
    etag: undefined,
    lastSyncAt: undefined,
    lastError: undefined,
  })
}

export function cloudStatus(
  layout: Layout,
  config: SyncEngineConfig,
): SyncStatus {
  const state = loadSyncState(layout)
  let kind: SyncProviderKind | undefined
  let configError: string | undefined
  try {
    kind = resolveSyncProvider(layout, config, state.mode).kind
  } catch (err) {
    configError = err instanceof Error ? err.message : String(err)
  }
  return {
    configured: kind !== undefined,
    kind,
    configError,
    folder:
      kind === "folder" ? (config.folder ?? state.folder) : undefined,
    mode: state.mode,
    auto: state.auto,
    signedIn: kind === "google" ? loadGoogleToken(layout) !== null : false,
    hasBase: fs.existsSync(baseFile(layout)),
    hasKey: fs.existsSync(keyFile(layout)),
    conflicts: loadConflicts(layout).length,
    lastSyncAt: state.lastSyncAt,
    lastError: state.lastError,
  }
}

// ---------- Google sign-in ----------

const GOOGLE_SETUP_HINT =
  'Google sign-in needs an OAuth client: in Google Cloud Console enable the Drive API and create an OAuth client of type "TVs and Limited Input devices". Then set the plugin options "googleClientId"/"googleClientSecret" or the env vars OPENCODE_MEMORY_GOOGLE_CLIENT_ID / OPENCODE_MEMORY_GOOGLE_CLIENT_SECRET.'

function requireGoogleClient(
  config: SyncEngineConfig,
): GoogleClientConfig {
  if (!config.googleClient) throw new SyncEngineError(GOOGLE_SETUP_HINT)
  return config.googleClient
}

export async function cloudLoginStart(
  layout: Layout,
  config: SyncEngineConfig,
  opts: { fetchFn?: typeof fetch } = {},
): Promise<{
  userCode: string
  verificationUrl: string
  expiresIn: number
  interval: number
}> {
  const client = requireGoogleClient(config)
  const start = await startGoogleDeviceFlow(client, {
    fetchFn: opts.fetchFn ?? config.fetchFn,
  })
  saveSyncState(layout, {
    ...loadSyncState(layout),
    pendingDeviceCode: start.deviceCode,
    pendingExpiresAt: Date.now() + start.expiresIn * 1000,
  })
  return start
}

export async function cloudLoginWait(
  layout: Layout,
  config: SyncEngineConfig,
  opts: {
    fetchFn?: typeof fetch
    sleepFn?: (ms: number) => Promise<void>
    nowFn?: () => number
    timeoutMs?: number
  } = {},
): Promise<GoogleToken> {
  const client = requireGoogleClient(config)
  const state = loadSyncState(layout)
  if (!state.pendingDeviceCode)
    throw new SyncEngineError(
      "No pending Google sign-in on this device. Run /memory cloud login first.",
    )
  const now = opts.nowFn ?? Date.now
  if (state.pendingExpiresAt && state.pendingExpiresAt <= now())
    throw new SyncEngineError(
      "The pending Google sign-in code expired. Run /memory cloud login again.",
    )
  const token = await pollGoogleDeviceFlow(client, state.pendingDeviceCode, {
    fetchFn: opts.fetchFn ?? config.fetchFn,
    sleepFn: opts.sleepFn,
    nowFn: opts.nowFn,
    timeoutMs: opts.timeoutMs ?? 10 * 60 * 1000,
  })
  saveGoogleToken(layout, token)
  saveSyncState(layout, {
    ...loadSyncState(layout),
    pendingDeviceCode: undefined,
    pendingExpiresAt: undefined,
  })
  return token
}

export async function cloudLogout(
  layout: Layout,
  opts: { fetchFn?: typeof fetch } = {},
): Promise<void> {
  const token = loadGoogleToken(layout)
  clearGoogleToken(layout)
  saveSyncState(layout, {
    ...loadSyncState(layout),
    pendingDeviceCode: undefined,
    pendingExpiresAt: undefined,
  })
  if (token?.refreshToken) {
    try {
      await revokeGoogleToken(token.refreshToken, {
        fetchFn: opts.fetchFn,
      })
    } catch {}
  }
}

// ---------- private (E2EE) mode ----------

export async function setupPrivate(
  layout: Layout,
  config: SyncEngineConfig,
): Promise<{ recoveryKey: string; outcome: SyncOutcome }> {
  resolveSyncProvider(layout, config, "private")
  const recoveryKey = generateRecoveryKey()
  saveSyncKey(layout, recoveryKey)
  resetBase(layout)
  saveSyncState(layout, {
    ...loadSyncState(layout),
    mode: "private",
    etag: undefined,
  })
  const outcome = await cloudSync(layout, config)
  return { recoveryKey, outcome }
}

export async function joinPrivate(
  layout: Layout,
  config: SyncEngineConfig,
  recoveryKeyText: string,
): Promise<SyncOutcome> {
  let key: Buffer
  try {
    key = parseRecoveryKey(recoveryKeyText)
  } catch {
    throw new SyncEngineError(
      "Invalid recovery key: check for typos, then run /memory cloud private join <key> again.",
    )
  }
  resolveSyncProvider(layout, config, "private")
  saveSyncKey(layout, formatRecoveryKey(key))
  resetBase(layout)
  saveSyncState(layout, {
    ...loadSyncState(layout),
    mode: "private",
    etag: undefined,
  })
  return cloudSync(layout, config)
}

export function setPrivateOff(layout: Layout): void {
  resetBase(layout)
  saveSyncState(layout, {
    ...loadSyncState(layout),
    mode: "standard",
    etag: undefined,
  })
}
