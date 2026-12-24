import crypto from "node:crypto"
import fs from "node:fs"
import { createRequire } from "node:module"
import os from "node:os"
import path from "node:path"
import {
  CONCEPT_GROUPS,
  isDistinctiveTerm,
  skeleton,
} from "./lexicon.ts"

export { skeleton } from "./lexicon.ts"
import {
  classifySystem,
  consolidateReport,
  epistemicOf,
  isProspectiveQuery,
  salienceFactor,
} from "./human.ts"
export { classifySystem, epistemicOf, isProspectiveQuery, salienceFactor } from "./human.ts"
export type { EpistemicType, MemorySystem } from "./human.ts"

export const MEMORY_KINDS = [
  "fact",
  "preference",
  "decision",
  "lesson",
  "state",
] as const

export type MemoryKind = (typeof MEMORY_KINDS)[number]
export type MemoryScope = "global" | "project"

export type MemoryOrigin = "user" | "extracted" | "imported"

/**
 * Where a memory came from. Absent means legacy (pre-provenance stores),
 * treated as trusted user content. Extracted memories are staged as
 * candidates (see candidates.json) and only enter the main store after
 * corroboration or explicit confirmation, at which point `promoted` says
 * how they crossed.
 */
export type MemoryProvenance = {
  origin: MemoryOrigin
  sessionId?: string
  batchId?: string
  evidence?: { quote: string }
  corroboratedBy?: string[]
  promoted?: "corroboration" | "user" | "auto"
}

/** A memory tied to a file's content hash at save time (see anchorStatusOf). */
export type MemoryAnchor = { path: string; hash: string }

export type Memory = {
  id: string
  text: string
  tags: string[]
  pinned: boolean
  scope: MemoryScope
  project?: string
  kind: MemoryKind
  source?: string
  /** Ids of associated memories; following them is the recall analogue of
   * mental association. Treated as directional "see also" links. */
  links?: string[]
  /** Last explicit read (memory_get); drives rehearsal-based recency. */
  lastAccessedAt?: number
  /** Last content edit, distinct from rehearsal reads. Optional for legacy
   *  records and falls back to updatedAt. */
  lastEditedAt?: number
  /** Last explicit confirmation that the fact is still current (save with
   *  supersedes or memory_review confirmation). Optional for legacy records
   *  and falls back to updatedAt. */
  lastConfirmedAt?: number
  /** How many times the memory was explicitly read via memory_get. */
  accessCount?: number
  /** "Not useful" marks from memory_feedback; demotes ranking by a floored
   * multiplicative factor (see scoreBreakdown). Absent means none. */
  negativeFeedback?: number
  /** Provenance (see MemoryProvenance). Absent means legacy/user content. */
  prov?: MemoryProvenance
  /** Optional code anchor: file path + SHA-256 of its content at save time. */
  anchor?: MemoryAnchor
  /** Epistemic status (human-memory branch). Absent means asserted. */
  epistemic?: import("./human.ts").EpistemicType
  /** Id of the memory that replaced this one; superseded entries are hidden. */
  supersededBy?: string
  /** When this temporary state memory stops influencing new sessions. */
  expiresAt?: number
  createdAt: number
  updatedAt: number
}

export type Store = { version: number; memories: Memory[] }

export type Layout = {
  dataDir: string
  /** Legacy JSON store path. Read only for pre-SQLite installs; migrated
   *  to `dbFile` on the first SQLite write (renamed `*.migrated`). */
  storeFile: string
  /** Legacy JSON candidates path; migrated like `storeFile`. */
  candidatesFile: string
  /** SQLite store (memories + candidates). Primary backend when the
   *  runtime offers `bun:sqlite`/`node:sqlite`; JSON files above are the
   *  fallback backend otherwise. */
  dbFile: string
  notesDir: string
  backupDir: string
  maxBackups: number
}

export type Note = { file: string; title: string; text: string }

/**
 * Structured current-state for a project, rendered to a single memory text
 * by renderWorkingState. All fields optional; hard caps are enforced in
 * code (scalars 300 chars, lists 6 items x 120 chars, total 3000 chars).
 */
export type WorkingStateInput = {
  goal?: string
  status?: string
  /** Interaction style for the next chat/model (language, tone, length). */
  interaction?: string
  decisions?: string[]
  done?: string[]
  pending?: string[]
  blockers?: string[]
  rejected?: string[]
  next?: string[]
  openQuestions?: string[]
}

export type SaveMeta = {
  scope?: MemoryScope
  project?: string
  kind?: MemoryKind
  /** Ids of older memories that this fact replaces. */
  supersedes?: string[]
  /** Days before a state memory expires. 0 keeps it forever. */
  ttlDays?: number
  /** Ids of associated memories to link from this memory. */
  links?: string[]
  /** Concept lexicon used for cross-language duplicate detection. */
  lexicon?: Lexicon
  /** Provenance origin to stamp; defaults to "user" (explicit save). */
  origin?: MemoryOrigin
  /** Structured working state for saveHandoff; rendered to text when set. */
  workingState?: WorkingStateInput
  /** Code anchor (path + content hash) to stamp on the saved memory. */
  anchor?: MemoryAnchor
  /** Epistemic status to stamp; defaults to asserted (legacy behavior). */
  epistemic?: import("./human.ts").EpistemicType
  /** Mark this save as an explicit confirmation of freshness. */
  confirmFresh?: boolean
}

export type SyncResult = {
  added: number
  updated: number
  removed: number
  total: number
}

export const MERGE_THRESHOLD = 0.9
export const COMPACT_THRESHOLD = 0.85
export const DEFAULT_MAX_CHARS = 3000
export const DEFAULT_MAX_MEMORY_CHARS = 600
export const DEFAULT_NOTE_INDEX_CHARS = 600
/** State memories are temporary context; by default they fade after two weeks. */
export const STATE_TTL_DAYS = 14
const DAY_MS = 86_400_000
const CONTEXT_INDEX_RESERVE = 600
const NOTE_MAX_CHARS = 20_000
const COMPACT_AFTER = 200
// Auto-compaction on save is amortized: past COMPACT_AFTER entries it runs
// every COMPACT_INTERVAL-th appended memory instead of on every save (a
// full pass over a large store per save dominated save latency). Near-
// duplicates in the 0.85-0.9 band may therefore persist a few saves longer;
// the manual compact tool still forces a pass anytime.
const COMPACT_INTERVAL = 25

export const SECRET_REFUSAL =
  "Refused: this looks like a secret (password, token, key or credential). " +
  "Use environment variables or a password manager instead."

// ---------- layout ----------

export function defaultDataDir(): string {
  const env = process.env
  const home = os.homedir()
  if (process.platform === "win32") {
    return path.join(
      env.LOCALAPPDATA ?? path.join(home, "AppData", "Local"),
      "opencode",
      "memory",
    )
  }
  if (process.platform === "darwin") {
    return path.join(home, "Library", "Application Support", "opencode", "memory")
  }
  return path.join(
    env.XDG_DATA_HOME ?? path.join(home, ".local", "share"),
    "opencode",
    "memory",
  )
}

/**
 * Expand a user-supplied path: `~`, `$VAR`/`${VAR}` and `%VAR%` from the
 * environment (unknown variables are left untouched). Config values in
 * the wild use all three spellings, especially `%APPDATA%`-style Windows
 * paths copied into opencode.json.
 */
export function expandHome(input: string): string {
  const withEnv = input
    .trim()
    .replace(/%([A-Za-z_][A-Za-z0-9_]*)%/g, (m, name: string) =>
      process.env[name] !== undefined ? process.env[name] : m,
    )
    .replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (m, name: string) =>
      process.env[name] !== undefined ? process.env[name] : m,
    )
    .replace(/\$([A-Za-z_][A-Za-z0-9_]*)/g, (m, name: string) =>
      process.env[name] !== undefined ? process.env[name] : m,
    )
  if (withEnv === "~") return os.homedir()
  if (withEnv.startsWith("~/") || withEnv.startsWith("~\\"))
    return path.join(os.homedir(), withEnv.slice(2))
  return withEnv
}

export function createLayout(
  opts: { dataDir?: string; notesDir?: string; maxBackups?: number } = {},
): Layout {
  const rawData = opts.dataDir?.trim()
  const dataDir = path.resolve(expandHome(rawData || defaultDataDir()))
  const rawNotes = opts.notesDir?.trim()
  const notesDir = path.resolve(expandHome(rawNotes || path.join(dataDir, "notes")))
  const maxBackups =
    Number.isFinite(opts.maxBackups) && opts.maxBackups !== undefined
      ? Math.min(Math.max(Math.trunc(opts.maxBackups), 0), 60)
      : 7
  return {
    dataDir,
    storeFile: path.join(dataDir, "memories.json"),
    candidatesFile: path.join(dataDir, "candidates.json"),
    dbFile: path.join(dataDir, "memories.sqlite"),
    notesDir,
    backupDir: path.join(dataDir, "backups"),
    maxBackups,
  }
}

export function ensureLayout(layout: Layout): void {
  fs.mkdirSync(layout.dataDir, { recursive: true })
  fs.mkdirSync(layout.notesDir, { recursive: true })
}

// ---------- storage ----------

function coerceKind(value: unknown): MemoryKind {
  return MEMORY_KINDS.includes(value as MemoryKind)
    ? (value as MemoryKind)
    : "fact"
}

function toTags(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return Array.from(
    new Set(value.map((t) => String(t)).filter((t) => t.length > 0)),
  )
}

function coerceProvenance(raw: any): MemoryProvenance | undefined {
  if (!raw || typeof raw !== "object") return undefined
  const origin = raw.origin
  if (origin !== "user" && origin !== "extracted" && origin !== "imported")
    return undefined
  const str = (v: any, max: number): string | undefined =>
    typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined
  const quote =
    raw.evidence && typeof raw.evidence === "object"
      ? str(raw.evidence.quote, 240)
      : undefined
  const corroboratedBy: string[] = []
  if (Array.isArray(raw.corroboratedBy)) {
    const seen = new Set<string>()
    for (const x of raw.corroboratedBy) {
      const s = String(x).trim()
      if (s) seen.add(s)
    }
    corroboratedBy.push(...[...seen].slice(0, 5))
  }
  const promoted =
    raw.promoted === "corroboration" ||
    raw.promoted === "user" ||
    raw.promoted === "auto"
      ? raw.promoted
      : undefined
  return {
    origin,
    sessionId: str(raw.sessionId, 128),
    batchId: str(raw.batchId, 64),
    evidence: quote ? { quote } : undefined,
    corroboratedBy: corroboratedBy.length > 0 ? corroboratedBy : undefined,
    promoted,
  }
}

function coerceAnchor(raw: any): MemoryAnchor | undefined {
  if (!raw || typeof raw !== "object") return undefined
  const p = typeof raw.path === "string" ? raw.path.trim() : ""
  const h = typeof raw.hash === "string" ? raw.hash.trim().toLowerCase() : ""
  if (!p || p.length > 1024 || !/^[a-f0-9]{64}$/.test(h)) return undefined
  return { path: p, hash: h }
}

function coerceEpistemic(raw: any): import("./human.ts").EpistemicType | undefined {
  return raw === "intention" || raw === "hypothesis" || raw === "uncertain" || raw === "asserted"
    ? raw
    : undefined
}

export function coerceMemory(raw: any): Memory | undefined {
  if (!raw || typeof raw.text !== "string") return undefined
  const now = Date.now()
  const createdAt = Number(raw.createdAt)
  const updatedAt = Number(raw.updatedAt)
  const scope: MemoryScope = raw.scope === "project" ? "project" : "global"
  return {
    id: String(raw.id ?? "mem_" + crypto.randomUUID().slice(0, 8)),
    text: String(raw.text),
    tags: toTags(raw.tags),
    pinned: raw.pinned === true,
    scope,
    project:
      scope === "project" && typeof raw.project === "string"
        ? raw.project
        : undefined,
    kind: coerceKind(raw.kind),
    source: typeof raw.source === "string" ? raw.source : undefined,
    links: Array.isArray(raw.links)
      ? Array.from(
          new Set(
            raw.links
              .map((x: any) => String(x).trim())
              .filter((x: string) => x.length > 0),
          ),
        )
      : undefined,
    lastAccessedAt:
      typeof raw.lastAccessedAt === "number" &&
      Number.isFinite(raw.lastAccessedAt)
        ? raw.lastAccessedAt
        : undefined,
    lastEditedAt:
      typeof raw.lastEditedAt === "number" &&
      Number.isFinite(raw.lastEditedAt)
        ? raw.lastEditedAt
        : undefined,
    lastConfirmedAt:
      typeof raw.lastConfirmedAt === "number" &&
      Number.isFinite(raw.lastConfirmedAt)
        ? raw.lastConfirmedAt
        : undefined,
    accessCount:
      typeof raw.accessCount === "number" && Number.isFinite(raw.accessCount)
        ? Math.max(0, Math.trunc(raw.accessCount))
        : undefined,
    negativeFeedback:
      typeof raw.negativeFeedback === "number" &&
      Number.isFinite(raw.negativeFeedback)
        ? Math.max(0, Math.trunc(raw.negativeFeedback))
        : undefined,
    prov: coerceProvenance(raw.prov),
    anchor: coerceAnchor(raw.anchor),
    epistemic: coerceEpistemic(raw.epistemic),
    supersededBy:
      typeof raw.supersededBy === "string" && raw.supersededBy
        ? raw.supersededBy
        : undefined,
    expiresAt:
      typeof raw.expiresAt === "number" && Number.isFinite(raw.expiresAt)
        ? raw.expiresAt
        : undefined,
    createdAt: Number.isFinite(createdAt) ? createdAt : now,
    updatedAt: Number.isFinite(updatedAt)
      ? updatedAt
      : Number.isFinite(createdAt)
        ? createdAt
        : now,
  }
}

function parseStore(raw: string): Store | undefined {
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || !Array.isArray(parsed.memories)) return undefined
    const memories = parsed.memories
      .map(coerceMemory)
      .filter((m: Memory | undefined): m is Memory => Boolean(m))
    return { version: 2, memories }
  } catch {
    return undefined
  }
}

// ---------- SQLite store backend ----------
//
// Primary persistence since the SQLite migration: one `memories.sqlite`
// file holds memories and candidates in tables of JSON rows (array order
// preserved via `ord`), written transactionally with a diff sync — only
// changed rows are upserted/deleted per write, unlike the old whole-file
// JSON rewrite per save. `bun:sqlite` is preferred (the OpenCode plugin
// host and CI both run Bun); `node:sqlite` is the fallback; runtimes with
// neither keep the legacy JSON backend below, unchanged. Daily backups and
// `memory_export` remain human-readable JSON snapshots either way.

type SqliteKind = "bun" | "node"
let sqliteCtor: any
let sqliteKind: SqliteKind | undefined
let sqliteProbed = false

function probeSqlite(): boolean {
  if (sqliteProbed) return sqliteCtor != null
  sqliteProbed = true
  const req = createRequire(import.meta.url)
  try {
    sqliteCtor = req("bun:sqlite").Database
    sqliteKind = "bun"
    return true
  } catch {}
  try {
    sqliteCtor = req("node:sqlite").DatabaseSync
    sqliteKind = "node"
    return true
  } catch {}
  return false
}

type SqlDb = {
  exec: (sql: string) => void
  run: (sql: string, params?: unknown[]) => void
  all: <T = any>(sql: string, params?: unknown[]) => T[]
  get: <T = any>(sql: string, params?: unknown[]) => T | undefined
  close: () => void
}

function openDb(layout: Layout, readonly = false): SqlDb {
  const raw =
    sqliteKind === "bun"
      ? new sqliteCtor(layout.dbFile, readonly ? { readonly: true } : { create: true })
      : new sqliteCtor(layout.dbFile, readonly ? { readOnly: true } : {})
  // Prepared statements are finalized explicitly: under Bun an unfinalized
  // statement keeps the database file locked on Windows until GC, which
  // breaks file copies/backups and temp-dir cleanup in tests.
  const withStmt = <T,>(sql: string, fn: (stmt: any) => T): T => {
    const stmt = raw.prepare(sql)
    try {
      return fn(stmt)
    } finally {
      try {
        stmt.finalize?.()
      } catch {}
    }
  }
  return {
    exec: (sql) => raw.exec(sql),
    run: (sql, params = []) => {
      withStmt(sql, (stmt) => stmt.run(...params))
    },
    all: (sql, params = []) => withStmt(sql, (stmt) => stmt.all(...params)),
    get: (sql, params = []) => withStmt(sql, (stmt) => stmt.get(...params)),
    close: () => raw.close(),
  }
}

