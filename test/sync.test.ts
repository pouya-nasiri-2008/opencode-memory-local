import { describe, expect, test } from "bun:test"
import crypto from "node:crypto"
import {
  SyncCryptoError,
  SyncKeyError,
  SyncSnapshotError,
  SYNC_PLAIN_FILE_NAME,
  SYNC_PLAIN_FORMAT,
  decryptSyncSnapshot,
  encryptSyncSnapshot,
  formatRecoveryKey,
  generateRecoveryKey,
  keyIdOf,
  mergeSnapshots,
  parsePlainSnapshot,
  parseRecoveryKey,
  serializePlainSnapshot,
  type SyncEnvelope,
} from "../src/sync.ts"
import type { Memory, Store } from "../src/core.ts"

const T0 = 1_700_000_000_000

function mem(id: string, overrides: Partial<Memory> = {}): Memory {
  return {
    id,
    text: `memory ${id}`,
    tags: ["test"],
    pinned: false,
    scope: "global",
    kind: "fact",
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  }
}

function store(...memories: Memory[]): Store {
  return { version: 2, memories }
}

describe("sync recovery keys", () => {
  test("format/parse round-trip and tolerant input", () => {
    const key = crypto.randomBytes(32)
    const encoded = formatRecoveryKey(key)
    expect(encoded).toMatch(/^[A-Z2-7]{4}(?:-[A-Z2-7]{1,4})+$/)
    expect(parseRecoveryKey(encoded).equals(key)).toBe(true)
    expect(parseRecoveryKey(encoded.toLowerCase()).equals(key)).toBe(true)
    expect(parseRecoveryKey(encoded.replace(/-/g, " ")).equals(key)).toBe(true)
  })

  test("generated keys are 32 bytes and differ", () => {
    const a = parseRecoveryKey(generateRecoveryKey())
    const b = parseRecoveryKey(generateRecoveryKey())
    expect(a.length).toBe(32)
    expect(b.length).toBe(32)
    expect(a.equals(b)).toBe(false)
  })

  test("rejects checksum errors, bad characters and wrong length", () => {
    const encoded = formatRecoveryKey(crypto.randomBytes(32))
    // Change one valid Base32 character near the end (checksum area).
    const chars = encoded.split("")
    const last = chars.length - 1
    chars[last] = chars[last] === "A" ? "B" : "A"
    expect(() => parseRecoveryKey(chars.join(""))).toThrow(SyncKeyError)
    expect(() => parseRecoveryKey("ABCD-EFGH")).toThrow(SyncKeyError)
    expect(() => parseRecoveryKey("0000-1111")).toThrow(SyncKeyError)
    expect(() => parseRecoveryKey("")).toThrow(SyncKeyError)
  })

  test("key id is a short deterministic fingerprint", () => {
    const key = crypto.randomBytes(32)
    expect(keyIdOf(key)).toBe(keyIdOf(key))
    expect(keyIdOf(key)).toMatch(/^[0-9a-f]{8}$/)
    expect(keyIdOf(key)).not.toBe(keyIdOf(crypto.randomBytes(32)))
    expect(() => keyIdOf(crypto.randomBytes(16))).toThrow(SyncKeyError)
  })
})

