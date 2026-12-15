import { describe, expect, test } from "bun:test"
import { searchMemories, type Memory, type Store } from "../src/core.ts"

// Retrieval benchmark: a fixed, synthetic, multilingual dataset scored with
// recall@k and MRR so ranking changes become numbers instead of impressions.
// It touches no filesystem, network or model: the store is built in memory.
//
// Floors are regression floors measured on the dataset below, not promises
// about arbitrary user data. When a floor moves, the commit should say what
// improved or regressed; never lower a floor just to make a change pass —
// fix the ranking/lexicon, or document the trade-off in the changelog.

type Category =
  | "exact"
  | "cross-lingual"
  | "loanword"
  | "typo-inflection"
  | "paraphrase"
  | "discrimination"

type BenchCase = { target: string; category: Category; query: string }

const TARGETS: { id: string; text: string }[] = [
  { id: "short-fa", text: "پویا پاسخ‌های کوتاه فارسی را ترجیح می‌دهد" },
  { id: "long-en", text: "User prefers long detailed answers in Persian" },
  { id: "name-fa", text: "نام کاربر پویا است" },
  { id: "memory-ru", text: "Память плагина хранится локально" },
  { id: "database-en", text: "The plugin database is stored locally as JSON" },
  { id: "github-en", text: "The plugin repository is published on GitHub" },
  { id: "ssh-2222", text: "Server SSH port is 2222" },
  { id: "ssh-2200", text: "Server SSH port is 2200" },
  {
    id: "bluetooth-fa",
    text: "اتصال بلوتوث گوشی بعد از ری‌استارت نیاز به اتصال دستی دارد",
  },
  { id: "wifi-en", text: "WiFi drops every evening in the lab" },
  { id: "icons-fa", text: "آیکن‌های گمشده بعد از به‌روزرسانی برنگشتند" },
  { id: "university-fa", text: "دانشگاه تهران را برای تحصیل انتخاب کرد" },
  { id: "laptop-en", text: "A laptop with 32GB RAM was bought for field work" },
  { id: "settings-en", text: "Server settings are stored in the config file" },
  { id: "backup-en", text: "Nightly backups keep seven copies of the lab archive" },
  {
    id: "password-en",
    text: "Passwords are kept in a password manager, never in plain notes",
  },
  { id: "keyboard-en", text: "The keyboard shortcut Ctrl K opens the command palette" },
  { id: "battery-fa", text: "باتری لپ‌تاپ زود خالی می‌شود" },
  { id: "browser-en", text: "The browser screen reader fails on the settings page" },
  { id: "delete-en", text: "Old notes were deleted after the migration" },
  { id: "warning-en", text: "Server temperature warning triggers the cooling fans" },
  { id: "release-tomorrow", text: "The new version release is scheduled for tomorrow" },
  { id: "hotfix-today", text: "The hotfix deploy happens today at noon" },
  { id: "next-step", text: "The next step is to run doctor before the handoff" },
  { id: "search-notes", text: "Search the notes for the VPN address" },
  {
    id: "memory-ckb",
    text: "بیرەوەریی پلاگین لە دیتابیسێکی ناوەکی لەسەر ئامێرەکە هەڵدەگیرێت",
  },
  {
    id: "memory-kmr",
    text: "Bîranîna plugînê di databese de tê hilanîn",
  },
  {
    id: "working-state-pm",
    text: "Working state — decided items are established; open questions are unresolved. Goal: Ship the memory plugin v2. Status: API redesign in progress. Next: Finish the abstention pass. Pending: Write the migration guide. Blockers: Waiting on design review. Decided: Use candidates.json staging. Open questions: Should candidate expiry be 7 or 14 days?",
  },
]

