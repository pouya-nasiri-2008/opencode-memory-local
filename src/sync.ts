import crypto from "node:crypto"
import zlib from "node:zlib"
import { coerceMemory, type Memory, type Store } from "./core.ts"

// Pure, network-free core for optional encrypted cloud sync. See
// SYNC-DESIGN.md. Nothing here touches the store files, OAuth or the network;
// the command/provider layers build on these functions.

export const SYNC_ENVELOPE_VERSION = 1
export const SYNC_KEY_BYTES = 32
const SYNC_ALG = "AES-256-GCM"
const NODE_ALG = "aes-256-gcm"
const IV_BYTES = 12
const TAG_BYTES = 16
const RECOVERY_CHECKSUM_BYTES = 4
const RECOVERY_PAYLOAD_BYTES = SYNC_KEY_BYTES + RECOVERY_CHECKSUM_BYTES
const MAX_SNAPSHOT_BYTES = 64 * 1024 * 1024
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"

export class SyncCryptoError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "SyncCryptoError"
  }
}

export class SyncKeyError extends SyncCryptoError {
  constructor(message: string) {
    super(message)
    this.name = "SyncKeyError"
  }
}

export type SyncEnvelope = {
  version: 1
  alg: "AES-256-GCM"
  keyId: string
  iv: string
  tag: string
  data: string
}

export type SyncConflictReason =
  | "both-edited"
  | "remote-deleted-local-edited"
  | "local-deleted-remote-edited"

export type SyncConflict = {
  id: string
  reason: SyncConflictReason
  winner: "local" | "remote"
  local: Memory | null
  remote: Memory | null
}

export type MergeStats = {
  fromLocal: number
  fromRemote: number
  unchanged: number
  deleted: number
  conflicts: number
}

export type MergeResult = {
  store: Store
  conflicts: SyncConflict[]
  stats: MergeStats
}

function assertKey(key: Buffer): void {
  if (!Buffer.isBuffer(key) || key.length !== SYNC_KEY_BYTES)
    throw new SyncKeyError(`Sync key must be ${SYNC_KEY_BYTES} bytes.`)
}

function recoveryChecksum(key: Buffer): Buffer {
  return crypto
    .createHash("sha256")
    .update("opencode-memory-sync:recovery-key:")
    .update(key)
    .digest()
    .subarray(0, RECOVERY_CHECKSUM_BYTES)
}

function base32Encode(buf: Buffer): string {
  let bits = 0
  let value = 0
  let out = ""
  for (const byte of buf) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31]
  return out
}

