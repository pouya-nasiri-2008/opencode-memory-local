import crypto from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import { SYNC_PLAIN_FILE_NAME } from "./sync.ts"

// Provider layer for optional cloud sync (see SYNC-DESIGN.md). Providers move
// raw snapshot strings between this device and a remote location; they know
// nothing about memory semantics. The standard payload is the plain snapshot
// from sync.ts; in optional private mode the folder/drive file holds the
// encrypted envelope instead — either way it is just text here.
//
// Standard mode signs in with the user's own Google account (owner decision
// 2026-12-19): OAuth device flow + Drive's hidden appDataFolder, scope
// `drive.appdata` only. No Gmail access, no plugin account, no key.

export type RemoteSnapshot = {
  data: string
  /** Conditional-write token: content hash (folder) or Drive ETag. */
  etag?: string
  updatedAt?: number
}

export interface SyncProvider {
  /** Remote snapshot, or null when no remote file exists yet. */
  read(): Promise<RemoteSnapshot | null>
  /**
   * Write the snapshot. When `ifMatch` is given, the write only proceeds if
   * the remote etag still matches; otherwise SyncConflictError is thrown and
   * the caller should re-read, merge and retry.
   */
  write(
    data: string,
    opts?: { ifMatch?: string },
  ): Promise<{ etag?: string }>
  /** Delete the remote snapshot, if any. Local data is never touched. */
  remove(): Promise<void>
}

export class SyncProviderError extends Error {
  status?: number
  constructor(message: string, status?: number) {
    super(message)
    this.name = "SyncProviderError"
    this.status = status
  }
}

export class SyncConflictError extends SyncProviderError {
  constructor(
    message = "Remote snapshot changed since it was read; pull and retry.",
  ) {
    super(message, 412)
    this.name = "SyncConflictError"
  }
}

export class SyncAuthError extends SyncProviderError {
  constructor(message: string) {
    super(message, 401)
    this.name = "SyncAuthError"
  }
}

function contentEtag(data: string): string {
  return crypto.createHash("sha256").update(data, "utf8").digest("hex")
}

function errText(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

// ---------- local folder provider ----------
//
// A plain file inside any cloud-synced folder (Drive desktop, OneDrive,
// Dropbox, ...). No OAuth; the folder client's own sync is the transport.
// Etags are content hashes, so conditional writes are exact.

export class FolderSyncProvider implements SyncProvider {
  private filePath: string

  constructor(
    dir: string,
    fileName: string = SYNC_PLAIN_FILE_NAME,
  ) {
    this.filePath = path.join(dir, fileName)
  }

  async read(): Promise<RemoteSnapshot | null> {
    let data: string
    try {
      data = await fs.readFile(this.filePath, "utf8")
    } catch (err: any) {
      if (err?.code === "ENOENT") return null
      throw new SyncProviderError(
        `Could not read sync file: ${errText(err)}`,
      )
    }
    let updatedAt: number | undefined
    try {
      updatedAt = (await fs.stat(this.filePath)).mtimeMs
    } catch {}
    return { data, etag: contentEtag(data), updatedAt }
  }

  async write(
    data: string,
    opts?: { ifMatch?: string },
  ): Promise<{ etag: string }> {
    if (opts?.ifMatch !== undefined) {
      const current = await this.read()
      if (current?.etag !== opts.ifMatch) throw new SyncConflictError()
    }
    try {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true })
      const tmp = `${this.filePath}.${process.pid}.${Date.now()}.tmp`
      await fs.writeFile(tmp, data, "utf8")
      await fs.rename(tmp, this.filePath)
    } catch (err) {
      throw new SyncProviderError(`Could not write sync file: ${errText(err)}`)
    }
    return { etag: contentEtag(data) }
  }

  async remove(): Promise<void> {
    try {
      await fs.unlink(this.filePath)
    } catch (err: any) {
      if (err?.code === "ENOENT") return
      throw new SyncProviderError(
        `Could not delete sync file: ${errText(err)}`,
      )
    }
  }
}

// ---------- Google OAuth (device flow) + Drive appDataFolder ----------

export const GOOGLE_DRIVE_APPDATA_SCOPE =
  "https://www.googleapis.com/auth/drive.appdata"
const GOOGLE_DEVICE_URL = "https://oauth2.googleapis.com/device/code"
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
const DRIVE_FILES_URL = "https://www.googleapis.com/drive/v3/files"
const DRIVE_UPLOAD_URL = "https://www.googleapis.com/upload/drive/v3/files"

