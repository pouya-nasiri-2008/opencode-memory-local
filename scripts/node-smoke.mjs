// Node-runtime smoke test for the deterministic core (no Bun, no OpenCode
// host): exercises save/read/search + candidate staging through the public
// core API and reports which storage backend the runtime selected
// (SQLite via node:sqlite, or the legacy JSON fallback). Run with
// `node scripts/node-smoke.mjs` (Node >= 22.18 strips types by default;
// on 22.6–22.17 pass --experimental-strip-types).
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import {
  closeStoreConnections,
  createLayout,
  listCandidates,
  readCandidates,
  readStore,
  saveMemory,
  searchMemories,
  stageExtractedFacts,
} from "../src/core.ts"

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "memory-node-smoke-"))
try {
  const layout = createLayout({ dataDir: dir })
  const saved = saveMemory(
    layout,
    readStore(layout),
    "User prefers short Persian answers",
    ["preference"],
    false,
    { kind: "preference" },
  )
  assert.equal(saved.merged, false)

  const reloaded = readStore(layout)
  assert.equal(reloaded.memories.length, 1)
  assert.equal(reloaded.memories[0].id, saved.id)

  const hits = searchMemories(reloaded, "پاسخ کوتاه فارسی", 5)
  assert.equal(hits[0]?.id, saved.id, "cross-language search should find the fact")

  const staged = stageExtractedFacts(
    layout,
    readStore(layout),
    [{ text: "Logs are retained for thirty days", tags: ["ops"], pinned: false }],
    { userText: "logs are retained for thirty days", sessionId: "smoke-1", batchId: "smoke" },
  )
  assert.ok(staged.created + staged.corroborated >= 1)
  assert.equal(listCandidates(layout).length >= 1, true)
  assert.equal(readCandidates(layout).items.length >= 1, true)

  const backend = fs.existsSync(layout.dbFile)
    ? "sqlite"
    : fs.existsSync(layout.storeFile)
      ? "legacy-json"
      : "none"
  console.log(
    `node-smoke OK (${process.version}, backend=${backend}, memories=${reloaded.memories.length})`,
  )
} finally {
  closeStoreConnections()
  fs.rmSync(dir, { recursive: true, force: true })
}
