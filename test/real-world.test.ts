import { afterEach, describe, expect, test } from "bun:test"
import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import {
  buildContextBlock,
  closeStoreConnections,
  compactStore,
  createLayout,
  doctorText,
  ensureLayout,
  exportStore,
  formatList,
  importMemories,
  looksSecret,
  readStore,
  saveMemory,
  searchMemories,
  statsText,
  syncNotes,
  writeStore,
  type Layout,
} from "../src/core.ts"

// Permanent version of the ad-hoc real-world test run on 2026-12-11.
// That run (52 checks against a copy of the owner's live store) caught a real
// lexicon gap the unit tests missed. This file keeps the same spirit — a
// realistic, weeks-old store exercised through daily-use flows — but with
// synthetic data so it can live in CI and never touches private memories.

const tempDirs: string[] = []

function layout(): Layout {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "opencode-memory-real-"))
  tempDirs.push(dir)
  return createLayout({ dataDir: dir })
}

afterEach(() => {
  closeStoreConnections()
  for (const dir of tempDirs.splice(0))
    fs.rmSync(dir, { recursive: true, force: true })
})

const sha = (p: string) =>
  crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex")

// Primary store file for a layout: SQLite once migrated, legacy JSON before.
const primaryFile = (l: Layout) =>
  fs.existsSync(l.dbFile) ? l.dbFile : l.storeFile

