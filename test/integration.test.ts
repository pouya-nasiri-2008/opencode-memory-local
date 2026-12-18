import { afterEach, describe, expect, test } from "bun:test"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import {
  buildContextBlock,
  closeStoreConnections,
  createLayout,
  doctorText,
  ensureLayout,
  exportStore,
  importMemories,
  readStore,
  saveMemory,
  searchMemories,
  syncNotes,
  writeStore,
  type Layout,
} from "../src/core.ts"

const tempDirs: string[] = []

function layout(): Layout {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "opencode-memory-e2e-"))
  tempDirs.push(dir)
  return createLayout({ dataDir: dir })
}

afterEach(() => {
  closeStoreConnections()
  for (const dir of tempDirs.splice(0))
    fs.rmSync(dir, { recursive: true, force: true })
})

describe("end-to-end memory lifecycle", () => {
  test("notes, facts, relevance, merging, expiry and a portable export work together", () => {
    const l = layout()
    ensureLayout(l)

    // ---- Markdown notes are indexed like a small knowledge base ----
    fs.mkdirSync(l.notesDir, { recursive: true })
    fs.writeFileSync(
      path.join(l.notesDir, "network.md"),
      "# Network\n- NAS at 192.168.1.20\n- WireGuard is the preferred tunnel\n",
    )
    expect(syncNotes(l, readStore(l)).added).toBe(1)
    expect(searchMemories(readStore(l), "wireguard")[0]?.source).toBe(
      "notes/network.md",
    )

    // ---- Durable facts in different languages ----
    const vpn = saveMemory(
      l,
      readStore(l),
      "VPN uses Windscribe on the Pi 400",
      ["vpn"],
      false,
    )
    saveMemory(
      l,
      readStore(l),
      "پویا پاسخ‌های کوتاه فارسی را ترجیح می‌دهد",
      ["preference"],
      false,
      { kind: "preference" },
    )
    const oldDeploy = saveMemory(
      l,
      readStore(l),
      "Deploy target is /srv/legacy",
      ["deploy"],
      false,
      { kind: "decision" },
    )
    const newDeploy = saveMemory(
      l,
      readStore(l),
      "Deploy target is /srv/app",
      ["deploy"],
      false,
      { kind: "decision", supersedes: [oldDeploy.id] },
    )

    // Search crosses scripts and superseded facts stay hidden. ( ترجیح also
    // matches the note's "preferred tunnel" via the prefer concept group.)
    expect(
      searchMemories(readStore(l), "ترجیح").some((m) =>
        m.tags.includes("preference"),
      ),
    ).toBe(true)
    expect(searchMemories(readStore(l), "deploy").map((m) => m.id)).toEqual([
      newDeploy.id,
    ])

    // ---- Relevance puts the memory that matches the request first ----
    const block = buildContextBlock(readStore(l), {
      query: "which vpn does the pi use",
      maxChars: 3000,
    })!
    const first = block.split("\n").find((line) => line.startsWith("- ["))!
    expect(first).toContain(vpn.id)
    expect(first).toContain("Windscribe")

    // ---- A near-duplicate updates the same fact instead of cloning it ----
    const before = readStore(l).memories.length
    const merged = saveMemory(
      l,
      readStore(l),
      "VPN uses Windscribe on the Pi 400",
      ["killswitch"],
      false,
    )
    expect(merged.merged).toBe(true)
    expect(merged.id).toBe(vpn.id)
    expect(readStore(l).memories.length).toBe(before)
    expect(readStore(l).memories.find((m) => m.id === vpn.id)?.tags).toContain(
      "killswitch",
    )

    // ---- Temporary state fades without deleting the audit trail ----
    const state = saveMemory(
      l,
      readStore(l),
      "Currently rewriting the deploy script",
      ["deploy"],
      false,
      { kind: "state", ttlDays: 1 },
    )
    const current = readStore(l)
    const stateMem = current.memories.find((m) => m.id === state.id)!
    stateMem.expiresAt = Date.now() - 1
    writeStore(l, current)
    expect(searchMemories(readStore(l), "rewriting")).toHaveLength(0)
    expect(
      searchMemories(readStore(l), "rewriting", 10, { includeExpired: true }),
    ).toHaveLength(1)
    expect(doctorText(l, readStore(l))).toContain("expired state memories")

    // ---- Export and restore on a fresh machine ----
    const source = readStore(l)
    const plainCount = source.memories.filter((m) => !m.source).length
    const snapshot = exportStore(source)
    expect(snapshot).not.toContain("notes/network.md")

    const fresh = layout()
    const target = readStore(fresh)
    const imported = importMemories(target, snapshot)
    writeStore(fresh, target)
    expect(imported.added).toBe(plainCount)
    expect(imported.invalid).toBe(0)
    expect(readStore(fresh).memories).toHaveLength(plainCount)
    expect(searchMemories(readStore(fresh), "Windscribe")).toHaveLength(1)
    expect(
      readStore(fresh).memories.find((m) => m.id === oldDeploy.id)?.supersededBy,
    ).toBe(newDeploy.id)

    // Importing the same snapshot again changes nothing.
    const again = importMemories(readStore(fresh), snapshot)
    expect(again.added).toBe(0)
    expect(again.skipped).toBe(plainCount)
  })
})
