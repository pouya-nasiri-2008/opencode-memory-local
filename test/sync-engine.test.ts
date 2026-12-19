import { describe, expect, test } from "bun:test"
import fs from "node:fs/promises"
import fss from "node:fs"
import os from "node:os"
import path from "node:path"
import {
  closeStoreConnections,
  createLayout,
  ensureLayout,
  readStore,
  syncNotes,
  writeStore,
  type Layout,
  type Memory,
} from "../src/core.ts"
import {
  SyncEngineError,
  clearGoogleToken,
  cloudLoginStart,
  cloudLoginWait,
  cloudPull,
  cloudPurge,
  cloudPush,
  cloudStatus,
  cloudSync,
  detectSyncFolders,
  joinPrivate,
  loadBase,
  loadConflicts,
  loadGoogleToken,
  saveGoogleToken,
  setSyncFolder,
  setupPrivate,
  type SyncEngineConfig,
} from "../src/sync-engine.ts"
import {
  SYNC_ENCRYPTED_FILE_NAME,
  SYNC_PLAIN_FILE_NAME,
  SyncKeyError,
  decryptSyncSnapshot,
  generateRecoveryKey,
  parsePlainSnapshot,
  parseRecoveryKey,
} from "../src/sync.ts"
import { GOOGLE_DRIVE_APPDATA_SCOPE } from "../src/sync-provider.ts"
import { FakeGoogle } from "./fake-google.ts"

// Engine tests simulate two devices with two data dirs sharing one sync
// transport (temp folder or fake Google). Fully offline.

const T0 = 1_700_000_000_000
const CLIENT = { clientId: "test-client", clientSecret: "test-secret" }

function mem(
  id: string,
  text: string,
  overrides: Partial<Memory> = {},
): Memory {
  return {
    id,
    text,
    tags: ["test"],
    pinned: false,
    scope: "global",
    kind: "fact",
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  }
}

function makeLayout(dir: string): Layout {
  const layout = createLayout({ dataDir: dir })
  ensureLayout(layout)
  return layout
}

function seed(layout: Layout, memories: Memory[]): void {
  writeStore(layout, { version: 2, memories })
}

function texts(layout: Layout): string[] {
  return readStore(layout)
    .memories.map((m) => m.text)
    .sort()
}

async function withRoot<T>(fn: (root: string) => Promise<T>): Promise<T> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "memsync-engine-"))
  try {
    return await fn(root)
  } finally {
    closeStoreConnections()
    await fs.rm(root, { recursive: true, force: true })
  }
}