// Every case has exactly one relevant memory. Categories describe the bridge
// the query needs: exact tokens, a curated cross-language concept, a
// loanword skeleton, forgiving typo/inflection matching, concept-overlap
// paraphrase, or beating a near-miss/antonym distractor for rank 1.
const CASES: BenchCase[] = [
  // short-fa: Persian preference, also the antonym-discrimination anchor
  { target: "short-fa", category: "exact", query: "پاسخ کوتاه فارسی" },
  { target: "short-fa", category: "cross-lingual", query: "prefers short answers in Persian" },
  { target: "short-fa", category: "paraphrase", query: "concise Persian replies" },
  { target: "short-fa", category: "discrimination", query: "short answers only" },
  // long-en: the near-miss the discrimination cases above must beat
  { target: "long-en", category: "exact", query: "long detailed answers" },
  // name-fa
  { target: "name-fa", category: "exact", query: "نام کاربر" },
  { target: "name-fa", category: "cross-lingual", query: "user name" },
  // memory-ru: one memory reachable from Russian, English and Persian
  { target: "memory-ru", category: "exact", query: "память" },
  { target: "memory-ru", category: "cross-lingual", query: "plugin memory" },
  { target: "memory-ru", category: "cross-lingual", query: "حافظه پلاگین" },
  { target: "memory-ru", category: "typo-inflection", query: "حافظه‌ها" },
  { target: "memory-ru", category: "typo-inflection", query: "memori plugin" },
  // database-en: loanword skeletons carry Persian queries with no concept group
  { target: "database-en", category: "exact", query: "database JSON" },
  { target: "database-en", category: "loanword", query: "دیتابیس" },
  { target: "database-en", category: "loanword", query: "پلاگین دیتابیس" },
  { target: "database-en", category: "typo-inflection", query: "databse plugin" },
  // github-en
  { target: "github-en", category: "exact", query: "GitHub repository plugin" },
  { target: "github-en", category: "loanword", query: "گیت‌هاب" },
  { target: "github-en", category: "cross-lingual", query: "ریپوی پلاگین" },
  // ssh pair: identical wording, only the value differs
  { target: "ssh-2222", category: "discrimination", query: "SSH port 2222" },
  { target: "ssh-2200", category: "discrimination", query: "SSH port 2200" },
  // bluetooth-fa
  { target: "bluetooth-fa", category: "exact", query: "بلوتوث گوشی" },
  { target: "bluetooth-fa", category: "cross-lingual", query: "bluetooth phone reconnect" },
  { target: "bluetooth-fa", category: "typo-inflection", query: "bluetoth phone" },
  // wifi-en
  { target: "wifi-en", category: "exact", query: "WiFi evening drops" },
  { target: "wifi-en", category: "loanword", query: "وای‌فای" },
  // icons-fa: bridge added after a live-use miss (see changelog 1.11.1)
  { target: "icons-fa", category: "exact", query: "آیکن گمشده" },
  { target: "icons-fa", category: "cross-lingual", query: "missing icons after update" },
  { target: "icons-fa", category: "paraphrase", query: "مشکل آیکن‌های گمشده" },
  // university-fa
  { target: "university-fa", category: "exact", query: "دانشگاه تهران" },
  { target: "university-fa", category: "cross-lingual", query: "university in Tehran" },
  // laptop-en
  { target: "laptop-en", category: "exact", query: "laptop bought RAM" },
  { target: "laptop-en", category: "cross-lingual", query: "خرید لپ تاپ" },
  // settings-en
  { target: "settings-en", category: "exact", query: "server config file settings" },
  { target: "settings-en", category: "cross-lingual", query: "تنظیمات سرور" },
  { target: "settings-en", category: "loanword", query: "سرور" },
  // backup-en
  { target: "backup-en", category: "exact", query: "nightly backups seven copies" },
  { target: "backup-en", category: "paraphrase", query: "archive backup copies every night" },
  { target: "backup-en", category: "typo-inflection", query: "backups nitely copies" },
  // password-en
  { target: "password-en", category: "exact", query: "password manager" },
  { target: "password-en", category: "cross-lingual", query: "رمز عبور" },
  { target: "password-en", category: "typo-inflection", query: "pasword manager" },
  // keyboard-en
  { target: "keyboard-en", category: "cross-lingual", query: "میانبر کیبورد" },
  { target: "keyboard-en", category: "typo-inflection", query: "keybord shortcut" },
  // battery-fa
  { target: "battery-fa", category: "exact", query: "باتری لپ تاپ" },
  { target: "battery-fa", category: "cross-lingual", query: "laptop battery drains fast" },
  // browser-en
  { target: "browser-en", category: "exact", query: "browser screen reader settings" },
  { target: "browser-en", category: "cross-lingual", query: "مرورگر صفحه تنظیمات" },
  // delete-en
  { target: "delete-en", category: "exact", query: "deleted notes migration" },
  { target: "delete-en", category: "cross-lingual", query: "حذف یادداشت" },
  // warning-en
  { target: "warning-en", category: "exact", query: "server temperature warning fans" },
  { target: "warning-en", category: "cross-lingual", query: "هشدار سرور" },
  // release-tomorrow / hotfix-today: temporal antonym pair
  { target: "release-tomorrow", category: "exact", query: "version release tomorrow" },
  { target: "release-tomorrow", category: "paraphrase", query: "انتشار نسخه جدید فردا" },
  { target: "release-tomorrow", category: "discrimination", query: "tomorrow's release" },
  { target: "hotfix-today", category: "exact", query: "hotfix today noon" },
  { target: "hotfix-today", category: "discrimination", query: "today's hotfix deploy" },
  // next-step
  { target: "next-step", category: "exact", query: "next step doctor handoff" },
  { target: "next-step", category: "cross-lingual", query: "قدم بعدی" },
  // search-notes
  { target: "search-notes", category: "exact", query: "search notes VPN address" },
  { target: "search-notes", category: "cross-lingual", query: "جستجو در یادداشت‌ها" },
  // memory-ckb: Sorani memory, reached from Sorani, English and Persian.
  // The suffixed Sorani forms need suffix stripping in expandLexicon and
  // بیرەوەری in the memory concept group.
  { target: "memory-ckb", category: "exact", query: "بیرەوەریی پلاگین" },
  { target: "memory-ckb", category: "cross-lingual", query: "plugin memory device" },
  { target: "memory-ckb", category: "cross-lingual", query: "حافظه پلاگین دیتابیسێکی" },
  { target: "memory-ckb", category: "exact", query: "دیتابیسێکی ناوەکی" },
  // memory-kmr: Kurmanji memory, reached from Kurmanji and English.
  { target: "memory-kmr", category: "typo-inflection", query: "bîranîn plugînê" },
  { target: "memory-kmr", category: "cross-lingual", query: "memory plugînê" },
  { target: "memory-kmr", category: "loanword", query: "databese" },
  // Kurdish queries against pre-existing targets (suffix stripping):
  // Kurmanji definite/plural suffixes on mîheng/server
  { target: "settings-en", category: "cross-lingual", query: "mîhengên serverê" },
  // Sorani definite/plural suffixes on وەڵام/کورت; the short/long antonym
  // penalty must keep long-en behind short-fa.
  { target: "short-fa", category: "cross-lingual", query: "وەڵامە کورتەکان" },
  // working-state-pm: a fresh chat asking what-is-next should retrieve the
  // structured state (goal/status/next), not just scattered facts.
  { target: "working-state-pm", category: "exact", query: "working state goal status next" },
  { target: "working-state-pm", category: "cross-lingual", query: "قدم بعدی پروژه" },
]

