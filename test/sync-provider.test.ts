import { describe, expect, test } from "bun:test"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import {
  FolderSyncProvider,
  GOOGLE_DRIVE_APPDATA_SCOPE,
  GoogleDriveSyncProvider,
  SyncAuthError,
  SyncConflictError,
  pollGoogleDeviceFlow,
  revokeGoogleToken,
  startGoogleDeviceFlow,
  type GoogleToken,
} from "../src/sync-provider.ts"
import { serializePlainSnapshot } from "../src/sync.ts"
import type { Memory, Store } from "../src/core.ts"
import { FakeGoogle } from "./fake-google.ts"

// Provider tests are fully offline: a fake Google (OAuth + Drive v3) serves
// fetch, and the folder provider runs against a temp directory.

const CLIENT = { clientId: "test-client", clientSecret: "test-secret" }

function memoryTokenStore(initial: GoogleToken | null) {
  let token = initial
  return {
    load: () => token,
    save: (t: GoogleToken) => {
      token = t
    },
    current: () => token,
  }
}

function signedInStore(): ReturnType<typeof memoryTokenStore> {
  return memoryTokenStore({
    accessToken: "good-token",
    refreshToken: "refresh-1",
    expiresAt: Date.now() + 3600_000,
    scope: GOOGLE_DRIVE_APPDATA_SCOPE,
  })
}

function sampleStore(): Store {
  const memory: Memory = {
    id: "m1",
    text: "sync me",
    tags: ["test"],
    pinned: false,
    scope: "global",
    kind: "fact",
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
  }
  return { version: 2, memories: [memory] }
}

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "memsync-"))
  try {
    return await fn(dir)
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}

describe("FolderSyncProvider", () => {
  test("missing file reads null; write/read round-trips with a content etag", async () => {
    await withTempDir(async (dir) => {
      const provider = new FolderSyncProvider(dir)
      expect(await provider.read()).toBeNull()
      const data = serializePlainSnapshot(sampleStore())
      const written = await provider.write(data)
      expect(written.etag).toMatch(/^[0-9a-f]{64}$/)
      const remote = await provider.read()
      expect(remote?.data).toBe(data)
      expect(remote?.etag).toBe(written.etag)
      expect(remote?.updatedAt).toBeTypeOf("number")
      const onDisk = await fs.readFile(
        path.join(dir, "opencode-memory-sync.json"),
        "utf8",
      )
      expect(onDisk).toBe(data)
    })
  })

  test("conditional write requires the current etag and changes nothing on conflict", async () => {
    await withTempDir(async (dir) => {
      const provider = new FolderSyncProvider(dir)
      const first = serializePlainSnapshot(sampleStore())
      await provider.write(first)
      const remote = await provider.read()
      const second = serializePlainSnapshot({
        version: 2,
        memories: [],
      })
      await expect(
        provider.write(second, { ifMatch: "stale-etag" }),
      ).rejects.toBeInstanceOf(SyncConflictError)
      expect((await provider.read())?.data).toBe(first)
      const ok = await provider.write(second, { ifMatch: remote?.etag })
      expect(ok.etag).not.toBe(remote?.etag)
      expect((await provider.read())?.data).toBe(second)
    })
  })

  test("conditional write against a missing file conflicts instead of creating", async () => {
    await withTempDir(async (dir) => {
      const provider = new FolderSyncProvider(dir)
      await expect(
        provider.write("{}", { ifMatch: "anything" }),
      ).rejects.toBeInstanceOf(SyncConflictError)
      expect(await provider.read()).toBeNull()
    })
  })

  test("remove deletes the sync file and is idempotent", async () => {
    await withTempDir(async (dir) => {
      const provider = new FolderSyncProvider(dir)
      await provider.write(serializePlainSnapshot(sampleStore()))
      await provider.remove()
      expect(await provider.read()).toBeNull()
      await provider.remove()
      expect(await provider.read()).toBeNull()
    })
  })
})

