import { afterEach, describe, expect, test } from "bun:test"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import {
  MEMORY_BLOCK_FOOTER,
  MEMORY_BLOCK_HEADER,
  acquireStoreLock,
  anchorStatusOf,
  applyReflection,
  buildContextBlock,
  buildLexicon,
  buildSearchIndex,
  classifySystem,
  closeStoreConnections,
  compactStore,
  confirmCandidate,
  createLayout,
  doctorText,
  eligibleForInjection,
  expandHome,
  explainMemory,
  feedbackMemory,
  explainSearch,
  forgetMemories,
  formatExplanationList,
  firstRunHint,
  formatList,
  formatMemory,
  formatMemoryExplanation,
  freshnessStatus,
  hashExtractText,
  isExpired,
  lastConfirmedAt,
  lastEditedAt,
  lastTouchedAt,
  listCandidates,
  looksSecret,
  maintainMemories,
  mergeInto,
  mergeTexts,
  normalize,
  normalizeLexiconGroups,
  parseFacts,
  parseReflection,
  readCandidates,
  readExtractState,
  readStore,
  reflectionContext,
  rejectCandidate,
  salienceFactor,
  saveHandoff,
  saveMemory,
  score,
  scoreBreakdown,
  searchCandidateIds,
  searchMemories,
  shouldAutoExtract,
  similarity,
  stageExtractedFacts,
  sweepCandidates,
  undoReflection,
  statsText,
  syncNotes,
  touchMemory,
  withStoreLock,
  writeCandidates,
  writeExtractState,
  writeStore,
  exportStore,
  exportToFile,
  importMemories,
  inferKind,
  inferTags,
  previewImport,
  type Layout,
} from "../src/core.ts"

const tempDirs: string[] = []

function layout(): Layout {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "opencode-memory-"))
  tempDirs.push(dir)
  return createLayout({ dataDir: dir })
}

afterEach(() => {
  closeStoreConnections()
  for (const dir of tempDirs.splice(0))
    fs.rmSync(dir, { recursive: true, force: true })
})

describe("text", () => {
  test("normalizes Persian/Arabic variants and ZWNJ", () => {
    expect(normalize("مي‌خوام")).toBe(normalize("میخوام"))
    expect(normalize("كتاب")).toBe(normalize("کتاب"))
    expect(normalize("أحمد")).toBe(normalize("احمد"))
  })

  test("expandHome expands env vars in all spellings and leaves unknown ones", () => {
    process.env.MEMORY_SMOKE_DIR = "/tmp/smoke"
    try {
      expect(expandHome("$MEMORY_SMOKE_DIR/sub")).toBe("/tmp/smoke/sub")
      expect(expandHome("${MEMORY_SMOKE_DIR}/sub")).toBe("/tmp/smoke/sub")
      expect(expandHome("%MEMORY_SMOKE_DIR%/sub")).toContain("/tmp/smoke")
      expect(expandHome("$MEMORY_SMOKE_MISSING_VAR_XYZ/sub")).toBe(
        "$MEMORY_SMOKE_MISSING_VAR_XYZ/sub",
      )
      expect(expandHome("~")).toBe(os.homedir())
    } finally {
      delete process.env.MEMORY_SMOKE_DIR
    }
  })

  test("similarity catches paraphrases and rejects unrelated text", () => {
    const close = similarity(
      "User prefers Persian replies",
      "The user prefers concise Persian replies",
    )
    expect(close).toBeGreaterThan(0.4)
    const far = similarity("User prefers Persian replies", "Pi 400 has 4GB RAM")
    expect(far).toBeLessThan(0.2)
  })
})

describe("storage", () => {
  test("saves and reads a memory back", () => {
    const l = layout()
    const store = readStore(l)
    const saved = saveMemory(l, store, "User's name is Pouya", ["name"], true, {
      kind: "fact",
    })
    expect(saved.merged).toBe(false)

    const reloaded = readStore(l)
    expect(reloaded.memories).toHaveLength(1)
    expect(reloaded.memories[0].id).toBe(saved.id)
    expect(reloaded.memories[0].pinned).toBe(true)
    expect(reloaded.memories[0].kind).toBe("fact")
  })

  test("freshness markers distinguish edit and explicit confirmation from reads", () => {
    const l = layout()
    const old = Date.now() - 30 * 86_400_000
    const first = saveMemory(l, readStore(l), "Server backup is nightly", ["ops"], false)
    const store = readStore(l)
    const mem = store.memories.find((m) => m.id === first.id)!
    mem.updatedAt = old
    mem.lastEditedAt = old
    mem.lastConfirmedAt = old
    writeStore(l, store)

    const touched = touchMemory(l, readStore(l), first.id)!
    expect(touched.lastEditedAt).toBe(old)
    expect(touched.lastConfirmedAt).toBe(old)
    expect(lastTouchedAt(touched)).toBeGreaterThan(old)

    const saved = saveMemory(
      l,
      readStore(l),
      "Server backup is nightly",
      ["ops"],
      false,
      { confirmFresh: true },
    )
    const confirmed = readStore(l).memories.find((m) => m.id === saved.id)!
    expect(lastConfirmedAt(confirmed)).toBeGreaterThan(old)
    expect(freshnessStatus(confirmed)).toBe("confirmed")

    const legacy: any = {
      id: "mem_legacy",
      text: "Legacy fact",
      tags: [],
      pinned: false,
      scope: "global",
      kind: "fact",
      createdAt: old,
      updatedAt: old,
    }
    expect(lastEditedAt(legacy)).toBe(old)
    expect(lastConfirmedAt(legacy)).toBe(old)
    expect(freshnessStatus(legacy)).toBe("legacy")
  })

  test("merges near-duplicates instead of duplicating", () => {
    const l = layout()
    const store = readStore(l)
    saveMemory(l, store, "User prefers Persian replies", ["lang"], false)
    const second = saveMemory(
      l,
      readStore(l),
      "User prefers Persian replies",
      ["style"],
      false,
    )
    expect(second.merged).toBe(true)
    const reloaded = readStore(l)
    expect(reloaded.memories).toHaveLength(1)
    expect(reloaded.memories[0].tags.sort()).toEqual(["lang", "style"])
  })

  test("keeps global and project memories separate", () => {
    const l = layout()
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "project-"))
    tempDirs.push(dir)
    const store = readStore(l)
    saveMemory(l, store, "Uses bun for tests", [], false, { scope: "global" })
    saveMemory(l, readStore(l), "Uses bun for tests", [], false, {
      scope: "project",
      project: dir,
    })
    const reloaded = readStore(l)
    expect(reloaded.memories).toHaveLength(2)
    expect(reloaded.memories.map((m) => m.scope).sort()).toEqual([
      "global",
      "project",
    ])
  })

  test("writes atomically and creates a daily backup", () => {
    const l = layout()
    writeStore(l, {
      version: 2,
      memories: [
        {
          id: "mem_1",
          text: "first",
          tags: [],
          pinned: false,
          scope: "global",
          kind: "fact",
          createdAt: 1,
          updatedAt: 1,
        },
      ],
    })
    writeStore(l, {
      version: 2,
      memories: [
        {
          id: "mem_1",
          text: "first",
          tags: [],
          pinned: false,
          scope: "global",
          kind: "fact",
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: "mem_2",
          text: "second",
          tags: [],
          pinned: false,
          scope: "global",
          kind: "fact",
          createdAt: 2,
          updatedAt: 2,
        },
      ],
    })
    const backups = fs.readdirSync(l.backupDir)
    expect(backups).toHaveLength(1)
    expect(readStore(l).memories).toHaveLength(2)
  })

  test("recovers from a corrupt store using the newest backup", () => {
    const l = layout()
    writeStore(l, {
      version: 2,
      memories: [
        {
          id: "mem_1",
          text: "survivor",
          tags: [],
          pinned: false,
          scope: "global",
          kind: "fact",
          createdAt: 1,
          updatedAt: 1,
        },
      ],
    })
    // Second write snapshots the first one into backups/.
    writeStore(l, { version: 2, memories: [] })
    fs.writeFileSync(l.dbFile, "{ not json", "utf8")
    expect(readStore(l).memories[0]?.text).toBe("survivor")
  })

  test("quarantines a corrupt store before the next write replaces it", () => {
    const l = layout()
    saveMemory(l, readStore(l), "First fact survives", [], false)
    saveMemory(l, readStore(l), "Second fact", [], false)
    fs.writeFileSync(l.dbFile, "garbage{{{", "utf8")

    const recovered = readStore(l)
    expect(recovered.memories.length).toBeGreaterThanOrEqual(1)
    writeStore(l, recovered)

    const quarantined = fs
      .readdirSync(l.dataDir)
      .filter((f) => f.startsWith("memories.corrupt-"))
    expect(quarantined).toHaveLength(1)
    expect(
      fs.readFileSync(path.join(l.dataDir, quarantined[0]), "utf8"),
    ).toBe("garbage{{{")
    // The corrupt bytes never became today's backup.
    const backups = fs.readdirSync(l.backupDir)
    expect(backups).toHaveLength(1)
    const backup = JSON.parse(
      fs.readFileSync(path.join(l.backupDir, backups[0]), "utf8"),
    )
    expect(backup.memories.length).toBeGreaterThanOrEqual(1)
    // And the store itself is healthy again with the recovered content.
    expect(readStore(l).memories.length).toBeGreaterThanOrEqual(1)
  })

  test("does not quarantine a healthy store", () => {
    const l = layout()
    saveMemory(l, readStore(l), "Healthy fact", [], false)
    saveMemory(l, readStore(l), "Another healthy fact", [], false)
    const corrupt = fs
      .readdirSync(l.dataDir)
      .filter((f) => f.startsWith("memories.corrupt-"))
    expect(corrupt).toHaveLength(0)
  })

  test("migrates a legacy JSON store into SQLite on first write", () => {
    const l = layout()
    // Pre-SQLite install shape: only memories.json on disk.
    fs.mkdirSync(l.dataDir, { recursive: true })
    fs.writeFileSync(
      l.storeFile,
      JSON.stringify({
        version: 2,
        memories: [
          {
            id: "mem_legacy1",
            text: "Legacy fact one",
            tags: ["legacy"],
            pinned: true,
            scope: "global",
            kind: "fact",
            createdAt: 1,
            updatedAt: 2,
          },
          {
            id: "mem_legacy2",
            text: "Legacy fact two",
            tags: [],
            pinned: false,
            scope: "global",
            kind: "preference",
            createdAt: 3,
            updatedAt: 4,
          },
        ],
      }),
      "utf8",
    )
    // Reads work from the legacy file before any migration write.
    const before = readStore(l)
    expect(before.memories.map((m) => m.id)).toEqual([
      "mem_legacy1",
      "mem_legacy2",
    ])
    expect(fs.existsSync(l.dbFile)).toBe(false)

    writeStore(l, before)
    expect(fs.existsSync(l.dbFile)).toBe(true)
    // The JSON original is kept aside for audit/manual recovery.
    expect(fs.existsSync(`${l.storeFile}.migrated`)).toBe(true)
    const after = readStore(l)
    expect(after.memories.map((m) => m.id)).toEqual([
      "mem_legacy1",
      "mem_legacy2",
    ])
    expect(after.memories[0].pinned).toBe(true)

    // Incremental writes: an appended memory and a deletion both land.
    const store = readStore(l)
    store.memories.push({
      id: "mem_new1",
      text: "Post-migration fact",
      tags: [],
      pinned: false,
      scope: "global",
      kind: "fact",
      createdAt: 5,
      updatedAt: 5,
    })
    store.memories = store.memories.filter((m) => m.id !== "mem_legacy2")
    writeStore(l, store)
    expect(readStore(l).memories.map((m) => m.id)).toEqual([
      "mem_legacy1",
      "mem_new1",
    ])
  })

  test("migrates legacy candidates.json into SQLite on write", () => {
    const l = layout()
    fs.mkdirSync(l.dataDir, { recursive: true })
    fs.writeFileSync(
      l.candidatesFile,
      JSON.stringify({
        v: 1,
        items: [
          {
            id: "mem_cand1",
            text: "Staged legacy candidate",
            tags: [],
            pinned: false,
            scope: "global",
            kind: "fact",
            createdAt: 10,
            updatedAt: 10,
          },
        ],
        rejected: [{ text: "Rejected legacy fact", at: 11 }],
      }),
      "utf8",
    )
    const before = readCandidates(l)
    expect(before.items.map((m) => m.id)).toEqual(["mem_cand1"])
    expect(before.rejected).toEqual([{ text: "Rejected legacy fact", at: 11 }])

    writeCandidates(l, before)
    expect(fs.existsSync(`${l.candidatesFile}.migrated`)).toBe(true)
    const after = readCandidates(l)
    expect(after.items.map((m) => m.id)).toEqual(["mem_cand1"])
    expect(after.rejected).toEqual([{ text: "Rejected legacy fact", at: 11 }])
  })
})