// Negative cases: queries that should return NOTHING. They measure false
// injection — the metric that decides whether an abstention threshold is
// safe to add later. A clean result is searchMemories returning zero hits
// in the top 10; anything else is a false injection. Several cases are
// deliberately generic or fuzzy-only (single frequent term, typo-only
// loanword): today's scorer legitimately returns hits for them, and the
// clean-rate floor below records that measured baseline honestly instead
// of pretending abstention already exists.
const NEGATIVE_CASES: { query: string; kind: string }[] = [
  { query: "quantum chromodynamics lecture", kind: "off-topic" },
  { query: "cooking pasta sauce recipe dinner", kind: "off-topic" },
  { query: "دستور پخت ماکارونی برای شام", kind: "off-topic" },
  { query: "config", kind: "generic-term" },
  { query: "server", kind: "generic-term" },
  { query: "fix bug", kind: "generic-term" },
  { query: "databse", kind: "fuzzy-only" },
  { query: "printer paper jam help", kind: "near-miss" },
]

// Deterministic unrelated filler so ranking has to work against a realistic
// store size. The vocabularies deliberately avoid every benchmark keyword.
const FILLER_COUNT = 150
const PLACES = [
  "harbour", "market", "village", "garden", "library", "station",
  "orchard", "workshop", "bakery", "meadow", "courtyard", "lighthouse",
]
const THINGS = [
  "tomatoes", "bicycles", "novels", "ribbons", "kettles", "picnics",
  "sketches", "melodies", "blankets", "candles", "pebbles", "marbles",
]
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
const VERBS = ["are arranged quietly", "rest in rows", "sit under awnings", "roll slowly"]

function fillerText(i: number): string {
  const thing = THINGS[i % THINGS.length]
  const place = PLACES[Math.floor(i / THINGS.length) % PLACES.length]
  const day = DAYS[Math.floor(i / (THINGS.length * PLACES.length)) % DAYS.length]
  const verb = VERBS[Math.floor(i / 3) % VERBS.length]
  return `The ${thing} ${verb} near the ${place} every ${day} ${i}`
}

function makeMemory(id: string, text: string, now: number): Memory {
  return {
    id,
    text,
    tags: [],
    pinned: false,
    scope: "global",
    kind: "fact",
    createdAt: now,
    updatedAt: now,
  }
}