describe("Google device flow", () => {
  test("starts with only the drive.appdata scope (no Gmail, no full Drive)", async () => {
    const fake = new FakeGoogle()
    const start = await startGoogleDeviceFlow(CLIENT, { fetchFn: fake.fetch })
    expect(start.userCode).toBe("ABCD-EFGH")
    expect(start.verificationUrl).toBe("https://www.google.com/device")
    expect(start.deviceCode).toBe("dev-1")
    expect(fake.lastDeviceScope).toBe(GOOGLE_DRIVE_APPDATA_SCOPE)
    expect(fake.lastDeviceScope).not.toContain("gmail")
    expect(fake.lastDeviceScope).not.toContain("auth/drive ")
  })

  test("polls through pending responses and returns stored-shape tokens", async () => {
    const fake = new FakeGoogle()
    const delays: number[] = []
    const token = await pollGoogleDeviceFlow(CLIENT, "dev-1", {
      fetchFn: fake.fetch,
      sleepFn: async (ms) => {
        delays.push(ms)
      },
      intervalSeconds: 5,
    })
    expect(token.accessToken).toBe("good-token")
    expect(token.refreshToken).toBe("refresh-1")
    expect(token.expiresAt).toBeGreaterThan(Date.now())
    expect(delays).toEqual([5000, 5000])
  })

  test("slow_down backs the poll interval off by 5 seconds", async () => {
    const fake = new FakeGoogle()
    fake.slowDownOnce = true
    const delays: number[] = []
    const token = await pollGoogleDeviceFlow(CLIENT, "dev-1", {
      fetchFn: fake.fetch,
      sleepFn: async (ms) => {
        delays.push(ms)
      },
      intervalSeconds: 5,
    })
    expect(token.accessToken).toBe("good-token")
    expect(delays[0]).toBe(10_000)
  })

  test("access_denied fails as an auth error", async () => {
    const fake = new FakeGoogle()
    fake.denyDevice = true
    await expect(
      pollGoogleDeviceFlow(CLIENT, "dev-1", {
        fetchFn: fake.fetch,
        sleepFn: async () => {},
      }),
    ).rejects.toBeInstanceOf(SyncAuthError)
  })

  test("times out when the user never approves", async () => {
    const fake = new FakeGoogle()
    fake.neverApprove = true
    let clock = 0
    await expect(
      pollGoogleDeviceFlow(CLIENT, "dev-1", {
        fetchFn: fake.fetch,
        sleepFn: async () => {},
        nowFn: () => (clock += 1000),
        timeoutMs: 2500,
      }),
    ).rejects.toBeInstanceOf(SyncAuthError)
  })

  test("revoke posts the token to Google's revoke endpoint", async () => {
    const fake = new FakeGoogle()
    await revokeGoogleToken("refresh-1", { fetchFn: fake.fetch })
    expect(fake.lastRevokeToken).toBe("refresh-1")
  })
})