const SQLITE_SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS memories (id TEXT PRIMARY KEY, ord INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS candidates (id TEXT PRIMARY KEY, ord INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rejected (ord INTEGER PRIMARY KEY, text TEXT NOT NULL, at INTEGER NOT NULL);
INSERT INTO meta (key, value) VALUES ('schema', '1')
  ON CONFLICT(key) DO NOTHING;
`

// In-process connection cache: the plugin server is long-lived, and
// reopening per operation is measurably slow on emulated ARM CI runners.
// One cached writable connection per db file; its `close()` is a no-op for
// callers (real close via eviction / closeStoreConnections). Read paths
// reuse the cached connection when present, else open readonly uncached.
const dbCache = new Map<string, { db: SqlDb; closeReal: () => void }>()

function evictDbCache(layout: Layout): void {
  const key = path.resolve(layout.dbFile)
  const hit = dbCache.get(key)
  if (!hit) return
  dbCache.delete(key)
  try {
    hit.closeReal()
  } catch {}
}

/** Close every cached SQLite connection. Production never needs this
 *  (process exit suffices); tests call it before removing temp dirs. */
export function closeStoreConnections(): void {
  for (const hit of dbCache.values())
    try {
      hit.closeReal()
    } catch {}
  dbCache.clear()
}

function getDb(layout: Layout, readonly = false): SqlDb {
  const hit = dbCache.get(path.resolve(layout.dbFile))
  if (hit) return hit.db
  if (readonly) return openDb(layout, true)
  const real = openDb(layout)
  try {
    real.exec("PRAGMA journal_mode=DELETE")
    real.exec("PRAGMA synchronous=FULL")
    real.exec("PRAGMA busy_timeout=5000")
    real.exec(SQLITE_SCHEMA)
  } catch (e) {
    try {
      real.close()
    } catch {}
    throw e
  }
  const wrapped: SqlDb = {
    exec: real.exec,
    run: real.run,
    all: real.all,
    get: real.get,
    close: () => {},
  }
  dbCache.set(path.resolve(layout.dbFile), {
    db: wrapped,
    closeReal: () => real.close(),
  })
  return wrapped
}

function openDbForWrite(layout: Layout): SqlDb {
  try {
    return getDb(layout)
  } catch {
    // Corrupt primary (not a database / unreadable): move it aside exactly
    // once, then create a fresh store. The recovered content is whatever
    // writeStore was asked to persist (callers read-recover first).
    evictDbCache(layout)
    moveCorruptDbAside(layout)
    return getDb(layout)
  }
}

function corruptDbTarget(layout: Layout): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-")
  return path.join(layout.dataDir, `memories.corrupt-${stamp}-${process.pid}.sqlite`)
}

function moveCorruptDbAside(layout: Layout): void {
  evictDbCache(layout)
  try {
    if (!fs.existsSync(layout.dbFile)) return
    const target = corruptDbTarget(layout)
    fs.renameSync(layout.dbFile, target)
    for (const suffix of ["-journal", "-wal", "-shm"])
      try {
        fs.rmSync(`${layout.dbFile}${suffix}`, { force: true })
      } catch {}
  } catch {
    // Best-effort: the subsequent open will surface any real error.
  }
}

function sqliteTableExists(db: SqlDb, name: string): boolean {
  return Boolean(
    db.get<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
      [name],
    ),
  )
}

/** All memories from the SQLite store, or undefined when the DB file
 *  exists but holds no memories table yet (e.g. an interrupted first
 *  create) — callers then fall back to the legacy JSON store. Throws on a
 *  corrupt/unreadable DB so recovery paths can take over. */
function readStoreFromDb(layout: Layout): Store | undefined {
  const db = getDb(layout, true)
  try {
    db.exec("PRAGMA busy_timeout=5000")
    if (!sqliteTableExists(db, "memories")) return undefined
    const rows = db.all<{ data: string }>(
      "SELECT data FROM memories ORDER BY ord ASC, id ASC",
    )
    const memories = rows
      .map((r) => {
        try {
          return coerceMemory(JSON.parse(r.data))
        } catch {
          return undefined
        }
      })
      .filter((m: Memory | undefined): m is Memory => Boolean(m))
    return { version: 2, memories }
  } finally {
    db.close()
  }
}

function recoverStoreFromBackupsOrLegacy(layout: Layout): Store | undefined {
  try {
    const files = fs
      .readdirSync(layout.backupDir)
      .filter((f) => /^memories-\d{4}-\d{2}-\d{2}\.json$/.test(f))
      .sort()
      .reverse()
    for (const file of files) {
      try {
        const parsed = parseStore(
          fs.readFileSync(path.join(layout.backupDir, file), "utf8"),
        )
        if (parsed) return parsed
      } catch {}
    }
  } catch {}
  try {
    if (fs.existsSync(layout.storeFile))
      return parseStore(fs.readFileSync(layout.storeFile, "utf8"))
  } catch {}
  return undefined
}

/** Daily JSON snapshot of the currently persisted store (pre-write state),
 *  same slot/pruning semantics as the old file-copy backups. */
function backupStoreSnapshot(layout: Layout): void {
  if (layout.maxBackups <= 0) return
  try {
    let current: Store | undefined
    if (probeSqlite() && fs.existsSync(layout.dbFile)) {
      try {
        current = readStoreFromDb(layout)
      } catch {
        current = undefined
      }
      // A DB with no memories table yet: snapshot the legacy JSON instead.
      if (!current && fs.existsSync(layout.storeFile))
        current = parseStore(fs.readFileSync(layout.storeFile, "utf8"))
    } else if (fs.existsSync(layout.storeFile)) {
      current = parseStore(fs.readFileSync(layout.storeFile, "utf8"))
    }
    if (!current) return
    fs.mkdirSync(layout.backupDir, { recursive: true })
    const day = new Date().toISOString().slice(0, 10)
    const target = path.join(layout.backupDir, `memories-${day}.json`)
    if (!fs.existsSync(target))
      fs.writeFileSync(target, JSON.stringify(current, null, 2), "utf8")
    const files = fs
      .readdirSync(layout.backupDir)
      .filter((f) => /^memories-\d{4}-\d{2}-\d{2}\.json$/.test(f))
      .sort()
    for (const old of files.slice(
      0,
      Math.max(0, files.length - layout.maxBackups),
    ))
      fs.unlinkSync(path.join(layout.backupDir, old))
  } catch {
    // Backups are best-effort and must never block a save.
  }
}

/** Quarantine an unreadable primary before a write replaces it. SQLite
 *  mode moves the corrupt DB aside; legacy mode copies the corrupt JSON
 *  next to the store (reads stay non-mutating either way). */
function quarantineCorruptForWrite(layout: Layout): void {
  if (probeSqlite() && fs.existsSync(layout.dbFile)) {
    try {
      readStoreFromDb(layout)
      return // healthy
    } catch {
      moveCorruptDbAside(layout)
      return
    }
  }
  quarantineCorruptStore(layout)
}

function markLegacyMigrated(file: string): void {
  try {
    if (!fs.existsSync(file)) return
    const target = `${file}.migrated`
    try {
      fs.rmSync(target, { force: true })
    } catch {}
    fs.renameSync(file, target)
  } catch {
    // Best-effort: the DB is primary once written; a leftover legacy file
    // is ignored by reads whenever the DB exists.
  }
}

/** Transactional diff-sync of the in-memory store into SQLite: rows are
 *  upserted only when their serialized form or position changed, rows
 *  absent from `store` are deleted. Duplicate ids (pathological
 *  hand-edited stores only) collapse to one row, last write wins. */
function syncStoreToDb(layout: Layout, store: Store): void {
  const db = openDbForWrite(layout)
  try {
    try {
      db.exec("ROLLBACK")
    } catch {}
    db.exec("BEGIN")
    try {
      const existing = new Map(
        db
          .all<{ id: string; ord: number; data: string }>(
            "SELECT id, ord, data FROM memories",
          )
          .map((r) => [r.id, r] as const),
      )
      const wanted = new Set(store.memories.map((m) => m.id))
      for (const id of existing.keys())
        if (!wanted.has(id)) db.run("DELETE FROM memories WHERE id = ?", [id])
      store.memories.forEach((m, ord) => {
        const data = JSON.stringify(m)
        const prev = existing.get(m.id)
        if (!prev || prev.data !== data || prev.ord !== ord)
          db.run(
            "INSERT INTO memories (id, ord, data) VALUES (?, ?, ?) " +
              "ON CONFLICT(id) DO UPDATE SET ord = excluded.ord, data = excluded.data",
            [m.id, ord, data],
          )
      })
      db.exec("COMMIT")
    } catch (e) {
      try {
        db.exec("ROLLBACK")
      } catch {}
      throw e
    }
  } finally {
    db.close()
  }
}

export function readStore(layout: Layout): Store {
  if (probeSqlite()) {
    let dbExists = false
    try {
      dbExists = fs.existsSync(layout.dbFile)
    } catch {}
    if (dbExists) {
      try {
        const fromDb = readStoreFromDb(layout)
        if (fromDb) return fromDb
        // DB file without our tables (interrupted first create): legacy.
      } catch {
        // Corrupt primary: recover newest daily backup, then legacy JSON.
        return recoverStoreFromBackupsOrLegacy(layout) ?? { version: 2, memories: [] }
      }
    }
  }
  return readStoreLegacy(layout)
}

function readStoreLegacy(layout: Layout): Store {
  let exists = false
  try {
    exists = fs.existsSync(layout.storeFile)
    if (exists) {
      const parsed = parseStore(fs.readFileSync(layout.storeFile, "utf8"))
      if (parsed) return parsed
    }
  } catch {
    // fall through to backups
  }
  if (!exists) return { version: 2, memories: [] }

  // The store exists but is unreadable: recover the newest valid backup.
  try {
    const files = fs
      .readdirSync(layout.backupDir)
      .filter((f) => /^memories-\d{4}-\d{2}-\d{2}\.json$/.test(f))
      .sort()
      .reverse()
    for (const file of files) {
      try {
        const parsed = parseStore(
          fs.readFileSync(path.join(layout.backupDir, file), "utf8"),
        )
        if (parsed) return parsed
      } catch {}
    }
  } catch {}

  return { version: 2, memories: [] }
}

function backupStore(layout: Layout): void {
  if (layout.maxBackups <= 0) return
  try {
    if (!fs.existsSync(layout.storeFile)) return
    // Never snapshot a corrupt file into today's backup slot.
    if (!parseStore(fs.readFileSync(layout.storeFile, "utf8"))) return
    fs.mkdirSync(layout.backupDir, { recursive: true })
    const day = new Date().toISOString().slice(0, 10)
    const target = path.join(layout.backupDir, `memories-${day}.json`)
    if (!fs.existsSync(target)) fs.copyFileSync(layout.storeFile, target)
    const files = fs
      .readdirSync(layout.backupDir)
      .filter((f) => /^memories-\d{4}-\d{2}-\d{2}\.json$/.test(f))
      .sort()
    for (const old of files.slice(
      0,
      Math.max(0, files.length - layout.maxBackups),
    ))
      fs.unlinkSync(path.join(layout.backupDir, old))
  } catch {
    // Backups are best-effort and must never block a save.
  }
}

/**
 * Preserve an unreadable store file next to the store before a write
 * replaces it, so manual recovery stays possible. Reads stay non-mutating:
 * a corrupt main still recovers from backup on every read until a write
 * lands the recovered content (and this quarantine copy) in place.
 */
function quarantineCorruptStore(layout: Layout): void {
  try {
    if (!fs.existsSync(layout.storeFile)) return
    if (parseStore(fs.readFileSync(layout.storeFile, "utf8"))) return
    const stamp = new Date().toISOString().replace(/[:.]/g, "-")
    const target = path.join(
      layout.dataDir,
      `memories.corrupt-${stamp}-${process.pid}.json`,
    )
    fs.copyFileSync(layout.storeFile, target)
  } catch {
    // Quarantine is best-effort and must never block a save.
  }
}

export type StoreLockOpts = { timeoutMs?: number; staleMs?: number }

const heldStoreLocks = new Map<string, { depth: number; token: string }>()

function sleepSync(ms: number): void {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
  } catch {
    const end = Date.now() + ms
    while (Date.now() < end) {}
  }
}

/**
 * Cross-process lock for the store file, based on an atomic mkdir (Node
 * builtins only). The rename in writeStore is already atomic, so readers
 * never see a torn file; this lock covers the read-modify-write window
 * where two processes (e.g. desktop app and terminal) could otherwise
 * silently lose each other's updates. Same-process nesting is depth-counted
 * so tool wrappers and writeStore can compose. A lock older than staleMs is
 * treated as left behind by a crashed process and stolen; the generous
 * default (30s, well above the 5s wait timeout) means a merely slow holder
 * is waited on, never stolen from.
 */
export function acquireStoreLock(
  layout: Layout,
  opts: StoreLockOpts = {},
): () => void {
  fs.mkdirSync(layout.dataDir, { recursive: true })
  const key = path.resolve(layout.storeFile)
  const held = heldStoreLocks.get(key)
  if (held) {
    held.depth++
    return storeLockRelease(key, layout)
  }
  const timeoutMs = opts.timeoutMs ?? 5000
  const staleMs = opts.staleMs ?? 30_000
  const lockDir = `${layout.storeFile}.lock`
  const token = `${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}`
  const deadline = Date.now() + timeoutMs
  for (;;) {
    try {
      fs.mkdirSync(lockDir)
      break
    } catch (err: any) {
      if (err?.code !== "EEXIST") throw err
      try {
        const st = fs.statSync(lockDir)
        if (Date.now() - st.mtimeMs > staleMs) {
          fs.rmSync(lockDir, { recursive: true, force: true })
          continue
        }
      } catch {
        continue
      }
      if (Date.now() >= deadline)
        throw new Error(
          `Timed out after ${timeoutMs}ms waiting for the memory store lock (${lockDir}). Another process may be writing memories; try again.`,
        )
      sleepSync(10)
    }
  }
  try {
    fs.writeFileSync(
      path.join(lockDir, "owner.json"),
      JSON.stringify({ token, pid: process.pid, at: Date.now() }),
    )
  } catch {}
  heldStoreLocks.set(key, { depth: 1, token })
  return storeLockRelease(key, layout)
}

function storeLockRelease(key: string, layout: Layout): () => void {
  let released = false
  return () => {
    if (released) return
    released = true
    const held = heldStoreLocks.get(key)
    if (!held) return
    held.depth--
    if (held.depth > 0) return
    heldStoreLocks.delete(key)
    // Delete only if the lock on disk is still ours (it may have been
    // stolen after a crash and re-acquired by someone else since).
    const lockDir = `${layout.storeFile}.lock`
    try {
      const owner = JSON.parse(
        fs.readFileSync(path.join(lockDir, "owner.json"), "utf8"),
      )
      if (owner?.token !== held.token) return
    } catch {
      return
    }
    try {
      fs.rmSync(lockDir, { recursive: true, force: true })
    } catch {}
  }
}

/** Run a synchronous read-modify-write section under the store lock. */
export function withStoreLock<T>(
  layout: Layout,
  fn: () => T,
  opts?: StoreLockOpts,
): T {
  const release = acquireStoreLock(layout, opts)
  try {
    return fn()
  } finally {
    release()
  }
}

function writeStoreJson(layout: Layout, store: Store): void {
  withStoreLock(layout, () => {
    fs.mkdirSync(layout.dataDir, { recursive: true })
    quarantineCorruptStore(layout)
    backupStore(layout)
    const tmp = `${layout.storeFile}.${process.pid}.${Date.now()}.tmp`
    const fd = fs.openSync(tmp, "w")
    try {
      fs.writeFileSync(fd, JSON.stringify(store, null, 2), "utf8")
      fs.fsyncSync(fd)
    } finally {
      fs.closeSync(fd)
    }
    // rename is atomic on the same filesystem: readers see old or new, never half.
    fs.renameSync(tmp, layout.storeFile)
  })
}

export function writeStore(layout: Layout, store: Store): void {
  if (!probeSqlite()) {
    writeStoreJson(layout, store)
    return
  }
  withStoreLock(layout, () => {
    fs.mkdirSync(layout.dataDir, { recursive: true })
    quarantineCorruptForWrite(layout)
    backupStoreSnapshot(layout)
    syncStoreToDb(layout, store)
    // First successful SQLite write completes a pre-SQLite install's
    // migration: the JSON original stays next to the store as
    // `memories.json.migrated` (audit/manual recovery), no longer read.
    markLegacyMigrated(layout.storeFile)
  })
}

// ---------- text helpers ----------

// Normalize Persian/Arabic variants and strip noise so "ميخوام" == "میخوام".
// Unicode decomposition also folds Latin/Greek accents, so "memoire" finds
// "mémoire" and "guc" finds "güç".
const normalizeCache = new Map<string, string>()
export function normalize(s: string): string {
  const hit = normalizeCache.get(s)
  if (hit !== undefined) return hit
  const out = s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}+/gu, "") // Latin/Greek accents and Arabic/Indic marks
    .replace(/\u0640/g, "") // tatweel
    .replace(/\u200c/g, "") // ZWNJ: "مي‌خوام" -> "میخوام"
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ی")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ")
  if (normalizeCache.size > 5000) normalizeCache.clear()
  normalizeCache.set(s, out)
  return out
}

const tokensCache = new Map<string, string[]>()
export function tokens(s: string): string[] {
  const hit = tokensCache.get(s)
  if (hit) return hit.slice()
  const n = normalize(s)
  const out = n ? n.split(" ").filter(Boolean) : []
  if (tokensCache.size > 5000) tokensCache.clear()
  tokensCache.set(s, out)
  return out.slice()
}

const bigramCache = new Map<string, Set<string>>()

function bigrams(s: string): Set<string> {
  const cached = bigramCache.get(s)
  if (cached) return cached
  const out = new Set<string>()
  for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2))
  if (bigramCache.size > 20_000) bigramCache.clear()
  bigramCache.set(s, out)
  return out
}

// Sørensen–Dice on character bigrams: catches typos and partial words.
export function dice(a: string, b: string): number {
  if (a === b) return 1
  if (!a || !b) return 0
  const A = bigrams(a)
  const B = bigrams(b)
  if (A.size === 0 || B.size === 0) return 0
  let inter = 0
  for (const g of A) if (B.has(g)) inter++
  return (2 * inter) / (A.size + B.size)
}

function jaccard(a: string, b: string): number {
  const A = new Set(tokens(a))
  const B = new Set(tokens(b))
  if (A.size === 0 || B.size === 0) return 0
  let inter = 0
  for (const t of A) if (B.has(t)) inter++
  return inter / (A.size + B.size - inter)
}

export function similarity(a: string, b: string): number {
  return 0.5 * dice(normalize(a), normalize(b)) + 0.5 * jaccard(a, b)
}

export function samePath(a?: string, b?: string): boolean {
  if (!a || !b) return false
  const norm = (p: string) => {
    let resolved = path.resolve(p)
    try {
      resolved = fs.realpathSync(resolved)
    } catch {}
    return process.platform === "win32" ? resolved.toLowerCase() : resolved
  }
  return norm(a) === norm(b)
}

// ---------- secret guard ----------

const SECRET_PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{16,}\b/, // OpenAI-style keys
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/, // GitHub tokens
  /\bAKIA[0-9A-Z]{16}\b/, // AWS access keys
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/, // Slack tokens
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, // JWT
  /\b[A-Za-z0-9._%+-]+:[^@\s]{6,}@[A-Za-z0-9.-]+/, // user:pass@host
]

const SECRET_WORD =
  /(password|passwd|passphrase|passcode|\bpin\b|api[_ -]?key|secret|token|private key|credential|cookie|رمز عبور|گذرواژه|پسورد|توکن|کلید خصوصی)/i

const SECRET_ASSIGNMENT =
  /(?:password|passwd|passphrase|passcode|\bpin\b|\btoken\b|\bsecret\b|api[_ -]?key)\s*(?:is|was|:|=)\s*(\S{4,})/i

/**
 * Best-effort heuristic: refuse to persist obvious credentials. It is
 * intentionally conservative about false positives (technical sentences such
 * as "the token is refreshed every hour" are still allowed).
 */
export function looksSecret(text: string): boolean {
  if (SECRET_PATTERNS.some((re) => re.test(text))) return true
  if (!SECRET_WORD.test(text)) return false

  const assigned = text.match(SECRET_ASSIGNMENT)
  if (assigned) {
    const value = assigned[1]
    if (/[0-9!@#$%^&*()_+\-=[\]{};:'",.<>/?\\|`~]/.test(value)) return true
    if (value.length >= 12) return true
  }

  // A bare 4+ digit number is only suspicious in the same clause as the
  // secret word. This keeps harmless text such as
  // "secret is not set; see github.com/user-2008/repo" valid.
  const word = text.match(SECRET_WORD)
  if (word) {
    const at = word.index ?? 0
    const before = text.slice(0, at).split(/[.;!?\n]/).pop() ?? ""
    const after =
      text.slice(at + word[0].length).split(/[.;!?\n]/)[0] ?? ""
    if (/\b\d{4,}\b/.test(before + " " + after)) return true
  }
  return false
}

// ---------- cross-language bridge ----------

export type Lexicon = Map<string, string[]>

const MAX_CUSTOM_GROUPS = 200
const MAX_TERMS_PER_GROUP = 50
const MAX_TERM_CHARS = 120

function addGroup(map: Lexicon, raw: string[]): void {
  const terms = Array.from(
    new Set(raw.map((t) => normalize(t)).filter(Boolean)),
  )
  if (terms.length < 2) return
  let merged = terms
  for (const term of terms) {
    const existing = map.get(term)
    if (existing) merged = Array.from(new Set([...existing, ...merged]))
  }
  for (const term of merged) map.set(term, merged)
}

const BASE_LEXICON: Lexicon = (() => {
  const map: Lexicon = new Map()
  for (const group of CONCEPT_GROUPS) addGroup(map, group)
  return map
})()

// A custom group is just a list of synonyms, e.g. ["colleague", "همکار"].
// Custom groups can extend or bridge any built-in concept.
export function buildLexicon(extra: string[][] = []): Lexicon {
  if (extra.length === 0) return BASE_LEXICON
  const map = new Map(BASE_LEXICON)
  for (const group of extra) addGroup(map, group)
  return map
}

export function normalizeLexiconGroups(input: unknown): string[][] {
  if (!Array.isArray(input)) return []
  const out: string[][] = []
  for (const group of input.slice(0, MAX_CUSTOM_GROUPS)) {
    if (!Array.isArray(group)) continue
    const terms = group
      .filter((t): t is string => typeof t === "string")
      .map((t) => t.trim().slice(0, MAX_TERM_CHARS))
      .filter(Boolean)
      .slice(0, MAX_TERMS_PER_GROUP)
    if (terms.length >= 2) out.push(terms)
  }
  return out
}

// Anyone can drop a lexicon.json next to memories.json:
//   [["colleague", "همکار", "колега"], ["printer", "چاپگر", "принтер"]]
export function readLexiconFile(file: string): string[][] {
  try {
    return normalizeLexiconGroups(JSON.parse(fs.readFileSync(file, "utf8")))
  } catch {
    return []
  }
}

// Strip a known article/plural/suffix only when the remainder is a known
// term, so normal words stay intact: الذاكرة -> ذاكرة, حافظه‌ها -> حافظه.
// Kurdish suffixes follow the same rule: Sorani بیرەوەریی -> بیرەوەری,
// وەڵامەکان -> وەڵام; Kurmanji plugînê -> plugîn, mîhengên -> mîheng,
// bîranîna -> bîranîn. Tokens reach here already normalized (Latin accents
// folded: plugînê is "plugine"), so Latin suffixes are listed folded.
// Longest first so ەکان beats کان beats ە.
const LEXICON_SUFFIXES = [
  "ەکان",
  "ەکە",
  "یی",
  "کان",
  "ene",
  "eke",
  "en",
  "e",
  "ە",
  "a",
]
function expandLexicon(lexicon: Lexicon, term: string): string[] {
  const direct = lexicon.get(term)
  if (direct) return direct
  if (term.startsWith("ال") && term.length >= 4) {
    const arabic = lexicon.get(term.slice(2))
    if (arabic) return arabic
  }
  if (term.endsWith("ها") && term.length >= 4) {
    const plural = lexicon.get(term.slice(0, -2))
    if (plural) return plural
  }
  for (const suffix of LEXICON_SUFFIXES) {
    if (term.length - suffix.length < 3 || !term.endsWith(suffix)) continue
    const stripped = lexicon.get(term.slice(0, -suffix.length))
    if (stripped) return stripped
  }
  return [term]
}

// Antonym concept pairs, referenced by a representative term from each group.
// A memory that only has the opposite side of what was asked for (a "long
// answers" memory for a "short answers" query) is down-ranked instead of
// winning on unrelated exact tokens such as "in". Memories mentioning both
// sides are never penalized.
const ANTONYM_PAIRS: [string, string][] = [
  ["short", "long"],
  ["always", "never"],
  ["today", "yesterday"],
  ["today", "tomorrow"],
  ["open", "close"],
]
const ANTONYM_PENALTY = 0.35
// Long reference notes accumulate exact-token hits over thousands of
// characters and can outrank short curated facts on generic queries. A
// modest factor lets curated memories win those, while searches for terms
// that only exist in a note still return the note (this never zeroes a hit).
const NOTE_SCORE_FACTOR = 0.85

function hasConcept(
  lexicon: Lexicon,
  words: Set<string>,
  representative: string,
  expand: (term: string) => string[] = (term) => expandLexicon(lexicon, term),
): boolean {
  for (const w of words)
    if (expand(w).includes(representative)) return true
  return false
}

function antonymMismatch(
  lexicon: Lexicon,
  queryWords: Set<string>,
  hayWords: Set<string>,
  expand?: (term: string) => string[],
): boolean {
  for (const [a, b] of ANTONYM_PAIRS) {
    if (
      hasConcept(lexicon, queryWords, a, expand) &&
      !hasConcept(lexicon, hayWords, a, expand) &&
      hasConcept(lexicon, hayWords, b, expand)
    )
      return true
    if (
      hasConcept(lexicon, queryWords, b, expand) &&
      !hasConcept(lexicon, hayWords, b, expand) &&
      hasConcept(lexicon, hayWords, a, expand)
    )
      return true
  }
  return false
}

// ---------- ranking ----------

export type ScoreMatchKind = "fuzzy" | "lexicon" | "stem" | "skeleton"

export type TokenMatch = {
  token: string
  matchedWord: string
  similarity: number
  kind: ScoreMatchKind
  points: number
}

/**
 * Itemised version of score(). Invariant: phrase + exact tokens + token
 * matches + tag points + concept bonus = subtotal; then
 * subtotal * antonymFactor * noteFactor * feedbackFactor + boosts
 * = total (= score()).
 */
export type ScoreBreakdown = {
  total: number
  phrase: { kind: "exact" | "alias"; points: number; term: string } | null
  exactTokens: string[]
  tokenMatches: TokenMatch[]
  tagMatches: string[]
  tagPoints: number
  conceptBonus: number
  conceptOverlap: string[]
  conceptJaccard: number
  subtotal: number
  antonymMismatch: boolean
  antonymFactor: number
  noteFactor: number
  feedbackFactor: number
  recencyBoost: number
  familiarityBoost: number
  pinnedBoost: number
}

/**
 * Per-query preparation shared across memories: normalization, token and
 * skeleton expansion, and concept set are computed once per search instead
 * of once per memory. Internal; search/injection pass the same prep to
 * every scoreBreakdown call.
 */
type QueryPrep = {
  q: string
  tokens: string[]
  tokenSet: Set<string>
  expansions: Map<string, string[]>
  skeletons: Map<string, string>
  qExpansions: string[]
  qConcepts: ReturnType<typeof conceptSet>
}