export type GoogleToken = {
  accessToken: string
  refreshToken?: string
  /** Epoch ms when the access token expires; 0 = unknown. */
  expiresAt: number
  scope?: string
  tokenType?: string
}

export type GoogleTokenStore = {
  load(): GoogleToken | null
  save(token: GoogleToken): void
}

export type GoogleClientConfig = { clientId: string; clientSecret: string }

type FetchFn = typeof fetch

function tokenExpiresAt(expiresIn: unknown, now: number): number {
  const secs = Number(expiresIn)
  return Number.isFinite(secs) && secs > 0 ? now + secs * 1000 : 0
}

async function readJson(res: Response): Promise<any> {
  try {
    return await res.json()
  } catch {
    return null
  }
}

function formInit(fields: Record<string, string>): RequestInit {
  return {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  }
}

function googleErrorText(data: any): string {
  const error = data?.error
  if (typeof error === "string" && error) return error
  if (typeof error?.message === "string" && error.message) return error.message
  return "unknown error"
}

/** Step 1 of the device flow: ask Google for device/user codes. */
export async function startGoogleDeviceFlow(
  client: GoogleClientConfig,
  opts: { fetchFn?: FetchFn; scope?: string } = {},
): Promise<{
  deviceCode: string
  userCode: string
  verificationUrl: string
  expiresIn: number
  interval: number
}> {
  const fetchFn = opts.fetchFn ?? fetch
  let res: Response
  try {
    res = await fetchFn(
      GOOGLE_DEVICE_URL,
      formInit({
        client_id: client.clientId,
        scope: opts.scope ?? GOOGLE_DRIVE_APPDATA_SCOPE,
      }),
    )
  } catch (err) {
    throw new SyncProviderError(
      `Could not reach Google to start sign-in: ${errText(err)}`,
    )
  }
  const data = await readJson(res)
  if (!res.ok || !data?.device_code)
    throw new SyncAuthError(
      `Google sign-in could not start (${googleErrorText(data)}).`,
    )
  return {
    deviceCode: String(data.device_code),
    userCode: String(data.user_code ?? ""),
    verificationUrl: String(
      data.verification_url ?? "https://www.google.com/device",
    ),
    expiresIn: Number(data.expires_in) || 1800,
    interval: Number(data.interval) || 5,
  }
}

/** Step 2+: poll until the user approves at google.com/device. */
export async function pollGoogleDeviceFlow(
  client: GoogleClientConfig,
  deviceCode: string,
  opts: {
    fetchFn?: FetchFn
    sleepFn?: (ms: number) => Promise<void>
    nowFn?: () => number
    intervalSeconds?: number
    timeoutMs?: number
  } = {},
): Promise<GoogleToken> {
  const fetchFn = opts.fetchFn ?? fetch
  const sleep =
    opts.sleepFn ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const now = opts.nowFn ?? Date.now
  const deadline = now() + (opts.timeoutMs ?? 10 * 60 * 1000)
  let intervalMs = Math.max(1, opts.intervalSeconds ?? 5) * 1000
  for (;;) {
    let res: Response
    try {
      res = await fetchFn(
        GOOGLE_TOKEN_URL,
        formInit({
          client_id: client.clientId,
          client_secret: client.clientSecret,
          device_code: deviceCode,
          grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        }),
      )
    } catch (err) {
      throw new SyncProviderError(
        `Could not reach Google while waiting for sign-in: ${errText(err)}`,
      )
    }
    const data = await readJson(res)
    if (res.ok && data?.access_token) {
      return {
        accessToken: String(data.access_token),
        refreshToken: data.refresh_token
          ? String(data.refresh_token)
          : undefined,
        expiresAt: tokenExpiresAt(data.expires_in, now()),
        scope: data.scope ? String(data.scope) : undefined,
        tokenType: data.token_type ? String(data.token_type) : undefined,
      }
    }
    const error = String(data?.error ?? "")
    if (res.status === 428 || error === "authorization_pending") {
      // User has not approved yet; keep polling.
    } else if (error === "slow_down") {
      intervalMs += 5000
    } else if (error === "access_denied") {
      throw new SyncAuthError(
        "Google sign-in was denied or expired. Run login again.",
      )
    } else if (error) {
      throw new SyncAuthError(`Google sign-in failed: ${error}`)
    } else {
      throw new SyncProviderError(
        `Unexpected response from Google (${res.status}).`,
        res.status,
      )
    }
    if (now() >= deadline)
      throw new SyncAuthError(
        "Google sign-in timed out. Run login again and approve in the browser.",
      )
    await sleep(intervalMs)
  }
}