describe("search and formatting", () => {
  test("finds memories by keyword, tag and typo", () => {
    const l = layout()
    const store = readStore(l)
    saveMemory(l, store, "Raspberry Pi 400 runs OpenCode", ["hardware"], false)
    saveMemory(l, readStore(l), "User speaks Persian", ["language"], false)

    expect(searchMemories(readStore(l), "raspberry")[0].tags).toContain("hardware")
    expect(searchMemories(readStore(l), "hardwre")[0].tags).toContain("hardware")
    expect(searchMemories(readStore(l), "persian")[0].tags).toContain("language")
  })

  test("cross-language search: Persian query finds English memory", () => {
    const l = layout()
    saveMemory(l, readStore(l), "The memory plugin is installed from GitHub", ["plugin"], false)
    saveMemory(l, readStore(l), "The cat sleeps on the sofa", ["home"], false)

    expect(searchMemories(readStore(l), "پلاگین")[0].tags).toContain("plugin")
    expect(searchMemories(readStore(l), "حافظه")[0].tags).toContain("plugin")
  })

  test("cross-language search: English query finds Persian memory", () => {
    const l = layout()
    saveMemory(
      l,
      readStore(l),
      "پلاگین حافظه روی گیت‌هاب نصب است",
      ["plugin"],
      false,
    )
    saveMemory(l, readStore(l), "گربه روی مبل خوابیده است", ["home"], false)

    expect(searchMemories(readStore(l), "memory plugin")[0].tags).toContain(
      "plugin",
    )
    expect(searchMemories(readStore(l), "github")[0].tags).toContain("plugin")
  })

  test("multi-word synonyms work across languages", () => {
    const l = layout()
    saveMemory(l, readStore(l), "My laptop runs Linux", ["hw"], false)
    saveMemory(l, readStore(l), "The kitchen sink is broken", ["home"], false)

    expect(searchMemories(readStore(l), "لپ تاپ")[0].tags).toContain("hw")
  })

  // Found by a live-use sweep on 2026-12-13: natural Persian questions
  // ("مشکل آیکن‌های گمشده روی پای چطور درست شد؟", "لپ‌تاپ دانشگاه بخرم؟")
  // missed English memories because آیکن/آیکون, گمشده, دانشگاه, the بخرم
  // verb form and bare جدید had no lexicon bridge. پای (colloquial "Pi",
  // but literally "leg") is deliberately NOT bridged: it is too ambiguous.
  test("live-use Persian gaps: icon, missing, university, buy forms, new", () => {
    const l = layout()
    saveMemory(
      l,
      readStore(l),
      "Missing icons fix: delete the shadowing index.theme so GTK falls back to the system theme",
      ["icons-fix"],
      false,
    )
    saveMemory(
      l,
      readStore(l),
      "Bluetooth phone connection needs a manual reconnect after reboot",
      ["bluetooth"],
      false,
    )
    saveMemory(
      l,
      readStore(l),
      "University student is buying a 15 inch laptop for programming",
      ["laptop-buy"],
      false,
    )
    saveMemory(
      l,
      readStore(l),
      "Windows laptop has OpenCode installed for the owner",
      ["laptop-win"],
      false,
    )
    saveMemory(l, readStore(l), "The newest build was released", ["release"], false)

    const hasTag = (q: string, tag: string) =>
      searchMemories(readStore(l), q, 10).some((m) => m.tags.includes(tag))

    expect(searchMemories(readStore(l), "مشکل آیکن های گمشده")[0]?.tags).toContain(
      "icons-fix",
    )
    expect(hasTag("آیکون", "icons-fix")).toBe(true)
    expect(hasTag("گمشده", "icons-fix")).toBe(true)
    expect(hasTag("دانشگاه", "laptop-buy")).toBe(true)
    expect(hasTag("بخرم", "laptop-buy")).toBe(true)
    expect(searchMemories(readStore(l), "لپ تاپ دانشگاه بخرم")[0]?.tags).toContain(
      "laptop-buy",
    )
    expect(hasTag("جدید", "release")).toBe(true)
    expect(hasTag("نسخه جدید", "release")).toBe(true)
    // پای alone means "leg" in Persian; it must not match Pi hardware.
    saveMemory(l, readStore(l), "Raspberry Pi 400 runs OpenCode", ["hardware"], false)
    expect(hasTag("پای", "hardware")).toBe(false)
  })

  test("everyday preference words bridge languages", () => {
    const l = layout()
    saveMemory(
      l,
      readStore(l),
      "پویا پاسخ‌های کوتاه فارسی را ترجیح می‌دهد",
      ["fa-short"],
      false,
      { kind: "preference" },
    )
    saveMemory(
      l,
      readStore(l),
      "پویا پاسخ‌های طولانی فارسی را ترجیح می‌دهد",
      ["fa-long"],
      false,
      { kind: "preference" },
    )
    saveMemory(
      l,
      readStore(l),
      "User prefers short answers",
      ["en-short"],
      false,
      { kind: "preference" },
    )

    // Full cross-language preference query, both directions. The exact-language
    // memory naturally ranks first; the translation must at least be a hit.
    expect(
      searchMemories(readStore(l), "prefers short answers in Persian")[0].tags,
    ).toContain("fa-short")
    expect(
      searchMemories(readStore(l), "پاسخ کوتاه فارسی را ترجیح می‌دهد", 10).some(
        (m) => m.tags.includes("en-short"),
      ),
    ).toBe(true)
    // Antonyms stay apart: "long" must not surface the short preference first.
    expect(
      searchMemories(readStore(l), "long answers in Persian")[0].tags,
    ).toContain("fa-long")
    expect(
      searchMemories(readStore(l), "long answers in Persian")[0].tags,
    ).not.toContain("fa-short")
  })

  test("temporal and frequency words bridge languages", () => {
    const l = layout()
    const save = (text: string, tags: string[]) =>
      saveMemory(l, readStore(l), text, tags, false)
    save("امروز تغییرات سرور را اعمال می‌کنیم", ["fa-today"])
    save("We apply server changes today", ["en-today"])
    save("در حال حاضر مهاجرت ماژول احراز هویت در جریان است", ["fa-now"])
    save("سرور فعلی روی شبکه داخلی است", ["fa-current"])
    save("سرور همیشه روی شبکه داخلی است", ["fa-always"])
    save("The server always stays on", ["en-always"])
    save("سرور هرگز در روزهای کاری خاموش نمی‌شود", ["fa-never"])
    save("The server never sleeps on weekdays", ["en-never"])

    const hasTag = (q: string, tag: string) =>
      searchMemories(readStore(l), q, 10).some((m) => m.tags.includes(tag))

    expect(hasTag("today server changes", "fa-today")).toBe(true)
    expect(hasTag("امروز", "en-today")).toBe(true)
    expect(hasTag("currently authentication module migration", "fa-now")).toBe(true)
    expect(hasTag("currently", "fa-current")).toBe(true)
    expect(hasTag("always internal network", "fa-always")).toBe(true)
    expect(hasTag("never sleeps", "fa-never")).toBe(true)
    expect(hasTag("هرگز خاموش نمی‌شود", "en-never")).toBe(true)
    // Antonyms must not bridge into each other.
    expect(hasTag("never", "en-always")).toBe(false)
    expect(hasTag("never", "fa-always")).toBe(false)
    expect(hasTag("always", "en-never")).toBe(false)
    expect(hasTag("always", "fa-never")).toBe(false)
    expect(hasTag("tomorrow", "fa-today")).toBe(false)
  })

  test("antonym memories are down-ranked, both-sides mentions are not", () => {
    const l = layout()
    const now = Date.now()
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: now,
      updatedAt: now,
    }
    const faShort = {
      ...base,
      id: "mem_fa_short",
      text: "پویا پاسخ‌های کوتاه فارسی را ترجیح می‌دهد",
      tags: ["preference"],
    }
    const enLong = {
      ...base,
      id: "mem_en_long",
      text: "User prefers long detailed answers in Persian",
      tags: ["preference-long"],
    }
    const both = {
      ...base,
      id: "mem_both",
      text: "User prefers short answers, not long ones",
      tags: ["both"],
    }
    writeStore(l, { version: 2, memories: [faShort, enLong, both] })

    const q = "prefers short answers in Persian"
    expect(score(faShort as any, q)).toBeGreaterThan(score(enLong as any, q))
    expect(searchMemories(readStore(l), q)[0].id).toBe("mem_fa_short")
    // Mentioning both sides ("short, not long") keeps the full score.
    expect(score(both as any, q)).toBeGreaterThan(score(enLong as any, q))

    const alwaysMem = {
      ...base,
      id: "mem_always",
      text: "The server always stays on",
    }
    expect(score(alwaysMem as any, "server never")).toBeLessThan(
      score(
        { ...alwaysMem, text: "The server never stays off" } as any,
        "server never",
      ),
    )
  })

  test("concept overlap lifts a full paraphrase over a partial exact match", () => {
    const l = layout()
    const fa = saveMemory(l, readStore(l), "ماشین را سریع خریدیم", ["fa-car"], false)
    saveMemory(l, readStore(l), "The fast printer is in the office", ["decoy"], false)

    const hits = searchMemories(readStore(l), "automobile purchase fast")
    expect(hits[0].id).toBe(fa.id)
  })

  test("scale index candidates are a superset of brute-force hits", () => {
    const l = layout()
    const now = Date.now()
    let seed = 42
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
    const vocab = [
      "server", "backup", "plugin", "memory", "installed", "github",
      "config", "network", "printer", "rsync", "nightly", "hardware",
      "حافظه", "پلاگین", "سرور", "نصب", "گیتهاب", "شبکه", "بکاپ", "خراب",
      "سریع", "ماشین", "خرید", "память", "сервер", "сеть",
    ]
    const memories: any[] = []
    for (let i = 0; i < 350; i++) {
      const words = Array.from(
        { length: 8 },
        () => vocab[Math.floor(rnd() * vocab.length)],
      )
      memories.push({
        id: `mem_${i}`,
        text: `${words.join(" ")} item${i}`,
        tags: [vocab[i % vocab.length]],
        pinned: false,
        scope: "global",
        kind: i % 41 === 0 ? "state" : "fact",
        expiresAt: i % 41 === 0 ? now - 1000 : undefined,
        supersededBy: i % 37 === 0 && i !== 0 ? "mem_0" : undefined,
        createdAt: now,
        updatedAt: now,
      })
    }
    writeStore(l, { version: 2, memories })
    const store = readStore(l)
    const index = buildSearchIndex(store.memories)

    for (const q of [
      "server backup",
      "hardwre",
      "پلاگین حافظه",
      "memory plugin installed github",
      "ماشین سریع خرید",
      "automobile purchase fast",
      "network config",
      "zzzqqq",
    ]) {
      const brute = store.memories
        .map((m) => ({ m, s: score(m, q) }))
        .filter(
          (x) =>
            x.s > 0 &&
            !x.m.supersededBy &&
            !isExpired(x.m),
        )
        .sort((a, b) => b.s - a.s)
        .slice(0, 20)
        .map((x) => x.m.id)
      const viaIndex = searchMemories(store, q, 20, { index }).map((m) => m.id)
      expect(viaIndex).toEqual(brute)
      const candidates = searchCandidateIds(store.memories, q, buildLexicon(), index)
      for (const id of brute) expect(candidates.has(id)).toBe(true)
    }
  })

  test("build and brand words bridge languages", () => {
    const l = layout()
    saveMemory(l, readStore(l), "این پلاگین را دیپسیک ساخته است", ["origin"], false)
    saveMemory(l, readStore(l), "The plugin documentation is long and detailed", ["doc"], false)

    const hits = searchMemories(readStore(l), "who built the plugin deepseek")
    expect(hits[0].tags).toContain("origin")
  })

  test("next-step and decision words bridge languages", () => {
    const l = layout()
    saveMemory(
      l,
      readStore(l),
      "Handoff: latest release is ready, next step is the deploy dry run",
      ["handoff"],
      false,
      { kind: "state" },
    )
    saveMemory(
      l,
      readStore(l),
      "تصمیم گرفتیم انتشار را تا تکمیل تست‌ها عقب بیندازیم",
      ["fa-decision"],
      false,
      { kind: "decision" },
    )
    saveMemory(l, readStore(l), "The project timeline is long and detailed", ["doc"], false)

    expect(
      searchMemories(readStore(l), "قدم بعدی چیه")[0].tags,
    ).toContain("handoff")
    expect(
      searchMemories(readStore(l), "what did we decide")[0].tags,
    ).toContain("fa-decision")
  })

  test("curated memories outrank long notes on generic queries", () => {
    const l = layout()
    const now = Date.now()
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: now,
      updatedAt: now,
    }
    writeStore(l, {
      version: 2,
      memories: [
        {
          ...base,
          id: "mem_note",
          text:
            "پلاگین حافظه اوپن کد کانفیگ مسیر نصب zxqvault ".repeat(30),
          tags: ["note", "guide"],
          source: "notes/guide.md",
        },
        {
          ...base,
          id: "mem_plain",
          text: "The memory plugin is now installed from GitHub at the latest version",
          kind: "state" as const,
          tags: ["state"],
        },
      ],
    })

    const generic = searchMemories(
      readStore(l),
      "وضعیت فعلی پلاگین حافظه آخرین نسخه",
    )
    expect(generic[0].id).toBe("mem_plain")
    // A term that only exists in the note still finds the note first.
    expect(searchMemories(readStore(l), "zxqvault")[0].id).toBe("mem_note")
  })

  test("loanword skeletons match transliterations", () => {
    const l = layout()
    saveMemory(l, readStore(l), "Back up the database nightly", ["db"], false)
    saveMemory(l, readStore(l), "The weather is sunny today", ["home"], false)

    expect(searchMemories(readStore(l), "دیتابیس")[0].tags).toContain("db")
  })

  test("short consonant collisions do not create false hits", () => {
    const l = layout()
    saveMemory(l, readStore(l), "The system boots in three seconds", ["os"], false)
    saveMemory(l, readStore(l), "Steam games are installed here", ["games"], false)
    saveMemory(l, readStore(l), "این یک جمله فارسی است", ["fa"], false)

    const hits = searchMemories(readStore(l), "استیم")
    expect(hits.every((m) => m.tags.includes("games"))).toBe(true)
    expect(hits[0]?.tags).toContain("games")
  })

  test("synonyms match whole words, not fragments", () => {
    const l = layout()
    saveMemory(l, readStore(l), "کدام مسیر درست است؟", ["fa"], false)
    saveMemory(l, readStore(l), "این کد را اجرا کن", ["dev"], false)

    expect(searchMemories(readStore(l), "code")).toHaveLength(1)
    expect(searchMemories(readStore(l), "code")[0].tags).toContain("dev")
  })

  test("bridges many languages, not just Persian and English", () => {
    const l = layout()
    const save = (text: string, tags: string[]) =>
      saveMemory(l, readStore(l), text, tags, false)
    save("Память плагина хранится локально", ["ru"])
    save("Die Datei liegt im Ordner", ["de"])
    save("La memoria del proyecto está aquí", ["es"])
    save("الذاكرة محفوظة على القرص", ["ar"])
    save("Bellek yerel olarak saklanır", ["tr"])
    save("Η μνήμη είναι τοπική", ["el"])
    save("Հիշողությունը տեղական է", ["hy"])
    save("بیرگە بە شێوەی خۆجێیی هەڵدەگیرێت", ["ckb"])
    save("Têbîniya bîranînê li vir e", ["kmr"])

    const tags = searchMemories(readStore(l), "memory", 20).map(
      (m) => m.tags[0],
    )
    for (const tag of ["ru", "de", "es", "ar", "tr", "el", "hy", "ckb", "kmr"]) {
      if (tag === "de") continue // this one is about a file, not memory
      expect(tags).toContain(tag)
    }
    expect(searchMemories(readStore(l), "فایل")[0].tags).toContain("de")
    expect(searchMemories(readStore(l), "память")[0].tags).toContain("ru")
  })

  test("handles articles, plurals and inflected forms", () => {
    const l = layout()
    saveMemory(l, readStore(l), "الذاكرة محفوظة على القرص", ["ar"], false)
    saveMemory(l, readStore(l), "فایل‌ها در پوشه هستند", ["fa"], false)
    saveMemory(l, readStore(l), "Belleği temizle", ["tr"], false)

    expect(
      searchMemories(readStore(l), "ذاكرة", 20).some((m) =>
        m.tags.includes("ar"),
      ),
    ).toBe(true)
    expect(
      searchMemories(readStore(l), "file", 20).some((m) =>
        m.tags.includes("fa"),
      ),
    ).toBe(true)
    expect(
      searchMemories(readStore(l), "bellek", 20).some((m) =>
        m.tags.includes("tr"),
      ),
    ).toBe(true)
  })

  test("skeletons bridge Cyrillic and Greek loans", () => {
    const l = layout()
    saveMemory(l, readStore(l), "Network traffic is high", ["net"], false)
    saveMemory(l, readStore(l), "The garden needs water", ["home"], false)

    expect(searchMemories(readStore(l), "трафик")[0].tags).toContain("net")
  })

  test("lookalike words do not become false hits", () => {
    const l = layout()
    saveMemory(l, readStore(l), "This will probably work", ["guess"], false)
    saveMemory(l, readStore(l), "Software architecture notes", ["arch"], false)
    saveMemory(l, readStore(l), "The problem is fixed", ["problem"], false)

    const problemHits = searchMemories(readStore(l), "problem", 10)
    expect(problemHits.map((m) => m.tags[0])).not.toContain("guess")
    expect(problemHits.map((m) => m.tags[0])).toContain("problem")

    const fileHits = searchMemories(readStore(l), "file", 10)
    expect(fileHits.map((m) => m.tags[0])).not.toContain("arch")
  })

  test("custom lexicon groups extend any language", () => {
    const l = layout()
    saveMemory(l, readStore(l), "Ali is my colleague", ["work"], false)
    saveMemory(l, readStore(l), "The printer is offline", ["hw"], false)

    const lexicon = buildLexicon([["colleague", "همکار", "колега"]])
    expect(
      searchMemories(readStore(l), "همکار", 10, { lexicon })[0].tags,
    ).toContain("work")
    expect(searchMemories(readStore(l), "همکار")).toHaveLength(0)
    expect(normalizeLexiconGroups([["a"], ["x", "y"], "bad"])).toEqual([
      ["x", "y"],
    ])
  })

  test("formats a list and stats", () => {
    const l = layout()
    const store = readStore(l)
    saveMemory(l, store, "Pinned fact", [], true)
    saveMemory(l, readStore(l), "Normal fact", ["x"], false)
    const text = formatList(readStore(l).memories)
    expect(text).toContain("📌")
    const stats = statsText(readStore(l))
    expect(stats).toContain("memories: 2")
    expect(stats).toContain("pinned: 1")
  })

  test("first-run hint guides a brand-new user from an empty store", () => {
    const hint = firstRunHint("/data/notes")
    expect(hint).toContain("No memories yet")
    expect(hint).toContain("Remember that I deploy with Docker")
    expect(hint).toContain("/data/notes")
    expect(hint).toContain("/memory sync")
    expect(hint).toContain("/memory cloud status")
    expect(hint).toContain("autoExtract")
  })
})

describe("supersede", () => {
  test("hides replaced memories from search and context", () => {
    const l = layout()
    const old = saveMemory(
      l,
      readStore(l),
      "Plugin lives at /home/pouya/Projects/opencode-memory-local",
      ["plugin"],
      false,
    )
    const next = saveMemory(
      l,
      readStore(l),
      "Plugin is installed from GitHub",
      ["plugin"],
      false,
      { supersedes: [old.id] },
    )
    const store = readStore(l)
    expect(store.memories).toHaveLength(2)
    expect(store.memories.find((m) => m.id === old.id)?.supersededBy).toBe(
      next.id,
    )
    expect(searchMemories(store, "plugin")).toHaveLength(1)
    expect(searchMemories(store, "plugin")[0].id).toBe(next.id)
    expect(
      searchMemories(store, "plugin", 10, { includeSuperseded: true }),
    ).toHaveLength(2)
    const block = buildContextBlock(store)!
    expect(block).toContain(next.id)
    expect(block).not.toContain(old.id)
  })

  test("does not merge into a memory that is being replaced", () => {
    const l = layout()
    const old = saveMemory(
      l,
      readStore(l),
      "Deploy target is /srv/app",
      [],
      false,
    )
    const next = saveMemory(
      l,
      readStore(l),
      "Deploy target is /opt/app",
      [],
      false,
      { supersedes: [old.id] },
    )
    expect(next.merged).toBe(false)
    const store = readStore(l)
    expect(store.memories.find((m) => m.id === next.id)?.text).toBe(
      "Deploy target is /opt/app",
    )
    expect(store.memories.find((m) => m.id === old.id)?.supersededBy).toBe(
      next.id,
    )
  })

  test("does not revive or merge into a superseded memory", () => {
    const l = layout()
    const old = saveMemory(
      l,
      readStore(l),
      "Deploy target is /srv/app",
      [],
      false,
    )
    const next = saveMemory(
      l,
      readStore(l),
      "Deploy target is /opt/app",
      [],
      false,
      { supersedes: [old.id] },
    )
    const again = saveMemory(
      l,
      readStore(l),
      "Deploy target is /srv/app",
      [],
      false,
    )
    expect(again.id).not.toBe(old.id)
    expect(again.merged).toBe(false)
    const store = readStore(l)
    expect(store.memories.find((m) => m.id === old.id)?.supersededBy).toBe(
      next.id,
    )
    expect(
      searchMemories(store, "deploy target")
        .map((m) => m.id)
        .sort(),
    ).toEqual([next.id, again.id].sort())
  })

  test("list marks superseded entries and stats count them", () => {
    const l = layout()
    const old = saveMemory(l, readStore(l), "Old fact", [], false)
    saveMemory(l, readStore(l), "New fact", [], false, {
      supersedes: [old.id],
    })
    const store = readStore(l)
    expect(formatList(store.memories)).toContain("superseded by")
    expect(statsText(store)).toContain("superseded: 1")
  })
})