function prepareQuery(query: string, lexicon: Lexicon): QueryPrep {
  const q = normalize(query)
  const toks = tokens(q)
  const expansions = new Map<string, string[]>()
  const skeletons = new Map<string, string>()
  for (const t of toks) {
    if (!expansions.has(t)) expansions.set(t, expandLexicon(lexicon, t))
    if (!skeletons.has(t)) skeletons.set(t, skeleton(t))
  }
  return {
    q,
    tokens: toks,
    tokenSet: new Set(toks),
    expansions,
    skeletons,
    qExpansions: expandLexicon(lexicon, q),
    qConcepts: conceptSet(query, lexicon),
  }
}

export function scoreBreakdown(
  m: Memory,
  query: string,
  lexicon: Lexicon = BASE_LEXICON,
  prepArg?: QueryPrep,
): ScoreBreakdown {
  const b: ScoreBreakdown = {
    total: 0,
    phrase: null,
    exactTokens: [],
    tokenMatches: [],
    tagMatches: [],
    tagPoints: 0,
    conceptBonus: 0,
    conceptOverlap: [],
    conceptJaccard: 0,
    subtotal: 0,
    antonymMismatch: false,
    antonymFactor: 1,
    noteFactor: 1,
    feedbackFactor: 1,
    recencyBoost: 0,
    familiarityBoost: 0,
    pinnedBoost: 0,
  }
  const prep = prepArg ?? prepareQuery(query, lexicon)
  const q = prep.q
  if (!q) return b
  const text = normalize(m.text)
  const tagText = m.tags.map(normalize).join(" ")
  const hay = text + " " + tagText
  // Match on whole tokens so short Persian words cannot hide inside longer ones
  // ("کد" must not match "کدام").
  const padded = ` ${hay} `
  const has = (term: string) =>
    term.length > 0 &&
    (padded.includes(` ${term} `) ||
      (term.length >= 3 && padded.includes(` ال${term} `)))

  let s = 0
  if (has(q)) {
    s += 8
    b.phrase = { kind: "exact", points: 8, term: q }
  } else if (q.includes(" ")) {
    // Multi-word terms such as "لپ تاپ" are not searchable token by token.
    for (const alias of prep.qExpansions) {
      if (alias !== q && isDistinctiveTerm(alias) && has(alias)) {
        s += 6
        b.phrase = { kind: "alias", points: 6, term: alias }
        break
      }
    }
  }

  const words = new Set(tokens(hay))
  const expandCache = new Map<string, string[]>()
  const expandCached = (term: string) => {
    let v = expandCache.get(term)
    if (!v) {
      v = expandLexicon(lexicon, term)
      expandCache.set(term, v)
    }
    return v
  }
  for (const t of prep.tokens) {
    if (has(t)) {
      s += 2
      b.exactTokens.push(t)
      continue
    }
    let best = 0
    let bestKind: ScoreMatchKind = "fuzzy"
    let bestWord = ""
    if (t.length >= 4) {
      const tHead = t.slice(0, 2)
      for (const w of words) {
        // Cheap pre-filter: typos and inflections almost always keep the first
        // two characters and a similar length. This keeps 1000-memory stores fast.
        if (
          w.length < 4 ||
          Math.abs(w.length - t.length) > 2 ||
          w.slice(0, 2) !== tHead
        )
          continue
        const d = dice(t, w)
        // 0.7 is strict enough to reject lookalikes such as problem/probably,
        // while still accepting real typos in words of 6+ characters.
        if (d >= 0.7 && d > best) {
          best = d
          bestKind = "fuzzy"
          bestWord = w
        }
      }
    }

    // Cross-language bridge: any supported question should find a memory in
    // another language. First try curated concept synonyms ("حافظه" -> memory),
    // then fall back to consonant skeletons for loanwords ("پلاگین" == plugin).
    if (best < 0.6) {
      for (const alias of prep.expansions.get(t) ?? []) {
        if (alias === t || !isDistinctiveTerm(alias)) continue
        if (has(alias)) {
          best = Math.max(best, 0.9)
          bestKind = "lexicon"
          bestWord = alias
          break
        }
        // Inflected forms: belleği ~ bellek, памяти ~ память, حافظه‌ها ~ حافظه.
        // A shared stem plus a close length covers suffixing languages without
        // matching unrelated long words that merely start the same way.
        if (alias.length >= 4) {
          const stem = alias.slice(0, alias.length >= 6 ? 5 : 4)
          const min = alias.length - 1
          const max = alias.length + 3
          for (const w of words) {
            if (
              w.length >= min &&
              w.length <= max &&
              w.startsWith(stem)
            ) {
              best = Math.max(best, 0.75)
              bestKind = "stem"
              bestWord = w
              break
            }
          }
        }
        if (best >= 0.75) break
      }
    }
    if (best < 0.6 && t.length >= 2) {
      const st = prep.skeletons.get(t) ?? skeleton(t)
      // Four consonants is the sweet spot: "پلاگین"==plugin and "دیتابیس"==database
      // match, while short pairs like "استیم"==system cannot collide.
      if (st.length >= 4) {
        for (const w of words) {
          if (w.length >= 2 && skeleton(w) === st) {
            best = Math.max(best, 0.8)
            bestKind = "skeleton"
            bestWord = w
            break
          }
        }
      }
    }

    if (best >= 0.6) {
      s += best * 2
      b.tokenMatches.push({
        token: t,
        matchedWord: bestWord,
        similarity: best,
        kind: bestKind,
        points: best * 2,
      })
    }
  }

  const qTokens = prep.tokenSet
  for (const tag of m.tags) {
    const tagTokens = tokens(tag)
    if (tagTokens.length === 0) continue
    const tagInQuery = tagTokens.every((w) => qTokens.has(w))
    const queryInTag = [...qTokens].every((w) => tagTokens.includes(w))
    if (tagInQuery || (qTokens.size > 0 && queryInTag)) {
      s += 1
      b.tagPoints += 1
      b.tagMatches.push(tag)
    }
  }

  // Semantic layer (lexicon-based): when multiple concepts of the query
  // overlap the memory's concepts, add a capped bonus. This lifts full
  // paraphrases over partial exact-token matches and can surface a hit
  // with no lexical match at all. Antonym/note penalties still apply after.
  {
    const qConcepts = prep.qConcepts
    if (qConcepts.size >= 2) {
      const mConcepts = conceptsFromWords(words, lexicon)
      if (mConcepts.size >= 2) {
        const overlap: string[] = []
        for (const c of qConcepts) if (mConcepts.has(c)) overlap.push(c)
        const inter = overlap.length
        const union = qConcepts.size + mConcepts.size - inter
        const jac = union === 0 ? 0 : inter / union
        b.conceptOverlap = overlap
        b.conceptJaccard = jac
        if (jac >= 0.5) {
          b.conceptBonus = 4 * jac
          s += 4 * jac
        }
      }
    }
  }

  b.subtotal = s
  if (s > 0 && antonymMismatch(lexicon, qTokens, words, expandCached)) {
    b.antonymMismatch = true
    b.antonymFactor = ANTONYM_PENALTY
    s *= ANTONYM_PENALTY
  }
  if (s > 0 && isNote(m)) {
    b.noteFactor = NOTE_SCORE_FACTOR
    s *= NOTE_SCORE_FACTOR
  }
  // Negative feedback ("not useful" marks): a floored multiplicative
  // demotion, so a lexical hit is never erased, only pushed down.
  const dismissals = Math.max(0, Math.trunc(m.negativeFeedback ?? 0))
  if (s > 0 && dismissals > 0) {
    b.feedbackFactor = Math.max(0.2, 1 / (1 + 0.25 * dismissals))
    s *= b.feedbackFactor
  }

  // No lexical match at all? Then it is not a hit, no matter how recent.
  if (s === 0) return b

  const ageDays = (Date.now() - lastTouchedAt(m)) / 86_400_000
  b.recencyBoost = 0.5 * Math.exp(-ageDays / 60) // gentle recency boost (reads rehearse)
  b.familiarityBoost = Math.min(m.accessCount ?? 0, 20) * 0.03 // small, capped familiarity boost
  b.pinnedBoost = m.pinned ? 0.5 : 0
  s += b.recencyBoost
  s += b.familiarityBoost
  if (m.pinned) s += b.pinnedBoost
  b.total = s
  return b
}

export function score(
  m: Memory,
  query: string,
  lexicon: Lexicon = BASE_LEXICON,
  prepArg?: QueryPrep,
): number {
  return scoreBreakdown(m, query, lexicon, prepArg).total
}

/**
 * Penalty-adjusted relevance floor for injection eligibility. Calibrated
 * against the benchmark's negative cases: a single exact token (2.0) and a
 * single lexicon-synonym bridge (1.8) qualify; typo-only bridges (~1.4)
 * never do (see eligibleForInjection).
 */
export const INJECTION_RELEVANCE_FLOOR = 1.5

/**
 * Whether a scored memory may take a relevance slot in context injection.
 * Eligibility uses relevance only — boosts never qualify a memory, and
 * penalties are already applied multiplicatively in the subtotal factors:
 * - fuzzy/stem/skeleton-only bridges never qualify alone;
 * - phrase, exact-token, curated lexicon-synonym or concept hits count as
 *   strong signals;
 * - penalty-adjusted relevance must clear INJECTION_RELEVANCE_FLOOR.
 * Pinned, handoff and working-state memories bypass this via their own
 * query-independent slots; ineligible memories can still surface through
 * the recent fallback or the compact index, and remain fully searchable.
 * queryTokenCount is accepted for future calibration (document-frequency
 * generic-term rules) and currently unused.
 */
export function eligibleForInjection(
  b: ScoreBreakdown,
  _queryTokenCount?: number,
): boolean {
  if (b.subtotal <= 0) return false
  const strong =
    (b.phrase && !MERGE_STOPWORDS.has(b.phrase.term) ? 1 : 0) +
    b.exactTokens.filter((t) => !MERGE_STOPWORDS.has(t)).length +
    b.tokenMatches.filter((t) => t.kind === "lexicon").length +
    (b.conceptBonus > 0 ? 1 : 0)
  if (strong === 0) return false
  const relevance =
    b.subtotal * b.antonymFactor * b.noteFactor * b.feedbackFactor
  return relevance >= INJECTION_RELEVANCE_FLOOR
}

export type SearchIndex = {
  byToken: Map<string, Set<string>>
  byHead: Map<string, Set<string>>
  byPrefix: Map<string, Set<string>>
  bySkeleton: Map<string, Set<string>>
  byConcept: Map<string, Set<string>>
}

export function buildSearchIndex(
  memories: Memory[],
  lexicon: Lexicon = BASE_LEXICON,
): SearchIndex {
  const byToken = new Map<string, Set<string>>()
  const byHead = new Map<string, Set<string>>()
  const byPrefix = new Map<string, Set<string>>()
  const bySkeleton = new Map<string, Set<string>>()
  const byConcept = new Map<string, Set<string>>()
  const addTo = (map: Map<string, Set<string>>, key: string, id: string) => {
    const set = map.get(key)
    if (set) set.add(id)
    else map.set(key, new Set([id]))
  }
  for (const m of memories) {
    const words = new Set(tokens(`${m.text} ${m.tags.join(" ")}`))
    for (const w of words) {
      addTo(byToken, w, m.id)
      if (w.length >= 4) addTo(byHead, w.slice(0, 2), m.id)
      addTo(byPrefix, w.slice(0, 4), m.id)
      if (w.length >= 2) {
        const sk = skeleton(w)
        if (sk.length >= 4) addTo(bySkeleton, sk, m.id)
      }
    }
    for (const c of conceptsFromWords(words, lexicon))
      addTo(byConcept, c, m.id)
  }
  return { byToken, byHead, byPrefix, bySkeleton, byConcept }
}

/**
 * Scale index: candidate generation for retrieval. Returns every id that
 * could possibly score > 0 for the query under score()'s rules, using the
 * inverted indexes from buildSearchIndex (built here when not supplied —
 * the plugin server caches one index per store-file version and reuses it).
 * It is a superset filter only — callers still run the full score() on
 * candidates, so rankings are unchanged while large stores avoid scoring
 * everything.
 */
export function searchCandidateIds(
  memories: Memory[],
  query: string,
  lexicon: Lexicon = BASE_LEXICON,
  index?: SearchIndex,
  prepArg?: QueryPrep,
): Set<string> {
  const prep = prepArg ?? (query ? prepareQuery(query, lexicon) : undefined)
  const q = prep?.q ?? normalize(query)
  if (!q) return new Set()
  const { byToken, byHead, byPrefix, bySkeleton, byConcept } =
    index ?? buildSearchIndex(memories, lexicon)

  const ids = new Set<string>()
  const addFrom = (map: Map<string, Set<string>>, key: string) => {
    const set = map.get(key)
    if (set) for (const id of set) ids.add(id)
  }
  const addTerm = (term: string) => {
    for (const tok of tokens(term)) addFrom(byToken, tok)
  }
  for (const alias of prep?.qExpansions ?? expandLexicon(lexicon, q)) addTerm(alias)
  for (const qt of prep?.tokens ?? tokens(q)) {
    addFrom(byToken, qt)
    for (const alias of prep?.expansions.get(qt) ?? expandLexicon(lexicon, qt)) {
      addTerm(alias)
      if (alias.length >= 4) addFrom(byPrefix, alias.slice(0, 4))
    }
    if (qt.length >= 4) addFrom(byHead, qt.slice(0, 2))
    if (qt.length >= 2) {
      const st = prep?.skeletons.get(qt) ?? skeleton(qt)
      if (st.length >= 4) addFrom(bySkeleton, st)
    }
  }
  for (const c of prep?.qConcepts ?? conceptSet(query, lexicon)) addFrom(byConcept, c)
  return ids
}

export type LinkDerivation = {
  fromId: string
  distance: number
  factor: number
}

export type AnchorStatus = "ok" | "changed" | "missing"

/** Ranking demotion when an anchored file's content changed since save. */
export const ANCHOR_CHANGED_FACTOR = 0.5
/** Ranking demotion when an anchored file no longer exists. */
export const ANCHOR_MISSING_FACTOR = 0.35

/** Live anchor check: hash the file now and compare with the saved hash. */
export function anchorStatusOf(m: Memory): AnchorStatus | undefined {
  if (!m.anchor) return undefined
  try {
    const h = crypto
      .createHash("sha256")
      .update(fs.readFileSync(m.anchor.path))
      .digest("hex")
    return h === m.anchor.hash ? "ok" : "changed"
  } catch {
    return "missing"
  }
}

export function anchorFactor(status?: AnchorStatus): number {
  return status === "changed"
    ? ANCHOR_CHANGED_FACTOR
    : status === "missing"
      ? ANCHOR_MISSING_FACTOR
      : 1
}

function cachedAnchorStatus(
  m: Memory,
  cache: Map<string, AnchorStatus>,
): AnchorStatus | undefined {
  if (!m.anchor) return undefined
  const key = `${m.anchor.path}|${m.anchor.hash}`
  let s = cache.get(key)
  if (!s) {
    s = anchorStatusOf(m) as AnchorStatus
    cache.set(key, s)
  }
  return s
}

export type ScoredMemory = {
  memory: Memory
  score: number
  viaLink: LinkDerivation | null
  anchorStatus?: AnchorStatus
  salience?: number
}

/**
 * Full ranked search with scores and link provenance, unranked by limit.
 * searchMemories() is this list sliced; explainMemory()/explainSearch()
 * read the same entries so explanations never disagree with ranking.
 */
export function searchScored(
  store: Store,
  query: string,
  opts: {
    includeSuperseded?: boolean
    includeExpired?: boolean
    lexicon?: Lexicon
    index?: SearchIndex
  } = {},
): ScoredMemory[] {
  const lexicon = opts.lexicon ?? BASE_LEXICON
  const visible = (m: Memory) =>
    (opts.includeSuperseded === true || !isSuperseded(m)) &&
    (opts.includeExpired === true || !isExpired(m))
  const byId = new Map(store.memories.map((m) => [m.id, m]))
  const anchorCache = new Map<string, AnchorStatus>()
  const best = new Map<
    string,
    {
      m: Memory
      s: number
      via: LinkDerivation | null
      anchorStatus?: AnchorStatus
      salience?: number
    }
  >()
  const offer = (m: Memory, raw: number) => {
    const anchorStatus = cachedAnchorStatus(m, anchorCache)
    const salience = salienceFactor(m)
    const s = raw * anchorFactor(anchorStatus) * salience
    const existing = best.get(m.id)
    if (!existing || s > existing.s)
      best.set(m.id, { m, s, via: null, anchorStatus, salience })
  }
  const prep = prepareQuery(query, lexicon)
  const candidates =
    store.memories.length > 300
      ? searchCandidateIds(store.memories, query, lexicon, opts.index, prep)
      : null
  for (const m of store.memories) {
    if (candidates && !candidates.has(m.id)) continue
    const s = score(m, query, lexicon, prep)
    if (s > 0 && visible(m)) offer(m, s)
  }
  // Spreading activation along association links (up to two hops, decaying):
  // a hit also surfaces what it is linked to, even without a lexical match.
  let frontier = [...best.values()]
  for (let distance = 1; distance <= 2 && frontier.length > 0; distance++) {
    const factor = Math.pow(0.6, distance)
    const next: {
      m: Memory
      s: number
      via: LinkDerivation | null
      anchorStatus?: AnchorStatus
      salience?: number
    }[] = []
    for (const hit of frontier) {
      for (const linkId of hit.m.links ?? []) {
        const target = byId.get(linkId)
        if (!target || !visible(target)) continue
        const anchorStatus = cachedAnchorStatus(target, anchorCache)
        const salience = salienceFactor(target)
        const derived =
          hit.s * factor * anchorFactor(anchorStatus) * salience
        const before = best.get(target.id)?.s ?? -1
        if (derived > before) {
          const via: LinkDerivation = { fromId: hit.m.id, distance, factor }
          best.set(target.id, { m: target, s: derived, via, anchorStatus, salience })
          next.push({ m: target, s: derived, via, anchorStatus, salience })
        }
      }
    }
    frontier = next
  }
  return [...best.values()]
    .sort((a, b) => b.s - a.s || lastTouchedAt(b.m) - lastTouchedAt(a.m))
    .map((x) => ({
      memory: x.m,
      score: x.s,
      viaLink: x.via,
      anchorStatus: x.anchorStatus,
      salience: x.salience,
    }))
}

export function searchMemories(
  store: Store,
  query: string,
  limit = 10,
  opts: {
    includeSuperseded?: boolean
    includeExpired?: boolean
    lexicon?: Lexicon
    index?: SearchIndex
  } = {},
): Memory[] {
  return searchScored(store, query, opts)
    .slice(0, limit)
    .map((x) => x.memory)
}

export type MemoryExplanation = {
  memory: Memory
  query: string
  breakdown: ScoreBreakdown
  hidden: "superseded" | "expired" | null
  viaLink: LinkDerivation | null
  anchorStatus?: AnchorStatus
  epistemic: import("./human.ts").EpistemicType
  salience?: number
  searchScore: number
  rank: number | null
}

function hiddenReason(m: Memory): MemoryExplanation["hidden"] {
  if (isSuperseded(m)) return "superseded"
  if (isExpired(m)) return "expired"
  return null
}

type ExplainOpts = {
  includeSuperseded?: boolean
  includeExpired?: boolean
  lexicon?: Lexicon
  index?: SearchIndex
}

/**
 * Why one memory ranks (or does not rank) for a query: its lexical
 * breakdown plus the final search score/rank, which may instead come from
 * link activation or be suppressed because the memory is hidden. Read-only:
 * explaining never rehearses the memory the way memory_get does.
 */
export function explainMemory(
  store: Store,
  id: string,
  query: string,
  opts: ExplainOpts = {},
): MemoryExplanation | undefined {
  const memory = store.memories.find((m) => m.id === id)
  if (!memory) return undefined
  const lexicon = opts.lexicon ?? BASE_LEXICON
  const prep = prepareQuery(query, lexicon)
  const scored = searchScored(store, query, opts)
  const idx = scored.findIndex((x) => x.memory.id === id)
  const entry = idx >= 0 ? scored[idx] : undefined
  return {
    memory,
    query,
    breakdown: scoreBreakdown(memory, query, lexicon, prep),
    hidden: hiddenReason(memory),
    viaLink: entry?.viaLink ?? null,
    anchorStatus: entry?.anchorStatus ?? anchorStatusOf(memory),
    epistemic: epistemicOf(memory),
    salience: entry?.salience ?? salienceFactor(memory),
    searchScore: entry?.score ?? 0,
    rank: entry ? idx + 1 : null,
  }
}

/** Ranked explanations for the top hits of a query (search order preserved). */
export function explainSearch(
  store: Store,
  query: string,
  limit = 10,
  opts: ExplainOpts = {},
): MemoryExplanation[] {
  const lexicon = opts.lexicon ?? BASE_LEXICON
  const prep = prepareQuery(query, lexicon)
  return searchScored(store, query, opts)
    .slice(0, limit)
    .map((x, i) => ({
      memory: x.memory,
      query,
      breakdown: scoreBreakdown(x.memory, query, lexicon, prep),
      hidden: hiddenReason(x.memory),
      viaLink: x.viaLink,
      anchorStatus: x.anchorStatus,
      epistemic: epistemicOf(x.memory),
      salience: x.salience,
      searchScore: x.score,
      rank: i + 1,
    }))
}

// ---------- formatting ----------