function buildStore(extraFillers = 0): Store {
  const now = Date.now()
  const memories = TARGETS.map((t) => makeMemory(t.id, t.text, now))
  for (let i = 0; i < FILLER_COUNT + extraFillers; i++)
    memories.push(makeMemory(`filler-${i}`, fillerText(i), now))
  return { version: 2, memories }
}

type CaseResult = BenchCase & { rank: number } // 1-based rank in top 10, 0 = not found

function evaluate(store: Store, cases: BenchCase[]): CaseResult[] {
  return cases.map((c) => {
    const ids = searchMemories(store, c.query, 10).map((m) => m.id)
    const at = ids.indexOf(c.target)
    return { ...c, rank: at === -1 ? 0 : at + 1 }
  })
}

function recallAt(results: CaseResult[], k: number): number {
  if (results.length === 0) return 0
  return results.filter((r) => r.rank > 0 && r.rank <= k).length / results.length
}

function mrr(results: CaseResult[]): number {
  if (results.length === 0) return 0
  const sum = results.reduce((s, r) => s + (r.rank > 0 ? 1 / r.rank : 0), 0)
  return sum / results.length
}

const CATEGORIES: Category[] = [
  "exact",
  "cross-lingual",
  "loanword",
  "typo-inflection",
  "paraphrase",
  "discrimination",
]

// Regression floors, set from the first measured run on 2026-12-14
// (overall R@1=0.951, R@5/R@10=1.000, MRR=0.970; every category R@10=1.000).
// Floors sit a few cases below that baseline so a real ranking regression
// trips them while one hard query does not. Categories with few cases get
// looser floors where a single miss is legitimate; misses still show up in
// the printed report either way.
const OVERALL_FLOORS = { r1: 0.9, r5: 0.95, r10: 0.95, mrr: 0.92 }
const CATEGORY_R10_FLOORS: Record<Category, number> = {
  exact: 1,
  "cross-lingual": 0.9,
  loanword: 1,
  "typo-inflection": 0.8,
  paraphrase: 0.8,
  discrimination: 1,
}
// Negative-case floor: fraction of negative queries returning zero hits.
// First measured run 2026-12-15: cleanRate=0.500 (4/8 — off-topic English
// and generic "fix bug" clean; generic single terms, the typo-only
// loanword, and the Persian off-topic query do return hits today). The
// floor sits one case below that baseline, matching the margin style of
// the floors above; abstention work should raise the baseline, not this.
const NEGATIVE_CLEAN_FLOOR = 0.375

describe("retrieval benchmark dataset", () => {
  test("is well-formed and discriminative", () => {
    const ids = new Set(TARGETS.map((t) => t.id))
    expect(ids.size).toBe(TARGETS.length)
    expect(TARGETS.length).toBeGreaterThanOrEqual(20)
    expect(CASES.length).toBeGreaterThanOrEqual(50)
    for (const c of CASES) {
      expect(ids.has(c.target)).toBe(true)
      expect(c.query.trim().length).toBeGreaterThan(0)
    }
    for (const cat of CATEGORIES) {
      const n = CASES.filter((c) => c.category === cat).length
      expect(n).toBeGreaterThanOrEqual(4)
    }
    expect(buildStore().memories.length).toBe(TARGETS.length + FILLER_COUNT)
  })

  test("metrics helpers compute known values", () => {
    const now = Date.now()
    const store: Store = {
      version: 2,
      memories: [
        makeMemory("a", "alpha bravo charlie", now),
        makeMemory("b", "alpha delta", now),
        makeMemory("c", "echo foxtrot golf", now),
      ],
    }
    const results = evaluate(store, [
      { target: "a", category: "exact", query: "alpha bravo" },
      { target: "c", category: "exact", query: "echo foxtrot" },
      { target: "b", category: "exact", query: "nonexistent-token-zzz" },
    ])
    expect(recallAt(results, 1)).toBeCloseTo(2 / 3)
    expect(recallAt(results, 10)).toBeCloseTo(2 / 3)
    expect(mrr(results)).toBeCloseTo(2 / 3)
    expect(recallAt([], 5)).toBe(0)
    expect(mrr([])).toBe(0)
  })

  test("unrelated query returns no hits", () => {
    expect(searchMemories(buildStore(), "quantum chromodynamics lecture")).toHaveLength(0)
  })
})