describe("sync envelope encryption", () => {
  const key = crypto.randomBytes(32)

  test("round-trips memories and notes with a fresh IV per encryption", () => {
    const snapshot = store(
      mem("m1", {
        text: "پویا ترجیح می‌دهد پاسخ‌ها کوتاه باشند",
        tags: ["preference", "زبان"],
        kind: "preference",
        pinned: true,
        lastEditedAt: T0 + 5,
        lastConfirmedAt: T0 + 6,
        lastAccessedAt: T0 + 7,
        accessCount: 3,
      }),
      mem("m2", {
        scope: "project",
        project: "C:/repo/demo",
        links: ["m1"],
        prov: {
          origin: "extracted",
          evidence: { quote: "I prefer short answers" },
          corroboratedBy: ["s1"],
          promoted: "corroboration",
        },
        epistemic: "uncertain",
        supersededBy: "m1",
        expiresAt: T0 + 999,
        negativeFeedback: 1,
      }),
      mem("note_network", {
        source: "notes/network.md",
        text: "# Tora min\n- NAS li 192.168.1.20",
        tags: ["note", "network"],
      }),
    )
    const first = encryptSyncSnapshot(snapshot, key)
    const second = encryptSyncSnapshot(snapshot, key)
    expect(first).not.toBe(second)
    expect(first).not.toContain("پویا")
    expect(first).not.toContain("192.168.1.20")
    expect(decryptSyncSnapshot(first, key)).toEqual(snapshot)
    expect(decryptSyncSnapshot(second, key)).toEqual(snapshot)
  })

  test("wrong key is rejected before decryption with a key error", () => {
    const encrypted = encryptSyncSnapshot(
      store(mem("m1", { text: "private" })),
      key,
    )
    expect(() =>
      decryptSyncSnapshot(encrypted, crypto.randomBytes(32)),
    ).toThrow(SyncKeyError)
  })

  test("tampering with ciphertext, tag or header fails closed", () => {
    const encrypted = encryptSyncSnapshot(
      store(mem("m1", { text: "private" })),
      key,
    )
    const envelope = JSON.parse(encrypted) as SyncEnvelope

    const flip = (b64: string) => {
      const buf = Buffer.from(b64, "base64")
      buf[0] ^= 1
      return buf.toString("base64")
    }

    const badData = { ...envelope, data: flip(envelope.data) }
    expect(() => decryptSyncSnapshot(JSON.stringify(badData), key)).toThrow(
      SyncCryptoError,
    )

    const badTag = { ...envelope, tag: flip(envelope.tag) }
    expect(() => decryptSyncSnapshot(JSON.stringify(badTag), key)).toThrow(
      SyncCryptoError,
    )

    const badAad = { ...envelope, keyId: "00000000" }
    expect(() => decryptSyncSnapshot(JSON.stringify(badAad), key)).toThrow(
      SyncKeyError,
    )

    const badVersion = { ...envelope, version: 2 }
    expect(() => decryptSyncSnapshot(JSON.stringify(badVersion), key)).toThrow(
      SyncCryptoError,
    )

    expect(() => decryptSyncSnapshot("not json", key)).toThrow(SyncCryptoError)
    expect(() =>
      decryptSyncSnapshot(JSON.stringify({ ...envelope, iv: "!!!" }), key),
    ).toThrow(SyncCryptoError)
  })

  test("rejects malformed snapshot content even when authenticated", () => {
    const duplicateIds = store(mem("dup"), mem("dup", { text: "second" }))
    const encrypted = encryptSyncSnapshot(duplicateIds, key)
    expect(() => decryptSyncSnapshot(encrypted, key)).toThrow(SyncCryptoError)

    const badShape = {
      version: 2,
      memories: [{ id: "m1", text: "x", createdAt: "bad", updatedAt: T0 }],
    }
    const encryptedBad = encryptSyncSnapshot(
      { version: 2, memories: badShape.memories as any },
      key,
    )
    expect(() => decryptSyncSnapshot(encryptedBad, key)).toThrow(SyncCryptoError)
  })

  test("does not mutate or alias the input store", () => {
    const input = store(mem("m1", { links: ["m2"] }))
    const before = JSON.stringify(input)
    const out = decryptSyncSnapshot(encryptSyncSnapshot(input, key), key)
    expect(JSON.stringify(input)).toBe(before)
    expect(out).toEqual(input)
    expect(out.memories[0]).not.toBe(input.memories[0])
  })
})