function base32Decode(input: string): Buffer {
  let bits = 0
  let value = 0
  const bytes: number[] = []
  for (const ch of input) {
    const idx = BASE32.indexOf(ch)
    if (idx < 0) throw new Error("invalid base32 character")
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  if (bits > 0 && (value & ((1 << bits) - 1)) !== 0)
    throw new Error("invalid base32 padding")
  return Buffer.from(bytes)
}

/** Key fingerprint stored in envelopes so devices can report a wrong key. */
export function keyIdOf(key: Buffer): string {
  assertKey(key)
  return crypto.createHash("sha256").update(key).digest("hex").slice(0, 8)
}

/** Generate a random 256-bit sync key, rendered as a recovery-key string. */
export function generateRecoveryKey(): string {
  return formatRecoveryKey(crypto.randomBytes(SYNC_KEY_BYTES))
}

/** Render a key as grouped Base32 with a checksum for typo detection. */
export function formatRecoveryKey(key: Buffer): string {
  assertKey(key)
  const payload = Buffer.concat([key, recoveryChecksum(key)])
  const encoded = base32Encode(payload)
  return encoded.match(/.{1,4}/g)!.join("-")
}

/** Parse a recovery key; spaces/hyphens/case are ignored, checksum verified. */
export function parseRecoveryKey(input: string): Buffer {
  if (typeof input !== "string")
    throw new SyncKeyError("Recovery key must be text.")
  const clean = input.trim().toUpperCase().replace(/[\s-]+/g, "")
  if (!clean) throw new SyncKeyError("Recovery key is empty.")
  let payload: Buffer
  try {
    payload = base32Decode(clean)
  } catch {
    throw new SyncKeyError(
      "Invalid recovery key: use the letters A-Z and digits 2-7 shown at setup.",
    )
  }
  if (payload.length !== RECOVERY_PAYLOAD_BYTES)
    throw new SyncKeyError("Invalid recovery key: wrong length.")
  const key = payload.subarray(0, SYNC_KEY_BYTES)
  const checksum = payload.subarray(SYNC_KEY_BYTES)
  if (!crypto.timingSafeEqual(checksum, recoveryChecksum(key)))
    throw new SyncKeyError("Invalid recovery key: checksum mismatch.")
  return Buffer.from(key)
}

function envelopeAad(keyId: string): Buffer {
  return Buffer.from(
    `opencode-memory-sync:v${SYNC_ENVELOPE_VERSION}:${SYNC_ALG}:${keyId}`,
    "utf8",
  )
}

/**
 * Encrypt a store snapshot into a self-describing envelope. The plaintext is
 * gzipped before AES-256-GCM so Drive only sees ciphertext and an approximate
 * size. A fresh random IV is generated for every call.
 */
export function encryptSyncSnapshot(store: Store, key: Buffer): string {
  assertKey(key)
  const keyId = keyIdOf(key)
  const snapshot = { version: 2, memories: store.memories }
  const compressed = zlib.gzipSync(
    Buffer.from(JSON.stringify(snapshot), "utf8"),
  )
  const iv = crypto.randomBytes(IV_BYTES)
  const cipher = crypto.createCipheriv(NODE_ALG, key, iv)
  cipher.setAAD(envelopeAad(keyId))
  const data = Buffer.concat([cipher.update(compressed), cipher.final()])
  const tag = cipher.getAuthTag()
  const envelope: SyncEnvelope = {
    version: SYNC_ENVELOPE_VERSION,
    alg: SYNC_ALG,
    keyId,
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    data: data.toString("base64"),
  }
  return JSON.stringify(envelope)
}

function decodeBase64Field(value: unknown, name: string): Buffer {
  if (typeof value !== "string" || value.length === 0)
    throw new SyncCryptoError(`Corrupt sync snapshot: missing ${name}.`)
  if (value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value))
    throw new SyncCryptoError(`Corrupt sync snapshot: invalid ${name}.`)
  return Buffer.from(value, "base64")
}

/** Decrypt and validate a remote snapshot; tampering or a wrong key fails. */
export function decryptSyncSnapshot(raw: string, key: Buffer): Store {
  assertKey(key)
  let parsed: any
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new SyncCryptoError("Sync snapshot is not valid JSON.")
  }
  if (
    !parsed ||
    typeof parsed !== "object" ||
    parsed.version !== SYNC_ENVELOPE_VERSION ||
    parsed.alg !== SYNC_ALG
  )
    throw new SyncCryptoError("Unsupported sync snapshot format.")
  if (typeof parsed.keyId !== "string" || parsed.keyId.length !== 8)
    throw new SyncCryptoError("Corrupt sync snapshot: invalid key id.")
  if (parsed.keyId !== keyIdOf(key))
    throw new SyncKeyError("Wrong recovery key for this sync snapshot.")
  const iv = decodeBase64Field(parsed.iv, "iv")
  const tag = decodeBase64Field(parsed.tag, "tag")
  const data = decodeBase64Field(parsed.data, "data")
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES)
    throw new SyncCryptoError("Corrupt sync snapshot: invalid iv or tag.")
  let compressed: Buffer
  try {
    const decipher = crypto.createDecipheriv(NODE_ALG, key, iv)
    decipher.setAAD(envelopeAad(parsed.keyId))
    decipher.setAuthTag(tag)
    compressed = Buffer.concat([decipher.update(data), decipher.final()])
  } catch {
    throw new SyncCryptoError(
      "Could not decrypt sync snapshot: corrupted data or wrong key.",
    )
  }
  let snapshot: unknown
  try {
    const plain = zlib.gunzipSync(compressed, {
      maxOutputLength: MAX_SNAPSHOT_BYTES,
    } as any)
    snapshot = JSON.parse(plain.toString("utf8"))
  } catch {
    throw new SyncCryptoError(
      "Corrupt sync snapshot: could not decompress encrypted data.",
    )
  }
  return validateSyncSnapshot(snapshot)
}