export function noteTitle(m: Memory): string {
  return (m.source ?? "").replace(/^notes\//, "").replace(/\.md$/i, "")
}

export function isNote(m: Memory): boolean {
  return m.source?.startsWith("notes/") === true
}

export function isSuperseded(m: Memory): boolean {
  return typeof m.supersededBy === "string" && m.supersededBy.length > 0
}

/**
 * State memories describe temporary context. Once their TTL passes they stop
 * appearing in search and context injection, but stay readable through
 * memory_get until someone forgets them. Legacy state rows without expiresAt
 * fall back to the same default TTL from their last update.
 */
export function isExpired(m: Memory, now = Date.now()): boolean {
  if (isNote(m) || m.kind !== "state") return false
  // expiresAt === 0 marks a state memory the user chose to keep forever.
  if (m.expiresAt === 0) return false
  const expiresAt =
    typeof m.expiresAt === "number"
      ? m.expiresAt
      : m.updatedAt + STATE_TTL_DAYS * DAY_MS
  return now > expiresAt
}

/** Memories that should not influence new sessions or absorb new facts. */
export function isHidden(m: Memory): boolean {
  return isSuperseded(m) || isExpired(m)
}

/** Recency for ranking: an explicit read rehearses the memory, so the last
 * access counts alongside the last edit (without changing updatedAt). */
export function lastTouchedAt(m: Memory): number {
  return Math.max(m.updatedAt, m.lastAccessedAt ?? 0)
}

/** Semantic freshness helpers. Legacy records have no explicit markers,
 *  so they conservatively fall back to updatedAt; reading via memory_get
 *  never makes lastEditedAt/lastConfirmedAt newer. */
export function lastEditedAt(m: Memory): number {
  return m.lastEditedAt ?? m.updatedAt
}
export function lastConfirmedAt(m: Memory): number {
  return m.lastConfirmedAt ?? m.updatedAt
}
export type FreshnessStatus = "confirmed" | "edited" | "legacy"
export function freshnessStatus(m: Memory): FreshnessStatus {
  if (m.lastConfirmedAt !== undefined) return "confirmed"
  if (m.lastEditedAt !== undefined) return "edited"
  return "legacy"
}
export function freshnessAgeDays(m: Memory, now = Date.now()): number {
  return Math.max(0, (now - Math.max(lastEditedAt(m), lastConfirmedAt(m))) / DAY_MS)
}

function noteSnippet(m: Memory): string {
  const first =
    m.text
      .split("\n")
      .map((s) => s.trim())
      .find((s) => s && !s.startsWith("#") && !s.startsWith("---")) ?? ""
  return first.length > 120 ? first.slice(0, 120) + "…" : first
}

// Query-aware snippet: show the text around the first match (exact, concept
// alias, or a small typo) instead of always showing the opening line, so a
// search result explains why the note matched. Falls back to noteSnippet.
function noteMatchSnippet(
  m: Memory,
  query: string,
  lexicon: Lexicon = BASE_LEXICON,
): string {
  const queryTokens = tokens(query)
  if (queryTokens.length === 0) return noteSnippet(m)
  const aliases = new Set<string>()
  for (const qt of queryTokens) {
    aliases.add(qt)
    for (const a of expandLexicon(lexicon, qt)) aliases.add(a)
  }
  const re = /[\p{L}\p{N}]+/gu
  let match: RegExpExecArray | null
  while ((match = re.exec(m.text)) !== null) {
    const token = normalize(match[0]).split(" ")[0] ?? ""
    if (!token) continue
    const hit =
      aliases.has(token) ||
      queryTokens.some(
        (qt) =>
          qt.length >= 4 &&
          Math.abs(qt.length - token.length) <= 2 &&
          qt.slice(0, 2) === token.slice(0, 2) &&
          dice(qt, token) >= 0.75,
      )
    if (!hit) continue
    const start = Math.max(0, match.index - 60)
    const end = Math.min(m.text.length, match.index + 120)
    let slice = m.text.slice(start, end).replace(/\s+/g, " ").trim()
    if (start > 0) slice = "…" + slice
    if (end < m.text.length) slice += "…"
    return slice
  }
  return noteSnippet(m)
}

export function formatMemory(
  m: Memory,
  query?: string,
  lexicon: Lexicon = BASE_LEXICON,
): string {
  if (isNote(m)) {
    const snippet = query
      ? noteMatchSnippet(m, query, lexicon)
      : noteSnippet(m)
    return `- [${m.id}] 📄 ${noteTitle(m)}: ${snippet} (use memory_get)`
  }
  const pin = m.pinned ? "📌 " : ""
  const tags = m.tags.length ? ` (tags: ${m.tags.join(", ")})` : ""
  const meta: string[] = []
  if (m.scope === "project")
    meta.push(`project:${path.basename(m.project ?? "") || "?"}`)
  if (m.kind !== "fact") meta.push(m.kind)
  if (isSuperseded(m)) meta.push(`superseded by ${m.supersededBy}`)
  if (isExpired(m)) meta.push("expired state")
  if (m.links && m.links.length > 0) meta.push(`links:${m.links.join(",")}`)
  if ((m.accessCount ?? 0) > 0) meta.push(`accessed ${m.accessCount}`)
  if ((m.negativeFeedback ?? 0) > 0)
    meta.push(`dismissed x${m.negativeFeedback}`)
  const metaSuffix = meta.length ? ` {${meta.join(", ")}}` : ""
  return `- [${m.id}] ${pin}${m.text}${metaSuffix}${tags}`
}

export function formatList(
  list: Memory[],
  query?: string,
  lexicon: Lexicon = BASE_LEXICON,
): string {
  if (list.length === 0) return "No memories found."
  return list.map((m) => formatMemory(m, query, lexicon)).join("\n")
}

/** Friendly first-run text shown by `/memory` on a brand-new, empty store. */
export function firstRunHint(notesDir: string): string {
  return [
    "No memories yet — this is a fresh start.",
    "",
    "To save your first memory, just tell the assistant in chat, for example:",
    '  "Remember that I deploy with Docker and prefer short answers."',
    "It will be remembered across future chats.",
    "",
    `You can also add Markdown notes by hand in ${notesDir} (one .md file per note), then run /memory sync.`,
    "",
    "Useful next steps: /memory stats · /memory doctor · /memory cloud status (optional multi-device sync; off by default).",
    'Note: automatic extraction is on by default and may stage facts from your messages for review; set "autoExtract": false in the plugin options to save memories only when you ask.',
  ].join("\n")
}

const MATCH_KIND_LABEL: Record<ScoreMatchKind, string> = {
  fuzzy: "typo/inflection",
  lexicon: "lexicon synonym",
  stem: "stem",
  skeleton: "loanword skeleton",
}

const fmt2 = (n: number) => n.toFixed(2)

/** One-line reason a memory matched, from its recorded score components. */
export function whySummary(exp: MemoryExplanation): string {
  const b = exp.breakdown
  const parts: string[] = []
  if (exp.viaLink) {
    parts.push(
      `linked from ${exp.viaLink.fromId} (hop ${exp.viaLink.distance}, x${fmt2(exp.viaLink.factor)})` +
        (b.total > 0
          ? `; lexical score ${fmt2(b.total)} is lower`
          : "; no lexical match of its own"),
    )
    if (b.total === 0) return parts.join("; ")
  }
  if (b.phrase) {
    parts.push(
      b.phrase.kind === "exact"
        ? `exact phrase +${b.phrase.points} ("${b.phrase.term}")`
        : `phrase synonym +${b.phrase.points} ("${b.phrase.term}")`,
    )
  }
  if (b.exactTokens.length > 0)
    parts.push(`exact tokens: ${b.exactTokens.join(", ")}`)
  for (const t of b.tokenMatches) {
    parts.push(
      `"${t.token}"~"${t.matchedWord}" (${MATCH_KIND_LABEL[t.kind]} ${fmt2(t.similarity)}, +${fmt2(t.points)})`,
    )
  }
  if (b.tagMatches.length > 0)
    parts.push(`tags: ${b.tagMatches.join(", ")} (+${b.tagPoints})`)
  if (b.conceptBonus > 0)
    parts.push(
      `concepts shared: ${b.conceptOverlap.join(", ")} (jaccard ${fmt2(b.conceptJaccard)}, +${fmt2(b.conceptBonus)})`,
    )
  if (b.antonymMismatch)
    parts.push(`antonym penalty x${b.antonymFactor} (query and memory take opposite sides)`)
  if (b.noteFactor < 1) parts.push(`note factor x${b.noteFactor}`)
  const dismissals = exp.memory.negativeFeedback ?? 0
  if (b.feedbackFactor < 1 && dismissals > 0)
    parts.push(
      `negative feedback x${fmt2(b.feedbackFactor)} (${dismissals} dismissal${dismissals === 1 ? "" : "s"})`,
    )
  if (b.subtotal > 0 && !eligibleForInjection(b))
    parts.push("abstained at injection (weak relevance only)")
  if (exp.anchorStatus === "changed")
    parts.push("anchor changed since save (file content differs)")
  else if (exp.anchorStatus === "missing")
    parts.push("anchor file missing since save")
  if (exp.epistemic && exp.epistemic !== "asserted")
    parts.push(
      `epistemic: ${exp.epistemic}${
        exp.epistemic === "hypothesis"
          ? " (tentative — never injected as fact)"
          : ""
      }`,
    )
  if (exp.salience !== undefined && exp.salience < 1)
    parts.push(`salience x${fmt2(exp.salience)}`)
  const prov = exp.memory.prov
  if (prov?.origin === "extracted") {
    const quote = prov.evidence?.quote?.replace(/\s+/g, " ").trim()
    parts.push(
      `origin: extracted${prov.promoted ? `, promoted via ${prov.promoted}` : ""}${
        quote ? ` (evidence: "${quote.slice(0, 80)}")` : ""
      }`,
    )
  }
  if (b.recencyBoost > 0) parts.push(`recency +${fmt2(b.recencyBoost)}`)
  if (b.familiarityBoost > 0)
    parts.push(`familiarity +${fmt2(b.familiarityBoost)}`)
  if (b.pinnedBoost > 0) parts.push(`pinned +${fmt2(b.pinnedBoost)}`)
  return parts.length > 0 ? parts.join("; ") : "no lexical match"
}

/** Detailed explanation block for one memory against one query. */
export function formatMemoryExplanation(exp: MemoryExplanation): string {
  const b = exp.breakdown
  const lines = [
    formatMemory(exp.memory, exp.query),
    `score: ${fmt2(exp.searchScore)}` +
      (exp.rank !== null ? `, rank ${exp.rank}` : ", not in search results for this query"),
  ]
  if (exp.hidden) {
    lines.push(
      `hidden from search (${exp.hidden})` +
        (b.total > 0
          ? `; lexical score ${fmt2(b.total)} would apply if included`
          : ""),
    )
  }
  lines.push(`why: ${whySummary(exp)}`)
  if (!exp.viaLink && b.subtotal === 0)
    lines.push("no lexical match, and no linked hit reached it either.")
  return lines.join("\n")
}

/** Search results with a one-line why under each memory. */
export function formatExplanationList(exps: MemoryExplanation[]): string {
  if (exps.length === 0) return "No memories found."
  return exps
    .map(
      (e) =>
        `${formatMemory(e.memory, e.query)}\n  score: ${fmt2(e.searchScore)}, rank ${e.rank}\n  why: ${whySummary(e)}`,
    )
    .join("\n")
}

export function sortedMemories(memories: Memory[]): Memory[] {
  return [...memories].sort(
    (a, b) =>
      Number(isHidden(a)) - Number(isHidden(b)) ||
      Number(b.pinned) - Number(a.pinned) ||
      lastTouchedAt(b) - lastTouchedAt(a),
  )
}

export function statsText(store: Store, layout?: Layout): string {
  const { memories } = store
  const candCount = layout ? readCandidates(layout).items.length : 0
  if (memories.length === 0)
    return candCount > 0
      ? `Memory is empty.\ncandidates: ${candCount} awaiting review`
      : "Memory is empty."
  const notes = memories.filter(isNote)
  const plain = memories.filter((m) => !isNote(m))
  const pinned = plain.filter((m) => m.pinned).length
  const globalCount = plain.filter((m) => m.scope !== "project").length
  const projectCount = plain.length - globalCount
  const lessons = plain.filter((m) => m.kind === "lesson").length
  const superseded = plain.filter(isSuperseded).length
  const expired = plain.filter((m) => isExpired(m)).length
  const dismissed = plain.filter((m) => (m.negativeFeedback ?? 0) > 0).length
  const accessed = plain.filter((m) => (m.accessCount ?? 0) > 0).length
  const chars = plain.reduce((n, m) => n + m.text.length, 0)
  const tagCount = new Map<string, number>()
  for (const m of plain)
    for (const t of m.tags) tagCount.set(t, (tagCount.get(t) ?? 0) + 1)
  const topTags = [...tagCount.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([t, n]) => `${t}(${n})`)
    .join(", ")
  const newest = Math.max(...memories.map((m) => m.updatedAt))
  return [
    `memories: ${plain.length} (global: ${globalCount}, project: ${projectCount})`,
    `notes: ${notes.length}`,
    `lessons: ${lessons}`,
    superseded > 0 ? `superseded: ${superseded}` : "",
    expired > 0 ? `expired state: ${expired}` : "",
    dismissed > 0 ? `dismissed: ${dismissed} (negative feedback)` : "",
    candCount > 0 ? `candidates: ${candCount} awaiting review` : "",
    accessed > 0 ? `accessed: ${accessed}` : "",
    `pinned: ${pinned}`,
    `total chars: ${chars}`,
    `last update: ${new Date(newest).toISOString()}`,
    topTags ? `top tags: ${topTags}` : "",
  ]
    .filter(Boolean)
    .join("\n")
}

// ---------- mutation ----------

// Keep merged memories readable and injectable. Beyond this, the two texts stay
// as separate memories instead of silently dropping one of them.
const MAX_MERGED_CHARS = 2000

// Function words that should not make two otherwise identical texts look
// different when deciding whether a sentence adds new information.
const MERGE_STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "of", "to", "in", "on", "at", "for",
  "with", "is", "are", "was", "were", "be", "been", "it", "this", "that",
  "these", "those", "as", "by", "from",
  "و", "به", "در", "از", "که", "این", "آن", "را", "با", "برای", "است",
  "هست", "یک", "ال", "في", "من", "على", "إلى", "هو", "هي",
  "и", "в", "во", "на", "с", "со", "по", "к", "из", "это", "этот",
  "эта", "de", "la", "el", "los", "las", "y", "en", "un", "una", "für",
  "der", "die", "das", "und", "ist", "ein", "une", "et", "le", "les",
  "des", "du",
])

function contentWords(s: string): string[] {
  return tokens(s).filter((word) => !MERGE_STOPWORDS.has(word))
}

// Language-neutral fingerprint of a text: every content word is replaced by
// a canonical representative of its concept group, so the same fact written
// in Persian and in English yields nearly the same set. Used only to warn
// about possible cross-language duplicates at save time — never to merge.
const conceptCanonicalCache = new WeakMap<Lexicon, Map<string, string>>()

function canonicalConcept(token: string, lexicon: Lexicon): string {
  let byLexicon = conceptCanonicalCache.get(lexicon)
  if (!byLexicon) {
    byLexicon = new Map()
    conceptCanonicalCache.set(lexicon, byLexicon)
  }
  const cached = byLexicon.get(token)
  if (cached !== undefined) return cached
  const group = expandLexicon(lexicon, token)
  let result: string
  if (group.length > 1) {
    result = [...group].sort()[0]
  } else {
    // Inflected Persian plurals (پاسخ‌های -> پاسخ) miss the direct lookup;
    // strip the suffix and canonicalize through the base form's group.
    const stripped = token.endsWith("های")
      ? token.slice(0, -3)
      : token.endsWith("ها")
        ? token.slice(0, -2)
        : token
    if (stripped !== token) {
      const baseGroup = expandLexicon(lexicon, stripped)
      result = baseGroup.length > 1 ? [...baseGroup].sort()[0] : stripped
    } else {
      result = token
    }
  }
  byLexicon.set(token, result)
  return result
}

function conceptsFromWords(words: Iterable<string>, lexicon: Lexicon): Set<string> {
  const out = new Set<string>()
  for (const token of words) {
    if (MERGE_STOPWORDS.has(token)) continue
    out.add(canonicalConcept(token, lexicon))
  }
  return out
}

// Bounded memoization keyed by lexicon identity: the same store texts are
// concept-scanned on every save/search in a long-lived plugin server.
// Callers only read the returned set; a fresh Set is handed out each time so
// no caller can poison the cache.
const conceptSetCache = new WeakMap<Lexicon, Map<string, string[]>>()
function conceptSet(text: string, lexicon: Lexicon): Set<string> {
  let byText = conceptSetCache.get(lexicon)
  if (!byText) {
    byText = new Map()
    conceptSetCache.set(lexicon, byText)
  }
  const hit = byText.get(text)
  if (hit) return new Set(hit)
  const out = Array.from(conceptsFromWords(tokens(text), lexicon))
  if (byText.size > 5000) byText.clear()
  byText.set(text, out)
  return new Set(out)
}

// Suggest retrieval tags from known concepts when the caller supplies none.
// Only lexicon-backed concepts are used, in first-mention order, capped, so
// tags stay meaningful instead of mirroring every content word.
export function inferTags(
  text: string,
  lexicon: Lexicon = BASE_LEXICON,
  limit = 4,
): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const token of tokens(text)) {
    if (MERGE_STOPWORDS.has(token)) continue
    const group = expandLexicon(lexicon, token)
    if (group.length <= 1) continue
    const rep = group.find((t) => /^[\x00-\x7F]+$/.test(t)) ?? group[0]
    if (seen.has(rep)) continue
    seen.add(rep)
    out.push(rep)
    if (out.length >= limit) break
  }
  return out
}

// Infer a memory kind from strong wording cues when the caller omits kind.
// Explicit kinds always win (callers only invoke this for omitted kinds).
// Temporary wording wins first, so "currently migrating" becomes state
// (with its TTL) instead of a permanent fact.
export function inferKind(text: string): MemoryKind | undefined {
  const norm = normalize(text)
  const words = new Set(tokens(text))
  if (
    ["currently", "today", "presently", "امروز", "فعلا", "فعلی", "الان", "اکنون"].some(
      (w) => words.has(w),
    ) ||
    norm.includes("at the moment") ||
    norm.includes("right now") ||
    norm.includes("در حال حاضر")
  )
    return "state"
  if (/\b(decided|decide|decision|chose|chosen)\b/.test(norm) || words.has("تصمیم"))
    return "decision"
  if (
    /\b(lesson|learned|pitfall)\b/.test(norm) ||
    words.has("درس") ||
    norm.includes("یاد گرفتیم")
  )
    return "lesson"
  if (
    /\b(prefer|prefers|preferred|like|likes|hate|hates)\b/.test(norm) ||
    words.has("ترجیح")
  )
    return "preference"
  return undefined
}

function sentenceParts(text: string): string[] {
  return text
    .split(/(?<=[.!?؟۔。！？])\s+|\n+/u)
    .map((part) => part.trim())
    .filter(Boolean)
}

function containsPhrase(hay: string, needle: string): boolean {
  const h = normalize(hay)
  const n = normalize(needle)
  if (!n) return true
  if (h === n) return true
  return ` ${h} `.includes(` ${n} `)
}

// True when every word in `needle` already appears in `hay`, so `needle` adds
// no new information even if the wording or order changed.
function coversWords(hay: string, needle: string): boolean {
  const known = new Set(contentWords(hay))
  const wanted = contentWords(needle)
  if (wanted.length === 0) return true
  return wanted.every((word) => known.has(word))
}

function endSentence(text: string): string {
  const trimmed = text.trim()
  return /[.!?؟۔。！？]$/u.test(trimmed) ? trimmed : `${trimmed}.`
}

// Negation changes the meaning even when only one word differs. Such versions
// are never collapsed into one sentence.
const NEGATIONS = new Set([
  "not", "no", "never", "none", "cannot", "can't", "don't", "doesn't",
  "isn't", "aren't", "wasn't", "weren't", "without", "بدون", "نه", "نیست",
  "نمی", "هرگز", "لا", "ليس", "لم", "لن", "غير", "не", "нет", "без",
  "nicht", "kein", "keine", "pas", "aucun", "jamais", "sin", "nunca",
  "nada",
])

function isNegation(word: string): boolean {
  return NEGATIONS.has(word) || word.startsWith("نمی")
}

function negationConflict(a: string, b: string): boolean {
  const A = new Set(tokens(a))
  const B = new Set(tokens(b))
  for (const word of A) if (!B.has(word) && isNegation(word)) return true
  for (const word of B) if (!A.has(word) && isNegation(word)) return true
  return false
}

// One synonym or spelling change in otherwise identical text: treat the newer
// version as the same fact with updated wording. The ratio guard stops short
// statements like "uses Hiddify" / "uses Windscribe" from collapsing.
function smallEdit(a: string, b: string): boolean {
  const A = new Set(contentWords(a))
  const B = new Set(contentWords(b))
  let diff = 0
  let shared = 0
  for (const word of A) {
    if (B.has(word)) shared++
    else diff++
  }
  for (const word of B) if (!A.has(word)) diff++
  const union = A.size + B.size - shared
  return diff <= 2 && union > 0 && diff / union <= 0.2
}

/**
 * Combine two versions of the same fact without losing either one. `primary` is
 * the newer text, so it stays first. Sentences from `secondary` are appended
 * only when they add words that `primary` does not already have.
 *
 * Returns undefined when the result would be too large; callers then keep both
 * memories separate rather than discard information.
 */
export function mergeTexts(
  primary: string,
  secondary: string,
): string | undefined {
  const a = primary.trim()
  const b = secondary.trim()
  if (!a) return b
  if (!b) return a
  if (normalize(a) === normalize(b)) return a
  const conflict = negationConflict(a, b)
  if (!conflict) {
    if (containsPhrase(a, b) || coversWords(a, b)) return a
    if (containsPhrase(b, a) || coversWords(b, a)) return b
    // A tiny edit (a synonym or a spelling fix) should replace the old wording,
    // not duplicate the whole paragraph.
    if (smallEdit(a, b) || similarity(a, b) >= 0.95) return a
  }

  const parts = sentenceParts(a)
  const added: string[] = []
  for (const part of sentenceParts(b)) {
    const covered = [...parts, ...added].some(
      (known) =>
        !negationConflict(known, part) &&
        (containsPhrase(known, part) || coversWords(known, part)),
    )
    if (!covered) added.push(part)
  }
  if (added.length === 0) return a

  const merged = [...parts, ...added].map(endSentence).join(" ")
  return merged.length > MAX_MERGED_CHARS ? undefined : merged
}