describe("three-way sync merge", () => {
  test("identical stores are unchanged and keep local-only fields", () => {
    const base = store(mem("m1", { text: "hello" }))
    const local = store(
      mem("m1", { text: "hello", lastAccessedAt: T0 + 10, accessCount: 4 }),
    )
    const remote = store(mem("m1", { text: "hello" }))
    const res = mergeSnapshots(base, local, remote)
    expect(res.conflicts).toEqual([])
    expect(res.stats.unchanged).toBe(1)
    expect(res.store.memories).toHaveLength(1)
    expect(res.store.memories[0].lastAccessedAt).toBe(T0 + 10)
    expect(res.store.memories[0].accessCount).toBe(4)
  })

  test("one-sided additions both survive in deterministic order", () => {
    const local = store(mem("l1", { createdAt: T0 + 2 }))
    const remote = store(mem("r1", { createdAt: T0 + 1 }))
    const res = mergeSnapshots(store(), local, remote)
    expect(res.store.memories.map((m) => m.id)).toEqual(["r1", "l1"])
    expect(res.stats.fromLocal).toBe(1)
    expect(res.stats.fromRemote).toBe(1)
    // Same merge with sides swapped yields the same merged store.
    const swapped = mergeSnapshots(store(), remote, local)
    expect(swapped.store).toEqual(res.store)
  })

  test("remote update wins when local is unchanged, preserving local rehearsal fields", () => {
    const base = store(mem("m1", { text: "old" }))
    const local = store(
      mem("m1", { text: "old", lastAccessedAt: T0 + 50, accessCount: 9 }),
    )
    const remote = store(mem("m1", { text: "new", updatedAt: T0 + 100 }))
    const res = mergeSnapshots(base, local, remote)
    expect(res.conflicts).toEqual([])
    expect(res.stats.fromRemote).toBe(1)
    expect(res.store.memories[0].text).toBe("new")
    expect(res.store.memories[0].updatedAt).toBe(T0 + 100)
    expect(res.store.memories[0].lastAccessedAt).toBe(T0 + 50)
    expect(res.store.memories[0].accessCount).toBe(9)
    // Inputs are untouched.
    expect(local.memories[0].text).toBe("old")
    expect(remote.memories[0].text).toBe("new")
  })

  test("local edit wins when remote is unchanged", () => {
    const base = store(mem("m1", { text: "old" }))
    const local = store(mem("m1", { text: "local edit", updatedAt: T0 + 20 }))
    const remote = store(mem("m1", { text: "old" }))
    const res = mergeSnapshots(base, local, remote)
    expect(res.conflicts).toEqual([])
    expect(res.stats.fromLocal).toBe(1)
    expect(res.store.memories[0].text).toBe("local edit")
  })

  test("a local rehearsal read alone never creates a conflict or overwrites remote", () => {
    const base = store(mem("m1", { text: "old" }))
    const local = store(
      mem("m1", { text: "old", lastAccessedAt: T0 + 99, accessCount: 11 }),
    )
    const remote = store(mem("m1", { text: "remote new", updatedAt: T0 + 5 }))
    const res = mergeSnapshots(base, local, remote)
    expect(res.stats.conflicts).toBe(0)
    expect(res.conflicts).toEqual([])
    expect(res.store.memories[0].text).toBe("remote new")
    expect(res.store.memories[0].lastAccessedAt).toBe(T0 + 99)
    expect(res.store.memories[0].accessCount).toBe(11)
  })

  test("deletions propagate only when the other side is unchanged", () => {
    const base = store(mem("m1", { text: "keep?" }))
    const remoteDeleted = mergeSnapshots(base, base, store())
    expect(remoteDeleted.store.memories).toEqual([])
    expect(remoteDeleted.stats.deleted).toBe(1)
    expect(remoteDeleted.conflicts).toEqual([])

    const localDeleted = mergeSnapshots(base, store(), base)
    expect(localDeleted.store.memories).toEqual([])
    expect(localDeleted.stats.deleted).toBe(1)
    expect(localDeleted.conflicts).toEqual([])

    const bothDeleted = mergeSnapshots(base, store(), store())
    expect(bothDeleted.store.memories).toEqual([])
    expect(bothDeleted.stats.deleted).toBe(1)
    expect(bothDeleted.conflicts).toEqual([])
  })

  test("remote deletion vs local edit keeps the edited record and reports a conflict", () => {
    const base = store(mem("m1", { text: "old" }))
    const local = store(mem("m1", { text: "edited", updatedAt: T0 + 10 }))
    const res = mergeSnapshots(base, local, store())
    expect(res.store.memories[0].text).toBe("edited")
    expect(res.stats.fromLocal).toBe(1)
    expect(res.stats.conflicts).toBe(1)
    expect(res.conflicts).toEqual([
      {
        id: "m1",
        reason: "remote-deleted-local-edited",
        winner: "local",
        local: expect.objectContaining({ text: "edited" }),
        remote: null,
      },
    ])
  })

  test("local deletion vs remote edit preserves the remote edit and reports a conflict", () => {
    const base = store(mem("m1", { text: "old" }))
    const local = store()
    const remote = store(mem("m1", { text: "remote edit", updatedAt: T0 + 10 }))
    const res = mergeSnapshots(base, local, remote)
    expect(res.store.memories[0].text).toBe("remote edit")
    expect(res.store.memories[0].lastAccessedAt).toBeUndefined()
    expect(res.stats.fromRemote).toBe(1)
    expect(res.stats.conflicts).toBe(1)
    expect(res.conflicts[0]).toMatchObject({
      id: "m1",
      reason: "local-deleted-remote-edited",
      winner: "remote",
      local: null,
    })
  })

  test("both-edited conflict picks newer updatedAt and retains both variants", () => {
    const base = store(mem("m1", { text: "old" }))
    const local = store(
      mem("m1", { text: "local", updatedAt: T0 + 20 }),
    )
    const remote = store(
      mem("m1", {
        text: "remote",
        updatedAt: T0 + 30,
        lastAccessedAt: T0 + 999,
        accessCount: 7,
      }),
    )
    const res = mergeSnapshots(base, local, remote)
    expect(res.store.memories[0].text).toBe("remote")
    expect(res.store.memories[0].lastAccessedAt).toBeUndefined()
    expect(res.store.memories[0].accessCount).toBeUndefined()
    expect(res.stats.fromRemote).toBe(1)
    expect(res.stats.conflicts).toBe(1)
    expect(res.conflicts[0]).toMatchObject({
      id: "m1",
      reason: "both-edited",
      winner: "remote",
      local: { text: "local" },
      remote: { text: "remote" },
    })
  })

  test("newer freshness marker breaks an updatedAt tie deterministically", () => {
    const base = store(mem("m1", { text: "old" }))
    const local = store(
      mem("m1", {
        text: "local",
        updatedAt: T0 + 20,
        lastEditedAt: T0 + 100,
      }),
    )
    const remote = store(
      mem("m1", {
        text: "remote",
        updatedAt: T0 + 20,
        lastEditedAt: T0 + 50,
      }),
    )
    const res = mergeSnapshots(base, local, remote)
    expect(res.conflicts[0].winner).toBe("local")
    expect(res.store.memories[0].text).toBe("local")
  })

  test("complete timestamp tie uses a symmetric deterministic content tie-break", () => {
    const base = store(mem("m1", { text: "old" }))
    const a = store(mem("m1", { text: "alpha", updatedAt: T0 + 20 }))
    const b = store(mem("m1", { text: "beta", updatedAt: T0 + 20 }))
    const ab = mergeSnapshots(base, a, b)
    const ba = mergeSnapshots(base, b, a)
    expect(ab.store.memories[0].text).toBe(ba.store.memories[0].text)
    expect(ab.conflicts.length).toBe(1)
    expect(ba.conflicts.length).toBe(1)
    expect(ab.conflicts[0].winner).not.toBe(ba.conflicts[0].winner)
    // The losing variant is always available in the conflict record.
    const winnerText = ab.store.memories[0].text
    expect([
      ab.conflicts[0].local?.text,
      ab.conflicts[0].remote?.text,
    ]).toContain(winnerText)
  })

  test("both sides making the same edit is not a conflict", () => {
    const base = store(mem("m1", { text: "old" }))
    const edited = mem("m1", { text: "same edit", updatedAt: T0 + 20 })
    const res = mergeSnapshots(base, store(edited), store(edited))
    expect(res.store.memories[0].text).toBe("same edit")
    expect(res.conflicts).toEqual([])
    expect(res.stats.conflicts).toBe(0)
  })

  test("first sync without base performs a safe two-way merge", () => {
    const shared = mem("s1", { text: "shared" })
    const local = store(
      shared,
      mem("l1", { text: "only local", createdAt: T0 + 1 }),
      mem("c1", { text: "local conflict", updatedAt: T0 + 10 }),
    )
    const remote = store(
      shared,
      mem("r1", { text: "only remote", createdAt: T0 + 2 }),
      mem("c1", { text: "remote conflict", updatedAt: T0 + 20 }),
    )
    const res = mergeSnapshots(null, local, remote)
    expect(res.store.memories.map((m) => m.id)).toEqual([
      "c1",
      "s1",
      "l1",
      "r1",
    ])
    expect(res.store.memories.find((m) => m.id === "c1")?.text).toBe(
      "remote conflict",
    )
    expect(res.stats.conflicts).toBe(1)
    expect(res.stats.fromLocal).toBe(1)
    expect(res.stats.fromRemote).toBe(2)
  })

  test("remote-only new records never import another device's rehearsal stats", () => {
    const remote = store(
      mem("r1", {
        text: "new",
        lastAccessedAt: T0 + 555,
        accessCount: 12,
      }),
    )
    const res = mergeSnapshots(store(), store(), remote)
    expect(res.store.memories[0].text).toBe("new")
    expect(res.store.memories[0].lastAccessedAt).toBeUndefined()
    expect(res.store.memories[0].accessCount).toBeUndefined()
  })

  test("differing local-only stats do not hide a remote deletion", () => {
    const base = store(mem("m1", { text: "x" }))
    const local = store(
      mem("m1", { text: "x", lastAccessedAt: T0 + 1, accessCount: 2 }),
    )
    const res = mergeSnapshots(base, local, store())
    expect(res.store.memories).toEqual([])
    expect(res.stats.deleted).toBe(1)
  })

  test("merge is deterministic across runs and does not mutate inputs", () => {
    const base = store(mem("m1", { text: "base" }), mem("m2", { text: "same" }))
    const local = store(
      mem("m1", { text: "local", updatedAt: T0 + 40 }),
      mem("m2", { text: "same" }),
      mem("m3", { text: "local add", createdAt: T0 + 1 }),
    )
    const remote = store(
      mem("m1", { text: "remote", updatedAt: T0 + 30 }),
      mem("m2", { text: "same" }),
      mem("m4", { text: "remote add", createdAt: T0 + 2 }),
    )
    const snap = JSON.stringify([base, local, remote])
    const first = mergeSnapshots(base, local, remote)
    const second = mergeSnapshots(base, local, remote)
    expect(first).toEqual(second)
    expect(JSON.stringify([base, local, remote])).toBe(snap)
    expect(first.store.memories.map((m) => m.id)).toEqual([
      "m1",
      "m2",
      "m3",
      "m4",
    ])
  })
})