describe("folder sync (two simulated devices)", () => {
  test("first sync pushes; second device pulls the same memories", async () => {
    await withRoot(async (root) => {
      const shared = path.join(root, "shared")
      const a = makeLayout(path.join(root, "a"))
      const b = makeLayout(path.join(root, "b"))
      const config: SyncEngineConfig = { folder: shared }

      seed(a, [mem("m1", "from A")])
      const first = await cloudSync(a, config)
      expect(first.action).toBe("sync")
      expect(first.conflicts).toEqual([])
      const remoteText = await fs.readFile(
        path.join(shared, SYNC_PLAIN_FILE_NAME),
        "utf8",
      )
      expect(
        parsePlainSnapshot(remoteText).memories.map((m) => m.text),
      ).toEqual(["from A"])

      await cloudSync(b, config)
      expect(texts(b)).toEqual(["from A"])
    })
  })

  test("concurrent edits to different records merge without conflicts", async () => {
    await withRoot(async (root) => {
      const shared = path.join(root, "shared")
      const a = makeLayout(path.join(root, "a"))
      const b = makeLayout(path.join(root, "b"))
      const config: SyncEngineConfig = { folder: shared }
      const base = mem("m1", "shared base")

      seed(a, [base])
      await cloudSync(a, config)
      await cloudSync(b, config)

      seed(a, [base, mem("ma", "only A", { createdAt: T0 + 1 })])
      seed(b, [base, mem("mb", "only B", { createdAt: T0 + 2 })])
      await cloudSync(a, config)
      const mergedB = await cloudSync(b, config)
      expect(mergedB.conflicts).toEqual([])
      expect(texts(b)).toEqual(["only A", "only B", "shared base"])

      await cloudSync(a, config)
      expect(texts(a)).toEqual(["only A", "only B", "shared base"])
    })
  })

  test("same-record concurrent edit keeps the newer version and records the loser", async () => {
    await withRoot(async (root) => {
      const shared = path.join(root, "shared")
      const a = makeLayout(path.join(root, "a"))
      const b = makeLayout(path.join(root, "b"))
      const config: SyncEngineConfig = { folder: shared }

      seed(a, [mem("m1", "v1", { updatedAt: T0 })])
      await cloudSync(a, config)
      await cloudSync(b, config)

      seed(a, [mem("m1", "A newer", { updatedAt: T0 + 2000 })])
      await cloudSync(a, config)
      seed(b, [mem("m1", "B older", { updatedAt: T0 + 1000 })])
      const outcome = await cloudSync(b, config)

      expect(texts(b)).toEqual(["A newer"])
      expect(outcome.conflicts).toHaveLength(1)
      expect(outcome.conflicts[0]).toMatchObject({
        id: "m1",
        reason: "both-edited",
        winner: "remote",
      })
      const recorded = loadConflicts(b)
      expect(recorded).toHaveLength(1)
      expect(recorded[0].local?.text).toBe("B older")
      expect(recorded[0].remote?.text).toBe("A newer")
    })
  })

  test("missing remote with an existing base refuses instead of wiping local data", async () => {
    await withRoot(async (root) => {
      const shared = path.join(root, "shared")
      const a = makeLayout(path.join(root, "a"))
      const config: SyncEngineConfig = { folder: shared }

      seed(a, [mem("m1", "precious")])
      await cloudSync(a, config)
      await fs.rm(path.join(shared, SYNC_PLAIN_FILE_NAME))

      await expect(cloudSync(a, config)).rejects.toBeInstanceOf(
        SyncEngineError,
      )
      expect(texts(a)).toEqual(["precious"])
    })
  })

  test("pull applies remote changes locally without pushing back", async () => {
    await withRoot(async (root) => {
      const shared = path.join(root, "shared")
      const a = makeLayout(path.join(root, "a"))
      const b = makeLayout(path.join(root, "b"))
      const config: SyncEngineConfig = { folder: shared }

      seed(a, [mem("m1", "from A")])
      await cloudPush(a, config)
      const remoteBefore = await fs.readFile(
        path.join(shared, SYNC_PLAIN_FILE_NAME),
        "utf8",
      )

      seed(b, [mem("m2", "only on B")])
      const pulled = await cloudPull(b, config)
      expect(pulled.action).toBe("pull")
      expect(texts(b)).toEqual(["from A", "only on B"])
      const remoteAfterPull = await fs.readFile(
        path.join(shared, SYNC_PLAIN_FILE_NAME),
        "utf8",
      )
      expect(remoteAfterPull).toBe(remoteBefore)

      await cloudSync(b, config)
      const remoteAfterSync = await fs.readFile(
        path.join(shared, SYNC_PLAIN_FILE_NAME),
        "utf8",
      )
      expect(
        parsePlainSnapshot(remoteAfterSync)
          .memories.map((m) => m.text)
          .sort(),
      ).toEqual(["from A", "only on B"])
    })
  })

  test("purge deletes the remote snapshot and resets base; local memories survive", async () => {
    await withRoot(async (root) => {
      const shared = path.join(root, "shared")
      const a = makeLayout(path.join(root, "a"))
      const config: SyncEngineConfig = { folder: shared }

      seed(a, [mem("m1", "keep me")])
      await cloudSync(a, config)
      expect(loadBase(a)).not.toBeNull()

      await cloudPurge(a, config)
      expect(fss.existsSync(path.join(shared, SYNC_PLAIN_FILE_NAME))).toBe(
        false,
      )
      expect(loadBase(a)).toBeNull()
      expect(texts(a)).toEqual(["keep me"])

      // A fresh sync after purge works again.
      await cloudSync(a, config)
      expect(fss.existsSync(path.join(shared, SYNC_PLAIN_FILE_NAME))).toBe(
        true,
      )
    })
  })

  test("pulled note records materialize as Markdown files on this device", async () => {
    await withRoot(async (root) => {
      const shared = path.join(root, "shared")
      const a = makeLayout(path.join(root, "a"))
      const b = makeLayout(path.join(root, "b"))
      const config: SyncEngineConfig = { folder: shared }

      await fs.mkdir(a.notesDir, { recursive: true })
      await fs.writeFile(
        path.join(a.notesDir, "network.md"),
        "# Net\n- NAS at 192.168.1.20\n",
        "utf8",
      )
      syncNotes(a, readStore(a))
      await cloudSync(a, config)

      await cloudSync(b, config)
      const noteText = await fs.readFile(
        path.join(b.notesDir, "network.md"),
        "utf8",
      )
      expect(noteText).toContain("NAS at 192.168.1.20")
    })
  })
})