describe("smart save warnings", () => {
  test("conflicting saves report the existing memory id", () => {
    const l = layout()
    const port = saveMemory(l, readStore(l), "Server SSH port is 2222", [], false)
    const clash = saveMemory(l, readStore(l), "Server SSH port is 22", [], false)
    expect(clash.merged).toBe(false)
    expect(clash.conflicts).toEqual([port.id])

    const vpnOn = saveMemory(l, readStore(l), "Lab VPN is enabled", [], false)
    const vpnOff = saveMemory(l, readStore(l), "Lab VPN is not enabled", [], false)
    expect(vpnOff.conflicts).toContain(vpnOn.id)

    // Explicitly replacing the old fact suppresses the warning for it.
    const replaced = saveMemory(l, readStore(l), "Server SSH port is 2200", [], false, {
      supersedes: [port.id],
    })
    expect(replaced.conflicts).not.toContain(port.id)
  })

  test("time-sensitive wording is flagged unless saved as state", () => {
    const l = layout()
    const asFact = saveMemory(
      l,
      readStore(l),
      "Currently migrating the auth module",
      [],
      false,
      { kind: "fact" },
    )
    expect(asFact.temporal).toBe(true)

    const asState = saveMemory(
      l,
      readStore(l),
      "Currently drafting the release notes",
      [],
      false,
      { kind: "state" },
    )
    expect(asState.temporal).toBe(false)
    expect(asState.conflicts).toEqual([])
  })

  test("the same fact in another language is flagged as a possible duplicate", () => {
    const l = layout()
    const en = saveMemory(
      l,
      readStore(l),
      "The memory plugin is installed from GitHub",
      ["plugin"],
      false,
    )
    const fa = saveMemory(
      l,
      readStore(l),
      "پلاگین حافظه روی گیت‌هاب نصب است",
      ["plugin"],
      false,
    )
    expect(fa.merged).toBe(false)
    expect(fa.duplicates).toEqual([en.id])
    expect(fa.conflicts).toEqual([])

    const unrelated = saveMemory(
      l,
      readStore(l),
      "The VPN uses Windscribe on the Pi",
      ["vpn"],
      false,
    )
    expect(unrelated.duplicates).toEqual([])
  })

  test("inferTags picks up known concepts in first-mention order", () => {
    expect(inferTags("The memory plugin is installed from GitHub")).toEqual([
      "memory",
      "plugin",
      "install",
      "github",
    ])
    expect(inferTags("پلاگین حافظه روی گیت‌هاب نصب است")).toContain("plugin")
    expect(inferTags("پلاگین حافظه روی گیت‌هاب نصب است")).toContain("github")
    expect(inferTags("Some entirely unremarkable sentence here")).toEqual([])
  })

  test("inferKind reads strong wording cues", () => {
    expect(inferKind("Currently migrating the auth module")).toBe("state")
    expect(inferKind("امروز سرور را راه‌اندازی می‌کنیم")).toBe("state")
    expect(inferKind("We decided to use pnpm for this repo")).toBe("decision")
    expect(inferKind("Lesson learned: always verify the backup")).toBe("lesson")
    expect(inferKind("Pouya prefers short answers")).toBe("preference")
    expect(inferKind("The server is in the rack")).toBeUndefined()
  })

  test("handoff without tags gets inferred tags plus the handoff tag", () => {
    const l = layout()
    const res = saveHandoff(
      l,
      readStore(l),
      "Handoff: the memory plugin needs a deploy dry run",
      {},
    )
    const mem = readStore(l).memories.find((m) => m.id === res.id)!
    expect(mem.tags).toContain("handoff")
    expect(mem.tags).toContain("memory")
    expect(mem.tags).toContain("plugin")
  })
})

describe("state expiry", () => {
  function expire(l: Layout, id: string) {
    const store = readStore(l)
    const mem = store.memories.find((m) => m.id === id)!
    mem.expiresAt = Date.now() - 1000
    writeStore(l, store)
  }

  test("expired state memories disappear from search and context", () => {
    const l = layout()
    const saved = saveMemory(
      l,
      readStore(l),
      "Currently migrating the auth module",
      ["auth"],
      false,
      { kind: "state", ttlDays: 2 },
    )
    const fresh = readStore(l)
    const mem = fresh.memories.find((m) => m.id === saved.id)!
    expect(mem.expiresAt).toBeGreaterThan(Date.now())
    expect(isExpired(mem)).toBe(false)

    expire(l, saved.id)
    const store = readStore(l)
    expect(searchMemories(store, "auth")).toHaveLength(0)
    expect(
      searchMemories(store, "auth", 10, { includeExpired: true }),
    ).toHaveLength(1)
    expect(buildContextBlock(store)).toBeUndefined()
    expect(formatList(store.memories)).toContain("expired state")
    expect(formatMemory(store.memories[0])).toContain("{state, expired state}")
    expect(statsText(store)).toContain("expired state: 1")
  })

  test("only state memories expire", () => {
    const l = layout()
    const fact = saveMemory(l, readStore(l), "Pi has 4GB RAM", [], false, {
      kind: "fact",
    })
    const lesson = saveMemory(
      l,
      readStore(l),
      "Wayland needs XWayland for Hiddify",
      [],
      false,
      { kind: "lesson" },
    )
    const forever = saveMemory(
      l,
      readStore(l),
      "Long-running migration of the auth module",
      [],
      false,
      { kind: "state", ttlDays: 0 },
    )
    const store = readStore(l)
    for (const id of [fact.id, lesson.id, forever.id]) {
      const mem = store.memories.find((m) => m.id === id)!
      mem.updatedAt = Date.now() - 400 * 86_400_000
      expect(isExpired(mem)).toBe(false)
    }
    expect(store.memories.find((m) => m.id === forever.id)?.expiresAt).toBe(0)
  })

  test("legacy state memories expire from their last update", () => {
    const now = Date.now()
    const base = {
      tags: [],
      pinned: false,
      scope: "global" as const,
      kind: "state" as const,
      createdAt: now,
    }
    expect(
      isExpired({
        ...base,
        id: "mem_old",
        text: "Old transient context",
        updatedAt: now - 20 * 86_400_000,
      }),
    ).toBe(true)
    expect(
      isExpired({
        ...base,
        id: "mem_new",
        text: "Fresh transient context",
        updatedAt: now - 60_000,
      }),
    ).toBe(false)
  })

  test("an expired memory never absorbs a new fact", () => {
    const l = layout()
    const first = saveMemory(
      l,
      readStore(l),
      "Deploy target is /srv/old",
      ["deploy"],
      false,
      { kind: "state", ttlDays: 1 },
    )
    expire(l, first.id)
    const second = saveMemory(
      l,
      readStore(l),
      "Deploy target is /srv/old",
      ["deploy"],
      false,
    )
    expect(second.merged).toBe(false)
    expect(second.id).not.toBe(first.id)
    const store = readStore(l)
    expect(store.memories.find((m) => m.id === first.id)?.expiresAt).toBeLessThan(
      Date.now(),
    )
    expect(store.memories.find((m) => m.id === second.id)?.expiresAt).toBe(
      undefined,
    )
  })

  test("doctor reports expired state memories", () => {
    const l = layout()
    const saved = saveMemory(
      l,
      readStore(l),
      "Temporary deploy target",
      [],
      false,
      { kind: "state", ttlDays: 1 },
    )
    expire(l, saved.id)
    const result = doctorText(l, readStore(l))
    expect(result).toContain("expired state memories")
    expect(result).toContain(saved.id)
  })
})

describe("handoff across chats and models", () => {
  test("a new handoff supersedes the previous one for the same place", () => {
    const l = layout()
    const project = fs.mkdtempSync(path.join(os.tmpdir(), "proj-handoff-"))
    tempDirs.push(project)

    const first = saveHandoff(
      l,
      readStore(l),
      "Handoff one: auth migration halfway, next step is token refresh",
      { scope: "project", project, tags: ["auth"] },
    )
    expect(first.superseded).toBe(0)
    const firstMem = readStore(l).memories.find((m) => m.id === first.id)!
    expect(firstMem.kind).toBe("state")
    expect(firstMem.tags).toContain("handoff")
    expect(firstMem.tags).toContain("auth")
    expect(firstMem.expiresAt).toBeGreaterThan(Date.now())

    const second = saveHandoff(
      l,
      readStore(l),
      "Handoff two: auth migration done, next step is the deploy dry run",
      { scope: "project", project },
    )
    expect(second.superseded).toBe(1)
    const store = readStore(l)
    expect(store.memories.find((m) => m.id === first.id)?.supersededBy).toBe(
      second.id,
    )
    // The next chat/model sees only the latest handoff.
    expect(searchMemories(store, "auth migration").map((m) => m.id)).toEqual([
      second.id,
    ])
    const block = buildContextBlock(store, { projectDir: project })!
    expect(block).toContain("deploy dry run")
    expect(block).not.toContain("token refresh")

    // A global handoff is a different place and does not replace it.
    const global = saveHandoff(l, readStore(l), "Global note for every project", {
      scope: "global",
    })
    expect(global.superseded).toBe(0)
    expect(
      readStore(l).memories.find((m) => m.id === second.id)?.supersededBy,
    ).toBeUndefined()
    expect(saveHandoff(l, readStore(l), "  ", {}).id).toBe("")
  })
})

describe("associative links and access reinforcement", () => {
  test("linked memories surface in search and context, and survive export", () => {
    const l = layout()
    const b = saveMemory(
      l,
      readStore(l),
      "The backup server uses rsync nightly",
      ["backup"],
      false,
    )
    const a = saveMemory(
      l,
      readStore(l),
      "Release checklist for the backup server",
      ["release"],
      false,
      { links: [b.id] },
    )
    saveMemory(l, readStore(l), "Team lunch on Thursdays at the bistro", ["misc"], false)

    const hits = searchMemories(readStore(l), "release checklist")
    expect(hits[0].id).toBe(a.id)
    expect(hits.map((m) => m.id)).toContain(b.id)
    expect(formatMemory(readStore(l).memories.find((m) => m.id === a.id)!)).toContain(
      `links:${b.id}`,
    )

    const block = buildContextBlock(readStore(l), {
      query: "release checklist",
    })!
    expect(block.indexOf("rsync nightly")).toBeLessThan(
      block.indexOf("Team lunch"),
    )

    const dest = layout()
    const target = readStore(dest)
    importMemories(target, exportStore(readStore(l)))
    expect(
      target.memories.find((m) => m.id === a.id)?.links,
    ).toEqual([b.id])
  })

  test("explicit reads reinforce recency; doctor flags dangling links", () => {
    const l = layout()
    const now = Date.now()
    const old = now - 40 * 86_400_000
    writeStore(l, {
      version: 2,
      memories: [
        {
          id: "mem_acc",
          text: "Sensor calibration is done yearly",
          tags: [],
          pinned: false,
          scope: "global",
          kind: "fact",
          links: ["mem_missing"],
          accessCount: 2,
          lastAccessedAt: old - 1000,
          createdAt: old,
          updatedAt: old,
        },
      ],
    })

    const before = readStore(l).memories[0]
    expect(before.accessCount).toBe(2)
    expect(before.links).toEqual(["mem_missing"])
    const clone = { ...before, accessCount: 0, lastAccessedAt: undefined }
    expect(score(before, "sensor calibration")).toBeGreaterThan(
      score(clone as any, "sensor calibration"),
    )

    const touched = touchMemory(l, readStore(l), "mem_acc")!
    expect(touched.accessCount).toBe(3)
    expect(touched.lastAccessedAt).toBeGreaterThan(old)
    expect(touched.updatedAt).toBe(old) // reading does not edit the fact
    expect(touched.lastEditedAt ?? touched.updatedAt).toBe(old)
    expect(touched.lastConfirmedAt).toBeUndefined()
    expect(readStore(l).memories[0].accessCount).toBe(3)

    const result = doctorText(l, readStore(l))
    expect(result).toContain("links to missing memories")
    expect(result).toContain("mem_acc -> mem_missing")
  })
})

describe("memory_why score explanations", () => {
  const now = Date.now()
  const base = {
    pinned: false,
    scope: "global" as const,
    kind: "fact" as const,
    createdAt: now,
    updatedAt: now,
  }
  const mem = (over: Record<string, unknown>) => ({ ...base, tags: [], ...over })

  test("breakdown components always sum to the ranking score", () => {
    const corpus: any[] = [
      mem({
        id: "mem_backup",
        text: "The backup server uses rsync nightly",
        tags: ["backup", "server"],
        pinned: true,
        accessCount: 25,
      }),
      mem({
        id: "mem_fa",
        text: "پویا پاسخ‌های کوتاه فارسی را ترجیح می‌دهد",
        tags: ["preference"],
      }),
      mem({
        id: "mem_enplugin",
        text: "Local memory plugin for OpenCode, no embeddings",
        tags: ["plugin"],
      }),
      mem({ id: "mem_always", text: "The server always stays on" }),
      mem({
        id: "mem_note",
        text: "# Hardware\nRaspberry Pi NAS with a big database disk",
        tags: ["hardware"],
        source: "notes/hardware.md",
      }),
      mem({
        id: "mem_old",
        text: "Old sensor calibration yearly",
        updatedAt: now - 400 * 86_400_000,
        createdAt: now - 400 * 86_400_000,
        accessCount: 3,
      }),
      mem({
        id: "mem_dismissed",
        text: "Deploy service uses blue containers",
        tags: ["deploy"],
        negativeFeedback: 4,
      }),
    ]
    const queries = [
      "backup server",
      "hardwre database",
      "پلاگین حافظه",
      "server never",
      "prefers short answers",
      "sensor calibration",
      "deploy service containers",
      "zxqvault unrelated",
      "",
    ]
    for (const m of corpus) {
      for (const q of queries) {
        const b = scoreBreakdown(m, q)
        expect(b.total).toBeCloseTo(score(m, q), 4)
        const components =
          (b.phrase?.points ?? 0) +
          b.exactTokens.length * 2 +
          b.tokenMatches.reduce((sum, t) => sum + t.points, 0) +
          b.tagPoints +
          b.conceptBonus
        expect(components).toBeCloseTo(b.subtotal, 6)
        if (b.subtotal === 0) {
          expect(b.total).toBe(0)
          expect(b.recencyBoost).toBe(0)
        } else {
          expect(
            b.subtotal *
              b.antonymFactor *
              b.noteFactor *
              b.feedbackFactor +
              b.recencyBoost +
              b.familiarityBoost +
              b.pinnedBoost,
          ).toBeCloseTo(b.total, 6)
        }
      }
    }
  })

  test("exact, fuzzy, cross-language and antonym components are named", () => {
    const backup = mem({
      id: "mem_b",
      text: "The backup server uses rsync nightly",
      tags: ["backup"],
    }) as any
    const exact = scoreBreakdown(backup, "backup server")
    expect(exact.phrase).toEqual({
      kind: "exact",
      points: 8,
      term: "backup server",
    })
    expect(exact.exactTokens).toContain("backup")
    expect(exact.tagMatches).toContain("backup")

    const fuzzy = scoreBreakdown(
      mem({ id: "mem_hw", text: "Hardware list for the lab" }) as any,
      "hardwre",
    )
    expect(fuzzy.tokenMatches).toHaveLength(1)
    expect(fuzzy.tokenMatches[0].kind).toBe("fuzzy")
    expect(fuzzy.tokenMatches[0].matchedWord).toBe("hardware")

    const cross = scoreBreakdown(
      mem({ id: "mem_pl", text: "Local memory plugin" }) as any,
      "حافظه",
    )
    expect(cross.tokenMatches.length).toBeGreaterThan(0)
    expect(cross.tokenMatches[0].matchedWord).toBe("memory")
    expect(cross.tokenMatches[0].points).toBeCloseTo(1.8, 6)

    const opposed = scoreBreakdown(
      mem({ id: "mem_al", text: "The server always stays on" }) as any,
      "server never",
    )
    expect(opposed.antonymMismatch).toBe(true)
    expect(opposed.antonymFactor).toBe(0.35)
    expect(
      formatMemoryExplanation(
        explainMemory(
          { version: 2, memories: [mem({ id: "mem_al", text: "The server always stays on" })] } as any,
          "mem_al",
          "server never",
        )!,
      ),
    ).toContain("antonym penalty")
  })

  test("explainMemory reports rank, link activation and hidden state", () => {
    const l = layout()
    const b = saveMemory(
      l,
      readStore(l),
      "The backup server uses rsync nightly",
      ["backup"],
      false,
    )
    const a = saveMemory(
      l,
      readStore(l),
      "Release checklist for the backup server",
      ["release"],
      false,
      { links: [b.id] },
    )
    const store = readStore(l)

    // Direct hit: rank 1, lexical breakdown, no link derivation.
    const top = explainMemory(store, a.id, "release checklist")!
    expect(top.rank).toBe(1)
    expect(top.viaLink).toBeNull()
    expect(top.searchScore).toBeCloseTo(top.breakdown.total, 6)
    expect(formatMemoryExplanation(top)).toContain("rank 1")

    // No lexical match of its own: surfaces only through the link from a.
    const linked = explainMemory(store, b.id, "release checklist")!
    expect(linked.breakdown.total).toBe(0)
    expect(linked.viaLink?.fromId).toBe(a.id)
    expect(linked.viaLink?.distance).toBe(1)
    expect(linked.searchScore).toBeGreaterThan(0)
    expect(linked.rank).toBe(2)
    expect(formatMemoryExplanation(linked)).toContain("linked from")

    // Search-mode explanations follow the same order as searchMemories.
    expect(explainSearch(store, "release checklist", 10).map((e) => e.memory.id)).toEqual(
      searchMemories(store, "release checklist", 10).map((m) => m.id),
    )
    expect(formatExplanationList(explainSearch(store, "release checklist", 10))).toContain(
      "why:",
    )

    expect(explainMemory(store, "mem_missing", "release")).toBeUndefined()

    // Explaining is read-only: no rehearsal side effects.
    expect(readStore(l).memories.find((m) => m.id === a.id)?.accessCount ?? 0).toBe(0)
  })

  test("superseded memories explain as hidden unless explicitly included", () => {
    const l = layout()
    const oldM = saveMemory(l, readStore(l), "Deploy target is /srv/legacy", ["deploy"], false)
    saveMemory(l, readStore(l), "Deploy target is /srv/app", ["deploy"], false, {
      supersedes: [oldM.id],
    })
    const store = readStore(l)

    const hidden = explainMemory(store, oldM.id, "deploy target")!
    expect(hidden.hidden).toBe("superseded")
    expect(hidden.rank).toBeNull()
    expect(hidden.searchScore).toBe(0)
    expect(hidden.breakdown.total).toBeGreaterThan(0)
    expect(formatMemoryExplanation(hidden)).toContain("hidden from search")

    const included = explainMemory(store, oldM.id, "deploy target", {
      includeSuperseded: true,
    })!
    expect(included.rank).not.toBeNull()
    expect(included.searchScore).toBeGreaterThan(0)
  })
})