describe("retrieval benchmark", () => {
  test("overall recall and MRR stay above regression floors", () => {
    const store = buildStore()
    const started = Date.now()
    const results = evaluate(store, CASES)
    const elapsed = Date.now() - started
    const lines = [
      `[benchmark] cases=${results.length} store=${store.memories.length} elapsed=${elapsed}ms`,
      `[benchmark] overall R@1=${recallAt(results, 1).toFixed(3)} R@5=${recallAt(results, 5).toFixed(3)} R@10=${recallAt(results, 10).toFixed(3)} MRR=${mrr(results).toFixed(3)}`,
    ]
    for (const cat of CATEGORIES) {
      const sub = results.filter((r) => r.category === cat)
      lines.push(
        `[benchmark] ${cat} n=${sub.length} R@1=${recallAt(sub, 1).toFixed(3)} R@10=${recallAt(sub, 10).toFixed(3)} MRR=${mrr(sub).toFixed(3)}`,
      )
    }
    const langOf = (id: string) => {
      const suffix = id.split("-").pop() ?? ""
      return ["fa", "en", "ru", "ckb", "kmr"].includes(suffix)
        ? suffix
        : "other"
    }
    for (const lang of ["fa", "en", "ru", "ckb", "kmr", "other"]) {
      const sub = results.filter((r) => langOf(r.target) === lang)
      if (sub.length === 0) continue
      lines.push(
        `[benchmark] lang=${lang} n=${sub.length} R@1=${recallAt(sub, 1).toFixed(3)} R@10=${recallAt(sub, 10).toFixed(3)} MRR=${mrr(sub).toFixed(3)}`,
      )
    }
    const misses = results.filter((r) => r.rank === 0)
    for (const m of misses)
      lines.push(`[benchmark] MISS ${m.category} target=${m.target} query=${JSON.stringify(m.query)}`)
    const weak = results.filter((r) => r.rank > 1)
    for (const m of weak)
      lines.push(`[benchmark] rank=${m.rank} ${m.category} target=${m.target} query=${JSON.stringify(m.query)}`)
    console.log(lines.join("\n"))

    expect(recallAt(results, 1)).toBeGreaterThanOrEqual(OVERALL_FLOORS.r1)
    expect(recallAt(results, 5)).toBeGreaterThanOrEqual(OVERALL_FLOORS.r5)
    expect(recallAt(results, 10)).toBeGreaterThanOrEqual(OVERALL_FLOORS.r10)
    expect(mrr(results)).toBeGreaterThanOrEqual(OVERALL_FLOORS.mrr)
  })

  test("per-category recall@10 stays above regression floors", () => {
    const results = evaluate(buildStore(), CASES)
    for (const cat of CATEGORIES) {
      const sub = results.filter((r) => r.category === cat)
      expect(recallAt(sub, 10)).toBeGreaterThanOrEqual(CATEGORY_R10_FLOORS[cat])
    }
  })

  test("negative queries mostly return nothing (false-injection floor)", () => {
    const store = buildStore()
    let clean = 0
    const lines: string[] = []
    for (const c of NEGATIVE_CASES) {
      const hits = searchMemories(store, c.query, 10)
      if (hits.length === 0) clean++
      lines.push(
        `[benchmark] negative ${c.kind} query=${JSON.stringify(c.query)} hits=${hits.length}`,
      )
    }
    const cleanRate = clean / NEGATIVE_CASES.length
    lines.push(
      `[benchmark] negative n=${NEGATIVE_CASES.length} clean=${clean} cleanRate=${cleanRate.toFixed(3)} floor=${NEGATIVE_CLEAN_FLOOR}`,
    )
    console.log(lines.join("\n"))
    expect(cleanRate).toBeGreaterThanOrEqual(NEGATIVE_CLEAN_FLOOR)
  })

  test("discrimination cases rank the target first", () => {
    const results = evaluate(buildStore(), CASES).filter(
      (r) => r.category === "discrimination",
    )
    expect(results.length).toBeGreaterThanOrEqual(4)
    for (const r of results) expect(r.rank).toBe(1)
  })

  test("scale store beyond the candidate-index threshold keeps recall", () => {
    // 275+ extra fillers push the store past 300 memories, which switches
    // searchMemories to the inverted-index candidate path.
    const store = buildStore(160)
    expect(store.memories.length).toBeGreaterThan(300)
    const results = evaluate(store, CASES)
    expect(recallAt(results, 10)).toBeGreaterThanOrEqual(OVERALL_FLOORS.r10)
    expect(recallAt(results, 1)).toBeGreaterThanOrEqual(OVERALL_FLOORS.r1)
  })
})