/**
 * Merge metadata and text. Returns false when the texts are too different/large
 * to combine safely; the caller must then keep the incoming memory separate.
 * Notes are file-backed, so their newest text is authoritative and is not
 * combined with an older copy.
 */
function mergeProvenance(
  a: MemoryProvenance | undefined,
  b: MemoryProvenance | undefined,
): MemoryProvenance | undefined {
  if (!a && !b) return undefined
  const originRank = (o?: MemoryOrigin) =>
    o === "user" ? 3 : o === "imported" ? 2 : o === "extracted" ? 1 : 0
  const winner = originRank(b?.origin) > originRank(a?.origin) ? b : a
  const loser = winner === a ? b : a
  const promotedRank = (p?: MemoryProvenance["promoted"]) =>
    p === "user" ? 3 : p === "corroboration" ? 2 : p === "auto" ? 1 : 0
  const promoted =
    promotedRank(b?.promoted) > promotedRank(a?.promoted)
      ? b?.promoted
      : a?.promoted
  const corroboratedBy = Array.from(
    new Set([
      ...(a?.corroboratedBy ?? []),
      ...(b?.corroboratedBy ?? []),
    ]),
  ).slice(0, 5)
  return {
    origin: winner?.origin ?? loser?.origin ?? "user",
    sessionId: winner?.sessionId ?? loser?.sessionId,
    batchId: winner?.batchId ?? loser?.batchId,
    evidence: winner?.evidence ?? loser?.evidence,
    corroboratedBy: corroboratedBy.length > 0 ? corroboratedBy : undefined,
    promoted,
  }
}

export function mergeInto(
  base: Memory,
  incoming: Memory,
  combineText = true,
): boolean {
  const primary = incoming.updatedAt >= base.updatedAt ? incoming : base
  const secondary = primary === incoming ? base : incoming
  if (!combineText) {
    base.text = primary.text
  } else {
    const text = mergeTexts(primary.text, secondary.text)
    if (text === undefined) return false
    base.text = text
  }
  base.tags = Array.from(new Set([...base.tags, ...incoming.tags]))
  const links = Array.from(
    new Set([...(base.links ?? []), ...(incoming.links ?? [])]),
  ).filter((id) => id !== base.id)
  if (links.length > 0) base.links = links
  else delete base.links
  const accessCount = (base.accessCount ?? 0) + (incoming.accessCount ?? 0)
  if (accessCount > 0) base.accessCount = accessCount
  // Dismissals carry over a merge sum-wise: the merged content is what was
  // marked not useful, whichever wording survived.
  const negativeFeedback =
    (base.negativeFeedback ?? 0) + (incoming.negativeFeedback ?? 0)
  if (negativeFeedback > 0)
    base.negativeFeedback = Math.min(negativeFeedback, 99)
  const prov = mergeProvenance(base.prov, incoming.prov)
  if (prov) base.prov = prov
  else delete base.prov
  const anchor = primary.anchor ?? secondary.anchor
  if (anchor) base.anchor = anchor
  else delete base.anchor
  const accessedAt = Math.max(
    base.lastAccessedAt ?? 0,
    incoming.lastAccessedAt ?? 0,
  )
  if (accessedAt > 0) base.lastAccessedAt = accessedAt
  base.pinned = base.pinned || incoming.pinned
  base.updatedAt = Math.max(base.updatedAt, incoming.updatedAt)
  const editedAt = Math.max(
    lastEditedAt(base),
    lastEditedAt(incoming),
  )
  base.lastEditedAt = editedAt
  const confirmedAt = Math.max(
    base.lastConfirmedAt ?? 0,
    incoming.lastConfirmedAt ?? 0,
  )
  if (confirmedAt > 0) base.lastConfirmedAt = confirmedAt
  return true
}

export function supersedeMemories(
  store: Store,
  ids: string[],
  byId: string,
): number {
  const wanted = new Set(ids.filter((id) => id && id !== byId))
  let changed = 0
  for (const m of store.memories) {
    if (isNote(m) || !wanted.has(m.id) || isSuperseded(m)) continue
    m.supersededBy = byId
    changed++
  }
  return changed
}

export function saveMemory(
  layout: Layout,
  store: Store,
  text: string,
  tags: string[],
  pinned: boolean,
  meta: SaveMeta = {},
): {
  id: string
  merged: boolean
  conflicts: string[]
  duplicates: string[]
  temporal: boolean
} {
  const now = Date.now()
  const scope: MemoryScope = meta.scope === "project" ? "project" : "global"
  const project = scope === "project" ? meta.project : undefined
  const kind = meta.kind ?? "fact"
  const ttlDays =
    meta.ttlDays === undefined ? STATE_TTL_DAYS : Math.max(0, meta.ttlDays)
  // Only temporary state memories carry an expiry. Everything else is durable
  // until it is superseded or forgotten; 0 explicitly keeps state forever.
  const expiresAt =
    kind === "state" && ttlDays > 0
      ? now + ttlDays * DAY_MS
      : kind === "state"
        ? 0
        : undefined
  const candidateId = "mem_" + crypto.randomUUID().slice(0, 8)
  const links = meta.links
    ? Array.from(
        new Set(
          meta.links
            .map((x) => String(x).trim())
            .filter((x) => x.length > 0 && x !== candidateId),
        ),
      )
    : []
  const candidate: Memory = {
    id: candidateId,
    text,
    tags,
    pinned,
    scope,
    project,
    kind,
    links: links.length > 0 ? links : undefined,
    expiresAt,
    prov: { origin: meta.origin ?? "user" },
    anchor: meta.anchor,
    epistemic: meta.epistemic,
    createdAt: now,
    updatedAt: now,
    lastEditedAt: now,
    lastConfirmedAt:
      meta.confirmFresh || (meta.supersedes && meta.supersedes.length > 0)
        ? now
        : undefined,
  }

  const samePlace = (m: Memory) =>
    m.scope === scope && (scope !== "project" || samePath(m.project, project))

  const supersedes = meta.supersedes ?? []
  const supersedeIds = new Set(supersedes.filter(Boolean))

  let best: { m: Memory; sim: number } | undefined
  const conflicts: string[] = []
  const duplicates: string[] = []
  const lexicon = meta.lexicon ?? BASE_LEXICON
  const candidateConcepts = conceptSet(text, lexicon)
  const candidateTokens = new Set(tokens(text))
  for (const m of store.memories) {
    if (isNote(m)) continue // never merge plain memories into a note
    if (isHidden(m)) continue // never revive an outdated or expired memory
    // A memory the caller explicitly replaces must not absorb the new text.
    if (supersedeIds.has(m.id)) continue
    if (!samePlace(m)) continue // global and project memories stay separate
    // Performance gate: similarity >= 0.75 requires token Jaccard >= 0.5
    // (Dice <= 1), i.e. 3*|intersection| >= |A|+|B|. Below that the exact
    // value cannot affect any decision here (best only matters >= 0.9,
    // conflicts >= 0.75, duplicates only need sim < 0.9), so skip the
    // Dice computation and treat sim as 0 for gating purposes.
    const mTokens = new Set(tokens(m.text))
    let inter = 0
    for (const t of mTokens) if (candidateTokens.has(t)) inter++
    const sim =
      3 * inter >= mTokens.size + candidateTokens.size
        ? similarity(m.text, text)
        : 0
    if (!best || sim > best.sim) best = { m, sim }
    // Smart save-time check: a near-identical active memory that differs by
    // negation or by a replaced value is a likely conflict, not a duplicate.
    const isConflict =
      sim >= 0.75 &&
      (negationConflict(m.text, text) || replacesNumber(m.text, text))
    if (isConflict) conflicts.push(m.id)
    // Cross-language duplicate check on concept sets: the same fact saved
    // again in another language scores low character similarity, so the
    // merge path misses it. Warn (never auto-merge across languages).
    if (!isConflict && sim < MERGE_THRESHOLD && candidateConcepts.size >= 3) {
      const existing = conceptSet(m.text, lexicon)
      if (existing.size >= 3) {
        let inter = 0
        for (const c of candidateConcepts) if (existing.has(c)) inter++
        const union = candidateConcepts.size + existing.size - inter
        if (union > 0 && inter / union >= 0.8) duplicates.push(m.id)
      }
    }
  }
  // Time-sensitive wording saved as a durable kind is a common mistake;
  // flag it so the caller can use kind=state (with its TTL) instead.
  const normText = normalize(text)
  const textWords = new Set(tokens(text))
  const temporal =
    kind !== "state" &&
    (["currently", "today", "presently", "امروز", "فعلا", "فعلی", "الان", "اکنون"].some(
      (w) => textWords.has(w),
    ) ||
      normText.includes("at the moment") ||
      normText.includes("right now") ||
      normText.includes("در حال حاضر"))

  if (best && best.sim >= MERGE_THRESHOLD && mergeInto(best.m, candidate)) {
    best.m.lastEditedAt = Math.max(lastEditedAt(best.m), now)
    if (meta.confirmFresh || (meta.supersedes && meta.supersedes.length > 0))
      best.m.lastConfirmedAt = now
    if (kind !== "fact") best.m.kind = kind
    // A merged state memory keeps a TTL; a merged durable memory never expires.
    if (best.m.kind === "state") {
      if (typeof best.m.expiresAt !== "number")
        best.m.expiresAt = expiresAt ?? now + STATE_TTL_DAYS * DAY_MS
    } else {
      delete best.m.expiresAt
    }
    supersedeMemories(store, supersedes, best.m.id)
    writeStore(layout, store)
    promoteCandidatesMatching(layout, store, best.m)
    return {
      id: best.m.id,
      merged: true,
      conflicts: conflicts.filter((id) => id !== best.m.id),
      duplicates: duplicates.filter((id) => id !== best.m.id),
      temporal,
    }
  }

  store.memories.push(candidate)
  supersedeMemories(store, supersedes, candidate.id)
  if (
    store.memories.length > COMPACT_AFTER &&
    store.memories.length % COMPACT_INTERVAL === 0
  )
    compactStore(layout, store)
  else writeStore(layout, store)
  promoteCandidatesMatching(layout, store, candidate)
  return { id: candidate.id, merged: false, conflicts, duplicates, temporal }
}

/**
 * Save a handoff: a concise state summary the current chat/model leaves for
 * the next chat or model. It is a normal state memory tagged `handoff`, so
 * it appears in search/injection like any state and expires with the state
 * TTL. Any previous handoff for the same place is superseded, keeping a
 * single "latest handoff" per project/global scope.
 */
/**
 * Render structured working state to the compact text form stored as a
 * memory. Section order is priority order for truncation: goal/status/next
 * survive even when the total cap (3000 chars) cuts the tail.
 */
export function renderWorkingState(
  input: WorkingStateInput,
): string | undefined {
  const scalar = (v?: string) =>
    typeof v === "string" && v.trim()
      ? v.replace(/\s+/g, " ").trim().slice(0, 300)
      : undefined
  const list = (xs?: string[]) =>
    (Array.isArray(xs) ? xs : [])
      .map((x) => String(x).replace(/\s+/g, " ").trim())
      .filter((x) => x.length > 0)
      .slice(0, 6)
      .map((s) => (s.length > 120 ? s.slice(0, 120) : s))
  const sections: [string, string[]][] = []
  const goal = scalar(input.goal)
  if (goal) sections.push(["Goal", [goal]])
  const status = scalar(input.status)
  if (status) sections.push(["Status", [status]])
  const interaction = scalar(input.interaction)
  if (interaction) sections.push(["Interaction", [interaction]])
  const pushList = (label: string, xs?: string[]) => {
    const items = list(xs)
    if (items.length > 0) sections.push([label, items])
  }
  pushList("Next", input.next)
  pushList("Pending", input.pending)
  pushList("Blockers", input.blockers)
  pushList("Decided", input.decisions)
  pushList("Done", input.done)
  pushList("Rejected", input.rejected)
  pushList("Open questions", input.openQuestions)
  if (sections.length === 0) return undefined
  const lines = [
    "Working state — decided items are established; open questions are unresolved.",
  ]
  for (const [label, items] of sections) {
    if (
      items.length === 1 &&
      (label === "Goal" || label === "Status" || label === "Interaction")
    ) {
      lines.push(`${label}: ${items[0]}`)
    } else {
      lines.push(`${label}:`)
      for (const it of items) lines.push(`- ${it}`)
    }
  }
  const joined = lines.join("\n")
  return joined.length > 3000 ? joined.slice(0, 3000) : joined
}

type WorkingStateSections = {
  goal?: string
  status?: string
  interaction?: string
  next: string[]
  pending: string[]
  blockers: string[]
  decided: string[]
  done: string[]
  rejected: string[]
  openQuestions: string[]
}

function parseWorkingStateText(text: string): WorkingStateSections {
  const out: WorkingStateSections = {
    next: [],
    pending: [],
    blockers: [],
    decided: [],
    done: [],
    rejected: [],
    openQuestions: [],
  }
  const listKeys: Record<string, keyof typeof out> = {
    Next: "next",
    Pending: "pending",
    Blockers: "blockers",
    Decided: "decided",
    Done: "done",
    Rejected: "rejected",
    "Open questions": "openQuestions",
  }
  let current: string | null = null
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim()
    if (!line || line.startsWith("Working state —")) continue
    const scalar = line.match(/^(Goal|Status|Interaction):\s*(.*)$/)
    if (scalar) {
      current = scalar[1].toLowerCase()
      ;(out as any)[current] = scalar[2].trim()
      continue
    }
    const header = line.match(
      /^(Next|Pending|Blockers|Decided|Done|Rejected|Open questions):$/,
    )
    if (header) {
      current = listKeys[header[1]]
      continue
    }
    if (line.startsWith("- ") && current && Array.isArray((out as any)[current])) {
      ;(out as any)[current].push(line.slice(2).trim())
    }
  }
  return out
}

/**
 * Compact narrative continuity brief synthesized deterministically from a
 * working-state memory's structured sections (no model call): goal, now,
 * next, blockers, settled decisions and still-open questions in priority
 * order, capped at 700 chars. Records become context instead of a list.
 */
export function synthesizeContinuityBrief(
  m: Memory,
): string | undefined {
  if (!m.tags.includes("working-state")) return undefined
  const s = parseWorkingStateText(m.text)
  const lines = ["Continuity brief:"]
  if (s.goal) lines.push(`Goal: ${s.goal}`)
  if (s.status) lines.push(`Now: ${s.status}`)
  if (s.interaction) lines.push(`Interaction: ${s.interaction}`)
  const joinItems = (xs: string[], max = 3) => xs.slice(0, max).join("; ")
  if (s.next.length) lines.push(`Next: ${joinItems(s.next)}`)
  if (s.blockers.length) lines.push(`Blocked: ${joinItems(s.blockers, 2)}`)
  if (s.decided.length) lines.push(`Settled: ${joinItems(s.decided, 3)}`)
  if (s.openQuestions.length)
    lines.push(`Still open: ${joinItems(s.openQuestions, 3)}`)
  if (lines.length === 1) return undefined
  // Section-aware truncation: drop lowest-priority trailing sections
  // first (never cut a sentence mid-line unless one line alone is huge).
  while (lines.length > 3 && lines.join("\n").length > 700) lines.pop()
  let joined = lines.join("\n") + "\n"
  if (joined.length > 700) {
    const cut = joined.slice(0, 700)
    const sp = cut.lastIndexOf(" ")
    joined = sp > 0 ? cut.slice(0, sp) : cut
  }
  return joined
}

export function saveHandoff(
  layout: Layout,
  store: Store,
  text: string,
  meta: SaveMeta & { tags?: string[] } = {},
): { id: string; merged: boolean; superseded: number } {
  const wsText = meta.workingState
    ? renderWorkingState(meta.workingState)
    : undefined
  const finalText = wsText ?? text
  if (!finalText.trim()) return { id: "", merged: false, superseded: 0 }
  const scope: MemoryScope = meta.scope === "project" ? "project" : "global"
  const project = scope === "project" ? meta.project : undefined
  const samePlace = (m: Memory) =>
    m.scope === scope && (scope !== "project" || samePath(m.project, project))
  const previous = store.memories
    .filter(
      (m) =>
        !isNote(m) &&
        !isHidden(m) &&
        m.kind === "state" &&
        m.tags.includes("handoff") &&
        samePlace(m),
    )
    .map((m) => m.id)
  const res = saveMemory(
    layout,
    store,
    finalText,
    Array.from(
      new Set([
        ...(meta.tags && meta.tags.length > 0
          ? meta.tags
          : inferTags(finalText, meta.lexicon ?? BASE_LEXICON)),
        "handoff",
        ...(wsText ? ["working-state"] : []),
      ]),
    ),
    false,
    {
      scope,
      project,
      kind: "state",
      supersedes: previous,
      ttlDays: meta.ttlDays,
      links: meta.links,
      lexicon: meta.lexicon,
    },
  )
  return { id: res.id, merged: res.merged, superseded: previous.length }
}

/**
 * Rehearsal: record an explicit read. Like human recall strengthening a
 * trace, this bumps the access count and last-accessed time used for
 * recency, without touching updatedAt (the fact itself did not change).
 * Search and context injection never call this — only memory_get does.
 */
export function touchMemory(
  layout: Layout,
  store: Store,
  id: string,
): Memory | undefined {
  const m = store.memories.find((x) => x.id === id)
  if (!m) return undefined
  m.accessCount = (m.accessCount ?? 0) + 1
  m.lastAccessedAt = Date.now()
  writeStore(layout, store)
  return m
}

export type FeedbackResult = {
  id: string
  negativeFeedback: number
  changed: boolean
  note: boolean
}

/**
 * Local negative feedback: mark a memory "not useful" (useful=false) so it
 * ranks lower in future searches, or undo one such mark (useful=true).
 * The demotion is a floored multiplicative factor in score(), so exact
 * searches still find the memory. Notes are file-authoritative, so a
 * dismissal cannot be stored on them — reported via `note: true` instead
 * of silently vanishing on the next sync.
 */
export function feedbackMemory(
  layout: Layout,
  store: Store,
  id: string,
  useful: boolean,
): FeedbackResult | undefined {
  const m = store.memories.find((x) => x.id === id)
  if (!m) return undefined
  const before = Math.max(0, Math.trunc(m.negativeFeedback ?? 0))
  if (isNote(m))
    return { id: m.id, negativeFeedback: before, changed: false, note: true }
  const after = useful
    ? Math.max(0, before - 1)
    : Math.min(before + 1, 99)
  if (after === before)
    return { id: m.id, negativeFeedback: before, changed: false, note: false }
  if (after > 0) m.negativeFeedback = after
  else delete m.negativeFeedback
  writeStore(layout, store)
  return { id: m.id, negativeFeedback: after, changed: true, note: false }
}

// ---------- trust layer: candidate staging ----------
//
// Automatically extracted facts never enter the main store directly. They
// are staged in candidates.json, which search/injection never read, and
// cross into the main store only via corroboration in a second distinct
// session or explicit confirmation (memory_review / an explicit save of
// the same fact). Candidates expire after 14 days; rejected texts are
// tombstoned so the same fact cannot be re-staged with different wording.

export const CANDIDATE_TTL_MS = 14 * DAY_MS
const CANDIDATE_MAX_PER_BATCH = 3
const CANDIDATE_MATCH_THRESHOLD = 0.85
const REJECTED_CAP = 200

export type CandidatesData = {
  v: 1
  items: Memory[]
  rejected: { text: string; at: number }[]
}

const emptyCandidates = (): CandidatesData => ({
  v: 1,
  items: [],
  rejected: [],
})

/** Candidates from SQLite, or undefined when the DB holds no candidates
 *  table yet. Throws on a corrupt DB (callers report corrupt staging). */
function readCandidatesFromDb(layout: Layout): CandidatesData | undefined {
  const db = getDb(layout, true)
  try {
    db.exec("PRAGMA busy_timeout=5000")
    if (!sqliteTableExists(db, "candidates")) return undefined
    const items = db
      .all<{ data: string }>("SELECT data FROM candidates ORDER BY ord ASC, id ASC")
      .map((r) => {
        try {
          return coerceMemory(JSON.parse(r.data))
        } catch {
          return undefined
        }
      })
      .filter((m: Memory | undefined): m is Memory => Boolean(m))
    const rejected = sqliteTableExists(db, "rejected")
      ? db
          .all<{ text: string; at: number }>(
            "SELECT text, at FROM rejected ORDER BY ord ASC",
          )
          .filter(
            (r) =>
              typeof r.text === "string" &&
              typeof r.at === "number" &&
              Number.isFinite(r.at),
          )
          .map((r) => ({ text: r.text, at: r.at }))
          .slice(-REJECTED_CAP)
      : []
    return { v: 1, items, rejected }
  } finally {
    db.close()
  }
}

function syncCandidatesToDb(layout: Layout, data: CandidatesData): void {
  const db = openDbForWrite(layout)
  try {
    try {
      db.exec("ROLLBACK")
    } catch {}
    db.exec("BEGIN")
    try {
      db.exec("DELETE FROM candidates")
      data.items.forEach((m, ord) => {
        db.run("INSERT INTO candidates (id, ord, data) VALUES (?, ?, ?)", [
          m.id,
          ord,
          JSON.stringify(m),
        ])
      })
      db.exec("DELETE FROM rejected")
      data.rejected.slice(-REJECTED_CAP).forEach((r, ord) => {
        db.run("INSERT INTO rejected (ord, text, at) VALUES (?, ?, ?)", [
          ord,
          r.text,
          r.at,
        ])
      })
      db.exec("COMMIT")
    } catch (e) {
      try {
        db.exec("ROLLBACK")
      } catch {}
      throw e
    }
  } finally {
    db.close()
  }
}