describe("Kurdish bridging", () => {
  test("suffixed Sorani and Kurmanji queries find English memories", () => {
    const l = layout()
    const en = saveMemory(
      l,
      readStore(l),
      "The plugin memory is stored locally on this device",
      ["en"],
      false,
    )
    saveMemory(l, readStore(l), "Team lunch on Thursdays at the bistro", ["misc"], false)
    const store = readStore(l)

    // Sorani definite/possessive suffix: بیرەوەریی = بیرەوەری + یی,
    // پلاگینەکە = پلاگین + ەکە. Both must strip to known lexicon terms.
    expect(searchMemories(store, "بیرەوەریی پلاگینەکە")[0].id).toBe(en.id)
    // Kurmanji definite suffixes: bîranîna, plugînê.
    expect(searchMemories(store, "bîranîna plugînê")[0].id).toBe(en.id)
    // Kurmanji plural/definite on a settings query finding an English memory
    // is covered by the benchmark; here the plain forms must bridge too.
    expect(searchMemories(store, "بیرەوەری پلاگین")[0].id).toBe(en.id)
  })

  test("Sorani queries find Kurmanji memories and vice versa", () => {
    const l = layout()
    const kmr = saveMemory(
      l,
      readStore(l),
      "Bîranîna plugînê di databese de tê hilanîn",
      ["kmr"],
      false,
    )
    saveMemory(l, readStore(l), "The weather is sunny over the harbour", ["misc"], false)
    const store = readStore(l)

    expect(searchMemories(store, "بیرەوەری پلاگین")[0].id).toBe(kmr.id)
    expect(searchMemories(store, "حافظه پلاگین")[0].id).toBe(kmr.id)
  })
})

describe("store lock", () => {
  const lockDirOf = (l: Layout) => `${l.storeFile}.lock`

  test("nested acquisition is depth-counted and release is idempotent", () => {
    const l = layout()
    const release1 = acquireStoreLock(l)
    const release2 = acquireStoreLock(l)
    release1()
    const release3 = acquireStoreLock(l) // still held at depth, must not block
    release2()
    release3()
    expect(fs.existsSync(lockDirOf(l))).toBe(false)
    const again = acquireStoreLock(l)
    again()
    again()
    expect(fs.existsSync(lockDirOf(l))).toBe(false)
  })

  test("withStoreLock releases when the callback throws", () => {
    const l = layout()
    expect(() =>
      withStoreLock(l, () => {
        throw new Error("boom")
      }),
    ).toThrow("boom")
    expect(fs.existsSync(lockDirOf(l))).toBe(false)
    const release = acquireStoreLock(l)
    release()
  })

  test("a live foreign lock times out instead of stealing", () => {
    const l = layout()
    fs.mkdirSync(lockDirOf(l), { recursive: true })
    fs.writeFileSync(
      path.join(lockDirOf(l), "owner.json"),
      JSON.stringify({ token: "other-process", pid: 999999, at: Date.now() }),
    )
    expect(() =>
      acquireStoreLock(l, { timeoutMs: 200, staleMs: 60_000 }),
    ).toThrow("memory store lock")
    // Holder finished: the lock frees up and is acquirable again.
    fs.rmSync(lockDirOf(l), { recursive: true, force: true })
    const release = acquireStoreLock(l, { timeoutMs: 200 })
    release()
    expect(fs.existsSync(lockDirOf(l))).toBe(false)
  })

  test("a stale lock from a crashed process is stolen", () => {
    const l = layout()
    fs.mkdirSync(lockDirOf(l), { recursive: true })
    fs.writeFileSync(
      path.join(lockDirOf(l), "owner.json"),
      JSON.stringify({ token: "crashed", pid: 999999, at: Date.now() - 60_000 }),
    )
    const past = new Date(Date.now() - 60_000)
    fs.utimesSync(lockDirOf(l), past, past)
    const release = acquireStoreLock(l, { timeoutMs: 1000, staleMs: 10_000 })
    release()
    expect(fs.existsSync(lockDirOf(l))).toBe(false)
  })

  test("two processes incrementing under the lock lose no updates", async () => {
    const l = layout()
    writeStore(l, {
      version: 2,
      memories: [
        {
          id: "mem_counter",
          text: "counter",
          tags: [],
          pinned: false,
          scope: "global",
          kind: "fact",
          accessCount: 0,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        } as any,
      ],
    })
    const coreUrl = new URL("../src/core.ts", import.meta.url).href
    const script = `
      import { createLayout, readStore, withStoreLock, writeStore } from ${JSON.stringify(coreUrl)}
      const l = createLayout({ dataDir: ${JSON.stringify(l.dataDir)} })
      const n = Number(process.argv[2] ?? "10")
      for (let i = 0; i < n; i++) {
        withStoreLock(l, () => {
          const s = readStore(l)
          const m = s.memories.find((x) => x.id === "mem_counter")
          m.accessCount = (m.accessCount ?? 0) + 1
          writeStore(l, s)
        })
      }
    `
    const scriptPath = path.join(l.dataDir, "counter-child.ts")
    fs.writeFileSync(scriptPath, script)
    const spawn = () =>
      Bun.spawn([process.execPath, scriptPath, "10"], {
        stdout: "ignore",
        stderr: "pipe",
      })
    const a = spawn()
    const b = spawn()
    const [ea, eb] = await Promise.all([a.exited, b.exited])
    expect(ea).toBe(0)
    expect(eb).toBe(0)
    expect(
      readStore(l).memories.find((m) => m.id === "mem_counter")?.accessCount,
    ).toBe(20)
  }, 30_000)
})