describe("plain (standard, no-key) sync snapshots", () => {
  test("serialize/parse round-trips the store with the format marker", () => {
    const snapshot = store(
      mem("m1", {
        text: "plain snapshot survives a round trip",
        tags: ["a", "b"],
        kind: "decision",
        pinned: true,
      }),
      mem("note_network", {
        source: "notes/network.md",
        text: "# Net\n- NAS",
      }),
    )
    const raw = serializePlainSnapshot(snapshot)
    const parsed = JSON.parse(raw)
    expect(parsed.format).toBe(SYNC_PLAIN_FORMAT)
    expect(parsed.version).toBe(2)
    expect(Array.isArray(parsed.memories)).toBe(true)
    expect(parsePlainSnapshot(raw)).toEqual(snapshot)
    expect(SYNC_PLAIN_FILE_NAME).toBe("opencode-memory-sync.json")
  })

  test("rejects foreign formats, bad JSON and corrupt records", () => {
    expect(() => parsePlainSnapshot("not json")).toThrow(SyncSnapshotError)
    expect(() =>
      parsePlainSnapshot(
        JSON.stringify({ format: "something-else", version: 2, memories: [] }),
      ),
    ).toThrow(SyncSnapshotError)
    expect(() =>
      parsePlainSnapshot(
        JSON.stringify({ format: SYNC_PLAIN_FORMAT, version: 1, memories: [] }),
      ),
    ).toThrow(SyncSnapshotError)
    expect(() =>
      parsePlainSnapshot(
        JSON.stringify({
          format: SYNC_PLAIN_FORMAT,
          version: 2,
          memories: [mem("dup"), mem("dup", { text: "second" })],
        }),
      ),
    ).toThrow(SyncSnapshotError)
    // An encrypted envelope is not a plain snapshot and must not parse as one.
    const key = crypto.randomBytes(32)
    expect(() =>
      parsePlainSnapshot(encryptSyncSnapshot(store(mem("m1")), key)),
    ).toThrow(SyncSnapshotError)
  })

  test("plain and encrypted forms carry identical validated records", () => {
    const snapshot = store(
      mem("m1", { text: "same record, two envelopes" }),
    )
    const key = crypto.randomBytes(32)
    expect(parsePlainSnapshot(serializePlainSnapshot(snapshot))).toEqual(
      decryptSyncSnapshot(encryptSyncSnapshot(snapshot, key), key),
    )
  })
})