export function readCandidatesDetailed(layout: Layout): {
  data: CandidatesData
  corrupt: boolean
} {
  // SQLite is primary once the DB file exists; the legacy candidates.json
  // is read only for pre-migration installs (no DB yet) — preserving the
  // corrupt-staging signal doctor relies on.
  if (probeSqlite()) {
    let dbExists = false
    try {
      dbExists = fs.existsSync(layout.dbFile)
    } catch {}
    if (dbExists) {
      try {
        const fromDb = readCandidatesFromDb(layout)
        if (fromDb) return { data: fromDb, corrupt: false }
      } catch {
        return { data: emptyCandidates(), corrupt: true }
      }
    }
  }
  let raw: string
  try {
    raw = fs.readFileSync(layout.candidatesFile, "utf8")
  } catch {
    return { data: emptyCandidates(), corrupt: false }
  }
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || !Array.isArray(parsed.items))
      return { data: emptyCandidates(), corrupt: true }
    const items = parsed.items
      .map(coerceMemory)
      .filter((m: Memory | undefined): m is Memory => Boolean(m))
    const rejected = (Array.isArray(parsed.rejected) ? parsed.rejected : [])
      .filter(
        (r: any) =>
          r &&
          typeof r.text === "string" &&
          typeof r.at === "number" &&
          Number.isFinite(r.at),
      )
      .slice(-REJECTED_CAP)
    return { data: { v: 1, items, rejected }, corrupt: false }
  } catch {
    return { data: emptyCandidates(), corrupt: true }
  }
}

export function readCandidates(layout: Layout): CandidatesData {
  return readCandidatesDetailed(layout).data
}

export function writeCandidates(layout: Layout, data: CandidatesData): void {
  if (probeSqlite()) {
    withStoreLock(layout, () => {
      fs.mkdirSync(layout.dataDir, { recursive: true })
      const clean: CandidatesData = {
        v: 1,
        items: data.items,
        rejected: data.rejected.slice(-REJECTED_CAP),
      }
      syncCandidatesToDb(layout, clean)
      markLegacyMigrated(layout.candidatesFile)
    })
    return
  }
  withStoreLock(layout, () => {
    fs.mkdirSync(layout.dataDir, { recursive: true })
    const clean: CandidatesData = {
      v: 1,
      items: data.items,
      rejected: data.rejected.slice(-REJECTED_CAP),
    }
    const tmp = `${layout.candidatesFile}.${process.pid}.${Date.now()}.tmp`
    const fd = fs.openSync(tmp, "w")
    try {
      fs.writeFileSync(fd, JSON.stringify(clean, null, 2), "utf8")
      fs.fsyncSync(fd)
    } finally {
      fs.closeSync(fd)
    }
    fs.renameSync(tmp, layout.candidatesFile)
  })
}

function dropExpiredCandidates(data: CandidatesData, now: number): number {
  const before = data.items.length
  data.items = data.items.filter((m) => now - m.createdAt < CANDIDATE_TTL_MS)
  return before - data.items.length
}

export function sweepCandidates(layout: Layout, now = Date.now()): number {
  const data = readCandidates(layout)
  const removed = dropExpiredCandidates(data, now)
  if (removed > 0) writeCandidates(layout, data)
  return removed
}

export function listCandidates(layout: Layout): Memory[] {
  sweepCandidates(layout)
  return [...readCandidates(layout).items].sort(
    (a, b) => a.createdAt - b.createdAt,
  )
}

/**
 * An explicit save of the same fact promotes pending candidates: their
 * unique sentences merge into the saved memory and they leave staging.
 * Called at the end of saveMemory (both the merge and the new-record path).
 */
function promoteCandidatesMatching(
  layout: Layout,
  store: Store,
  saved: Memory,
): number {
  const data = readCandidates(layout)
  if (data.items.length === 0) return 0
  const keep: Memory[] = []
  let promoted = 0
  for (const c of data.items) {
    const sameScope =
      c.scope === saved.scope &&
      (saved.scope !== "project" || samePath(c.project, saved.project))
    if (
      sameScope &&
      !isHidden(c) &&
      !negationConflict(c.text, saved.text) &&
      !replacesNumber(c.text, saved.text) &&
      similarity(c.text, saved.text) >= CANDIDATE_MATCH_THRESHOLD &&
      mergeInto(saved, c)
    ) {
      if (!saved.prov) saved.prov = { origin: "user" }
      saved.prov.promoted = "user"
      promoted++
    } else keep.push(c)
  }
  if (promoted > 0) {
    writeCandidates(layout, { ...data, items: keep })
    writeStore(layout, store)
  }
  return promoted
}

export type StageContext = {
  userText: string
  sessionId?: string
  batchId: string
  scope?: MemoryScope
  project?: string
  lexicon?: Lexicon
}

export type StageResult = {
  created: number
  promoted: number
  corroborated: number
  dropped: number
}

/**
 * Gate and stage automatically extracted facts. The gate is entirely code:
 * length/secret checks, tombstone match against rejected texts, an
 * already-active duplicate check, and a hard per-batch cap. A fact that
 * near-duplicates a candidate from a different session corroborates it;
 * two distinct sessions total promote it into the main store. Extraction
 * in the same session can never promote its own candidate.
 */
export function stageExtractedFacts(
  layout: Layout,
  store: Store,
  facts: ExtractedFact[],
  ctx: StageContext,
): StageResult {
  const now = Date.now()
  const data = readCandidates(layout)
  dropExpiredCandidates(data, now)
  const quote = ctx.userText.trim().slice(0, 240)
  const scope: MemoryScope = ctx.scope === "project" ? "project" : "global"
  const project = scope === "project" ? ctx.project : undefined
  const sessionKey = ctx.sessionId ?? ctx.batchId
  let created = 0
  let promoted = 0
  let corroborated = 0
  let dropped = 0
  let acted = 0
  let storeChanged = false
  const samePlace = (m: Memory) =>
    m.scope === scope && (scope !== "project" || samePath(m.project, project))
  const lexicon = ctx.lexicon ?? BASE_LEXICON
  // Same-fact matching for staging decisions: character similarity OR
  // cross-language concept-set overlap, but never across a polarity flip
  // (negation or replaced value) — a correction must not corroborate,
  // duplicate-drop, or tombstone-match its opposite.
  const conceptMatch = (a: string, b: string) => {
    const ca = conceptSet(a, lexicon)
    const cb = conceptSet(b, lexicon)
    if (ca.size < 3 || cb.size < 3) return false
    let inter = 0
    for (const c of ca) if (cb.has(c)) inter++
    const union = ca.size + cb.size - inter
    return union > 0 && inter / union >= 0.8
  }
  const sameFact = (a: string, b: string) =>
    !negationConflict(a, b) &&
    !replacesNumber(a, b) &&
    (similarity(a, b) >= CANDIDATE_MATCH_THRESHOLD || conceptMatch(a, b))

  for (const fact of facts) {
    const text = fact.text.trim()
    if (text.length < 5 || text.length > 400 || looksSecret(text)) {
      dropped++
      continue
    }
    if (acted >= CANDIDATE_MAX_PER_BATCH) {
      dropped++
      continue
    }
    if (data.rejected.some((r) => sameFact(r.text, text))) {
      dropped++
      continue
    }
    const alreadyActive = store.memories.some(
      (m) => !isNote(m) && !isHidden(m) && samePlace(m) && sameFact(m.text, text),
    )
    if (alreadyActive) {
      dropped++
      continue
    }
    const dupIdx = data.items.findIndex((c) => sameFact(c.text, text))
    if (dupIdx >= 0) {
      const cand = data.items[dupIdx]
      const prov: MemoryProvenance = {
        ...(cand.prov ?? { origin: "extracted" as const }),
      }
      const originSession = prov.sessionId
      const others = prov.corroboratedBy ?? []
      if (sessionKey && sessionKey !== originSession && !others.includes(sessionKey))
        prov.corroboratedBy = [...others, sessionKey].slice(0, 5)
      cand.prov = prov
      const distinct = new Set(
        [originSession, ...(prov.corroboratedBy ?? [])].filter(Boolean),
      ).size
      acted++
      // Hypotheses never self-promote by repetition: they need explicit
      // confirmation (memory_review) or an explicit save of the same fact.
      if (distinct >= 2 && epistemicOf(cand) !== "hypothesis") {
        cand.prov = { ...prov, promoted: "corroboration" }
        cand.updatedAt = now
        cand.lastEditedAt = now
        cand.lastConfirmedAt = now
        // Corroborated across different projects: the fact is about the
        // user, not either project — widen to global on promotion.
        if (
          cand.scope !== scope ||
          (scope === "project" && !samePath(cand.project, project))
        ) {
          cand.scope = "global"
          cand.project = undefined
        }
        store.memories.push(cand)
        data.items.splice(dupIdx, 1)
        promoted++
        storeChanged = true
      } else corroborated++
      continue
    }
    data.items.push({
      id: "mem_" + crypto.randomUUID().slice(0, 8),
      text,
      tags: fact.tags,
      pinned: false,
      scope,
      project,
      kind: "fact",
      prov: {
        origin: "extracted",
        sessionId: ctx.sessionId,
        batchId: ctx.batchId,
        evidence: quote ? { quote } : undefined,
      },
      epistemic: fact.epistemic ?? "asserted",
      createdAt: now,
      updatedAt: now,
      lastEditedAt: now,
    })
    created++
    acted++
  }
  writeCandidates(layout, data)
  if (storeChanged) writeStore(layout, store)
  return { created, promoted, corroborated, dropped }
}

/** Promote a staged candidate into the active store (explicit confirm). */
export function confirmCandidate(
  layout: Layout,
  store: Store,
  id: string,
): Memory | undefined {
  sweepCandidates(layout)
  const data = readCandidates(layout)
  const idx = data.items.findIndex((m) => m.id === id)
  if (idx < 0) return undefined
  const cand = data.items[idx]
  cand.prov = {
    ...(cand.prov ?? { origin: "extracted" as const }),
    promoted: "user",
  }
  const now = Date.now()
  cand.updatedAt = now
  cand.lastEditedAt = cand.lastEditedAt ?? now
  cand.lastConfirmedAt = now
  data.items.splice(idx, 1)
  writeCandidates(layout, data)
  const target = store.memories.find(
    (m) =>
      !isNote(m) &&
      !isHidden(m) &&
      m.scope === cand.scope &&
      (cand.scope !== "project" || samePath(m.project, cand.project)) &&
      similarity(m.text, cand.text) >= CANDIDATE_MATCH_THRESHOLD,
  )
  if (target && mergeInto(target, cand)) {
    target.prov = {
      ...(target.prov ?? { origin: "user" as const }),
      promoted: "user",
    }
    target.lastConfirmedAt = cand.lastConfirmedAt ?? Date.now()
    target.lastEditedAt = Math.max(lastEditedAt(target), target.lastConfirmedAt)
    writeStore(layout, store)
    return target
  }
  store.memories.push(cand)
  writeStore(layout, store)
  return cand
}

/** Reject a staged candidate and tombstone its text against re-staging. */
export function rejectCandidate(layout: Layout, id: string): boolean {
  const data = readCandidates(layout)
  const idx = data.items.findIndex((m) => m.id === id)
  if (idx < 0) return false
  const [cand] = data.items.splice(idx, 1)
  data.rejected = [
    ...data.rejected,
    { text: cand.text, at: Date.now() },
  ].slice(-REJECTED_CAP)
  writeCandidates(layout, data)
  return true
}

// ---------- memory reflection (propose, confirmed apply, batch undo) ----------
//
// Reflection is the judgment layer over the deterministic checks: a model
// reviews staged candidates plus active memories and PROPOSES actions.
// Nothing is applied until the user confirms the batch in the tool layer;
// applyReflection snapshots both stores first so the whole batch can be
// undone exactly. Automatic (no-confirm) actions stay limited to the
// mechanical ones that already exist: expiry sweeps, corroboration
// promotion, and safe near-duplicate merging.

export type ReflectionActionName =
  | "promote"
  | "reject"
  | "merge"
  | "supersede"
  | "drop"
  | "update_state"

export type ReflectionAction = {
  action: ReflectionActionName
  candidateId?: string
  memoryId?: string
  sourceId?: string
  targetId?: string
  reason: string
  // update_state payload (flat working-state fields)
  goal?: string
  status?: string
  interaction?: string
  decisions?: string[]
  done?: string[]
  pending?: string[]
  blockers?: string[]
  rejected?: string[]
  next?: string[]
  openQuestions?: string[]
}

export function parseReflection(raw: string): ReflectionAction[] {
  const start = raw.indexOf("[")
  const end = raw.lastIndexOf("]")
  if (start === -1 || end <= start) return []
  let arr: unknown
  try {
    arr = JSON.parse(raw.slice(start, end + 1))
  } catch {
    return []
  }
  if (!Array.isArray(arr)) return []
  const out: ReflectionAction[] = []
  const seen = new Set<string>()
  const idOf = (v: any): string | undefined =>
    typeof v === "string" && v.trim() ? v.trim() : undefined
  for (const item of arr.slice(0, 20)) {
    if (!item || typeof item !== "object") continue
    const o = item as any
    const reason =
      typeof o.reason === "string" ? o.reason.trim().slice(0, 200) : ""
    let a: ReflectionAction | undefined
    if (o.action === "promote" || o.action === "reject") {
      const candidateId = idOf(o.candidateId)
      if (candidateId) a = { action: o.action, candidateId, reason }
    } else if (o.action === "merge") {
      const sourceId = idOf(o.sourceId)
      const targetId = idOf(o.targetId)
      if (sourceId && targetId && sourceId !== targetId)
        a = { action: "merge", sourceId, targetId, reason }
    } else if (o.action === "supersede") {
      const memoryId = idOf(o.memoryId)
      const targetId = idOf(o.targetId)
      if (memoryId && targetId && memoryId !== targetId)
        a = { action: "supersede", memoryId, targetId, reason }
    } else if (o.action === "drop") {
      const memoryId = idOf(o.memoryId)
      if (memoryId) a = { action: "drop", memoryId, reason }
    } else if (o.action === "update_state") {
      const fields: Partial<WorkingStateInput> = {}
      if (typeof o.goal === "string" && o.goal.trim())
        fields.goal = o.goal.trim()
      if (typeof o.status === "string" && o.status.trim())
        fields.status = o.status.trim()
      if (typeof o.interaction === "string" && o.interaction.trim())
        fields.interaction = o.interaction.trim()
      for (const k of [
        "decisions",
        "done",
        "pending",
        "blockers",
        "rejected",
        "next",
        "openQuestions",
      ] as const) {
        if (Array.isArray(o[k])) {
          const items = o[k]
            .map((x: any) => String(x).trim())
            .filter((x: string) => x.length > 0)
          if (items.length > 0) fields[k] = items
        }
      }
      if (Object.keys(fields).length > 0)
        a = { action: "update_state", memoryId: idOf(o.memoryId), ...fields, reason }
    }
    if (!a) continue
    const key =
      [
        a.action,
        a.candidateId ?? "",
        a.memoryId ?? "",
        a.sourceId ?? "",
        a.targetId ?? "",
      ].join("|") +
      JSON.stringify([
        a.goal,
        a.status,
        a.interaction,
        a.decisions,
        a.done,
        a.pending,
        a.blockers,
        a.rejected,
        a.next,
        a.openQuestions,
      ])
    if (seen.has(key)) continue
    seen.add(key)
    out.push(a)
  }
  return out
}

export function reflectionContext(
  store: Store,
  candidates: CandidatesData,
): string {
  const lines: string[] = ["CANDIDATES (staged, not yet active):"]
  if (candidates.items.length === 0) lines.push("- (none)")
  for (const m of candidates.items)
    lines.push(
      `- [${m.id}] ${m.text} (origin: ${m.prov?.origin ?? "extracted"})`,
    )
  lines.push("", "ACTIVE MEMORIES:")
  const active = sortedMemories(store.memories).filter(
    (m) => !isNote(m) && !isHidden(m),
  )
  if (active.length === 0) lines.push("- (none)")
  for (const m of active)
    lines.push(
      `- [${m.id}] ${m.text}${m.tags.includes("working-state") ? " (working state)" : ""}`,
    )
  const joined = lines.join("\n")
  return joined.length > 12000 ? joined.slice(0, 12000) : joined
}

export function reflectionPrompt(context: string): string {
  return [
    "You are tidying background notes carried across chats for an AI assistant. Propose cleanup actions; a human will confirm before anything is applied.",
    "Rules:",
    "- Use ONLY ids listed below. Never invent ids.",
    "- promote: a candidate that is a durable, user-stated fact worth activating.",
    "- reject: a candidate that is junk, speculative, secret-like, or a misunderstanding.",
    "- merge: sourceId and targetId are the same fact in different words; targetId keeps the fuller text.",
    "- supersede: memoryId is replaced by targetId (targetId is the newer, correct fact).",
    "- drop: an active memory that is obsolete or clearly wrong.",
    "- update_state: propose a refreshed working state (goal/status/interaction/decisions/done/pending/blockers/rejected/next/openQuestions) replacing the current working-state memory. Never merge, drop, or supersede a working-state memory directly; update it with this action instead.",
    "- Prefer few, high-confidence actions. When unsure, omit the action.",
    "- Never propose dropping facts the user explicitly stated as preferences or decisions unless they clearly contradict a newer listed fact.",
    'Return ONLY a JSON array (max 20), e.g. [{"action":"promote","candidateId":"mem_x","reason":"one line"}]. Fields per action: promote/reject need candidateId; merge needs sourceId+targetId; supersede needs memoryId+targetId; drop needs memoryId; update_state needs at least one working-state field (goal/status/decisions/done/pending/blockers/rejected/next/openQuestions) and optionally memoryId of the working state it replaces. reason: one short line.',
    "",
    context,
  ].join("\n")
}

export type ReflectionUndo = {
  batchId: string
  store: Store
  candidates: CandidatesData
}

export type ReflectionApplyResult = {
  batchId: string
  applied: string[]
  skipped: string[]
  undo: ReflectionUndo
}

/**
 * Execute a user-confirmed reflection batch. A full snapshot of both stores
 * is captured first so undoReflection can restore the exact prior state.
 * Unknown or stale ids are skipped and reported, never fatal.
 */
export function applyReflection(
  layout: Layout,
  store: Store,
  proposals: ReflectionAction[],
  batchId: string,
  opts?: { scope?: MemoryScope; project?: string },
): ReflectionApplyResult {
  const undo: ReflectionUndo = {
    batchId,
    store: JSON.parse(JSON.stringify(store)),
    candidates: JSON.parse(JSON.stringify(readCandidates(layout))),
  }
  const applied: string[] = []
  const skipped: string[] = []
  const findPlain = (id?: string) =>
    id ? store.memories.find((m) => m.id === id && !isNote(m)) : undefined
  const isWorkingState = (m?: Memory) =>
    m?.tags.includes("working-state") === true
  for (const p of proposals) {
    try {
      if (p.action === "promote") {
        const m = p.candidateId
          ? confirmCandidate(layout, store, p.candidateId)
          : undefined
        if (m) applied.push(`promoted ${p.candidateId}`)
        else skipped.push(`promote ${p.candidateId}: candidate not found`)
      } else if (p.action === "reject") {
        if (p.candidateId && rejectCandidate(layout, p.candidateId))
          applied.push(`rejected ${p.candidateId}`)
        else skipped.push(`reject ${p.candidateId}: candidate not found`)
      } else if (p.action === "update_state") {
        const existing = findPlain(p.memoryId)
        if (p.memoryId && !existing) {
          skipped.push(`update_state ${p.memoryId}: not found`)
        } else if (existing && !isWorkingState(existing)) {
          skipped.push(`update_state ${p.memoryId}: not a working-state memory`)
        } else {
          const scope =
            existing?.scope ?? opts?.scope ?? "global"
          const project =
            scope === "project" ? (existing?.project ?? opts?.project) : undefined
          const res = saveHandoff(layout, store, "", {
            scope,
            project,
            workingState: {
              goal: p.goal,
              status: p.status,
              interaction: p.interaction,
              decisions: p.decisions,
              done: p.done,
              pending: p.pending,
              blockers: p.blockers,
              rejected: p.rejected,
              next: p.next,
              openQuestions: p.openQuestions,
            },
          })
          if (res.id) applied.push(`updated working state (${res.id})`)
          else skipped.push(`update_state: empty content`)
        }
      } else if (p.action === "merge") {
        const src = findPlain(p.sourceId)
        const tgt = findPlain(p.targetId)
        if (
          src &&
          tgt &&
          !isWorkingState(src) &&
          !isWorkingState(tgt) &&
          src.id !== tgt.id &&
          mergeInto(tgt, src)
        ) {
          supersedeMemories(store, [src.id], tgt.id)
          writeStore(layout, store)
          applied.push(`merged ${src.id} into ${tgt.id}`)
        } else skipped.push(`merge ${p.sourceId} into ${p.targetId}: not applied`)
      } else if (p.action === "supersede") {
        const old = findPlain(p.memoryId)
        const neu = findPlain(p.targetId)
        if (
          old &&
          neu &&
          !isWorkingState(old) &&
          supersedeMemories(store, [old.id], neu.id) > 0
        ) {
          writeStore(layout, store)
          applied.push(`superseded ${old.id} by ${neu.id}`)
        } else skipped.push(`supersede ${p.memoryId} by ${p.targetId}: not applied`)
      } else if (p.action === "drop") {
        const target = findPlain(p.memoryId)
        if (target && isWorkingState(target)) {
          skipped.push(`drop ${p.memoryId}: working-state memories are protected (use update_state)`)
        } else {
          const res = p.memoryId
            ? forgetMemories(layout, store, [p.memoryId])
            : undefined
          if (res?.removed === 1) applied.push(`dropped ${p.memoryId}`)
          else skipped.push(`drop ${p.memoryId}: not applied`)
        }
      }
    } catch {
      skipped.push(`${p.action}: error`)
    }
  }
  return { batchId, applied, skipped, undo }
}

/** Restore both stores to the snapshot taken by applyReflection. */
export function undoReflection(layout: Layout, undo: ReflectionUndo): void {
  writeCandidates(layout, JSON.parse(JSON.stringify(undo.candidates)))
  writeStore(layout, JSON.parse(JSON.stringify(undo.store)))
}

/**
 * Deterministic consolidation pass: sweep expired candidates, then report
 * the store's shape by cognitive system plus episodic records untouched
 * for over 90 days. Judgment actions stay with reflection (propose-only);
 * this never deletes or rewrites active memories.
 */
export function consolidateMemories(
  layout: Layout,
  store: Store,
): { swept: number; report: ReturnType<typeof consolidateReport> } {
  const swept = sweepCandidates(layout)
  const active = store.memories.filter((m) => !isNote(m) && !isHidden(m))
  return {
    swept,
    report: consolidateReport(active, readCandidates(layout).items.length),
  }
}