describe("negative feedback", () => {
  test("dismissals demote by a floored factor, never erase a hit", () => {
    const l = layout()
    const a = saveMemory(
      l,
      readStore(l),
      "Deploy service uses blue containers",
      ["blue"],
      false,
    )
    const b = saveMemory(
      l,
      readStore(l),
      "Deploy service uses green containers",
      ["green"],
      false,
    )
    const q = "deploy service containers"

    feedbackMemory(l, readStore(l), a.id, false)
    feedbackMemory(l, readStore(l), a.id, false)
    const store = readStore(l)

    const hits = searchMemories(store, q)
    expect(hits.map((m) => m.id)).toEqual([b.id, a.id])

    const bd = scoreBreakdown(store.memories.find((m) => m.id === a.id)!, q)
    expect(bd.feedbackFactor).toBeCloseTo(1 / 1.5, 6)
    expect(bd.total).toBeGreaterThan(0)
    expect(formatMemoryExplanation(explainMemory(store, a.id, q)!)).toContain(
      "negative feedback x0.67 (2 dismissals)",
    )

    // Even heavy dismissal keeps a lexical hit findable, just last.
    for (let i = 0; i < 30; i++) feedbackMemory(l, readStore(l), a.id, false)
    const heavy = readStore(l)
    expect(
      scoreBreakdown(heavy.memories.find((m) => m.id === a.id)!, q)
        .feedbackFactor,
    ).toBe(0.2)
    expect(searchMemories(heavy, "blue")[0].id).toBe(a.id)
  })

  test("feedbackMemory increments, undoes, persists and refuses notes", () => {
    const l = layout()
    const plain = saveMemory(
      l,
      readStore(l),
      "The staging server is eu-west-2",
      ["staging"],
      false,
    )

    expect(feedbackMemory(l, readStore(l), plain.id, false)).toEqual({
      id: plain.id,
      negativeFeedback: 1,
      changed: true,
      note: false,
    })
    expect(
      readStore(l).memories.find((m) => m.id === plain.id)?.negativeFeedback,
    ).toBe(1)
    expect(feedbackMemory(l, readStore(l), plain.id, false)?.negativeFeedback).toBe(2)
    expect(feedbackMemory(l, readStore(l), plain.id, true)).toEqual({
      id: plain.id,
      negativeFeedback: 1,
      changed: true,
      note: false,
    })
    expect(feedbackMemory(l, readStore(l), plain.id, true)?.negativeFeedback).toBe(0)
    expect(
      readStore(l).memories.find((m) => m.id === plain.id)?.negativeFeedback,
    ).toBeUndefined()
    expect(feedbackMemory(l, readStore(l), plain.id, true)).toEqual({
      id: plain.id,
      negativeFeedback: 0,
      changed: false,
      note: false,
    })
    expect(feedbackMemory(l, readStore(l), "mem_missing", false)).toBeUndefined()

    const noted = {
      id: "mem_note_fb",
      text: "# Deploy\nStaging lives in eu-west-2",
      tags: [],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      source: "notes/deploy.md",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    writeStore(l, { version: 2, memories: [...readStore(l).memories, noted] })
    expect(feedbackMemory(l, readStore(l), noted.id, false)).toEqual({
      id: noted.id,
      negativeFeedback: 0,
      changed: false,
      note: true,
    })
    expect(
      readStore(l).memories.find((m) => m.id === noted.id)?.negativeFeedback,
    ).toBeUndefined()
  })

  test("merging carries dismissals over and stats counts them", () => {
    const now = Date.now()
    const base: any = {
      id: "mem_base",
      text: "alpha beta",
      tags: [],
      pinned: false,
      scope: "global",
      kind: "fact",
      negativeFeedback: 2,
      createdAt: now,
      updatedAt: now,
    }
    const incoming: any = {
      ...base,
      id: "mem_incoming",
      text: "alpha beta gamma",
      negativeFeedback: 3,
    }
    expect(mergeInto(base, incoming)).toBe(true)
    expect(base.negativeFeedback).toBe(5)

    const l = layout()
    writeStore(l, { version: 2, memories: [base] })
    expect(statsText(readStore(l))).toContain("dismissed: 1")
  })
})

describe("auto-extract gating", () => {
  const longText = "I deploy everything with Docker on the staging server"

  test("hashing is stable and input-sensitive", () => {
    expect(hashExtractText(longText)).toBe(hashExtractText(longText))
    expect(hashExtractText(longText)).not.toBe(hashExtractText(longText + "!"))
    expect(hashExtractText(longText)).toHaveLength(64)
  })

  test("shouldAutoExtract dedupes by hash and rate-limits by interval", () => {
    const now = Date.now()
    expect(shouldAutoExtract("too short", undefined, now)).toBe(false)
    expect(shouldAutoExtract(longText, undefined, now)).toBe(true)

    const state = { textHash: hashExtractText(longText), extractedAt: now }
    // Same text again: already processed, whatever the clock says.
    expect(shouldAutoExtract(longText, state, now + 3_600_000)).toBe(false)
    // New text inside the minimum interval: wait.
    expect(
      shouldAutoExtract(longText + " in Berlin", state, now + 1000),
    ).toBe(false)
    // New text after the interval: extract.
    expect(
      shouldAutoExtract(longText + " in Berlin", state, now + 31_000),
    ).toBe(true)
  })

  test("extract state round-trips and tolerates corruption", () => {
    const l = layout()
    expect(readExtractState(l)).toBeUndefined()
    const state = { textHash: hashExtractText(longText), extractedAt: 12345 }
    writeExtractState(l, state)
    expect(readExtractState(l)).toEqual(state)
    fs.writeFileSync(path.join(l.dataDir, "extract-state.json"), "{not json")
    expect(readExtractState(l)).toBeUndefined()
  })
})

describe("trust layer candidates", () => {
  const fact = (text: string) => ({ text, tags: ["deploy"], pinned: false })

  test("provenance is stamped on save, preserved on read, dropped when malformed", () => {
    const l = layout()
    const saved = saveMemory(l, readStore(l), "Staging server is eu-west-2", ["staging"], false)
    const mem = readStore(l).memories.find((m) => m.id === saved.id)!
    expect(mem.prov?.origin).toBe("user")

    writeStore(l, {
      version: 2,
      memories: [{ ...mem, prov: { origin: "hacker", evidence: { quote: 42 } } as any }],
    })
    expect(readStore(l).memories[0].prov).toBeUndefined()

    writeStore(l, {
      version: 2,
      memories: [
        {
          ...mem,
          prov: { origin: "extracted", sessionId: "s1", evidence: { quote: "I use eu-west-2" } },
        },
      ],
    })
    const prov = readStore(l).memories[0].prov
    expect(prov?.origin).toBe("extracted")
    expect(prov?.sessionId).toBe("s1")
    expect(prov?.evidence?.quote).toBe("I use eu-west-2")
  })

  test("extracted facts stage invisibly and promote on corroboration from a second session", () => {
    const l = layout()
    const ctx = (sessionId: string, batchId: string) => ({
      userText: "We deploy staging to eu-west-2 every Friday afternoon",
      sessionId,
      batchId,
    })
    const f = fact("Staging deploys go to eu-west-2 on Fridays")

    expect(stageExtractedFacts(l, readStore(l), [f], ctx("sess-1", "batch-1"))).toEqual({
      created: 1,
      promoted: 0,
      corroborated: 0,
      dropped: 0,
    })
    expect(searchMemories(readStore(l), "eu-west-2")).toHaveLength(0)
    expect(listCandidates(l)).toHaveLength(1)
    expect(listCandidates(l)[0].prov?.origin).toBe("extracted")
    expect(listCandidates(l)[0].prov?.evidence?.quote).toContain("eu-west-2")

    // Same session again: corroborates in place, never promotes itself.
    expect(stageExtractedFacts(l, readStore(l), [f], ctx("sess-1", "batch-2")).promoted).toBe(0)
    expect(listCandidates(l)).toHaveLength(1)

    // A distinct second session promotes it to the active store.
    expect(stageExtractedFacts(l, readStore(l), [f], ctx("sess-2", "batch-3")).promoted).toBe(1)
    expect(listCandidates(l)).toHaveLength(0)
    const active = searchMemories(readStore(l), "eu-west-2")
    expect(active).toHaveLength(1)
    expect(active[0].prov?.promoted).toBe("corroboration")
  })

  test("gate drops tombstoned and over-cap facts; sweep expires old candidates", () => {
    const l = layout()
    const ctx = (batchId: string) => ({
      userText: "Connection string lives in the vault file",
      sessionId: "s1",
      batchId,
    })
    stageExtractedFacts(l, readStore(l), [fact("The connection string lives in the vault file")], ctx("b1"))
    expect(rejectCandidate(l, listCandidates(l)[0].id)).toBe(true)
    expect(listCandidates(l)).toHaveLength(0)

    const again = stageExtractedFacts(
      l,
      readStore(l),
      [fact("The connection string lives in the vault file")],
      ctx("b2"),
    )
    expect(again).toEqual({ created: 0, promoted: 0, corroborated: 0, dropped: 1 })

    const many = [
      "Alpha uses one cache",
      "Bravo uses two caches",
      "Charlie uses three caches",
      "Delta uses four caches",
    ].map(fact)
    const capped = stageExtractedFacts(l, readStore(l), many, {
      userText: "cache cache cache cache cache cache",
      sessionId: "s9",
      batchId: "b9",
    })
    expect(capped.created).toBe(3)
    expect(capped.dropped).toBe(1)

    const data = readCandidates(l)
    for (const m of data.items) m.createdAt = Date.now() - 15 * 86_400_000
    writeCandidates(l, data)
    expect(sweepCandidates(l)).toBe(3)
    expect(listCandidates(l)).toHaveLength(0)
  })

  test("confirm promotes, explicit save promotes a matching candidate, doctor and stats surface staging", () => {
    const l = layout()
    stageExtractedFacts(l, readStore(l), [fact("Backups run nightly at midnight UTC")], {
      userText: "backups run nightly at midnight UTC ok",
      sessionId: "s1",
      batchId: "b1",
    })
    expect(statsText(readStore(l), l)).toContain("candidates: 1")
    expect(doctorText(l, readStore(l))).toContain("candidates: 1")

    const saved = saveMemory(l, readStore(l), "Backups run nightly at midnight UTC", ["deploy"], false)
    expect(listCandidates(l)).toHaveLength(0)
    expect(readStore(l).memories.find((m) => m.id === saved.id)?.text).toContain("Backups run nightly")

    stageExtractedFacts(l, readStore(l), [fact("Logs are retained for thirty days")], {
      userText: "logs are retained for thirty days",
      sessionId: "s2",
      batchId: "b2",
    })
    const c2 = listCandidates(l)[0]
    expect(confirmCandidate(l, readStore(l), c2.id)?.prov?.promoted).toBe("user")
    expect(searchMemories(readStore(l), "retained thirty days").length).toBeGreaterThan(0)
    expect(confirmCandidate(l, readStore(l), "mem_missing")).toBeUndefined()
    expect(rejectCandidate(l, "mem_missing")).toBe(false)
  })

  test("doctor flags a corrupt staging file", () => {
    const l = layout()
    fs.writeFileSync(l.candidatesFile, "{broken")
    expect(doctorText(l, readStore(l))).toContain("candidate staging file is unreadable")
    expect(readCandidates(l).items).toHaveLength(0)
  })
})

describe("memory reflection", () => {
  test("parseReflection keeps only valid actions with required ids, capped and deduped", () => {
    const raw = JSON.stringify([
      { action: "promote", candidateId: "mem_c1", reason: "durable fact" },
      { action: "promote", candidateId: "mem_c1", reason: "duplicate" },
      { action: "explode", memoryId: "mem_a" },
      { action: "merge", sourceId: "mem_a" },
      { action: "merge", sourceId: "mem_a", targetId: "mem_b", reason: "same fact" },
      { action: "drop", memoryId: "mem_old", reason: "obsolete" },
      "nonsense",
      { action: "reject", candidateId: "mem_c2" },
    ])
    const parsed = parseReflection(raw)
    expect(parsed).toEqual([
      { action: "promote", candidateId: "mem_c1", reason: "durable fact" },
      { action: "merge", sourceId: "mem_a", targetId: "mem_b", reason: "same fact" },
      { action: "drop", memoryId: "mem_old", reason: "obsolete" },
      { action: "reject", candidateId: "mem_c2", reason: "" },
    ])
    expect(parseReflection("no json here")).toEqual([])
  })

  test("reflectionContext lists candidates and active memories, skips notes and hidden", () => {
    const now = Date.now()
    const active: any = {
      id: "mem_active",
      text: "Backups run nightly",
      tags: [],
      pinned: false,
      scope: "global",
      kind: "fact",
      createdAt: now,
      updatedAt: now,
    }
    const store = {
      version: 2,
      memories: [
        active,
        { ...active, id: "mem_hidden", supersededBy: "mem_active" },
        { ...active, id: "mem_note", source: "notes/x.md" },
      ],
    } as any
    const candidates: any = {
      v: 1,
      items: [
        {
          ...active,
          id: "mem_cand",
          text: "Logs retained thirty days",
          prov: { origin: "extracted", sessionId: "s1" },
        },
      ],
      rejected: [],
    }
    const ctx = reflectionContext(store, candidates)
    expect(ctx).toContain("[mem_cand] Logs retained thirty days")
    expect(ctx).toContain("[mem_active] Backups run nightly")
    expect(ctx).not.toContain("mem_hidden")
    expect(ctx).not.toContain("mem_note")
  })

  test("applyReflection executes confirmed actions and undo restores the exact prior state", () => {
    const l = layout()
    const a = saveMemory(l, readStore(l), "Deploy target is the staging server", ["deploy"], false)
    const b = saveMemory(l, readStore(l), "The staging server is our deploy target", ["deploy"], false)
    const old = saveMemory(l, readStore(l), "Logs are kept for seven days", ["logs"], false)
    const fresh = saveMemory(l, readStore(l), "Logs are kept for thirty days now", ["logs"], false)
    const gone = saveMemory(l, readStore(l), "The office plant is on the third floor", ["misc"], false)
    stageExtractedFacts(l, readStore(l), [{ text: "Backups run nightly at midnight", tags: [], pinned: false }], {
      userText: "backups run nightly at midnight",
      sessionId: "s1",
      batchId: "b1",
    })
    const cand = listCandidates(l)[0]

    const before = readStore(l)
    const store = readStore(l)
    const res = applyReflection(l, store, [
      { action: "promote", candidateId: cand.id, reason: "durable" },
      { action: "merge", sourceId: b.id, targetId: a.id, reason: "same fact" },
      { action: "supersede", memoryId: old.id, targetId: fresh.id, reason: "replaced" },
      { action: "drop", memoryId: gone.id, reason: "irrelevant" },
      { action: "promote", candidateId: "mem_missing", reason: "ghost" },
    ], "refl_test")

    expect(res.applied).toHaveLength(4)
    expect(res.skipped).toHaveLength(1)
    const after = readStore(l)
    expect(after.memories.find((m) => m.id === cand.id)?.prov?.promoted).toBe("user")
    expect(after.memories.find((m) => m.id === b.id)?.supersededBy).toBe(a.id)
    expect(after.memories.find((m) => m.id === old.id)?.supersededBy).toBe(fresh.id)
    expect(after.memories.find((m) => m.id === gone.id)).toBeUndefined()
    expect(listCandidates(l)).toHaveLength(0)

    undoReflection(l, res.undo)
    expect(readStore(l).memories).toEqual(before.memories)
    expect(listCandidates(l).map((m) => m.id)).toEqual([cand.id])
  })

  test("update_state creates a refreshed working state; protected from merge/drop/supersede", () => {
    const l = layout()
    const ws = saveHandoff(l, readStore(l), "", {
      scope: "project",
      project: "/repo-x",
      workingState: { goal: "Ship v2", status: "In progress", next: ["Old next step"] },
    })
    const note = saveMemory(l, readStore(l), "Some other fact about the repo", ["misc"], false)

    const parsed = parseReflection(
      JSON.stringify([
        { action: "update_state", memoryId: ws.id, status: "Blocked on review", next: ["Chase the review"] },
        { action: "update_state" },
        { action: "drop", memoryId: ws.id, reason: "should be skipped" },
        { action: "merge", sourceId: note.id, targetId: ws.id, reason: "should be skipped" },
      ]),
    )
    expect(parsed).toEqual([
      {
        action: "update_state",
        memoryId: ws.id,
        status: "Blocked on review",
        next: ["Chase the review"],
        reason: "",
      },
      { action: "drop", memoryId: ws.id, reason: "should be skipped" },
      {
        action: "merge",
        sourceId: note.id,
        targetId: ws.id,
        reason: "should be skipped",
      },
    ])

    const res = applyReflection(
      l,
      readStore(l),
      [
        ...parsed,
        { action: "drop", memoryId: ws.id, reason: "trying to drop state" },
        { action: "merge", sourceId: note.id, targetId: ws.id, reason: "trying to merge into state" },
        { action: "supersede", memoryId: ws.id, targetId: note.id, reason: "trying to supersede state" },
      ],
      "refl_ws",
      { scope: "project", project: "/repo-x" },
    )
    expect(res.applied).toHaveLength(1)
    expect(res.skipped).toHaveLength(5)
    const after = readStore(l)
    const newWs = after.memories.find((m) => m.tags.includes("working-state") && !m.supersededBy)!
    expect(newWs.id).not.toBe(ws.id)
    expect(newWs.text).toContain("Status: Blocked on review")
    expect(newWs.text).toContain("Chase the review")
    expect(after.memories.find((m) => m.id === ws.id)?.supersededBy).toBe(newWs.id)
    expect(after.memories.find((m) => m.id === note.id)?.supersededBy).toBeUndefined()

    undoReflection(l, res.undo)
    const restored = readStore(l).memories.find((m) => m.id === ws.id)!
    expect(restored.supersededBy).toBeUndefined()
    expect(restored.text).toContain("Old next step")
  })
})

describe("working state continuity", () => {
  const wsInput = {
    goal: "Ship the memory plugin v2",
    status: "API redesign in progress",
    interaction:
      "Informal Persian, concise and warm; keep technical terms in English",
    decisions: ["Use candidates.json staging (reason: no leak path)"],
    done: ["Trust layer phase 1"],
    pending: ["Write the migration guide"],
    blockers: ["Waiting on design review"],
    rejected: ["Postgres migration (too early)"],
    next: ["Finish the abstention pass"],
    openQuestions: ["Should candidate expiry be 7 or 14 days?"],
  }

  test("structured save renders sections, tags working-state, and supersedes the previous state", () => {
    const l = layout()
    const first = saveHandoff(l, readStore(l), "", {
      scope: "project",
      project: "/repo-x",
      workingState: wsInput,
    })
    expect(first.id).toBeTruthy()
    const mem = readStore(l).memories.find((m) => m.id === first.id)!
    expect(mem.tags).toContain("working-state")
    expect(mem.tags).toContain("handoff")
    expect(mem.text).toContain("Working state")
    expect(mem.text).toContain("Goal: Ship the memory plugin v2")
    expect(mem.text).toContain("Status: API redesign in progress")
    expect(mem.text).toContain("Use candidates.json staging (reason: no leak path)")
    expect(mem.text).toContain("Finish the abstention pass")
    expect(mem.text).toContain("Open questions:")
    expect(mem.text).toContain(
      "Interaction: Informal Persian, concise and warm",
    )

    const second = saveHandoff(l, readStore(l), "", {
      scope: "project",
      project: "/repo-x",
      workingState: { ...wsInput, status: "API redesign complete" },
    })
    expect(second.superseded).toBe(1)
    expect(
      readStore(l).memories.find((m) => m.id === first.id)?.supersededBy,
    ).toBe(second.id)
  })

  test("fresh-chat injection surfaces working state before newer fillers, isolated by project", () => {
    const l = layout()
    saveHandoff(l, readStore(l), "", {
      scope: "project",
      project: "/repo-a",
      workingState: {
        goal: "Fix deploys",
        status: "Deploy pipeline broken, fix CI first",
        interaction: "Informal Persian, concise and warm",
        next: ["Fix CI cache"],
      },
    })
    saveMemory(l, readStore(l), "Team lunch moved to Thursday this week", ["misc"], false)
    saveMemory(l, readStore(l), "The office coffee machine is replenished", ["misc"], false)

    const fresh = buildContextBlock(readStore(l), { projectDir: "/repo-a" })!
    expect(fresh).toContain("Working state")
    // Natural speech: treat it as already-known background, never narrate lookup.
    expect(fresh).toContain("already know about them")
    expect(fresh).toContain("Never narrate")
    expect(fresh).toContain("never mention this machinery")
    expect(fresh.indexOf("Deploy pipeline broken")).toBeLessThan(
      fresh.indexOf("office coffee machine"),
    )

    const weak = buildContextBlock(readStore(l), {
      projectDir: "/repo-a",
      query: "what next today",
    })!
    expect(weak).toContain("Working state")
    // Prospective weak query: synthesized continuity brief leads the block.
    expect(weak).toContain("Continuity brief:")
    expect(weak).toContain("Interaction: Informal Persian, concise and warm")
    expect(weak).toContain("Next: Fix CI cache")
    expect(weak.indexOf("Continuity brief:")).toBeLessThan(
      weak.indexOf("Deploy pipeline broken" ),
    )

    const other = buildContextBlock(readStore(l), { projectDir: "/repo-b" })!
    expect(other).not.toContain("Deploy pipeline broken")
  })

  test("unrelated weak query does not force a continuity brief", () => {
    const l = layout()
    saveHandoff(l, readStore(l), "", {
      scope: "project",
      project: "/repo-a",
      workingState: {
        goal: "Fix deploys",
        status: "Deploy pipeline broken, fix CI first",
        next: ["Fix CI cache"],
      },
    })
    const block = buildContextBlock(readStore(l), {
      projectDir: "/repo-a",
      query: "cooking pasta sauce recipe",
    })!
    expect(block).not.toContain("Continuity brief:")
  })

  test("strong unrelated prospective query does not force a brief", () => {
    const l = layout()
    saveHandoff(l, readStore(l), "", {
      scope: "project",
      project: "/repo-a",
      workingState: {
        goal: "Fix deploys",
        status: "Deploy pipeline broken, fix CI first",
        next: ["Fix CI cache"],
      },
    })
    saveMemory(l, readStore(l), "Weekend trip plan: mountains hiking route itinerary", ["trip"], false)
    const block = buildContextBlock(readStore(l), {
      projectDir: "/repo-a",
      query: "plan trip mountains weekend",
    })!
    expect(block).toContain("Weekend trip plan")
    expect(block).not.toContain("Continuity brief:")
  })
})

describe("injection abstention", () => {
  const mem = (over: Record<string, unknown>) =>
    ({
      tags: [],
      pinned: false,
      scope: "global",
      kind: "fact",
      createdAt: Date.now(),
      updatedAt: Date.now(),
      ...over,
    }) as any

  test("fuzzy/stem-only matches are ineligible; exact, lexicon and phrase hits qualify", () => {
    const db = mem({ id: "mem_db", text: "The plugin database is stored as JSON" })
    expect(eligibleForInjection(scoreBreakdown(db, "database"), 1)).toBe(true)
    // Typo-only bridge (databse ~ database): fuzzy match, never qualifies alone.
    expect(eligibleForInjection(scoreBreakdown(db, "databse"), 1)).toBe(false)
    // Antonym-penalized relevance below the floor does not qualify either.
    const always = mem({ id: "mem_al", text: "The server always stays on" })
    expect(eligibleForInjection(scoreBreakdown(always, "server"), 1)).toBe(true)
    // Curated cross-language synonym qualifies (حافظه -> memory).
    const en = mem({ id: "mem_en", text: "Local memory plugin" })
    expect(eligibleForInjection(scoreBreakdown(en, "حافظه"), 1)).toBe(true)
    // No match at all.
    expect(eligibleForInjection(scoreBreakdown(en, "zxqvault"), 1)).toBe(false)
    // A lone stopword exact hit is not a strong signal.
    const theMem = mem({ id: "mem_the", text: "The server is on" })
    expect(eligibleForInjection(scoreBreakdown(theMem, "the"), 1)).toBe(false)
  })

  test("a fuzzy-only newest memory falls to the index, not the relevance slot, under budget pressure", () => {
    const l = layout()
    const old = Date.now() - 30 * 86_400_000
    const fuzzyOnly = {
      ...mem({ id: "mem_fuzzy", text: "The databese schema is normalized daily" }),
      createdAt: old,
      updatedAt: old,
    }
    const fillers = [0, 1, 2, 3].map((i) =>
      mem({
        id: `mem_fill_${i}`,
        text: `Filler memory number ${i} with enough plain words to take budget space in the injected context block for testing purposes today`,
      }),
    )
    writeStore(l, { version: 2, memories: [fuzzyOnly, ...fillers] })

    const block = buildContextBlock(readStore(l), {
      query: "databse",
      maxChars: 400,
    })!
    const [body] = block.split("Older context")
    // Ineligible for the relevance slot, and as the oldest entry it also
    // loses the recent-fallback budget race to the newer fillers.
    expect(body).not.toContain("mem_fuzzy")
  })
})

describe("code-anchored staleness", () => {
  const setupAnchor = (l: Layout, content = "mode: blue\n") => {
    const file = path.join(l.dataDir, "config.yaml")
    fs.writeFileSync(file, content)
    return { file, hash: hashExtractText(content) }
  }

  test("anchor stamps on save, round-trips, and malformed anchors are dropped", () => {
    const l = layout()
    const { file, hash } = setupAnchor(l)
    const saved = saveMemory(l, readStore(l), "Staging mode is blue", ["cfg"], false, {
      anchor: { path: file, hash },
    })
    expect(readStore(l).memories.find((m) => m.id === saved.id)?.anchor).toEqual({
      path: file,
      hash,
    })
    const mem = readStore(l).memories.find((m) => m.id === saved.id)!
    writeStore(l, {
      version: 2,
      memories: [{ ...mem, anchor: { path: file, hash: "not-a-hash" } }],
    })
    expect(readStore(l).memories[0].anchor).toBeUndefined()
  })

  test("anchorStatusOf reports ok, changed and missing", () => {
    const l = layout()
    const { file, hash } = setupAnchor(l)
    const m: any = { anchor: { path: file, hash } }
    expect(anchorStatusOf(m)).toBe("ok")
    fs.writeFileSync(file, "mode: green\n")
    expect(anchorStatusOf(m)).toBe("changed")
    fs.rmSync(file)
    expect(anchorStatusOf(m)).toBe("missing")
    expect(anchorStatusOf({} as any)).toBeUndefined()
  })

  test("a changed anchor demotes the memory in search and explainMemory says why", () => {
    const l = layout()
    const { file, hash } = setupAnchor(l)
    const b = saveMemory(l, readStore(l), "Deploy staging uses green containers", ["deploy"], false)
    const a = saveMemory(l, readStore(l), "Deploy staging uses blue containers", ["deploy"], false, {
      anchor: { path: file, hash },
    })
    const store = readStore(l)
    store.memories.find((m) => m.id === a.id)!.updatedAt =
      store.memories.find((m) => m.id === b.id)!.updatedAt + 60_000
    const q = "deploy staging containers"
    expect(searchMemories(store, q).map((m) => m.id)).toEqual([a.id, b.id])

    fs.writeFileSync(file, "mode: green\n")
    expect(searchMemories(store, q).map((m) => m.id)).toEqual([b.id, a.id])

    const exp = explainMemory(store, a.id, q)!
    expect(exp.anchorStatus).toBe("changed")
    expect(exp.searchScore).toBeLessThan(exp.breakdown.total)
    expect(formatMemoryExplanation(exp)).toContain("anchor changed")
  })

  test("doctor flags anchored memories whose file changed or vanished", () => {
    const l = layout()
    const { file, hash } = setupAnchor(l)
    const saved = saveMemory(l, readStore(l), "Staging mode comes from config.yaml", ["cfg"], false, {
      anchor: { path: file, hash },
    })
    fs.writeFileSync(file, "mode: green\n")
    const text = doctorText(l, readStore(l))
    expect(text).toContain("anchored memories")
    expect(text).toContain(saved.id)
  })

  test("mergeInto carries the anchor from either side, preferring the newer text", () => {
    const now = Date.now()
    const base: any = {
      id: "mem_base",
      text: "alpha beta",
      tags: [],
      pinned: false,
      scope: "global",
      kind: "fact",
      createdAt: now,
      updatedAt: now,
    }
    const incoming: any = {
      ...base,
      id: "mem_incoming",
      text: "alpha beta gamma",
      updatedAt: now,
      anchor: { path: "/repo/config.yaml", hash: "a".repeat(64) },
    }
    expect(mergeInto(base, incoming)).toBe(true)
    expect(base.anchor).toEqual({ path: "/repo/config.yaml", hash: "a".repeat(64) })
  })
})

describe("human memory architecture", () => {
  const fact = (text: string, epistemic?: string) =>
    ({ text, tags: [], pinned: false, epistemic }) as any

  test("parseFacts carries epistemic labels, defaulting to asserted", () => {
    const facts = parseFacts(
      '[{"text":"Maybe migrate to Postgres","epistemic":"hypothesis"},{"text":"Launch on Friday","epistemic":"intention"},{"text":"Uses Postgres","epistemic":"bogus"},{"text":"Plain fact"}]',
    )
    expect(facts.map((f) => f.epistemic)).toEqual([
      "hypothesis",
      "intention",
      "asserted",
      "asserted",
    ])
  })

  test("hypothesis candidates never corroboration-promote; intention candidates do", () => {
    const l = layout()
    const hyp = fact("Maybe we should migrate to Postgres eventually", "hypothesis")
    const ctx = (sessionId: string, batchId: string) => ({
      userText: "maybe we should migrate to postgres eventually, not sure",
      sessionId,
      batchId,
    })
    stageExtractedFacts(l, readStore(l), [hyp], ctx("s1", "b1"))
    const r2 = stageExtractedFacts(l, readStore(l), [hyp], ctx("s2", "b2"))
    expect(r2.promoted).toBe(0)
    expect(listCandidates(l)).toHaveLength(1)
    expect(listCandidates(l)[0].epistemic).toBe("hypothesis")

    const int = fact("We plan to launch on Friday", "intention")
    const ictx = (sessionId: string, batchId: string) => ({
      userText: "we plan to launch on friday",
      sessionId,
      batchId,
    })
    stageExtractedFacts(l, readStore(l), [int], ictx("s1", "b3"))
    expect(stageExtractedFacts(l, readStore(l), [int], ictx("s2", "b4")).promoted).toBe(1)
  })

  test("classifySystem maps records to the five memory systems", () => {
    const base: any = { scope: "global", kind: "fact", tags: [] }
    expect(classifySystem({ ...base, tags: ["handoff", "working-state"] })).toBe("working")
    expect(classifySystem({ ...base, tags: ["handoff"], kind: "state" })).toBe("episodic")
    expect(classifySystem({ ...base, kind: "lesson", tags: ["procedure"] })).toBe("procedural")
    expect(classifySystem({ ...base, kind: "preference", pinned: true })).toBe("identity")
    expect(classifySystem(base)).toBe("semantic")
    expect(classifySystem({ ...base, kind: "decision" })).toBe("semantic")
  })

  test("salienceFactor reflects epistemic type and origin", () => {
    const base: any = { kind: "fact", tags: [], updatedAt: Date.now() }
    expect(salienceFactor(base)).toBe(1)
    expect(salienceFactor({ ...base, epistemic: "hypothesis" })).toBe(0.35)
    expect(salienceFactor({ ...base, epistemic: "intention" })).toBe(0.85)
    expect(
      salienceFactor({ ...base, prov: { origin: "extracted" } }),
    ).toBeCloseTo(0.9, 6)
  })

  test("hypothesis memories never take relevance slots in injection", () => {
    const l = layout()
    const old = Date.now() - 30 * 86_400_000
    const hyp: any = {
      id: "mem_hyp",
      text: "Postgres migration planned next quarter maybe",
      tags: [],
      pinned: false,
      scope: "global",
      kind: "fact",
      epistemic: "hypothesis",
      createdAt: old,
      updatedAt: old,
    }
    const fillers = [0, 1, 2, 3].map((i) => ({
      id: `mem_fill_${i}`,
      text: `Filler memory number ${i} with enough plain words to take budget space in the injected context block for testing purposes today`,
      tags: [],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }))
    writeStore(l, { version: 2, memories: [hyp, ...fillers] })
    const block = buildContextBlock(readStore(l), {
      query: "Postgres migration",
      maxChars: 400,
    })!
    const [body] = block.split("Older context")
    expect(body).not.toContain("mem_hyp")
  })

  test("doctor reports lessons without procedure tag and oversized identity clusters", () => {
    const l = layout()
    const now = Date.now()
    const lesson: any = {
      id: "mem_lesson",
      text: "Restart the proxy before deploy",
      tags: ["ops"],
      pinned: false,
      scope: "global",
      kind: "lesson",
      createdAt: now,
      updatedAt: now,
    }
    const pinned = Array.from({ length: 9 }, (_, i) => ({
      ...lesson,
      id: `mem_pinned_${i}`,
      kind: "preference",
      pinned: true,
      tags: ["p"],
      text: `Preference number ${i}`,
    }))
    writeStore(l, { version: 2, memories: [lesson, ...pinned] })
    const text = doctorText(l, readStore(l))
    expect(text).toContain("lessons without procedure tag")
    expect(text).toContain("mem_lesson")
    expect(text).toContain("identity cluster")
  })
})

describe("staging polarity and concept corroboration", () => {
  const ctx = (sessionId: string, batchId: string, extra: object = {}) => ({
    userText: "staging database postgres decision",
    sessionId,
    batchId,
    ...extra,
  })
  const fact = (text: string) => ({ text, tags: [], pinned: false, epistemic: "asserted" as const })

  test("a negation-flipped fact does not corroborate its opposite", () => {
    const l = layout()
    stageExtractedFacts(l, readStore(l), [fact("The staging database is Postgres")], ctx("s1", "b1"))
    const r = stageExtractedFacts(
      l,
      readStore(l),
      [fact("The staging database is not Postgres")],
      ctx("s2", "b2"),
    )
    expect(r.promoted).toBe(0)
    expect(r.created).toBe(1)
    expect(listCandidates(l)).toHaveLength(2)
  })

  test("tombstones respect polarity: opposite restages, same polarity drops", () => {
    const l = layout()
    stageExtractedFacts(l, readStore(l), [fact("The staging database is not Postgres")], ctx("s1", "b1"))
    expect(rejectCandidate(l, listCandidates(l)[0].id)).toBe(true)
    const opposite = stageExtractedFacts(
      l,
      readStore(l),
      [fact("The staging database is Postgres")],
      ctx("s2", "b2"),
    )
    expect(opposite.dropped).toBe(0)
    const same = stageExtractedFacts(
      l,
      readStore(l),
      [fact("The staging database is not Postgres")],
      ctx("s3", "b3"),
    )
    expect(same.dropped).toBe(1)
  })

  test("cross-language concept corroboration promotes and widens scope to global", () => {
    const l = layout()
    const fa = fact("حافظه پلاگین محلی ذخیره")
    const en = fact("Local memory plugin stored")
    stageExtractedFacts(l, readStore(l), [fa], {
      ...ctx("s1", "b1"),
      scope: "project",
      project: "/repo-a",
    })
    expect(listCandidates(l)).toHaveLength(1)
    const r = stageExtractedFacts(l, readStore(l), [en], {
      ...ctx("s2", "b2"),
      scope: "project",
      project: "/repo-b",
    })
    expect(r.promoted).toBe(1)
    const active = searchMemories(readStore(l), "memory plugin stored")
    expect(active).toHaveLength(1)
    expect(active[0].scope).toBe("global")
  })
})

describe("autonomous episodic forgetting", () => {
  test("maintenance deletes long-expired episodes after grace, nothing else", () => {
    const l = layout()
    const now = Date.now()
    const day = 86_400_000
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      createdAt: now - 100 * day,
      updatedAt: now - 100 * day,
    }
    writeStore(l, {
      version: 2,
      memories: [
        { ...base, id: "mem_old_state", text: "Old handoff", kind: "state", tags: ["handoff"], expiresAt: now - 40 * day },
        { ...base, id: "mem_recent_expired", text: "Recently expired state", kind: "state", expiresAt: now - day },
        { ...base, id: "mem_fresh_state", text: "Fresh state", kind: "state", expiresAt: now + day },
        { ...base, id: "mem_pinned_old", text: "Pinned old state", kind: "state", pinned: true, expiresAt: now - 40 * day },
        { ...base, id: "mem_legacy", text: "Legacy state without expiry field", kind: "state" },
        { ...base, id: "mem_durable", text: "Durable fact", kind: "fact", links: ["mem_old_state", "mem_fresh_state"] },
        { ...base, id: "mem_note", text: "Note body", kind: "fact", source: "notes/x.md" },
      ],
    })

    const res = maintainMemories(l, readStore(l), { now })
    expect(res.removed).toBe(2)
    expect(res.ids).toContain("mem_old_state")
    expect(res.ids).toContain("mem_legacy")

    const ids = readStore(l).memories.map((m) => m.id)
    expect(ids).not.toContain("mem_old_state")
    expect(ids).not.toContain("mem_legacy")
    expect(ids).toContain("mem_recent_expired") // still within grace
    expect(ids).toContain("mem_fresh_state")
    expect(ids).toContain("mem_pinned_old") // pinned is exempt
    expect(ids).toContain("mem_durable")
    expect(ids).toContain("mem_note")
    expect(
      readStore(l).memories.find((m) => m.id === "mem_durable")?.links,
    ).toEqual(["mem_fresh_state"]) // dangling link pruned

    // Grace 0 keeps expired episodes forever (previous behavior).
    const l2 = layout()
    writeStore(l2, {
      version: 2,
      memories: [
        { ...base, id: "mem_keep", text: "Keep me", kind: "state", expiresAt: now - 40 * day },
      ],
    })
    expect(maintainMemories(l2, readStore(l2), { now, graceDays: 0 }).removed).toBe(0)
    expect(readStore(l2).memories).toHaveLength(1)
  })

  test("dry-run maintenance previews ids without deleting", () => {
    const l = layout()
    const now = Date.now()
    const day = 86_400_000
    writeStore(l, {
      version: 2,
      memories: [
        {
          id: "mem_doomed",
          text: "Old episode",
          tags: [],
          pinned: false,
          scope: "global",
          kind: "state",
          expiresAt: now - 40 * day,
          createdAt: now - 60 * day,
          updatedAt: now - 60 * day,
        },
      ],
    })
    const store = readStore(l)
    const preview = maintainMemories(l, store, { now, dryRun: true })
    expect(preview.dryRun).toBe(true)
    expect(preview.removed).toBe(0)
    expect(preview.ids).toEqual(["mem_doomed"])
    expect(readStore(l).memories).toHaveLength(1)
    expect(store.memories).toHaveLength(1)

    const applied = maintainMemories(l, readStore(l), { now })
    expect(applied.removed).toBe(1)
    expect(readStore(l).memories).toHaveLength(0)
  })
})