export function validateSyncSnapshot(raw: any): Store {
  if (
    !raw ||
    typeof raw !== "object" ||
    raw.version !== 2 ||
    !Array.isArray(raw.memories)
  )
    throw new SyncCryptoError("Unsupported sync snapshot content.")
  const ids = new Set<string>()
  const memories: Memory[] = []
  for (const entry of raw.memories) {
    if (
      !entry ||
      typeof entry !== "object" ||
      typeof entry.id !== "string" ||
      !entry.id ||
      typeof entry.text !== "string"
    )
      throw new SyncCryptoError(
        "Corrupt sync snapshot: invalid memory record.",
      )
    if (ids.has(entry.id))
      throw new SyncCryptoError("Corrupt sync snapshot: duplicate memory id.")
    if (!Number.isFinite(entry.createdAt) || !Number.isFinite(entry.updatedAt))
      throw new SyncCryptoError(
        "Corrupt sync snapshot: invalid memory timestamps.",
      )
    const mem = coerceMemory(entry)
    if (!mem)
      throw new SyncCryptoError(
        "Corrupt sync snapshot: invalid memory record.",
      )
    ids.add(mem.id)
    memories.push(mem)
  }
  return { version: 2, memories }
}

// ---------- standard (plain, no-key) snapshot ----------
//
// Standard cloud mode (owner decision 2026-12-19): the snapshot is plain JSON
// protected by Google-account access, TLS and Drive encryption — explicitly
// NOT end-to-end encrypted. The encrypted envelope above remains the optional
// private mode. Both forms carry the same validated memory records.

export const SYNC_PLAIN_FORMAT = "opencode-memory-sync"
export const SYNC_PLAIN_FILE_NAME = "opencode-memory-sync.json"
export const SYNC_ENCRYPTED_FILE_NAME = "opencode-memory-sync.enc"

export class SyncSnapshotError extends SyncCryptoError {
  constructor(message: string) {
    super(message)
    this.name = "SyncSnapshotError"
  }
}

/** Serialize a store as the standard plain sync snapshot. */
export function serializePlainSnapshot(store: Store): string {
  return JSON.stringify({
    format: SYNC_PLAIN_FORMAT,
    version: 2,
    memories: store.memories,
  })
}

/** Parse and validate a standard plain sync snapshot. */
export function parsePlainSnapshot(raw: string): Store {
  let parsed: any
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new SyncSnapshotError("Sync snapshot is not valid JSON.")
  }
  if (
    !parsed ||
    typeof parsed !== "object" ||
    parsed.format !== SYNC_PLAIN_FORMAT ||
    parsed.version !== 2 ||
    !Array.isArray(parsed.memories)
  )
    throw new SyncSnapshotError("Unsupported sync snapshot format.")
  try {
    return validateSyncSnapshot({ version: 2, memories: parsed.memories })
  } catch (err) {
    if (err instanceof SyncCryptoError)
      throw new SyncSnapshotError(err.message)
    throw err
  }
}

function cloneMemory(m: Memory): Memory {
  return JSON.parse(JSON.stringify(m)) as Memory
}

function withLocalFields(remote: Memory, local: Memory | undefined): Memory {
  const copy = cloneMemory(remote)
  delete copy.lastAccessedAt
  delete copy.accessCount
  if (local?.lastAccessedAt !== undefined)
    copy.lastAccessedAt = local.lastAccessedAt
  if (local?.accessCount !== undefined) copy.accessCount = local.accessCount
  return copy
}

function stableValue(value: any): any {
  if (Array.isArray(value)) return value.map(stableValue)
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value).sort()) {
      const nested = value[key]
      if (nested !== undefined) out[key] = stableValue(nested)
    }
    return out
  }
  return value
}

// Canonical content signature: all fields except per-device rehearsal stats,
// with stable object key order independent of JSON serialization order.
function contentSignature(m: Memory): string {
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(m).sort()) {
    if (key === "lastAccessedAt" || key === "accessCount") continue
    const value = (m as any)[key]
    if (value !== undefined) out[key] = stableValue(value)
  }
  return JSON.stringify(out)
}

function contentHash(m: Memory): string {
  return crypto.createHash("sha256").update(contentSignature(m)).digest("hex")
}

function newerSide(local: Memory, remote: Memory): "local" | "remote" {
  const left = [local.updatedAt ?? 0, local.lastEditedAt ?? 0, local.lastConfirmedAt ?? 0]
  const right = [
    remote.updatedAt ?? 0,
    remote.lastEditedAt ?? 0,
    remote.lastConfirmedAt ?? 0,
  ]
  for (let i = 0; i < left.length; i++) {
    if (left[i] > right[i]) return "local"
    if (left[i] < right[i]) return "remote"
  }
  const lh = contentHash(local)
  const rh = contentHash(remote)
  if (lh === rh) return "local"
  return lh > rh ? "local" : "remote"
}