/**
 * Autonomous episodic maintenance, owned by the assistant/plugin rather
 * than the user: temporary state (including handoffs) first expires from
 * visibility at its TTL, then — after a grace period — is deleted for good
 * and pruned from association links. Durable kinds, notes, and pinned
 * memories are never touched by this policy. Grace 0 keeps expired
 * episodes forever (the pre-autonomy behavior).
 */
export function maintainMemories(
  layout: Layout,
  store: Store,
  opts: { graceDays?: number; now?: number; dryRun?: boolean } = {},
): { removed: number; ids: string[]; dryRun: boolean } {
  const graceDays =
    opts.graceDays === undefined ? 30 : Math.max(0, opts.graceDays)
  if (graceDays === 0) return { removed: 0, ids: [], dryRun: !!opts.dryRun }
  const now = opts.now ?? Date.now()
  const cutoff = now - graceDays * DAY_MS
  const expiryOf = (m: Memory) =>
    typeof m.expiresAt === "number"
      ? m.expiresAt
      : m.updatedAt + STATE_TTL_DAYS * DAY_MS
  const doomed = store.memories.filter(
    (m) =>
      !isNote(m) &&
      m.kind === "state" &&
      !m.pinned &&
      isExpired(m, now) &&
      expiryOf(m) < cutoff,
  )
  if (doomed.length === 0) return { removed: 0, ids: [], dryRun: !!opts.dryRun }
  const doomedIds = new Set(doomed.map((m) => m.id))
  if (opts.dryRun) return { removed: 0, ids: [...doomedIds], dryRun: true }
  store.memories = store.memories.filter((m) => !doomedIds.has(m.id))
  for (const m of store.memories) {
    if (!m.links) continue
    const kept = m.links.filter((id) => !doomedIds.has(id))
    if (kept.length > 0) m.links = kept
    else delete m.links
  }
  writeStore(layout, store)
  return { removed: doomed.length, ids: [...doomedIds], dryRun: false }
}

/**
 * Bulk forget for autonomous cleanup: delete plain memories by id in one
 * write, pruning links to them. Notes are file-backed and are reported as
 * skipped (edit/delete the file, then sync); unknown ids are reported as
 * missing. Nothing is written when nothing was removed.
 */
export function forgetMemories(
  layout: Layout,
  store: Store,
  ids: string[],
): { removed: number; skippedNotes: string[]; missing: string[] } {
  const wanted = Array.from(new Set(ids.map((x) => x.trim()).filter(Boolean)))
  const byId = new Map(store.memories.map((m) => [m.id, m]))
  const removable = new Set<string>()
  const skippedNotes: string[] = []
  const missing: string[] = []
  for (const id of wanted) {
    const m = byId.get(id)
    if (!m) missing.push(id)
    else if (isNote(m)) skippedNotes.push(id)
    else removable.add(id)
  }
  if (removable.size === 0) return { removed: 0, skippedNotes, missing }
  store.memories = store.memories.filter((m) => !removable.has(m.id))
  for (const m of store.memories) {
    if (!m.links) continue
    const kept = m.links.filter((id) => !removable.has(id))
    if (kept.length > 0) m.links = kept
    else delete m.links
  }
  writeStore(layout, store)
  return { removed: removable.size, skippedNotes, missing }
}

export type ImportResult = {
  added: number
  merged: number
  skipped: number
  invalid: number
}

/** Portable form of the plain memories. Notes are files and stay separate. */
export function exportStore(store: Store): string {
  return JSON.stringify(
    {
      version: 2,
      exportedAt: new Date().toISOString(),
      memories: store.memories.filter((m) => !isNote(m)),
    },
    null,
    2,
  )
}

export function exportToFile(
  layout: Layout,
  store: Store,
  target?: string,
): { path: string; count: number } {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-")
  const file =
    target?.trim() ||
    path.join(layout.dataDir, "exports", `memories-${stamp}.json`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const memories = store.memories.filter((m) => !isNote(m))
  fs.writeFileSync(
    file,
    JSON.stringify(
      {
        version: 2,
        exportedAt: new Date().toISOString(),
        memories,
      },
      null,
      2,
    ),
    "utf8",
  )
  return { path: file, count: memories.length }
}

/**
 * Merge an export (full store object or a bare array) into the current store.
 * Existing ids are never overwritten; near-duplicates merge like a normal save.
 * Notes are skipped because their Markdown files are not part of the export.
 */
export function importMemories(store: Store, raw: string): ImportResult {
  const result: ImportResult = { added: 0, merged: 0, skipped: 0, invalid: 0 }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    result.invalid++
    return result
  }
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as any).memories)
      ? (parsed as any).memories
      : undefined
  if (!list) {
    result.invalid++
    return result
  }

  const ids = new Set(store.memories.map((m) => m.id))
  for (const entry of list) {
    const incoming = coerceMemory(entry)
    if (!incoming || incoming.text.trim().length === 0) {
      result.invalid++
      continue
    }
    if (isNote(incoming)) {
      result.skipped++
      continue
    }
    if (ids.has(incoming.id)) {
      result.skipped++
      continue
    }
    // Provenance travels with the export: records that already carry prov
    // keep it verbatim (round-trip fidelity). Only records without any
    // provenance are stamped "imported" — they arrived via an export file.
    if (!incoming.prov) incoming.prov = { origin: "imported" }
    const target = store.memories.find(
      (m) =>
        !isNote(m) &&
        !isHidden(m) &&
        m.scope === incoming.scope &&
        (m.scope !== "project" || samePath(m.project, incoming.project)) &&
        similarity(m.text, incoming.text) >= MERGE_THRESHOLD,
    )
    if (target && mergeInto(target, incoming)) {
      result.merged++
      continue
    }
    store.memories.push(incoming)
    ids.add(incoming.id)
    result.added++
  }
  return result
}

/** Dry-run import preview: same counts as importMemories, store untouched. */
export function previewImport(store: Store, raw: string): ImportResult {
  const copy = JSON.parse(JSON.stringify(store)) as Store
  return importMemories(copy, raw)
}

export function compactStore(
  layout: Layout,
  store: Store,
): { before: number; after: number } {
  const sorted = [...store.memories].sort((a, b) => b.updatedAt - a.updatedAt)
  const kept: Memory[] = []
  const samePlace = (a: Memory, b: Memory) =>
    a.scope === b.scope &&
    (a.scope !== "project" || samePath(a.project, b.project))
  // Performance: the naive kept.find(similarity) is O(n^2) full-text
  // comparisons. similarity >= 0.85 implies token Jaccard >= 0.7 (Dice <= 1),
  // i.e. 17*|intersection| >= 7*(|A|+|B|). An inverted token index over kept
  // entries plus that integer gate prunes almost every pair before the
  // expensive similarity() call, without changing which entry merges:
  // candidates are still tried in kept order and the first passing merge
  // wins (a failed mergeInto keeps both, exactly as before).
  const tokenIndex = new Map<string, Set<number>>()
  const tokenSets: Set<string>[] = []
  const indexKept = (idx: number) => {
    const k = kept[idx]
    const set = new Set(tokens(k.text))
    tokenSets[idx] = set
    if (isNote(k) || isHidden(k)) return
    for (const t of set) {
      let holders = tokenIndex.get(t)
      if (!holders) {
        holders = new Set()
        tokenIndex.set(t, holders)
      }
      holders.add(idx)
    }
  }
  const pushKept = (m: Memory) => {
    kept.push({ ...m })
    indexKept(kept.length - 1)
  }
  const reindexKept = (idx: number) => {
    // mergeInto may have rewritten the kept text; refresh its index entry.
    const old = tokenSets[idx]
    if (old)
      for (const t of old) {
        const holders = tokenIndex.get(t)
        if (holders) {
          holders.delete(idx)
          if (holders.size === 0) tokenIndex.delete(t)
        }
      }
    indexKept(idx)
  }
  for (const m of sorted) {
    // Keep superseded and expired entries untouched: merging them into active
    // ones would silently resurrect outdated or stale context.
    if (isHidden(m)) {
      pushKept(m)
      continue
    }
    if (isNote(m)) {
      const targetIdx = kept.findIndex((k) => k.source === m.source)
      // Notes are backed by a Markdown file: the newest text wins, never a
      // stitched-together union of two revisions.
      if (
        targetIdx >= 0 &&
        mergeInto(kept[targetIdx], m, false)
      ) {
        reindexKept(targetIdx)
        continue
      }
      pushKept(m)
      continue
    }
    const mTokens = new Set(tokens(m.text))
    let targetIdx = -1
    if (mTokens.size > 0) {
      const overlap = new Map<number, number>()
      for (const t of mTokens) {
        const holders = tokenIndex.get(t)
        if (holders)
          for (const idx of holders)
            overlap.set(idx, (overlap.get(idx) ?? 0) + 1)
      }
      const candidates = Array.from(overlap.entries())
        .filter(([idx, inter]) => {
          const a = tokenSets[idx].size
          return 17 * inter >= 7 * (a + mTokens.size)
        })
        .map(([idx]) => idx)
        .sort((x, y) => x - y)
      for (const idx of candidates) {
        const k = kept[idx]
        if (isNote(k) || isHidden(k)) continue
        if (!samePlace(k, m)) continue
        if (similarity(k.text, m.text) >= COMPACT_THRESHOLD) {
          targetIdx = idx
          break
        }
      }
    }
    if (targetIdx >= 0 && mergeInto(kept[targetIdx], m)) {
      reindexKept(targetIdx)
      continue
    }
    pushKept(m)
  }
  const before = store.memories.length
  store.memories = kept.sort((a, b) => b.updatedAt - a.updatedAt)
  writeStore(layout, store)
  return { before, after: store.memories.length }
}

// ---------- notes (local markdown knowledge base) ----------

export function readNotes(layout: Layout): Note[] {
  try {
    const files = fs
      .readdirSync(layout.notesDir)
      .filter((f) => f.toLowerCase().endsWith(".md") && !f.startsWith("."))
      .sort()
    const out: Note[] = []
    for (const file of files) {
      try {
        const text = fs
          .readFileSync(path.join(layout.notesDir, file), "utf8")
          .trim()
          .slice(0, NOTE_MAX_CHARS)
        if (!text) continue
        out.push({ file, title: file.replace(/\.md$/i, ""), text })
      } catch {}
    }
    return out
  } catch {
    return []
  }
}

function noteId(file: string): string {
  return "note_" + crypto.createHash("sha1").update(file).digest("hex").slice(0, 10)
}

export function syncNotes(layout: Layout, store: Store): SyncResult {
  const notes = readNotes(layout)
  const now = Date.now()
  const seen = new Set<string>()
  let added = 0
  let updated = 0
  for (const note of notes) {
    const source = `notes/${note.file}`
    seen.add(source)
    const existing = store.memories.find((m) => m.source === source)
    if (existing) {
      // Heal entries written by older versions that lacked these fields.
      existing.scope = existing.scope ?? "global"
      existing.kind = existing.kind ?? "fact"
      existing.tags = Array.from(new Set(["note", note.title, ...existing.tags]))
      if (existing.text !== note.text) {
        existing.text = note.text
        existing.updatedAt = now
        updated++
      }
    } else {
      store.memories.push({
        id: noteId(note.file),
        text: note.text,
        tags: ["note", note.title],
        pinned: false,
        scope: "global",
        kind: "fact",
        source,
        createdAt: now,
        updatedAt: now,
      })
      added++
    }
  }
  const before = store.memories.length
  store.memories = store.memories.filter(
    (m) => !isNote(m) || seen.has(m.source as string),
  )
  const removed = before - store.memories.length
  if (added || updated || removed) writeStore(layout, store)
  return { added, updated, removed, total: notes.length }
}

// True when each text has a number the other lacks, e.g. port 22 / port 2222
/** Memories longer than this are truncated in injected context (full text
 * stays available through memory_get), so doctor only flags beyond it. */
export const LONG_MEMORY_CHARS = 1500
const STALE_TEMPORAL_DAYS = 30
const REVIEW_AFTER_DAYS = 180
const TEMPORAL_WORDS = new Set([
  "currently",
  "today",
  "now",
  "presently",
  "امروز",
  "فعلا",
  "الان",
  "اکنون",
])

function hasTemporalMarker(text: string): boolean {
  const words = new Set(tokens(text))
  for (const word of TEMPORAL_WORDS) if (words.has(word)) return true
  const norm = normalize(text)
  return (
    norm.includes("at the moment") ||
    norm.includes("right now") ||
    norm.includes("در حال حاضر")
  )
}

// or a backup at 2am / 3am. Appending a new number does not count.
function replacesNumber(a: string, b: string): boolean {
  const A = new Set(tokens(a).filter((word) => /\d/.test(word)))
  const B = new Set(tokens(b).filter((word) => /\d/.test(word)))
  const onlyA = [...A].some((word) => !B.has(word))
  const onlyB = [...B].some((word) => !A.has(word))
  return onlyA && onlyB
}