describe("export and import", () => {
  test("round-trips all memory fields", () => {
    const l = layout()
    const project = fs.mkdtempSync(path.join(os.tmpdir(), "proj-export-"))
    tempDirs.push(project)
    const old = saveMemory(l, readStore(l), "Old deploy target", [], false, {
      kind: "decision",
    })
    const state = saveMemory(
      l,
      readStore(l),
      "Currently migrating the auth module",
      ["auth"],
      true,
      { kind: "state", ttlDays: 3 },
    )
    const projectMem = saveMemory(
      l,
      readStore(l),
      "This repo uses pnpm",
      ["pnpm"],
      false,
      { scope: "project", project, kind: "preference" },
    )
    const replacement = saveMemory(
      l,
      readStore(l),
      "New deploy target",
      ["deploy"],
      false,
      { supersedes: [old.id] },
    )

    const source = readStore(l)
    expect(source.memories).toHaveLength(4)
    const json = exportStore(source)

    const l2 = layout()
    const target = readStore(l2)
    const res = importMemories(target, json)
    expect(res).toEqual({ added: 4, merged: 0, skipped: 0, invalid: 0 })
    writeStore(l2, target)

    const round = readStore(l2)
    expect(round.memories).toEqual(source.memories)
    for (const id of [state.id, projectMem.id, replacement.id]) {
      const mem = round.memories.find((m) => m.id === id)!
      expect(mem.text.length).toBeGreaterThan(0)
    }
    expect(round.memories.find((m) => m.id === state.id)?.expiresAt).toBe(
      source.memories.find((m) => m.id === state.id)?.expiresAt,
    )
    expect(
      round.memories.find((m) => m.id === old.id)?.supersededBy,
    ).toBe(replacement.id)
    expect(round.memories.find((m) => m.id === projectMem.id)?.project).toBe(
      project,
    )
  })

  test("importing twice is idempotent", () => {
    const l = layout()
    saveMemory(l, readStore(l), "Pi has 4GB RAM", ["pi"], false)
    const json = exportStore(readStore(l))

    const target = readStore(layout())
    expect(importMemories(target, json).added).toBe(1)
    const second = importMemories(target, json)
    expect(second.added).toBe(0)
    expect(second.skipped).toBe(1)
    expect(target.memories).toHaveLength(1)
  })

  test("near-duplicates merge instead of duplicating", () => {
    const l = layout()
    saveMemory(
      l,
      readStore(l),
      "VPN uses Windscribe on the Pi 400",
      ["vpn"],
      false,
    )
    const store = readStore(l)
    const res = importMemories(
      store,
      JSON.stringify([
        {
          id: "mem_imported",
          text: "VPN uses Windscribe on the Pi 400",
          tags: ["killswitch"],
          pinned: false,
          scope: "global",
          kind: "fact",
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      ]),
    )
    expect(res.merged).toBe(1)
    expect(store.memories).toHaveLength(1)
    expect(store.memories[0].tags).toContain("killswitch")
  })

  test("rejects bad input and skips notes", () => {
    const store = readStore(layout())
    expect(importMemories(store, "not json").invalid).toBe(1)
    expect(importMemories(store, '{"nope":true}').invalid).toBe(1)

    const res = importMemories(
      store,
      JSON.stringify([
        {
          id: "mem_note",
          text: "# Note",
          source: "notes/note.md",
          tags: [],
          pinned: false,
          scope: "global",
          kind: "fact",
          createdAt: 1,
          updatedAt: 1,
        },
        { id: "mem_empty", text: "   " },
        { id: "mem_ok", text: "Keep me", tags: [], pinned: false, scope: "global", kind: "fact", createdAt: 1, updatedAt: 1 },
      ]),
    )
    expect(res).toMatchObject({ added: 1, skipped: 1, invalid: 1 })
    expect(store.memories.map((m) => m.id)).toEqual(["mem_ok"])
  })

  test("previewImport reports counts without mutating the store", () => {
    const l = layout()
    saveMemory(l, readStore(l), "Existing fact about servers", ["srv"], false)
    const store = readStore(l)
    const before = JSON.stringify(store)
    const raw = JSON.stringify([
      {
        id: "mem_new1",
        text: "A brand new memory about printers",
        tags: [],
        pinned: false,
        scope: "global",
        kind: "fact",
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: "mem_new2",
        text: "Existing fact about servers",
        tags: ["merged-tag"],
        pinned: false,
        scope: "global",
        kind: "fact",
        createdAt: 1,
        updatedAt: 1,
      },
    ])
    const res = previewImport(store, raw)
    expect(res.added).toBe(1)
    expect(res.merged).toBe(1)
    expect(JSON.stringify(store)).toBe(before)
  })

  test("writes an export file", () => {
    const l = layout()
    saveMemory(l, readStore(l), "Backup this fact", ["backup"], false)
    const { path: file, count } = exportToFile(l, readStore(l))
    expect(count).toBe(1)
    expect(fs.existsSync(file)).toBe(true)
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"))
    expect(parsed.memories).toHaveLength(1)
    expect(parsed.memories[0].text).toBe("Backup this fact")
  })
})

describe("secret guard", () => {
  test("refuses obvious credentials", () => {
    expect(looksSecret("My wifi password is 12345678")).toBe(true)
    expect(looksSecret("password: hunter2")).toBe(true)
    expect(looksSecret("api key is sk-abcdefghijklmnopqrstuvwx")).toBe(true)
    expect(
      looksSecret("token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0"),
    ).toBe(true)
    expect(looksSecret("postgres://user:secretpass@db.local/app")).toBe(true)
  })

  test("does not refuse harmless technical sentences", () => {
    expect(
      looksSecret("The API key rotation policy is reviewed monthly by the team."),
    ).toBe(false)
    expect(looksSecret("the token is refreshed every hour")).toBe(false)
    expect(looksSecret("User prefers short answers")).toBe(false)
  })

  test("only treats bare numbers as suspicious near the secret word", () => {
    expect(looksSecret("my password 1234")).toBe(true)
    expect(looksSecret("api key 987654")).toBe(true)
    expect(
      looksSecret(
        "The repository secret is not set; see github.com/pouya-2008/project",
      ),
    ).toBe(false)
    expect(looksSecret("Pi 400 released in 2020")).toBe(false)
  })
})

describe("notes", () => {
  test("syncs add, update and remove, with stable ids", () => {
    const l = layout()
    fs.mkdirSync(l.notesDir, { recursive: true })
    fs.writeFileSync(path.join(l.notesDir, "machine.md"), "# Machine\nPi 400")
    fs.writeFileSync(path.join(l.notesDir, "ignore.txt"), "not a note")

    const store = readStore(l)
    const first = syncNotes(l, store)
    expect(first).toEqual({ added: 1, updated: 0, removed: 0, total: 1 })
    const note = readStore(l).memories[0]
    expect(note.id.startsWith("note_")).toBe(true)
    expect(note.source).toBe("notes/machine.md")
    expect(note.scope).toBe("global")

    fs.writeFileSync(path.join(l.notesDir, "machine.md"), "# Machine\nPi 500")
    const second = syncNotes(l, readStore(l))
    expect(second.updated).toBe(1)
    expect(readStore(l).memories[0].id).toBe(note.id)
    expect(readStore(l).memories[0].text).toContain("Pi 500")

    fs.unlinkSync(path.join(l.notesDir, "machine.md"))
    const third = syncNotes(l, readStore(l))
    expect(third.removed).toBe(1)
    expect(readStore(l).memories).toHaveLength(0)
  })

  test("search snippets center on the match, not the opening line", () => {
    const l = layout()
    fs.mkdirSync(l.notesDir, { recursive: true })
    const filler = "Background detail about the lab network setup. ".repeat(20)
    fs.writeFileSync(
      path.join(l.notesDir, "deep.md"),
      `# Deep\n${filler}\nThe backup uses rsync nightly at 2am for snapshots.\n${filler}`,
    )
    syncNotes(l, readStore(l))
    const note = readStore(l).memories[0]

    const plain = formatList([note])
    expect(plain).toContain("Background detail")
    expect(plain).not.toContain("rsync nightly")

    const matched = formatList([note], "rsync")
    expect(matched).toContain("rsync nightly")
    expect(matched).toContain("…")

    // Cross-language query still centers on the English match.
    fs.writeFileSync(
      path.join(l.notesDir, "deep.md"),
      `# Deep\n${filler}\nThe memory plugin is installed from GitHub.\n${filler}`,
    )
    syncNotes(l, readStore(l))
    const note2 = readStore(l).memories[0]
    expect(formatMemory(note2, "پلاگین")).toContain("memory plugin is installed")
  })
})

describe("context injection", () => {
  test("includes global and matching project memories only", () => {
    const l = layout()
    const projectA = fs.mkdtempSync(path.join(os.tmpdir(), "proj-a-"))
    const projectB = fs.mkdtempSync(path.join(os.tmpdir(), "proj-b-"))
    tempDirs.push(projectA, projectB)
    const store = readStore(l)
    saveMemory(l, store, "Global fact", [], false)
    saveMemory(l, readStore(l), "Project A fact", [], false, {
      scope: "project",
      project: projectA,
    })
    saveMemory(l, readStore(l), "Project B fact", [], false, {
      scope: "project",
      project: projectB,
    })

    const block = buildContextBlock(readStore(l), { projectDir: projectA })
    expect(block).toContain("Global fact")
    expect(block).toContain("Project A fact")
    expect(block).not.toContain("Project B fact")
  })

  test("fresh chats see the current project's recent memories first", () => {
    const l = layout()
    const projectA = fs.mkdtempSync(path.join(os.tmpdir(), "proj-order-"))
    tempDirs.push(projectA)
    // Project fact saved first (older), global fact later (newer).
    saveMemory(l, readStore(l), "Project checkpoint alpha", [], false, {
      scope: "project",
      project: projectA,
    })
    saveMemory(l, readStore(l), "Global bulletin beta", [], false)

    const fresh = buildContextBlock(readStore(l), { projectDir: projectA })!
    expect(fresh.indexOf("Project checkpoint alpha")).toBeLessThan(
      fresh.indexOf("Global bulletin beta"),
    )

    const unrelated = buildContextBlock(readStore(l), {
      projectDir: projectA,
      query: "hello there friend",
    })!
    expect(unrelated.indexOf("Project checkpoint alpha")).toBeLessThan(
      unrelated.indexOf("Global bulletin beta"),
    )
  })

  test("the latest handoff surfaces early in fresh or weak-query chats", () => {
    const l = layout()
    const now = Date.now()
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: now,
    }
    const memories: any[] = [
      {
        ...base,
        id: "mem_handoff",
        text: "Handoff: next step is the deploy dry run",
        kind: "state",
        tags: ["handoff"],
        expiresAt: now + 86_400_000,
        updatedAt: now - 10_000,
      },
      {
        ...base,
        id: "mem_relevant",
        text: "The backup server uses rsync nightly for snapshots",
        tags: ["backup"],
        updatedAt: now - 20_000,
      },
    ]
    for (let i = 0; i < 20; i++)
      memories.push({
        ...base,
        id: `mem_f${i}`,
        text: `Newer unrelated bulletin ${i} about weather and lunch plans`,
        updatedAt: now - i * 100,
      })
    for (let i = 0; i < 3; i++)
      memories.push({
        ...base,
        id: `mem_pin${i}`,
        text: `Pinned bulletin ${i} that must stay visible in every chat session today`,
        pinned: true,
        updatedAt: now - i * 50,
      })
    writeStore(l, { version: 2, memories })

    const fresh = buildContextBlock(readStore(l), { maxChars: 600 })!
    const freshBody = fresh.split("Older context")[0]
    expect(freshBody).toContain("deploy dry run")

    const weak = buildContextBlock(readStore(l), {
      maxChars: 600,
      query: "hello there friend",
    })!
    expect(weak.split("Older context")[0]).toContain("deploy dry run")

    // A strong query still puts its exact match before the handoff.
    const strong = buildContextBlock(readStore(l), {
      maxChars: 3000,
      query: "backup server rsync nightly snapshots",
    })!
    expect(strong.indexOf("rsync nightly")).toBeLessThan(
      strong.indexOf("deploy dry run"),
    )
  })

  test("injected footer teaches quiet background habits without narrating them", () => {
    expect(MEMORY_BLOCK_FOOTER).toContain("at that moment")
    expect(MEMORY_BLOCK_FOOTER).toContain("memory_handoff")
    expect(MEMORY_BLOCK_FOOTER).toContain("fresh chat resumes naturally")
    expect(MEMORY_BLOCK_FOOTER).toContain("memory_save")
    expect(MEMORY_BLOCK_FOOTER).toContain("memory_search")
    // Natural speech: never instruct the model to announce memory work.
    expect(MEMORY_BLOCK_FOOTER).not.toContain("Periodically run memory_doctor")
    expect(MEMORY_BLOCK_HEADER).toContain("Never narrate")
    expect(MEMORY_BLOCK_HEADER).toContain("already know about them")
    expect(MEMORY_BLOCK_HEADER).not.toContain("Durable memory about the user")
  })

  test("small budgets get the compact footer so memories keep the room", () => {
    const l = layout()
    saveMemory(l, readStore(l), "Small-context fact one", [], false)
    saveMemory(l, readStore(l), "Small-context fact two", [], false)

    const tight = buildContextBlock(readStore(l), { maxChars: 600 })!
    expect(tight).toContain("supersede replaced entries")
    expect(tight).not.toContain("never mention this machinery")
    expect(tight).toContain("never narrate")

    const roomy = buildContextBlock(readStore(l), { maxChars: 3000 })!
    expect(roomy).toContain("memory_search")
    expect(roomy).toContain("never mention this machinery")
  })

  test("respects the character budget", () => {
    const l = layout()
    const store = readStore(l)
    for (let i = 0; i < 20; i++)
      saveMemory(l, readStore(l), `Memory number ${i} with some padding text`, [], false)
    const block = buildContextBlock(readStore(l), { maxChars: 200 })
    expect(block).toBeDefined()
    const lines = block!.split("\n").filter((line) => line.startsWith("- "))
    expect(lines.length).toBeLessThan(20)
    expect(lines.length).toBeGreaterThan(0)
  })

  test("indexes note titles and can disable the index", () => {
    const l = layout()
    fs.mkdirSync(l.notesDir, { recursive: true })
    fs.writeFileSync(path.join(l.notesDir, "network.md"), "# Network\nDetails")
    syncNotes(l, readStore(l))

    const withIndex = buildContextBlock(readStore(l), { projectDir: "/tmp" })
    expect(withIndex).toContain("network")
    expect(withIndex).toContain("memory_get")

    const withoutIndex = buildContextBlock(readStore(l), {
      noteIndexChars: 0,
    })
    expect(withoutIndex).toBeUndefined()
  })

  test("returns undefined for an empty store", () => {
    const l = layout()
    expect(buildContextBlock(readStore(l))).toBeUndefined()
  })

  test("puts memories matching the current request first", () => {
    const l = layout()
    const now = Date.now()
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: now,
      updatedAt: now,
    }
    writeStore(l, {
      version: 2,
      memories: [
        {
          ...base,
          id: "mem_old",
          text: "Deploy target is /srv/legacy",
          tags: ["deploy"],
          createdAt: 1,
          updatedAt: 1,
        },
        ...Array.from({ length: 30 }, (_, i) => ({
          ...base,
          id: `mem_f${i}`,
          text: `Unrelated note ${i} about gardening and weather`,
          createdAt: now + i,
          updatedAt: now + i,
        })),
      ],
    })

    const withQuery = buildContextBlock(readStore(l), {
      query: "deploy target",
      maxChars: 600,
    })!
    expect(withQuery).toContain("Deploy target is /srv/legacy [deploy]")

    // Without a query the old memory is only discoverable through the index,
    // which omits tags: the full line is not present.
    const withoutQuery = buildContextBlock(readStore(l), { maxChars: 600 })!
    expect(withoutQuery).not.toContain("Deploy target is /srv/legacy [deploy]")
    expect(withoutQuery).toContain("Older context")
  })

  test("keeps pinned memories first even when the query is unrelated", () => {
    const l = layout()
    const now = Date.now()
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: now,
      updatedAt: now,
    }
    writeStore(l, {
      version: 2,
      memories: [
        { ...base, id: "mem_pin", text: "Always remember: user is Pouya", pinned: true },
        ...Array.from({ length: 30 }, (_, i) => ({
          ...base,
          id: `mem_f${i}`,
          text: `Unrelated note ${i} about gardening and weather`,
          createdAt: now + i,
          updatedAt: now + i,
        })),
      ],
    })

    const block = buildContextBlock(readStore(l), {
      query: "gardening",
      maxChars: 900,
    })!
    const first = block
      .split("\n")
      .find((line) => line.startsWith("- ["))!
    expect(first).toContain("Always remember: user is Pouya")
  })

  test("indexes memories that do not fit and keeps their ids", () => {
    const l = layout()
    const now = Date.now()
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: now,
      updatedAt: now,
    }
    writeStore(l, {
      version: 2,
      memories: Array.from({ length: 30 }, (_, i) => ({
        ...base,
        id: `mem_f${i}`,
        text: `Unrelated note ${i} about gardening and weather`,
        createdAt: now + i,
        updatedAt: now + i,
      })),
    })

    const block = buildContextBlock(readStore(l), { maxChars: 600 })!
    expect(block).toContain("Older context")
    expect(block).toContain("memory_get")
    expect(block).toMatch(/- \[mem_f\d+\]/)
  })

  test("a long memory does not block shorter ones", () => {
    const l = layout()
    const now = Date.now()
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: now,
      updatedAt: now,
    }
    writeStore(l, {
      version: 2,
      memories: [
        {
          ...base,
          id: "mem_long",
          text: "Long ".repeat(200),
          pinned: true,
          tags: ["long"],
        },
        {
          ...base,
          id: "mem_short",
          text: "Short useful fact",
          tags: ["short"],
          updatedAt: now + 1,
        },
      ],
    })

    const block = buildContextBlock(readStore(l), { maxChars: 600 })!
    expect(block).toContain("Short useful fact [short]")
  })

  test("long memories are shortened fairly when the budget is tight", () => {
    const l = layout()
    const now = Date.now()
    const longText = "Important detail. ".repeat(80)
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: now,
      updatedAt: now,
    }
    writeStore(l, {
      version: 2,
      memories: [
        { ...base, id: "mem_long", text: longText, pinned: true, tags: ["a"] },
        { ...base, id: "mem_short", text: "Short useful fact", tags: ["b"] },
      ],
    })

    const block = buildContextBlock(readStore(l), { maxChars: 800 })!
    expect(block).toContain("Short useful fact [b]")
    const longLine = block
      .split("\n")
      .find((line) => line.includes("mem_long"))!
    expect(longLine).toContain("…")
    expect(longLine.length).toBeLessThan(500)
  })

  test("maxMemoryChars overrides the cap and 0 disables it", () => {
    const l = layout()
    const longText = "Detail ".repeat(200)
    const now = Date.now()
    writeStore(l, {
      version: 2,
      memories: [
        {
          id: "mem_long",
          text: longText,
          tags: [],
          pinned: false,
          scope: "global",
          kind: "fact",
          createdAt: now,
          updatedAt: now,
        },
      ],
    })

    const short = buildContextBlock(readStore(l), {
      maxChars: 3000,
      maxMemoryChars: 80,
    })!
    const shortLine = short.split("\n").find((line) => line.startsWith("- "))!
    expect(shortLine).toContain("…")
    expect(shortLine.length).toBeLessThan(180)

    const full = buildContextBlock(readStore(l), {
      maxChars: 3000,
      maxMemoryChars: 0,
    })!
    expect(full).toContain(longText.trim())
  })
})