type IndexedMemory = { memory: Memory; sig: string }

function indexStore(store: Store | null | undefined): Map<string, IndexedMemory> {
  const map = new Map<string, IndexedMemory>()
  for (const memory of store?.memories ?? []) {
    if (!memory || typeof memory.id !== "string") continue
    map.set(memory.id, { memory, sig: contentSignature(memory) })
  }
  return map
}

/**
 * Three-way merge of base (last synced snapshot), local and remote stores.
 * Pass base=null for a first sync without shared history (two-way merge).
 *
 * - Content equality ignores per-device lastAccessedAt/accessCount.
 * - One-sided changes win; deletion propagates when the other side is
 *   unchanged.
 * - When both sides changed differently, the newer record wins; the losing
 *   variant is reported in `conflicts` so callers can retain it locally.
 * - If one side deleted and the other edited, the edit is kept (never lose
 *   edited content silently) and a conflict is reported.
 */
export function mergeSnapshots(
  base: Store | null | undefined,
  local: Store,
  remote: Store,
): MergeResult {
  const baseMap = indexStore(base)
  const localMap = indexStore(local)
  const remoteMap = indexStore(remote)
  const ids = new Set<string>([
    ...baseMap.keys(),
    ...localMap.keys(),
    ...remoteMap.keys(),
  ])
  const merged = new Map<string, Memory>()
  const conflicts: SyncConflict[] = []
  const stats: MergeStats = {
    fromLocal: 0,
    fromRemote: 0,
    unchanged: 0,
    deleted: 0,
    conflicts: 0,
  }

  for (const id of ids) {
    const b = baseMap.get(id)
    const l = localMap.get(id)
    const r = remoteMap.get(id)
    const sb = b?.sig
    const sl = l?.sig
    const sr = r?.sig

    // Same content on both devices (or both made the same edit).
    if (sl !== undefined && sl === sr) {
      merged.set(id, cloneMemory(l!.memory))
      stats.unchanged++
      continue
    }

    const localChanged = sl !== sb
    const remoteChanged = sr !== sb

    if (!localChanged && !remoteChanged) {
      if (l) {
        merged.set(id, cloneMemory(l.memory))
        stats.unchanged++
      }
      continue
    }

    if (localChanged && !remoteChanged) {
      if (l) {
        merged.set(id, cloneMemory(l.memory))
        stats.fromLocal++
      } else {
        stats.deleted++
      }
      continue
    }

    if (!localChanged && remoteChanged) {
      if (r) {
        merged.set(id, withLocalFields(r.memory, l?.memory))
        stats.fromRemote++
      } else {
        stats.deleted++
      }
      continue
    }

    // Both sides changed relative to base and their contents differ.
    if (!l && !r) {
      stats.deleted++
      continue
    }
    if (l && !r) {
      // Remote deleted while local edited/added: keep local, report conflict.
      merged.set(id, cloneMemory(l.memory))
      stats.fromLocal++
      stats.conflicts++
      conflicts.push({
        id,
        reason: "remote-deleted-local-edited",
        winner: "local",
        local: cloneMemory(l.memory),
        remote: null,
      })
      continue
    }
    if (!l && r) {
      // Local deleted while remote edited/added: keep remote, report conflict.
      merged.set(id, withLocalFields(r.memory, undefined))
      stats.fromRemote++
      stats.conflicts++
      conflicts.push({
        id,
        reason: "local-deleted-remote-edited",
        winner: "remote",
        local: null,
        remote: cloneMemory(r.memory),
      })
      continue
    }

    const side = newerSide(l!.memory, r!.memory)
    if (side === "local") {
      merged.set(id, cloneMemory(l!.memory))
      stats.fromLocal++
    } else {
      merged.set(id, withLocalFields(r!.memory, l!.memory))
      stats.fromRemote++
    }
    stats.conflicts++
    conflicts.push({
      id,
      reason: "both-edited",
      winner: side,
      local: cloneMemory(l!.memory),
      remote: cloneMemory(r!.memory),
    })
  }

  const memories = Array.from(merged.values()).sort((a, b) => {
    const byCreated = (a.createdAt ?? 0) - (b.createdAt ?? 0)
    if (byCreated !== 0) return byCreated
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
  return { store: { version: 2, memories }, conflicts, stats }
}