describe("private (encrypted) mode", () => {
  test("setup pushes an encrypted snapshot; join recovers it; wrong key is rejected", async () => {
    await withRoot(async (root) => {
      const shared = path.join(root, "shared")
      const a = makeLayout(path.join(root, "a"))
      const b = makeLayout(path.join(root, "b"))
      const c = makeLayout(path.join(root, "c"))
      const config: SyncEngineConfig = { folder: shared }

      seed(a, [mem("m1", "secret text xyz")])
      const { recoveryKey } = await setupPrivate(a, config)

      const encPath = path.join(shared, SYNC_ENCRYPTED_FILE_NAME)
      expect(fss.existsSync(encPath)).toBe(true)
      expect(fss.existsSync(path.join(shared, SYNC_PLAIN_FILE_NAME))).toBe(
        false,
      )
      const encText = await fs.readFile(encPath, "utf8")
      expect(encText).not.toContain("secret text xyz")
      const decrypted = decryptSyncSnapshot(
        encText,
        parseRecoveryKey(recoveryKey),
      )
      expect(decrypted.memories.map((m) => m.text)).toEqual([
        "secret text xyz",
      ])

      await joinPrivate(b, config, recoveryKey)
      expect(texts(b)).toEqual(["secret text xyz"])

      await expect(
        joinPrivate(c, config, generateRecoveryKey()),
      ).rejects.toBeInstanceOf(SyncKeyError)
    })
  })
})

describe("Google sign-in + sync (fake Google)", () => {
  test("login start/wait stores the token; status reports signed-in", async () => {
    await withRoot(async (root) => {
      const fake = new FakeGoogle()
      const layout = makeLayout(path.join(root, "a"))
      const config: SyncEngineConfig = {
        googleClient: CLIENT,
        fetchFn: fake.fetch,
      }

      const start = await cloudLoginStart(layout, config)
      expect(start.userCode).toBe("ABCD-EFGH")
      expect(start.verificationUrl).toBe("https://www.google.com/device")

      const token = await cloudLoginWait(layout, config, {
        sleepFn: async () => {},
      })
      expect(token.accessToken).toBe("good-token")
      expect(loadGoogleToken(layout)?.refreshToken).toBe("refresh-1")

      const status = cloudStatus(layout, config)
      expect(status.configured).toBe(true)
      expect(status.kind).toBe("google")
      expect(status.signedIn).toBe(true)
    })
  })

  test("sync round-trips through the fake Drive appDataFolder", async () => {
    await withRoot(async (root) => {
      const fake = new FakeGoogle()
      const a = makeLayout(path.join(root, "a"))
      const b = makeLayout(path.join(root, "b"))
      const config: SyncEngineConfig = {
        googleClient: CLIENT,
        fetchFn: fake.fetch,
      }
      const token = {
        accessToken: "good-token",
        refreshToken: "refresh-1",
        expiresAt: Date.now() + 3600_000,
        scope: GOOGLE_DRIVE_APPDATA_SCOPE,
      }
      saveGoogleToken(a, token)
      saveGoogleToken(b, token)

      seed(a, [mem("m1", "from A via Drive")])
      await cloudSync(a, config)
      expect([...fake.files.values()][0]?.name).toBe(SYNC_PLAIN_FILE_NAME)

      await cloudSync(b, config)
      expect(texts(b)).toEqual(["from A via Drive"])
    })
  })

  test("token file round-trips and clears", async () => {
    await withRoot(async (root) => {
      const layout = makeLayout(path.join(root, "a"))
      expect(loadGoogleToken(layout)).toBeNull()
      saveGoogleToken(layout, {
        accessToken: "tok",
        refreshToken: "ref",
        expiresAt: 123,
      })
      expect(loadGoogleToken(layout)).toMatchObject({
        accessToken: "tok",
        refreshToken: "ref",
        expiresAt: 123,
      })
      clearGoogleToken(layout)
      expect(loadGoogleToken(layout)).toBeNull()
    })
  })
})