/** Exchange a refresh token for a fresh access token (refresh token kept). */
export async function refreshGoogleAccessToken(
  client: GoogleClientConfig,
  refreshToken: string,
  opts: { fetchFn?: FetchFn; nowFn?: () => number } = {},
): Promise<GoogleToken> {
  const fetchFn = opts.fetchFn ?? fetch
  const now = opts.nowFn ?? Date.now
  let res: Response
  try {
    res = await fetchFn(
      GOOGLE_TOKEN_URL,
      formInit({
        client_id: client.clientId,
        client_secret: client.clientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
    )
  } catch (err) {
    throw new SyncProviderError(
      `Could not reach Google to refresh sign-in: ${errText(err)}`,
    )
  }
  const data = await readJson(res)
  if (!res.ok || !data?.access_token)
    throw new SyncAuthError(
      "Google sign-in has expired. Run login again.",
    )
  return {
    accessToken: String(data.access_token),
    refreshToken,
    expiresAt: tokenExpiresAt(data.expires_in, now()),
    scope: data.scope ? String(data.scope) : undefined,
    tokenType: data.token_type ? String(data.token_type) : undefined,
  }
}

/** Revoke a token at Google (used on sign-out). Best-effort by callers. */
export async function revokeGoogleToken(
  token: string,
  opts: { fetchFn?: FetchFn } = {},
): Promise<void> {
  const fetchFn = opts.fetchFn ?? fetch
  try {
    await fetchFn("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }).toString(),
    })
  } catch (err) {
    throw new SyncProviderError(
      `Could not reach Google to revoke sign-in: ${errText(err)}`,
    )
  }
}

type DriveFileRef = { id: string; modifiedTime?: string }

export class GoogleDriveSyncProvider implements SyncProvider {
  private fetchFn: FetchFn
  private nowFn: () => number
  private fileName: string

  constructor(
    private client: GoogleClientConfig,
    private tokenStore: GoogleTokenStore,
    opts: {
      fetchFn?: FetchFn
      nowFn?: () => number
      fileName?: string
    } = {},
  ) {
    this.fetchFn = opts.fetchFn ?? fetch
    this.nowFn = opts.nowFn ?? Date.now
    this.fileName = opts.fileName ?? SYNC_PLAIN_FILE_NAME
  }

  private async ensureAccessToken(): Promise<string> {
    const token = this.tokenStore.load()
    if (!token?.accessToken)
      throw new SyncAuthError(
        "Not signed in to Google. Run login first.",
      )
    if (token.expiresAt && token.expiresAt > this.nowFn() + 30_000)
      return token.accessToken
    if (!token.refreshToken)
      throw new SyncAuthError(
        "Google sign-in has expired. Run login again.",
      )
    const refreshed = await refreshGoogleAccessToken(
      this.client,
      token.refreshToken,
      { fetchFn: this.fetchFn, nowFn: this.nowFn },
    )
    this.tokenStore.save(refreshed)
    return refreshed.accessToken
  }

  /** Authenticated Drive call; on 401 refreshes once and retries once. */
  private async driveFetch(
    url: string,
    makeInit: (accessToken: string) => RequestInit,
  ): Promise<Response> {
    let res: Response
    const accessToken = await this.ensureAccessToken()
    try {
      res = await this.fetchFn(url, makeInit(accessToken))
    } catch (err) {
      throw new SyncProviderError(`Google Drive request failed: ${errText(err)}`)
    }
    if (res.status !== 401) return res
    const stored = this.tokenStore.load()
    if (!stored?.refreshToken)
      throw new SyncAuthError(
        "Google sign-in is no longer valid. Run login again.",
      )
    const refreshed = await refreshGoogleAccessToken(
      this.client,
      stored.refreshToken,
      { fetchFn: this.fetchFn, nowFn: this.nowFn },
    )
    this.tokenStore.save(refreshed)
    try {
      res = await this.fetchFn(url, makeInit(refreshed.accessToken))
    } catch (err) {
      throw new SyncProviderError(`Google Drive request failed: ${errText(err)}`)
    }
    if (res.status === 401)
      throw new SyncAuthError(
        "Google rejected the sign-in. Run login again.",
      )
    return res
  }

  private async expectOk(res: Response, what: string): Promise<void> {
    if (res.ok) return
    if (res.status === 412) throw new SyncConflictError()
    const data = await readJson(res)
    const detail = googleErrorText(data)
    throw new SyncProviderError(
      `${what} failed (${res.status}): ${detail}.`,
      res.status,
    )
  }

  private async findFile(): Promise<DriveFileRef | null> {
    const q = `name = '${this.fileName.replace(/'/g, "\\'")}'`
    const url =
      `${DRIVE_FILES_URL}?spaces=appDataFolder` +
      `&fields=files(id,name,modifiedTime,version)` +
      `&q=${encodeURIComponent(q)}`
    const res = await this.driveFetch(url, (token) => ({
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    }))
    await this.expectOk(res, "Listing the sync file in Google Drive")
    const data = await readJson(res)
    const files = Array.isArray(data?.files) ? data.files : []
    if (files.length === 0) return null
    files.sort((a: any, b: any) =>
      String(b?.modifiedTime ?? "").localeCompare(
        String(a?.modifiedTime ?? ""),
      ),
    )
    return {
      id: String(files[0].id),
      modifiedTime: files[0].modifiedTime
        ? String(files[0].modifiedTime)
        : undefined,
    }
  }

  private async getFileEtag(id: string): Promise<string | undefined> {
    const res = await this.driveFetch(
      `${DRIVE_FILES_URL}/${id}?fields=etag,version,modifiedTime`,
      (token) => ({
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
      }),
    )
    await this.expectOk(res, "Reading sync file metadata")
    return res.headers.get("etag") ?? undefined
  }

  async read(): Promise<RemoteSnapshot | null> {
    const file = await this.findFile()
    if (!file) return null
    const res = await this.driveFetch(
      `${DRIVE_FILES_URL}/${file.id}?alt=media`,
      (token) => ({
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
      }),
    )
    await this.expectOk(res, "Downloading the sync snapshot")
    const data = await res.text()
    const etag =
      res.headers.get("etag") ?? (await this.getFileEtag(file.id))
    const parsed = file.modifiedTime ? Date.parse(file.modifiedTime) : NaN
    return {
      data,
      etag,
      updatedAt: Number.isFinite(parsed) ? parsed : undefined,
    }
  }

  async write(
    data: string,
    opts?: { ifMatch?: string },
  ): Promise<{ etag?: string }> {
    const existing = await this.findFile()
    if (existing) {
      if (opts?.ifMatch !== undefined) {
        const currentEtag = await this.getFileEtag(existing.id)
        if (currentEtag !== undefined && currentEtag !== opts.ifMatch)
          throw new SyncConflictError()
      }
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      }
      if (opts?.ifMatch) headers["If-Match"] = opts.ifMatch
      const res = await this.driveFetch(
        `${DRIVE_UPLOAD_URL}/${existing.id}?uploadType=media`,
        (token) => ({
          method: "PATCH",
          headers: { ...headers, Authorization: `Bearer ${token}` },
          body: data,
        }),
      )
      if (res.status === 412) throw new SyncConflictError()
      await this.expectOk(res, "Uploading the sync snapshot")
      return { etag: res.headers.get("etag") ?? undefined }
    }
    if (opts?.ifMatch !== undefined)
      throw new SyncConflictError(
        "Remote sync file is missing; pull and retry.",
      )
    // Create the (empty) file in appDataFolder, then upload its content.
    const createRes = await this.driveFetch(DRIVE_FILES_URL, (token) => ({
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: this.fileName,
        parents: ["appDataFolder"],
      }),
    }))
    await this.expectOk(createRes, "Creating the sync file in Google Drive")
    const created = await readJson(createRes)
    const id = String(created?.id ?? "")
    if (!id)
      throw new SyncProviderError(
        "Google Drive did not return an id for the new sync file.",
      )
    const uploadRes = await this.driveFetch(
      `${DRIVE_UPLOAD_URL}/${id}?uploadType=media`,
      (token) => ({
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: data,
      }),
    )
    await this.expectOk(uploadRes, "Uploading the sync snapshot")
    return { etag: uploadRes.headers.get("etag") ?? undefined }
  }

  async remove(): Promise<void> {
    const existing = await this.findFile()
    if (!existing) return
    const res = await this.driveFetch(
      `${DRIVE_FILES_URL}/${existing.id}`,
      (token) => ({
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      }),
    )
    await this.expectOk(res, "Deleting the sync snapshot")
  }
}