describe("real-world scenario (seeded weeks of daily use)", () => {
  test("search, injection, merging, doctor, expiry, notes and portability hold together", () => {
    // ---------- seed a "live" store, then work only on a copy ----------
    const live = layout()
    ensureLayout(live)
    const projectDir = fs.mkdtempSync(path.join(os.tmpdir(), "proj-real-"))
    tempDirs.push(projectDir)
    const seed = (text: string, tags: string[] = [], pinned = false, meta: any = {}) =>
      saveMemory(live, readStore(live), text, tags, pinned, meta)

    const faShort = seed("پویا پاسخ‌های کوتاه فارسی را ترجیح می‌دهد", ["preference"], false, { kind: "preference" })
    seed("User prefers long detailed answers in Persian", ["preference-long"], false, { kind: "preference" })
    const nameFa = seed("نام کاربر پویا است", ["user"])
    seed("VPN uses Windscribe on the Pi 400 with the kill switch enabled", ["vpn"])
    const btLesson = seed(
      "Pi 400 Bluetooth phone connection needs a manual reconnect after reboot",
      ["bluetooth"],
      false,
      { kind: "lesson" },
    )
    const ruMem = seed("Память плагина хранится локально", ["ru-memory"])
    const projMem = seed("This repository uses pnpm and Bun", ["pnpm"], false, {
      scope: "project",
      project: projectDir,
      kind: "preference",
    })
    const oldDeploy = seed("Deploy target is /srv/legacy", ["deploy"], false, { kind: "decision" })
    seed("Deploy target is /srv/app", ["deploy"], false, {
      kind: "decision",
      supersedes: [oldDeploy.id],
    })
    const sshOld = seed("Server SSH port is 2222", ["ssh"])
    const longLesson =
      "The lab server backup must be verified after every restore because silent corruption was found twice. ".repeat(12)
    seed(longLesson, ["server"], true, { kind: "lesson" })
    seed(
      "Network cables in the rack are labeled at both ends to make tracing faults fast and boring. ".repeat(12),
      ["network"],
      true,
      { kind: "lesson" },
    )
    const authState = seed("Currently migrating the auth module", ["auth"], false, {
      kind: "state",
      ttlDays: 14,
    })
    // A pile of newer, unrelated daily notes so relevance has to work.
    const filler = [
      "Team lunch is on Thursdays at the corner bistro",
      "The garden tomatoes need watering every evening",
      "Book club picked a long novel for March",
      "The hallway plant survived the winter next to the window",
      "Sunday market opens early near the old station",
      "The choir rehearses in the hall on rainy Tuesdays",
      "Grandma's soup recipe uses sour cream and dill",
      "The bicycle chain needs oil before the weekend ride",
      "Photography walk planned for the foggy harbour morning",
      "Local library extended its evening opening hours",
      "The neighbour's cat sleeps on our warm car",
      "Board games night moved to the first Friday",
    ]
    for (const text of filler) seed(text, ["misc"])

    const liveHashBefore = sha(primaryFile(live))
    const work = layout()
    ensureLayout(work)
    fs.copyFileSync(
      primaryFile(live),
      fs.existsSync(live.dbFile) ? work.dbFile : work.storeFile,
    )
    const store = () => readStore(work)
    const ids = (q: string, n = 10) => searchMemories(store(), q, n).map((m) => m.id)

    // ---------- multilingual search over the realistic store ----------
    // Antonym-aware ranking: for a "short answers" query the English
    // "long answers" memory is down-ranked, so the Persian short preference
    // (previously not found at all) now wins.
    expect(searchMemories(store(), "prefers short answers in Persian")[0]?.id).toBe(faShort.id)
    expect(ids("پاسخ کوتاه")).toContain(faShort.id)
    expect(ids("بلوتوث")).toContain(btLesson.id)
    expect(ids("bluetooth")).toContain(btLesson.id)
    expect(ids("память")).toContain(ruMem.id)
    expect(ids("memory")).toContain(ruMem.id)
    expect(ids("user name")).toContain(nameFa.id)
    expect(searchMemories(store(), "red")).toHaveLength(0)
    expect(searchMemories(store(), "قرمز")).toHaveLength(0)

    // ---------- context injection under pressure ----------
    const block = buildContextBlock(store(), {
      query: "Server SSH port",
      projectDir,
      maxChars: 3000,
    })!
    const body = block.split("Other memories")[0]
    const bodyLines = body.split("\n").filter((l) => l.startsWith("- [mem_"))
    expect(bodyLines[0]).toContain("📌") // pinned first
    expect(body).toContain(sshOld.id) // relevant, not just index
    expect(bodyLines.reduce((n, l) => n + l.length + 1, 0)).toBeLessThanOrEqual(3000)
    const longLine = bodyLines.find((l) => l.includes("…"))!
    expect(longLine.length).toBeLessThan(450) // fair share, not the whole budget
    expect(block).not.toContain(oldDeploy.id) // superseded stays out
    expect(block).toContain("uses pnpm") // matching project included
    const noProject = buildContextBlock(store(), { query: "pnpm", maxChars: 3000 })!
    expect(noProject).not.toContain("pnpm") // other project's memory excluded
    expect(projMem.id.length).toBeGreaterThan(0)

    // ---------- daily save flows on the same store ----------
    const watchdogOld =
      "VPN decision: closing the Windscribe window leaves the VPN off and the watchdog never calls windscribe-cli while the app is closed."
    const wd1 = saveMemory(work, store(), watchdogOld, ["vpn"], false)
    const wd2 = saveMemory(work, store(), watchdogOld.replace("calls", "invokes"), ["vpn"], false)
    expect(wd2.merged).toBe(true)
    expect(wd2.id).toBe(wd1.id)
    const wdMem = store().memories.find((m) => m.id === wd1.id)!
    expect(wdMem.text).toContain("invokes")
    expect(wdMem.text).not.toContain("never calls")

    const negA = saveMemory(work, store(), "Lab VPN is enabled", [], false)
    const negB = saveMemory(work, store(), "Lab VPN is not enabled", [], false)
    expect(negB.merged).toBe(false)
    const port22 = saveMemory(work, store(), "Server SSH port is 22", [], false)
    const doc = doctorText(work, store())
    expect(doc).toContain(`${negA.id} ↔ ${negB.id} (negation, keep ${negB.id})`)
    expect(doc).toContain(`${sshOld.id} ↔ ${port22.id} (values, keep ${port22.id})`)

    const sshNew = saveMemory(work, store(), "Server SSH port is 2200", ["ssh"], false, {
      supersedes: [sshOld.id],
    })
    expect(ids("ssh port")).not.toContain(sshOld.id)
    expect(ids("ssh port")).toContain(sshNew.id)

    // ---------- state expiry in the flow ----------
    const expiring = store()
    expiring.memories.find((m) => m.id === authState.id)!.expiresAt = Date.now() - 1000
    writeStore(work, expiring)
    expect(searchMemories(store(), "auth migration")).toHaveLength(0)
    expect(searchMemories(store(), "auth migration", 10, { includeExpired: true })).toHaveLength(1)
    expect(buildContextBlock(store(), { query: "auth module" })?.includes("Currently migrating")).toBeFalsy()
    expect(formatList(store().memories)).toContain("expired state")
    expect(statsText(store())).toContain("expired state: 1")
    expect(doctorText(work, store())).toContain(authState.id)

    // ---------- notes lifecycle ----------
    fs.writeFileSync(
      path.join(work.notesDir, "network.md"),
      "# Network\n- NAS at 192.168.1.20\n- WireGuard is the preferred tunnel\n",
    )
    expect(syncNotes(work, store()).added).toBe(1)
    expect(searchMemories(store(), "wireguard")[0]?.source).toBe("notes/network.md")
    fs.appendFileSync(path.join(work.notesDir, "network.md"), "- Backup server uses rsync nightly\n")
    expect(syncNotes(work, store()).updated).toBe(1)
    // "nightly" also matches the backup memory; the note must be among hits.
    expect(
      searchMemories(store(), "rsync nightly").some(
        (m) => m.source === "notes/network.md",
      ),
    ).toBe(true)
    fs.unlinkSync(path.join(work.notesDir, "network.md"))
    expect(syncNotes(work, store()).removed).toBe(1)
    expect(searchMemories(store(), "wireguard")).toHaveLength(0)

    // ---------- compact + secret spot-checks ----------
    saveMemory(work, store(), "Backup runs nightly at 2am and keeps 7 copies", ["backup"], false)
    saveMemory(work, store(), "Backup runs nightly at 3am and keeps 7 copies", ["backup"], false)
    const compacted = compactStore(work, store())
    expect(compacted.after).toBeLessThan(compacted.before)
    expect(looksSecret("password: hunter2")).toBe(true)
    expect(looksSecret("VPN uses Windscribe on the Pi")).toBe(false)

    // ---------- export / import of the realistic store ----------
    const snapshot = exportStore(store())
    const plainCount = store().memories.filter((m) => !m.source).length
    const dest = layout()
    const target = readStore(dest)
    const imported = importMemories(target, snapshot)
    writeStore(dest, target)
    expect(imported).toEqual({ added: plainCount, merged: 0, skipped: 0, invalid: 0 })
    const restored = readStore(dest)
    expect(restored.memories).toHaveLength(plainCount)
    expect(restored.memories.find((m) => m.id === authState.id)?.expiresAt).toBeLessThan(Date.now())
    expect(restored.memories.find((m) => m.id === oldDeploy.id)?.supersededBy).toBeTruthy()
    expect(restored.memories.find((m) => m.id === projMem.id)?.project).toBe(projectDir)
    const again = importMemories(readStore(dest), snapshot)
    expect(again.added).toBe(0)
    expect(again.skipped).toBe(plainCount)
    expect(importMemories(readStore(dest), "not json").invalid).toBe(1)

    // ---------- the original "live" file was never touched ----------
    expect(sha(primaryFile(live))).toBe(liveHashBefore)
  })
})