describe("unconfigured sync", () => {
  test("status reports not configured and sync fails with a helpful error", async () => {
    await withRoot(async (root) => {
      const layout = makeLayout(path.join(root, "a"))
      const status = cloudStatus(layout, {})
      expect(status.configured).toBe(false)
      expect(status.configError).toContain("not configured")
      await expect(cloudSync(layout, {})).rejects.toBeInstanceOf(
        SyncEngineError,
      )
      await expect(cloudLoginStart(layout, {})).rejects.toThrow(
        /OAuth client/,
      )
    })
  })
})

describe("chat-chosen sync folder (zero-setup path)", () => {
  test("detectSyncFolders finds Google Drive, OneDrive and Dropbox folders", async () => {
    await withRoot(async (root) => {
      const home = path.join(root, "home")
      await fs.mkdir(path.join(home, "Google Drive"), { recursive: true })
      const oneDrive = path.join(root, "onedrive")
      await fs.mkdir(oneDrive, { recursive: true })
      const dropboxDir = path.join(root, "dropbox-home")
      await fs.mkdir(dropboxDir, { recursive: true })
      await fs.mkdir(path.join(home, ".dropbox"), { recursive: true })
      await fs.writeFile(
        path.join(home, ".dropbox", "info.json"),
        JSON.stringify({ personal: { path: dropboxDir } }),
        "utf8",
      )
      const found = detectSyncFolders({ home, env: { OneDrive: oneDrive } })
      expect(found.map((f) => f.kind).sort()).toEqual([
        "dropbox",
        "google-drive",
        "onedrive",
      ])
      expect(found.find((f) => f.kind === "dropbox")?.path).toBe(
        path.resolve(dropboxDir),
      )
    })
  })

  test("detectSyncFolders returns [] when nothing exists", async () => {
    await withRoot(async (root) => {
      expect(
        detectSyncFolders({ home: path.join(root, "empty"), env: {} }),
      ).toEqual([])
    })
  })

  test("state-chosen folder syncs with no config at all (two devices)", async () => {
    await withRoot(async (root) => {
      const shared = path.join(root, "shared")
      const a = makeLayout(path.join(root, "a"))
      const b = makeLayout(path.join(root, "b"))

      seed(a, [mem("m1", "via state folder")])
      setSyncFolder(a, shared)
      await cloudSync(a, {})
      expect(fss.existsSync(path.join(shared, SYNC_PLAIN_FILE_NAME))).toBe(
        true,
      )

      setSyncFolder(b, shared)
      await cloudSync(b, {})
      expect(texts(b)).toEqual(["via state folder"])

      const status = cloudStatus(b, {})
      expect(status.kind).toBe("folder")
      expect(status.folder).toBe(path.resolve(shared))

      setSyncFolder(b, null)
      expect(cloudStatus(b, {}).configured).toBe(false)
    })
  })

  test("config syncFolder takes precedence over the chat-chosen folder", async () => {
    await withRoot(async (root) => {
      const configFolder = path.join(root, "config-folder")
      const stateFolder = path.join(root, "state-folder")
      const a = makeLayout(path.join(root, "a"))

      seed(a, [mem("m1", "x")])
      setSyncFolder(a, stateFolder)
      await cloudSync(a, { folder: configFolder })
      expect(
        fss.existsSync(path.join(configFolder, SYNC_PLAIN_FILE_NAME)),
      ).toBe(true)
      expect(
        fss.existsSync(path.join(stateFolder, SYNC_PLAIN_FILE_NAME)),
      ).toBe(false)
    })
  })
})