describe("safe merging", () => {
  const memory = (text: string, updatedAt: number) => ({
    id: "mem_x",
    text,
    tags: [] as string[],
    pinned: false,
    scope: "global" as const,
    kind: "fact" as const,
    createdAt: 1,
    updatedAt,
  })

  test("newer text is kept when it adds detail", () => {
    const l = layout()
    saveMemory(l, readStore(l), "VPN uses Windscribe on the Pi 400", [], false)
    const saved = saveMemory(
      l,
      readStore(l),
      "VPN uses Windscribe on the Pi 400 now",
      [],
      false,
    )
    expect(saved.merged).toBe(true)
    const store = readStore(l)
    expect(store.memories).toHaveLength(1)
    expect(store.memories[0].text).toContain("now")
  })

  test("a shorter new version does not erase older details", () => {
    const base = memory(
      "Pi 400 Bluetooth fix restarts bluez and clears the cache",
      1,
    )
    const incoming = memory("Pi 400 Bluetooth fix restarts bluez", 2)
    expect(mergeInto(base, incoming)).toBe(true)
    expect(base.text).toContain("clears the cache")
  })

  test("complementary sentences are combined, not discarded", () => {
    expect(
      mergeTexts(
        "VPN uses Windscribe. DNS is 1.1.1.1",
        "VPN uses Windscribe. MTU is 1400",
      ),
    ).toBe("VPN uses Windscribe. DNS is 1.1.1.1. MTU is 1400.")
  })

  test("word order and function words alone are not new details", () => {
    expect(
      mergeTexts(
        "User prefers dark theme in OpenCode",
        "User prefers the dark theme in OpenCode",
      ),
    ).toBe("User prefers dark theme in OpenCode")
    expect(
      mergeTexts(
        "VPN uses Windscribe on the Pi 400",
        "VPN uses Windscribe on the Pi 400 now",
      ),
    ).toBe("VPN uses Windscribe on the Pi 400 now")
  })

  test("a small edit replaces the wording instead of duplicating it", () => {
    const oldText =
      "VPN decision: closing the Windscribe window leaves the VPN off and the watchdog never calls windscribe-cli while the app is closed."
    const newText = oldText.replace("calls", "invokes")
    expect(mergeTexts(newText, oldText)).toBe(newText)
  })

  test("negation is never collapsed away", () => {
    const merged = mergeTexts("VPN is not enabled", "VPN is enabled")
    expect(merged).toContain("VPN is not enabled")
    expect(merged).toContain("VPN is enabled")
  })

  test("oversized merges keep both memories instead of truncating", () => {
    const shared = Array.from(
      { length: 16 },
      (_, i) =>
        `Shared configuration detail number ${i} explains the local project backup and restore workflow clearly`,
    )
    const first = [...shared, "Primary " + "alpha ".repeat(34)].join(". ")
    const second = [...shared, "Secondary " + "beta ".repeat(34)].join(". ")
    const l = layout()

    saveMemory(l, readStore(l), first, ["first"], false)
    const saved = saveMemory(l, readStore(l), second, ["second"], false)
    expect(saved.merged).toBe(false)

    const store = readStore(l)
    expect(store.memories).toHaveLength(2)
    expect(store.memories.map((m) => m.text)).toContain(first)
    expect(store.memories.map((m) => m.text)).toContain(second)

    expect(compactStore(l, readStore(l)).after).toBe(2)
  })
})