describe("GoogleDriveSyncProvider", () => {
  test("read returns null when no remote file exists", async () => {
    const fake = new FakeGoogle()
    const provider = new GoogleDriveSyncProvider(CLIENT, signedInStore(), {
      fetchFn: fake.fetch,
    })
    expect(await provider.read()).toBeNull()
  })

  test("write creates the appDataFolder file and read returns it with an etag", async () => {
    const fake = new FakeGoogle()
    const provider = new GoogleDriveSyncProvider(CLIENT, signedInStore(), {
      fetchFn: fake.fetch,
    })
    const data = serializePlainSnapshot(sampleStore())
    const written = await provider.write(data)
    expect(written.etag).toBe('"v2"')
    const remote = await provider.read()
    expect(remote?.data).toBe(data)
    expect(remote?.etag).toBe('"v2"')
    expect([...fake.files.values()][0]?.name).toBe(
      "opencode-memory-sync.json",
    )
    // Unconditional overwrite of the existing file.
    const updated = serializePlainSnapshot({ version: 2, memories: [] })
    await provider.write(updated)
    expect((await provider.read())?.data).toBe(updated)
  })

  test("stale ifMatch is rejected before upload and leaves remote untouched", async () => {
    const fake = new FakeGoogle()
    const file = fake.seed("opencode-memory-sync.json", "remote-v1")
    const provider = new GoogleDriveSyncProvider(CLIENT, signedInStore(), {
      fetchFn: fake.fetch,
    })
    const remote = await provider.read()
    expect(remote?.etag).toBe('"v1"')
    // Another device writes first.
    file.data = "remote-v2"
    file.version = 2
    await expect(
      provider.write("local-write", { ifMatch: remote?.etag }),
    ).rejects.toBeInstanceOf(SyncConflictError)
    expect(file.data).toBe("remote-v2")
  })

  test("a server 412 on upload maps to SyncConflictError", async () => {
    const fake = new FakeGoogle()
    fake.omitMetadataEtag = true
    const file = fake.seed("opencode-memory-sync.json", "remote-v1")
    const provider = new GoogleDriveSyncProvider(CLIENT, signedInStore(), {
      fetchFn: fake.fetch,
    })
    // Pre-check cannot see an etag, so the stale If-Match reaches Drive.
    await expect(
      provider.write("local-write", { ifMatch: '"v999"' }),
    ).rejects.toBeInstanceOf(SyncConflictError)
    expect(file.data).toBe("remote-v1")
  })

  test("a correct ifMatch uploads and returns the new etag", async () => {
    const fake = new FakeGoogle()
    fake.seed("opencode-memory-sync.json", "remote-v1")
    const provider = new GoogleDriveSyncProvider(CLIENT, signedInStore(), {
      fetchFn: fake.fetch,
    })
    const remote = await provider.read()
    const written = await provider.write("local-write", {
      ifMatch: remote?.etag,
    })
    expect(written.etag).toBe('"v2"')
    expect((await provider.read())?.data).toBe("local-write")
  })

  test("a 401 refreshes the token once, saves it and retries", async () => {
    const fake = new FakeGoogle()
    fake.seed("opencode-memory-sync.json", "remote-data")
    const store = memoryTokenStore({
      accessToken: "stale-token",
      refreshToken: "refresh-1",
      expiresAt: Date.now() + 3600_000,
    })
    const provider = new GoogleDriveSyncProvider(CLIENT, store, {
      fetchFn: fake.fetch,
    })
    const remote = await provider.read()
    expect(remote?.data).toBe("remote-data")
    expect(fake.lastRefreshToken).toBe("refresh-1")
    expect(store.current()?.accessToken).toBe("good-token-2")
    expect(store.current()?.refreshToken).toBe("refresh-1")
  })

  test("an expired access token is refreshed proactively before Drive calls", async () => {
    const fake = new FakeGoogle()
    fake.seed("opencode-memory-sync.json", "remote-data")
    const store = memoryTokenStore({
      accessToken: "good-token",
      refreshToken: "refresh-1",
      expiresAt: Date.now() - 1000,
    })
    const provider = new GoogleDriveSyncProvider(CLIENT, store, {
      fetchFn: fake.fetch,
    })
    const remote = await provider.read()
    expect(remote?.data).toBe("remote-data")
    expect(fake.lastRefreshToken).toBe("refresh-1")
    expect(store.current()?.accessToken).toBe("good-token-2")
  })

  test("without a stored sign-in, Drive calls fail as auth errors", async () => {
    const fake = new FakeGoogle()
    const provider = new GoogleDriveSyncProvider(
      CLIENT,
      memoryTokenStore(null),
      { fetchFn: fake.fetch },
    )
    await expect(provider.read()).rejects.toBeInstanceOf(SyncAuthError)
  })

  test("remove deletes the remote file; a second remove is a no-op", async () => {
    const fake = new FakeGoogle()
    const provider = new GoogleDriveSyncProvider(CLIENT, signedInStore(), {
      fetchFn: fake.fetch,
    })
    await provider.write(serializePlainSnapshot(sampleStore()))
    expect(fake.files.size).toBe(1)
    await provider.remove()
    expect(fake.files.size).toBe(0)
    expect(await provider.read()).toBeNull()
    await provider.remove()
  })
})