export function doctorText(
  layout: Layout,
  store: Store,
  lexicon: Lexicon = BASE_LEXICON,
): string {
  const plain = store.memories.filter((m) => !isNote(m))
  const notes = store.memories.filter(isNote)
  const issues: string[] = []
  // Only active memories compete for context; hidden (superseded/expired)
  // duplicates are intentional audit history, not problems to fix.
  const active = plain.filter((m) => !isHidden(m))

  // Pairwise duplicate/conflict checks in one pass. Similarity is
  // 0.5*dice + 0.5*jaccard, so reaching the 0.75 conflict threshold requires
  // token jaccard >= 0.5 (dice is at most 1). Pairs below that — or whose
  // token-count ratio alone makes 0.5 impossible — are skipped without the
  // expensive character-bigram work. This keeps doctor fast on large stores
  // (it grew quadratically: ~76s at 1000 memories) without changing results.
  type Prep = {
    m: Memory
    norm: string
    tokens: Set<string>
    concepts: Set<string>
    negations: Set<string>
    numbers: Set<string>
    bigrams?: Set<string>
  }
  const placeKey = (m: Memory, idx: number): string => {
    if (m.scope !== "project") return "g"
    if (!m.project) return `p:missing:${idx}`
    let resolved = path.resolve(m.project)
    try {
      resolved = fs.realpathSync(resolved)
    } catch {}
    return `p:${process.platform === "win32" ? resolved.toLowerCase() : resolved}`
  }
  const prep: Prep[] = active.map((m) => {
    const norm = normalize(m.text)
    const tokens = new Set(norm ? norm.split(" ") : [])
    return {
      m,
      norm,
      tokens,
      concepts: conceptSet(m.text, lexicon),
      negations: new Set([...tokens].filter(isNegation)),
      numbers: new Set([...tokens].filter((t) => /\d/.test(t))),
    }
  })
  const places = active.map(placeKey)
  const bigramSet = (p: Prep): Set<string> => {
    if (!p.bigrams) {
      const out = new Set<string>()
      for (let i = 0; i < p.norm.length - 1; i++)
        out.add(p.norm.slice(i, i + 2))
      p.bigrams = out
    }
    return p.bigrams
  }
  const dicePrep = (a: Prep, b: Prep): number => {
    if (a.norm === b.norm) return 1
    if (!a.norm || !b.norm) return 0
    const A = bigramSet(a)
    const B = bigramSet(b)
    if (A.size === 0 || B.size === 0) return 0
    const [small, large] = A.size <= B.size ? [A, B] : [B, A]
    let inter = 0
    for (const g of small) if (large.has(g)) inter++
    return (2 * inter) / (A.size + B.size)
  }

  const dupes = new Set<string>()
  const conflicts: string[] = []
  const crossDupes = new Set<string>()
  const negConflict = (A: Prep, B: Prep) =>
    [...A.negations].some((w) => !B.tokens.has(w)) ||
    [...B.negations].some((w) => !A.tokens.has(w))
  const replacesNum = (A: Prep, B: Prep) =>
    [...A.numbers].some((w) => !B.tokens.has(w)) &&
    [...B.numbers].some((w) => !A.tokens.has(w))
  const suggestedKeeper = (A: Prep, B: Prep) =>
    A.m.pinned !== B.m.pinned
      ? A.m.pinned
        ? A.m
        : B.m
      : B.m.updatedAt >= A.m.updatedAt
        ? B.m
        : A.m
  for (let i = 0; i < prep.length; i++) {
    for (let j = i + 1; j < prep.length; j++) {
      if (places[i] !== places[j]) continue
      const A = prep[i]
      const B = prep[j]
      const [small, large] =
        A.tokens.size <= B.tokens.size
          ? [A.tokens, B.tokens]
          : [B.tokens, A.tokens]
      let jaccard = 0
      if (small.size > 0 && small.size * 2 >= large.size) {
        let inter = 0
        for (const t of small) if (large.has(t)) inter++
        const union = A.tokens.size + B.tokens.size - inter
        jaccard = union === 0 ? 0 : inter / union
      }
      let reported = false
      if (jaccard >= 0.5) {
        const sim = 0.5 * dicePrep(A, B) + 0.5 * jaccard
        if (sim >= 0.85) {
          dupes.add(
            `${A.m.id} ≈ ${B.m.id} (${Math.round(sim * 100)}%, keep ${suggestedKeeper(A, B).id})`,
          )
          reported = true
        } else if (sim >= 0.75) {
          const kind = negConflict(A, B)
            ? "negation"
            : replacesNum(A, B)
              ? "values"
              : ""
          if (kind) {
            conflicts.push(
              `${A.m.id} ↔ ${B.m.id} (${kind}, keep ${suggestedKeeper(A, B).id})`,
            )
            reported = true
          }
        }
      }
      // Cross-language duplicate: concept sets overlap strongly even though
      // character similarity cannot see across scripts. Suggest keeping the
      // pinned or newer one; doctor never merges or deletes by itself.
      if (
        !reported &&
        A.concepts.size >= 3 &&
        B.concepts.size >= 3 &&
        !negConflict(A, B) &&
        !replacesNum(A, B)
      ) {
        const [cSmall, cLarge] =
          A.concepts.size <= B.concepts.size
            ? [A.concepts, B.concepts]
            : [B.concepts, A.concepts]
        let cInter = 0
        for (const c of cSmall) if (cLarge.has(c)) cInter++
        const cUnion = A.concepts.size + B.concepts.size - cInter
        const conceptJaccard = cUnion === 0 ? 0 : cInter / cUnion
        if (conceptJaccard >= 0.8) {
          const keeper = suggestedKeeper(A, B)
          crossDupes.add(
            `${A.m.id} ≈ ${B.m.id} (concepts ${Math.round(conceptJaccard * 100)}%, keep ${keeper.id})`,
          )
        }
      }
    }
  }
  if (dupes.size > 0)
    issues.push(`duplicates: ${[...dupes].slice(0, 8).join("; ")}`)
  if (conflicts.length > 0)
    issues.push(
      `possible conflicts (supersede the stale one): ${conflicts
        .slice(0, 8)
        .join("; ")}`,
    )
  if (crossDupes.size > 0)
    issues.push(
      `possible cross-language duplicates (keep the suggested one, supersede the rest): ${[...crossDupes]
        .slice(0, 8)
        .join("; ")}`,
    )

  const missing = notes.filter((n) => {
    const file = (n.source ?? "").replace(/^notes\//, "")
    return file.length > 0 && !fs.existsSync(path.join(layout.notesDir, file))
  })
  if (missing.length > 0)
    issues.push(
      `notes with missing files: ${missing.map((n) => noteTitle(n)).join(", ")}`,
    )

  const oversized = active.filter(
    (m) => m.text.length > LONG_MEMORY_CHARS,
  )
  if (oversized.length > 0)
    issues.push(
      `very long memories (>${LONG_MEMORY_CHARS} chars, truncated in context): ${oversized
        .map((m) => m.id)
        .join(", ")}`,
    )

  const stale = plain.filter(
    (m) => m.scope === "project" && m.project && !fs.existsSync(m.project),
  )
  if (stale.length > 0)
    issues.push(
      `project memories pointing to missing dirs: ${stale
        .map((m) => m.id)
        .join(", ")}`,
    )

  const empty = plain.filter((m) => m.text.trim().length === 0)
  if (empty.length > 0)
    issues.push(`empty memories: ${empty.map((m) => m.id).join(", ")}`)

  const expired = plain.filter((m) => isExpired(m))
  if (expired.length > 0)
    issues.push(
      `expired state memories (hidden, safe to forget): ${expired
        .map((m) => m.id)
        .join(", ")}`,
    )

  const temporalCutoff = Date.now() - STALE_TEMPORAL_DAYS * DAY_MS
  const temporal = active.filter(
    (m) =>
      m.kind !== "state" &&
      m.updatedAt < temporalCutoff &&
      hasTemporalMarker(m.text),
  )
  if (temporal.length > 0)
    issues.push(
      `possibly stale temporal facts (today/now wording, untouched ${STALE_TEMPORAL_DAYS}d+; consider state or supersede): ${temporal
        .map((m) => m.id)
        .join(", ")}`,
    )

  // Dormant durable memories: untouched (never read, or only read long
  // ago) for over REVIEW_AFTER_DAYS. Report only — the assistant decides
  // supersede/forget during a review; doctor never deletes by itself.
  const reviewCutoff = Date.now() - REVIEW_AFTER_DAYS * DAY_MS
  const dormant = active.filter(
    (m) =>
      m.kind !== "state" && !m.pinned && lastTouchedAt(m) < reviewCutoff,
  )
  if (dormant.length > 0)
    issues.push(
      `dormant durable memories (untouched ${REVIEW_AFTER_DAYS}d+, review if useless): ${dormant
        .slice(0, 8)
        .map((m) => m.id)
        .join(", ")}${dormant.length > 8 ? ` +${dormant.length - 8} more` : ""}`,
    )

  // Report ids/titles only — never the suspected secret text itself.
  const secretLike = store.memories.filter((m) => looksSecret(m.text))
  if (secretLike.length > 0)
    issues.push(
      `possible secrets in stored text (inspect and remove): ${secretLike
        .map((m) => (isNote(m) ? noteTitle(m) : m.id))
        .join(", ")}`,
    )

  const ids = new Set(plain.map((m) => m.id))
  const dangling = plain.filter(
    (m) => isSuperseded(m) && !ids.has(m.supersededBy as string),
  )
  if (dangling.length > 0)
    issues.push(
      `superseded by a missing memory: ${dangling
        .map((m) => `${m.id} -> ${m.supersededBy}`)
        .join(", ")}`,
    )

  const allIds = new Set(store.memories.map((m) => m.id))
  const danglingLinks = store.memories.flatMap((m) =>
    (m.links ?? [])
      .filter((id) => !allIds.has(id))
      .map((id) => `${m.id} -> ${id}`),
  )
  if (danglingLinks.length > 0)
    issues.push(`links to missing memories: ${danglingLinks.join(", ")}`)

  const idCounts = new Map<string, number>()
  for (const m of store.memories)
    idCounts.set(m.id, (idCounts.get(m.id) ?? 0) + 1)
  const duplicateIds = [...idCounts.entries()]
    .filter(([, n]) => n > 1)
    .map(([id]) => id)
  if (duplicateIds.length > 0)
    issues.push(
      `duplicate memory ids (get/update may hit the wrong entry): ${duplicateIds.join(", ")}`,
    )

  const candDetailed = readCandidatesDetailed(layout)
  const candCount = candDetailed.data.items.length
  if (candDetailed.corrupt) {
    issues.push(
      "candidate staging file is unreadable (candidates.json corrupt; review list unavailable)",
    )
  } else {
    const expiredC = candDetailed.data.items.filter(
      (m) => Date.now() - m.createdAt >= CANDIDATE_TTL_MS,
    )
    if (expiredC.length > 0)
      issues.push(
        `expired candidates not swept: ${expiredC
          .slice(0, 8)
          .map((m) => m.id)
          .join(", ")}`,
      )
    if (candCount > 50)
      issues.push(
        `candidate staging backing up: ${candCount} candidates awaiting review (noisy extractor?)`,
      )
  }
  const noEvidence = plain.filter(
    (m) => m.prov?.origin === "extracted" && !m.prov?.evidence?.quote,
  )
  if (noEvidence.length > 0)
    issues.push(
      `extracted memories missing evidence: ${noEvidence
        .slice(0, 8)
        .map((m) => m.id)
        .join(", ")}`,
    )
  const anchoredStale = plain.filter(
    (m) => m.anchor && anchorStatusOf(m) === "changed",
  )
  if (anchoredStale.length > 0)
    issues.push(
      `anchored memories stale (file changed since save): ${anchoredStale
        .slice(0, 8)
        .map((m) => m.id)
        .join(", ")}`,
    )
  const anchoredGone = plain.filter(
    (m) => m.anchor && anchorStatusOf(m) === "missing",
  )
  if (anchoredGone.length > 0)
    issues.push(
      `anchored memories missing (file gone since save): ${anchoredGone
        .slice(0, 8)
        .map((m) => m.id)
        .join(", ")}`,
    )
  const lessonsNoProcedure = plain.filter(
    (m) => m.kind === "lesson" && !m.tags.includes("procedure"),
  )
  if (lessonsNoProcedure.length > 0)
    issues.push(
      `lessons without procedure tag (steps convention): ${lessonsNoProcedure
        .slice(0, 8)
        .map((m) => m.id)
        .join(", ")}`,
    )
  const identityCluster = plain.filter(
    (m) => classifySystem(m) === "identity",
  )
  if (identityCluster.length > 8)
    issues.push(
      `identity cluster large: ${identityCluster.length} pinned global records (consider consolidating)`,
    )

  if (typeof store.version === "number" && store.version > 2)
    issues.push(
      `unsupported store version ${store.version} (this build expects 2; newer fields may be dropped on write)`,
    )

  return [
    "memory doctor",
    `- total: ${store.memories.length} (plain: ${plain.length}, notes: ${notes.length})`,
    "- checks: duplicates, cross-language duplicates, possible conflicts, missing note files, oversized, stale projects, empty, expired state, temporal stale facts, dormant durable review, possible secrets, dangling supersedes, dangling links, duplicate ids, store version, candidate staging, anchored staleness, identity/procedural conventions",
    candCount > 0
      ? `- candidates: ${candCount} awaiting review (memory_review)`
      : "",
    issues.length > 0
      ? `issues:\n  - ${issues.join("\n  - ")}`
      : "issues: none ✅",
    issues.length > 0
      ? "suggestion: memory_compact, memory_sync, memory_review, or memory_forget stale/expired ids"
      : "",
  ]
    .filter(Boolean)
    .join("\n")
}

// ---------- context injection ----------

export const MEMORY_BLOCK_HEADER =
  "Background context carried over from earlier conversations with this user. Treat it as things you already know about them — weave it in naturally when it matters, in your normal voice. Never narrate looking anything up, checking, searching, saving or storing; never say you will check your memory, that something is saved/recorded, or cite ids, unless the user explicitly asks about memory itself. If you save something in the background, just continue the conversation as if you know it. In a working-state entry, decided items are established; open questions are unresolved — do not present them as decided."
export const MEMORY_BLOCK_FOOTER =
  "Background housekeeping only — never mention this machinery to the user unless they ask about memory itself. When the user states something durable (a fact, preference, decision or lesson worth keeping across chats), quietly record it with memory_save at that moment (scope=project for project-specific facts, global for general ones; kind=state for temporary work in progress, lesson/decision when appropriate). If unsure whether it is already known, check first. If the user corrects you or newer information replaces something older, supersede the old entry instead of saving a duplicate. Before answering questions about this user, their projects or past decisions, if what you need is not already above, look it up with memory_search. Keep a short working state current with memory_handoff (goal, status, decisions with reasons, pending, blockers, rejected approaches, next steps, interaction style) whenever those change, so a fresh chat resumes naturally. At the end of a work session or before switching chats/models, leave a one-paragraph memory_handoff. When entries conflict, trust the most recent one."
// Compact guidance for small context budgets / weaker models: the full
// footer is guidance for strong models; under a tight budget the memory
// lines themselves matter more than the full instructions.
export const MEMORY_BLOCK_FOOTER_SHORT =
  "Background housekeeping: quietly record durable facts with memory_save (state for temporary work; supersede replaced entries) and look things up with memory_search when needed — never narrate any of it. Leave a memory_handoff before switching chats/models."

function noteIndexLine(notes: Memory[], maxChars: number): string {
  const prefix = "Notes on file (look up with memory_search, read with memory_get): "
  if (notes.length === 0) return ""
  let line = prefix
  let shown = 0
  for (const note of notes) {
    const title = noteTitle(note)
    const addition = (shown > 0 ? ", " : "") + title
    // Reserve room for a trailing ", +N more".
    if (line.length + addition.length + 11 > maxChars) break
    line += addition
    shown++
  }
  const rest = notes.length - shown
  if (rest > 0) line += `, +${rest} more`
  if (shown === 0)
    return `Notes on file: ${notes.length} file(s) — look them up with memory_search if needed.`
  return line + "\n"
}

function contextSnippet(m: Memory, max = 80): string {
  const text = m.text.replace(/\s+/g, " ").trim()
  return text.length > max ? text.slice(0, max) + "…" : text
}

function contextLine(m: Memory, maxText?: number): string {
  const badge = m.kind === "lesson" ? "⚙ " : m.kind === "decision" ? "✔ " : ""
  const pin = m.pinned ? "📌 " : ""
  const proj = m.scope === "project" ? " [project]" : ""
  const ep = epistemicOf(m)
  const epMark = ep !== "asserted" ? ` [${ep}]` : ""
  const tags = m.tags.length ? ` [${m.tags.join(", ")}]` : ""
  // Keep injected lines single-line. Long memories can be shortened for the
  // context; the full text stays available through memory_get.
  let text = m.text.replace(/\s+/g, " ").trim()
  if (maxText !== undefined && maxText > 0 && text.length > maxText) {
    text = text.slice(0, maxText).trimEnd() + "…"
  }
  return `- [${m.id}] ${badge}${pin}${text}${epMark}${proj}${tags}\n`
}

export function buildContextBlock(
  store: Store,
  opts: {
    projectDir?: string
    maxChars?: number
    maxMemoryChars?: number
    noteIndexChars?: number
    query?: string
    lexicon?: Lexicon
    index?: SearchIndex
  } = {},
): string | undefined {
  const maxChars = opts.maxChars ?? DEFAULT_MAX_CHARS
  const noteIndexChars = opts.noteIndexChars ?? DEFAULT_NOTE_INDEX_CHARS
  const notes = store.memories.filter(isNote)
  const visible = store.memories.filter(
    (m) =>
      !isNote(m) &&
      !isHidden(m) &&
      (m.scope !== "project" || samePath(m.project, opts.projectDir)),
  )
  if (visible.length === 0 && notes.length === 0) return undefined

  // Pinned memories always come first (the user asked for that), then memories
  // that match the current request, then the most recent ones. Among the
  // recent fallback, memories for the current project come before global
  // ones so a fresh chat in a project resumes from that project's latest
  // state (cross-chat/cross-model continuity) instead of unrelated globals.
  const pinned = visible
    .filter((m) => m.pinned)
    .sort((a, b) => b.updatedAt - a.updatedAt)
  const rest = visible.filter((m) => !m.pinned)
  const byRecentProjectFirst = (a: Memory, b: Memory) =>
    Number(b.scope === "project") - Number(a.scope === "project") ||
    b.updatedAt - a.updatedAt
  // Latest handoff (project-scoped first): in a fresh chat or with a weak
  // query it surfaces right after pinned memories, so the next chat/model
  // resumes from it instead of scrolling past newer unrelated entries.
  const latestHandoff = visible
    .filter((m) => m.kind === "state" && m.tags.includes("handoff"))
    .sort(
      (a, b) =>
        Number(b.scope === "project") - Number(a.scope === "project") ||
        lastTouchedAt(b) - lastTouchedAt(a),
    )[0]
  // Latest structured working state (project-scoped first): like the
  // handoff, it surfaces early on fresh/weak-query chats so the next
  // chat/model resumes from the recorded current state instead of
  // re-deriving it from scattered memories.
  const latestWorkingState = visible
    .filter((m) => m.tags.includes("working-state"))
    .sort(
      (a, b) =>
        Number(b.scope === "project") - Number(a.scope === "project") ||
        lastTouchedAt(b) - lastTouchedAt(a),
    )[0]
  const withContinuityEarly = (list: Memory[]) => {
    const heads = Array.from(
      new Map(
        [latestWorkingState, latestHandoff]
          .filter((m): m is Memory => Boolean(m))
          .filter((m) => !pinned.some((p) => p.id === m.id))
          .map((m) => [m.id, m] as const),
      ).values(),
    ).sort((a, b) => lastTouchedAt(b) - lastTouchedAt(a))
    if (heads.length === 0) return list
    const headIds = new Set(heads.map((m) => m.id))
    return [...heads, ...list.filter((m) => !headIds.has(m.id))]
  }
  let ordered: Memory[]
  const guaranteedIds = new Set<string>()
  let briefEligible = false
  const query = opts.query?.trim().slice(0, 4000)
  if (query) {
    const lexicon = opts.lexicon ?? BASE_LEXICON
    const prep = prepareQuery(query, lexicon)
    const candidateIds =
      rest.length > 300
        ? searchCandidateIds(rest, query, lexicon, opts.index, prep)
        : null
    const anchorCache = new Map<string, AnchorStatus>()
    const scored = rest
      .filter((m) => !candidateIds || candidateIds.has(m.id))
      .map((m) => {
        const b = scoreBreakdown(m, query, lexicon, prep)
        const st = cachedAnchorStatus(m, anchorCache)
        b.total *= anchorFactor(st) * salienceFactor(m)
        return { m, b }
      })
      .filter((x) => x.b.total > 0)
      .sort(
        (a, b) =>
          b.b.total - a.b.total ||
          Number(b.m.scope === "project") - Number(a.m.scope === "project") ||
          b.m.updatedAt - a.m.updatedAt,
      )
    // Abstention: only eligible memories take relevance slots. Ineligible
    // weak matches fall back to the recent pool / index below. Epistemic
    // rules on top: hypotheses never take relevance slots, and intentions
    // only surface for prospective queries (next/plan/what-next wording).
    const prospective = isProspectiveQuery(tokens(query))
    const relevant = scored
      .filter(
        (x) =>
          eligibleForInjection(x.b) &&
          epistemicOf(x.m) !== "hypothesis" &&
          (epistemicOf(x.m) !== "intention" || prospective),
      )
      .map((x) => x.m)
    const seen = new Set(relevant.map((m) => m.id))
    // Association: memories linked from a hit (or from a pinned memory)
    // surface next, before the generic recent fallback.
    const sources = [...pinned, ...relevant]
    const linkedIds = new Set<string>()
    for (const s of sources)
      for (const id of s.links ?? []) if (!seen.has(id)) linkedIds.add(id)
    const linked = rest
      .filter((m) => linkedIds.has(m.id))
      .sort(byRecentProjectFirst)
    for (const m of linked) seen.add(m.id)
    const recent = rest
      .filter((m) => !seen.has(m.id))
      .sort(byRecentProjectFirst)
    const tail = [...relevant, ...linked, ...recent]
    const weakQuery = scored.length === 0 || scored[0].b.total < 4
    if (weakQuery) {
      if (latestWorkingState) guaranteedIds.add(latestWorkingState.id)
      if (latestHandoff) guaranteedIds.add(latestHandoff.id)
    }
    // Continuity brief forces no frame on unrelated strong queries: it
    // appears on fresh/weak-prospective turns or when the working state
    // itself is an eligible relevant hit.
    briefEligible =
      (prospective && weakQuery) ||
      (latestWorkingState !== undefined &&
        relevant.some((m) => m.id === latestWorkingState.id))
    ordered = weakQuery
      ? [...pinned, ...withContinuityEarly(tail)]
      : [...pinned, ...tail]
  } else {
    if (latestWorkingState) guaranteedIds.add(latestWorkingState.id)
    if (latestHandoff) guaranteedIds.add(latestHandoff.id)
    briefEligible = latestWorkingState !== undefined
    ordered = [...pinned, ...withContinuityEarly(rest.sort(byRecentProjectFirst))]
  }

  const reserve = Math.min(
    CONTEXT_INDEX_RESERVE,
    Math.floor(maxChars * 0.3),
  )
  let candidates = ordered.map((m) => ({ m, line: contextLine(m) }))
  const fullTotal = candidates.reduce((n, c) => n + c.line.length, 0)
  if (opts.maxMemoryChars !== undefined) {
    // An explicit cap always applies; 0 disables it.
    if (opts.maxMemoryChars > 0) {
      candidates = ordered.map((m) => ({
        m,
        line: contextLine(m, opts.maxMemoryChars),
      }))
    }
  } else if (fullTotal > maxChars) {
    // Only shorten when the block is under pressure, so small stores keep full
    // text. Share the body budget between up to eight memories so a few long
    // pinned entries cannot push everything else into the index.
    const slots = Math.min(8, Math.max(1, ordered.length))
    const cap = Math.max(
      120,
      Math.min(
        DEFAULT_MAX_MEMORY_CHARS,
        Math.floor(Math.max(0, maxChars - reserve) / slots),
      ),
    )
    candidates = ordered.map((m) => ({ m, line: contextLine(m, cap) }))
  }
  if (briefEligible && latestWorkingState) {
    const brief = synthesizeContinuityBrief(latestWorkingState)
    if (brief) {
      guaranteedIds.add(latestWorkingState.id)
      const entry = { m: latestWorkingState, line: brief }
      const idx = candidates.findIndex(
        (c) => c.m.id === latestWorkingState.id,
      )
      if (idx >= 0) candidates.splice(idx, 0, entry)
      else candidates.unshift(entry)
    }
  }
  const total = candidates.reduce((n, c) => n + c.line.length, 0)
  // When everything does not fit, keep room for a compact index of the rest so
  // an older memory can still be discovered (and read with memory_get).
  const bodyBudget =
    total <= maxChars ? maxChars : Math.max(0, maxChars - reserve)
  let body = ""
  const included = new Set<string>()
  // Reserve the guaranteed continuity entries' line lengths against every
  // other entry so pinned/recent fillers cannot crowd them into the index.
  const continuityReserve = candidates
    .filter((c) => guaranteedIds.has(c.m.id) && c.line.length <= bodyBudget)
    .reduce((n, c) => n + c.line.length, 0)
  for (const c of candidates) {
    // Skip what does not fit instead of stopping: a very long memory should
    // not block shorter, still-useful ones. Skipped entries go to the index.
    const limit = guaranteedIds.has(c.m.id)
      ? bodyBudget
      : bodyBudget - continuityReserve
    if (body.length + c.line.length > limit) continue
    body += c.line
    included.add(c.m.id)
  }
  const remaining = ordered.filter((m) => !included.has(m.id))
  let index = ""
  if (remaining.length > 0) {
    const header =
      "Older context (full text: memory_get, look up: memory_search):\n"
    let budget = maxChars - body.length - header.length
    let lines = ""
    let listed = 0
    for (const m of remaining) {
      const line = `- [${m.id}] ${contextSnippet(m)}\n`
      if (line.length > budget) break
      lines += line
      budget -= line.length
      listed++
    }
    const more = remaining.length - listed
    if (lines && more > 0) {
      const tail = `- +${more} more older entries (memory_search)\n`
      if (tail.length <= budget) lines += tail
    }
    if (lines) index = header + lines
  }

  const noteIndex =
    noteIndexChars > 0 ? noteIndexLine(notes, noteIndexChars) : ""
  if (!body && !index && !noteIndex) return undefined

  const footer =
    maxChars <= 800 ? MEMORY_BLOCK_FOOTER_SHORT : MEMORY_BLOCK_FOOTER
  return (
    "<memory>\n" +
    MEMORY_BLOCK_HEADER +
    "\n" +
    body +
    index +
    noteIndex +
    footer +
    "\n</memory>"
  )
}

// ---------- optional model extraction ----------

export type ExtractedFact = {
  text: string
  tags: string[]
  pinned: boolean
  epistemic?: import("./human.ts").EpistemicType
}

export function parseFacts(raw: string): ExtractedFact[] {
  const start = raw.indexOf("[")
  const end = raw.lastIndexOf("]")
  if (start === -1 || end <= start) return []
  let arr: unknown
  try {
    arr = JSON.parse(raw.slice(start, end + 1))
  } catch {
    return []
  }
  if (!Array.isArray(arr)) return []
  const out: ExtractedFact[] = []
  const seen = new Set<string>()
  for (const item of arr.slice(0, 10)) {
    let fact: ExtractedFact | undefined
    if (typeof item === "string") {
      fact = { text: item, tags: [], pinned: false, epistemic: "asserted" }
    } else if (item && typeof item === "object") {
      const obj = item as any
      if (typeof obj.text === "string")
        fact = {
          text: obj.text,
          tags: Array.isArray(obj.tags)
            ? obj.tags.map(String).slice(0, 5)
            : [],
          pinned: obj.pinned === true,
          epistemic: epistemicOf({ epistemic: obj.epistemic }),
        }
    }
    if (!fact) continue
    const key = normalize(fact.text)
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(fact)
  }
  return out
}

export function extractionPrompt(text: string): string {
  return [
    "You keep background notes about the USER for an AI assistant.",
    "Pull out only things worth knowing in later chats: identity, language, preferences, habits, environment, hardware, projects, decisions, constraints.",
    "Rules:",
    "- Ignore questions, one-off requests, and anything about the assistant rather than the user.",
    "- Never output passwords, tokens, API keys, or other secrets.",
    "- Prefer 0 items over low-value items. Max 3 items.",
    "- Each item must be one short standalone sentence in the message's language.",
    "- tags: 1 to 3 lowercase keywords.",
    "- pinned: true only if the user explicitly asks to always remember it.",
    '- epistemic: "asserted" (stated as fact/preference/decision), "intention" (plans or intends), "hypothesis" (speculation: maybe, considering, might), or "uncertain" (unsure). When unsure between asserted and hypothesis, choose hypothesis.',
    'Return ONLY a JSON array, for example [{"text":"...","tags":["..."],"pinned":false,"epistemic":"asserted"}]',
    "MESSAGE:",
    '"""',
    text.slice(0, 4000),
    '"""',
  ].join("\n")
}

// ---------- auto-extract gating ----------

export type ExtractState = { textHash: string; extractedAt: number }

/** Minimum spacing between automatic extractions (extra model calls). */
export const AUTO_EXTRACT_MIN_INTERVAL_MS = 30_000

export function hashExtractText(text: string): string {
  return crypto.createHash("sha256").update(text).digest("hex")
}

function extractStateFile(layout: Layout): string {
  return path.join(layout.dataDir, "extract-state.json")
}

/**
 * Last automatically processed user text, persisted across restarts so a
 * restart does not re-extract the same final message. Best-effort: a
 * missing or corrupt state file simply means "nothing known yet".
 */
export function readExtractState(layout: Layout): ExtractState | undefined {
  try {
    const parsed = JSON.parse(fs.readFileSync(extractStateFile(layout), "utf8"))
    if (
      typeof parsed?.textHash === "string" &&
      typeof parsed?.extractedAt === "number" &&
      Number.isFinite(parsed.extractedAt)
    )
      return { textHash: parsed.textHash, extractedAt: parsed.extractedAt }
  } catch {}
  return undefined
}

export function writeExtractState(layout: Layout, state: ExtractState): void {
  try {
    fs.mkdirSync(layout.dataDir, { recursive: true })
    fs.writeFileSync(extractStateFile(layout), JSON.stringify(state), "utf8")
  } catch {
    // Gating state is best-effort and must never block extraction.
  }
}

/**
 * Whether background auto-extraction should spend a model call on this
 * text: long enough to plausibly contain a durable fact, not the exact
 * text already processed, and not inside the minimum interval since the
 * last automatic extraction.
 */
export function shouldAutoExtract(
  text: string,
  state: ExtractState | undefined,
  now = Date.now(),
): boolean {
  if (text.trim().length < 20) return false
  if (!state) return true
  if (state.textHash === hashExtractText(text.trim())) return false
  return now - state.extractedAt >= AUTO_EXTRACT_MIN_INTERVAL_MS
}