describe("maintenance", () => {
  test("compacts near-duplicates", () => {
    const l = layout()
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: 1,
      updatedAt: 1,
    }
    writeStore(l, {
      version: 2,
      memories: [
        { ...base, id: "mem_1", text: "User likes concise answers" },
        { ...base, id: "mem_2", text: "User likes concise answers" },
      ],
    })
    const result = compactStore(l, readStore(l))
    expect(result.before).toBe(2)
    expect(result.after).toBe(1)
  })

  test("compact merges near-duplicates but keeps merely related texts", () => {
    const l = layout()
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: 1,
      updatedAt: 1,
    }
    const nightly =
      "The nightly backup server copies the project database to the external drive every single night"
    const evening =
      "The evening backup server copies the project database to the external drive every single night"
    const unrelated =
      "The server room door is painted green and the lock was replaced yesterday"
    // Sanity anchors for the token-index gate in compactStore:
    // similarity(nightly, evening) ~= 0.91 (>= 0.85 merges),
    // similarity(nightly, unrelated) ~= 0.21 (must stay separate).
    expect(similarity(nightly, evening)).toBeGreaterThanOrEqual(0.85)
    expect(similarity(nightly, unrelated)).toBeLessThan(0.5)
    writeStore(l, {
      version: 2,
      memories: [
        { ...base, id: "mem_1", text: nightly, updatedAt: 3 },
        { ...base, id: "mem_2", text: unrelated, updatedAt: 2 },
        { ...base, id: "mem_3", text: evening, updatedAt: 1 },
      ],
    })
    const result = compactStore(l, readStore(l))
    expect(result.before).toBe(3)
    expect(result.after).toBe(2)
    const texts = readStore(l).memories.map((m) => m.text)
    expect(texts).toContain(unrelated)
  })

  test("doctor reports problems and a clean store", () => {
    const l = layout()
    const clean = doctorText(l, readStore(l))
    expect(clean).toContain("issues: none")

    const store = readStore(l)
    saveMemory(l, store, "", [], false)
    expect(doctorText(l, readStore(l))).toContain("empty memories")
  })

  test("doctor reports negation and value conflicts", () => {
    const l = layout()
    const now = Date.now()
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: now,
      updatedAt: now,
    }
    writeStore(l, {
      version: 2,
      memories: [
        { ...base, id: "mem_vpn_a", text: "VPN is enabled" },
        { ...base, id: "mem_vpn_b", text: "VPN is not enabled" },
        { ...base, id: "mem_port_a", text: "Server SSH port is 22" },
        { ...base, id: "mem_port_b", text: "Server SSH port is 2222" },
      ],
    })

    const result = doctorText(l, readStore(l))
    expect(result).toContain("possible conflicts (supersede")
    expect(result).toContain("mem_vpn_a ↔ mem_vpn_b")
    expect(result).toContain("mem_port_a ↔ mem_port_b")
    expect(result).toContain("negation")
    expect(result).toContain("values")
  })

  test("doctor does not treat appended values as conflicts", () => {
    const l = layout()
    const now = Date.now()
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: now,
      updatedAt: now,
    }
    writeStore(l, {
      version: 2,
      memories: [
        { ...base, id: "mem_a", text: "Pi has 4GB RAM" },
        {
          ...base,
          id: "mem_b",
          text: "Pi has 4GB RAM and a 128GB SD card",
        },
      ],
    })

    expect(doctorText(l, readStore(l))).not.toContain("possible conflicts (supersede")
  })

  test("doctor only flags truly long active memories as oversized", () => {
    const l = layout()
    const now = Date.now()
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: now,
      updatedAt: now,
    }
    writeStore(l, {
      version: 2,
      memories: [
        {
          ...base,
          id: "mem_medium",
          text: Array.from({ length: 100 }, (_, i) => `detail${i}`).join(" "),
        },
        {
          ...base,
          id: "mem_huge",
          text: Array.from({ length: 300 }, (_, i) => `record${i}`).join(" "),
        },
        {
          ...base,
          id: "mem_hidden_huge",
          text: Array.from({ length: 300 }, (_, i) => `record${i}`).join(" "),
          supersededBy: "mem_huge",
        },
      ],
    })

    const result = doctorText(l, readStore(l))
    expect(result).not.toContain("mem_medium")
    expect(result).toContain("very long memories")
    expect(result).toContain("mem_huge")
    expect(result).not.toContain("mem_hidden_huge")
  })

  test("doctor ignores duplicates that involve hidden memories", () => {
    const l = layout()
    const now = Date.now()
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: now,
      updatedAt: now,
    }
    writeStore(l, {
      version: 2,
      memories: [
        { ...base, id: "mem_new", text: "Deploy target is /srv/app" },
        {
          ...base,
          id: "mem_old",
          text: "Deploy target is /srv/app",
          supersededBy: "mem_new",
        },
      ],
    })
    expect(doctorText(l, readStore(l))).not.toContain("duplicates:")

    const l2 = layout()
    writeStore(l2, {
      version: 2,
      memories: [
        { ...base, id: "mem_a", text: "Deploy target is /srv/app" },
        { ...base, id: "mem_b", text: "Deploy target is /srv/app" },
      ],
    })
    expect(doctorText(l2, readStore(l2))).toContain("duplicates:")
  })

  test("doctor flags old temporal facts but not fresh ones", () => {
    const l = layout()
    const now = Date.now()
    const old = now - 40 * 86_400_000
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: now,
    }
    writeStore(l, {
      version: 2,
      memories: [
        { ...base, id: "mem_old_en", text: "Currently migrating the auth module", updatedAt: old },
        { ...base, id: "mem_old_fa", text: "امروز سرور را راه‌اندازی می‌کنیم", updatedAt: old },
        { ...base, id: "mem_fresh", text: "Currently migrating the billing module", updatedAt: now },
        { ...base, id: "mem_old_plain", text: "The server lives in the rack", updatedAt: old },
      ],
    })

    const result = doctorText(l, readStore(l))
    expect(result).toContain("possibly stale temporal facts")
    expect(result).toContain("mem_old_en")
    expect(result).toContain("mem_old_fa")
    expect(result).not.toContain("mem_fresh")
    expect(result).not.toContain("mem_old_plain")
  })

  test("doctor lists dormant durable memories for review only", () => {
    const l = layout()
    const now = Date.now()
    const day = 86_400_000
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: now - 200 * day,
    }
    writeStore(l, {
      version: 2,
      memories: [
        { ...base, id: "mem_dormant", text: "The lab printer is by the door", updatedAt: now - 200 * day },
        { ...base, id: "mem_recent", text: "The lab printer is connected now", updatedAt: now },
        {
          ...base,
          id: "mem_read_once",
          text: "The lab printer toner is spare",
          updatedAt: now - 200 * day,
          accessCount: 1,
          lastAccessedAt: now - 200 * day,
        },
        {
          ...base,
          id: "mem_pinned_old",
          text: "The lab printer manual is in the drawer",
          pinned: true,
          updatedAt: now - 200 * day,
        },
      ],
    })

    const result = doctorText(l, readStore(l))
    expect(result).toContain("dormant durable memories (untouched 180d+")
    expect(result).toContain("mem_dormant")
    expect(result).not.toContain("mem_recent")
    expect(result).toContain("mem_read_once")
    expect(result).not.toContain("mem_pinned_old")
    // Report only: the dormant entry is still in the store.
    expect(readStore(l).memories.map((m) => m.id)).toContain("mem_dormant")
  })

  test("doctor flags duplicate ids and unsupported store versions", () => {
    const l = layout()
    const now = Date.now()
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: now,
      updatedAt: now,
    }
    const store = {
      version: 3,
      memories: [
        { ...base, id: "mem_dup", text: "First entry with this id" },
        { ...base, id: "mem_dup", text: "Second entry with this id" },
        { ...base, id: "mem_ok", text: "A normal entry" },
      ],
    }
    const result = doctorText(l, store as any)
    expect(result).toContain("duplicate memory ids")
    expect(result).toContain("mem_dup")
    expect(result).toContain("unsupported store version 3")
  })

  test("bulk forget deletes plain memories, skips notes, prunes links", () => {
    const l = layout()
    const now = Date.now()
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: now,
      updatedAt: now,
    }
    writeStore(l, {
      version: 2,
      memories: [
        { ...base, id: "mem_a", text: "First disposable fact" },
        { ...base, id: "mem_b", text: "Second disposable fact" },
        {
          ...base,
          id: "mem_keep",
          text: "Keep this fact",
          links: ["mem_a", "mem_b"],
        },
        { ...base, id: "mem_note", text: "# Note body", source: "notes/x.md" },
      ],
    })

    const res = forgetMemories(l, readStore(l), [
      "mem_a",
      "mem_b",
      "mem_a",
      "mem_note",
      "mem_missing",
    ])
    expect(res.removed).toBe(2)
    expect(res.skippedNotes).toEqual(["mem_note"])
    expect(res.missing).toEqual(["mem_missing"])

    const after = readStore(l).memories
    expect(after.map((m) => m.id)).toEqual(["mem_keep", "mem_note"])
    expect(after.find((m) => m.id === "mem_keep")?.links).toBeUndefined()
  })

  test("doctor reports possible secrets by id/title without leaking text", () => {
    const l = layout()
    const now = Date.now()
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: now,
      updatedAt: now,
    }
    const store = {
      version: 2,
      memories: [
        { ...base, id: "mem_note", text: "# Servers\npassword: hunter2value", source: "notes/servers.md" },
        { ...base, id: "mem_ok", text: "The wifi password is stored in the manager" },
      ],
    }
    const result = doctorText(l, store as any)
    expect(result).toContain("possible secrets")
    expect(result).toContain("servers")
    expect(result).not.toContain("hunter2value")
  })

  test("doctor stays fast and exact on a few hundred memories", () => {
    const l = layout()
    const now = Date.now()
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: now,
      updatedAt: now,
    }
    const memories: any[] = [
      { ...base, id: "mem_dup_a", text: "Deploy target is /srv/app" },
      { ...base, id: "mem_neg_a", text: "Lab VPN is enabled" },
    ]
    for (let i = 0; i < 400; i++)
      memories.push({
        ...base,
        id: `mem_f${i}`,
        text: `Filler ${i} unique topic${i % 20} record ${i} about alpha${i % 13}`,
      })
    memories.push({ ...base, id: "mem_dup_b", text: "Deploy target is /srv/app" })
    memories.push({ ...base, id: "mem_neg_b", text: "Lab VPN is not enabled" })
    writeStore(l, { version: 2, memories })

    const started = Date.now()
    const result = doctorText(l, readStore(l))
    expect(Date.now() - started).toBeLessThan(4000)
    expect(result).toContain("mem_dup_a ≈ mem_dup_b")
    expect(result).toContain("mem_neg_a ↔ mem_neg_b (negation, keep mem_neg_b)")
  })

  test("doctor finds cross-language duplicates and suggests keeping the newer one", () => {
    const l = layout()
    const now = Date.now()
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: now,
    }
    writeStore(l, {
      version: 2,
      memories: [
        {
          ...base,
          id: "mem_en",
          text: "The memory plugin is installed from GitHub",
          updatedAt: now - 1000,
        },
        {
          ...base,
          id: "mem_fa",
          text: "پلاگین حافظه روی گیت‌هاب نصب است",
          updatedAt: now,
        },
        { ...base, id: "mem_other", text: "The VPN uses Windscribe nightly", updatedAt: now },
      ],
    })

    const result = doctorText(l, readStore(l))
    expect(result).toContain("possible cross-language duplicates")
    expect(result).toContain("mem_en ≈ mem_fa")
    expect(result).toContain("keep mem_fa")
    expect(result).not.toContain("mem_other ≈")
  })

  test("doctor suggests a keeper for same-language duplicates too", () => {
    const l = layout()
    const now = Date.now()
    const base = {
      tags: [] as string[],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: now,
    }
    writeStore(l, {
      version: 2,
      memories: [
        { ...base, id: "mem_old_deploy", text: "Deploy target is /srv/app", updatedAt: now - 1000 },
        { ...base, id: "mem_new_deploy", text: "Deploy target is /srv/app", updatedAt: now },
        { ...base, id: "mem_pin_backup", text: "Backup retention is seven days", pinned: true, updatedAt: now - 2000 },
        { ...base, id: "mem_new_backup", text: "Backup retention is seven days", updatedAt: now },
      ],
    })

    const result = doctorText(l, readStore(l))
    expect(result).toContain("mem_old_deploy ≈ mem_new_deploy (100%, keep mem_new_deploy)")
    expect(result).toContain("mem_pin_backup ≈ mem_new_backup (100%, keep mem_pin_backup)")
  })

  test("mergeInto unions tags and pins", () => {
    const base = {
      id: "a",
      text: "x",
      tags: ["a"],
      pinned: false,
      scope: "global" as const,
      kind: "fact" as const,
      createdAt: 1,
      updatedAt: 1,
    }
    mergeInto(base, {
      ...base,
      id: "b",
      tags: ["b"],
      pinned: true,
      updatedAt: 5,
    })
    expect(base.tags.sort()).toEqual(["a", "b"])
    expect(base.pinned).toBe(true)
    expect(base.updatedAt).toBe(5)
  })
})

describe("extraction parsing", () => {
  test("parses JSON arrays and drops duplicates", () => {
    const facts = parseFacts(
      'noise [{"text":"User is Pouya","tags":["name"],"pinned":true},{"text":"user is pouya"}, "Pi 400"] tail',
    )
    expect(facts).toHaveLength(2)
    expect(facts[0].pinned).toBe(true)
    expect(facts[0].tags).toEqual(["name"])
    expect(facts[1].text).toBe("Pi 400")
  })

  test("returns an empty list for invalid output", () => {
    expect(parseFacts("I could not find anything")).toEqual([])
    expect(parseFacts("[not json]")).toEqual([])
  })
})
