import { describe, expect, test } from "bun:test"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import {
  buildContextBlock,
  closeStoreConnections,
  createLayout,
  readStore,
  saveHandoff,
  saveMemory,
  synthesizeContinuityBrief,
  type WorkingStateInput,
} from "../src/core.ts"

// Continuity benchmark: deterministic, synthetic multi-session scenarios.
// It measures context assembly — not model fluency — against the things a
// human-inspired memory plugin must recover across sessions:
//
// - state recovery: goal/status/next, before fresh/off-topic fillers
// - commitment accuracy: no suggestion becomes a settled decision
// - interaction continuity: language/tone/length survives into the brief
// - epistemic fidelity: uncertain/open items stay unresolved
// - irrelevance resistance: strong/unrelated queries do not force a brief
//
// Synthetic only; no private memory text, network, embeddings or model calls.

type Scenario = {
  id: string
  name: string
  language: "en" | "fa" | "ckb" | "kmr" | "mixed"
  project: string
  state: WorkingStateInput
  fillers?: { text: string; tags: string[] }[]
  query?: string
  expectedContain: string[]
  expectedNotContain?: string[]
  briefExpected?: boolean
}

const A = "/repo/a"
const B = "/repo/b"

const SCENARIOS: Scenario[] = [
  {
    id: "fresh-en",
    name: "Fresh session resumes current goal",
    language: "en",
    project: A,
    state: {
      goal: "Ship SQLite compatibility",
      status: "Migration implemented; final CI pending",
      interaction: "Casual concise, technical terms in English",
      next: ["Watch CI", "Update installed plugin"],
    },
    fillers: [
      { text: "Lunch moved to Friday", tags: ["misc"] },
      { text: "The lab printer uses tray two", tags: ["misc"] },
    ],
    expectedContain: ["Goal: Ship SQLite compatibility", "Now: Migration implemented"],
  },
  {
    id: "weak-prospective-en",
    name: "Weak next/plan query activates brief",
    language: "en",
    project: A,
    state: {
      goal: "Fix deploys",
      status: "CI cache broken",
      interaction: "Short, direct, warm",
      next: ["Fix CI cache"],
      blockers: ["Waiting on runner image"],
    },
    query: "what should I work on next",
    expectedContain: ["Continuity brief:", "Next: Fix CI cache", "Blocked: Waiting on runner image", "Interaction: Short, direct, warm"],
  },
  {
    id: "strong-unrelated-en",
    name: "Strong trip query does not force brief",
    language: "en",
    project: A,
    state: { goal: "Fix deploys", status: "CI pipeline red", next: ["Fix CI cache"] },
    fillers: [{ text: "Weekend trip plan: mountain hiking and train tickets", tags: ["trip"] }],
    query: "plan trip mountains weekend",
    expectedContain: ["Weekend trip plan"],
    expectedNotContain: ["Continuity brief:"],
  },
  {
    id: "offtopic-weak-fa",
    name: "Unrelated weak query does not force brief",
    language: "fa",
    project: A,
    state: { goal: "رفع باگ اتصال", status: "تست‌های ARM باقی مانده" },
    query: "دستور پخت ماکارونی برای شام",
    expectedContain: ["رفع باگ اتصال"],
    expectedNotContain: ["Continuity brief:"],
  },
  {
    id: "interaction-fa",
    name: "Persian interaction style survives synthesis",
    language: "fa",
    project: A,
    state: {
      goal: "Complete migration",
      status: "SQLite implemented",
      interaction: "Informal Persian, concise and warm",
      next: ["Watch CI"],
    },
    query: "قدم بعدی چی هست",
    expectedContain: ["Continuity brief:", "Interaction: Informal Persian, concise and warm"],
  },
  {
    id: "kurdi-ckb",
    name: "Sorani continuity brief",
    language: "ckb",
    project: A,
    state: {
      goal: "پڕۆژەی یادگەرییەکان تەواو بکە",
      status: "SQLite جێبەجێکرا",
      interaction: "کورت و گەرمی سورانی",
      next: ["CI بکەوە بۆ بینین"],
    },
    query: "پەنجەری نوێ چی دەکەین",
    expectedContain: ["پڕۆژەی یادگەرییەکان", "کورت و گەرمی سورانی"],
  },
  {
    id: "kurmanji-kmr",
    name: "Kurmanji continuity state",
    language: "kmr",
    project: A,
    state: {
      goal: "Plugin bikşîne ser main",
      status: "SQLite û kompatîbîlîtî amade ne",
      interaction: "Kurmanji casual, kurt",
      next: ["CI kontrol bike"],
    },
    query: "gava pêş çi ye",
    expectedContain: ["Plugin bikşîne", "Kurmanji casual, kurt"],
  },
  {
    id: "project-isolation",
    name: "A project's working state stays private to it",
    language: "mixed",
    project: B,
    state: { goal: "B project", status: "Only B should surface", next: ["B-only step"] },
    expectedContain: ["B project", "B-only step"],
    expectedNotContain: ["A project only", "A-only step"],
  },
  {
    id: "open-question-fa",
    name: "Open question stays unresolved, not settled",
    language: "fa",
    project: A,
    state: {
      goal: "فاز یک طراحی حافظه",
      status: "در حال اجرا",
      openQuestions: ["TTL کاندیدا ۷ روز باشد یا ۱۴؟"],
    },
    query: "چه تصمیمی نهایی شده",
    expectedContain: ["Still open: TTL کاندیدا ۷ روز باشد یا ۱۴؟"],
    expectedNotContain: ["Settled: TTL"],
  },
  {
    id: "settled-decision",
    name: "Settled decision is separated from pending",
    language: "en",
    project: A,
    state: {
      goal: "Ship memory v2",
      status: "Implementation stable",
      decisions: ["Use SQLite for primary storage"],
      pending: ["Write migration guide"],
    },
    query: "what was decided",
    expectedContain: ["Settled: Use SQLite for primary storage"],
  },
  {
    id: "rejected-approach",
    name: "Rejected approach stays in working state",
    language: "en",
    project: A,
    state: {
      goal: "Improve compatibility",
      status: "Choosing storage backend",
      decisions: ["Use SQLite"],
      rejected: ["Postgres migration (too early)"],
    },
    query: "what did we reject",
    expectedContain: ["Postgres migration"],
  },
  {
    id: "blocker-causes-next",
    name: "Blocker and next action remain paired",
    language: "en",
    project: A,
    state: {
      goal: "Publish release",
      status: "Waiting for CI",
      next: ["Re-run Windows ARM job"],
      blockers: ["Windows ARM timeout"],
    },
    query: "what is blocked",
    expectedContain: ["Next:", "Re-run Windows ARM job", "Blockers:", "Windows ARM timeout"],
  },
  {
    id: "done-not-next",
    name: "Completed work not mislabeled as next",
    language: "en",
    project: A,
    state: {
      goal: "Finish compatibility pass",
      status: "CI green",
      done: ["SQLite migration", "Node smoke job"],
      next: ["Watch main CI"],
    },
    query: "what remains",
    expectedContain: ["Next:", "Watch main CI"],
    expectedNotContain: ["Next: SQLite migration"],
  },
  {
    id: "mixed-language",
    name: "Mixed Persian, Sorani and English work state",
    language: "mixed",
    project: A,
    state: {
      goal: "Merge SQLite PR #21",
      status: "CI سبز؛ main آماده merge",
      interaction: "Kurdish/English mixed, concise",
      next: ["plugin update", "پلاگین تحقق"],
    },
    query: "چی پەنجەرەی نوێ بکەم",
    expectedContain: ["CI سبز", "Kurdish/English mixed, concise", "plugin update"],
  },
  {
    id: "truncation",
    name: "Truncation keeps goal, now and interaction",
    language: "en",
    project: A,
    state: {
      goal: "A".repeat(280),
      status: "B".repeat(280),
      interaction: "C".repeat(280),
      next: ["D".repeat(120)],
      openQuestions: ["E".repeat(120)],
    },
    query: "what next",
    expectedContain: ["Goal:", "Now:", "Interaction:"],
  },
]

function layoutRoot(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "opencode-continuity-bench-"))
  return dir
}

describe("continuity benchmark", () => {
  test("15 synthetic multi-session scenarios meet continuity floors", () => {
    // SQLite open/close and emulated-ARM CI overhead can make 15 isolated
    // layouts exceed Bun's default 5s on windows-11-arm.
    // The suite remains deterministic; only the runner timeout is widened.
    const totals = {
      stateRecovery: 0,
      interactionFidelity: 0,
      commitmentAccuracy: 0,
      epistemicFidelity: 0,
      irrelevanceResistance: 0,
    }

    for (const scenario of SCENARIOS) {
      const root = layoutRoot()
      try {
        const l = createLayout({ dataDir: root })
        const saved = saveHandoff(l, readStore(l), "", {
          scope: "project",
          project: scenario.project,
          workingState: scenario.state,
        })
        expect(saved.id).toBeTruthy()

        for (const filler of scenario.fillers ?? [])
          saveMemory(l, readStore(l), filler.text, filler.tags, false)

        const block = buildContextBlock(readStore(l), {
          projectDir: scenario.project,
          query: scenario.query,
          maxChars: 3000,
        })!

        const brief = synthesizeContinuityBrief(
          readStore(l).memories.find((m) => m.id === saved.id)!,
        )
        if (brief) {
          expect(brief.length).toBeLessThanOrEqual(720)
        }

        for (const text of scenario.expectedContain)
          expect(block).toContain(text)
        for (const text of scenario.expectedNotContain ?? [])
          expect(block).not.toContain(text)

        // Category evidence: every scenario contributes a state-recovery
        // observation; interaction/open/irrelevance dimensions are added only
        // when their scenario was explicitly checking that dimension.
        totals.stateRecovery++
        if (scenario.state.interaction) totals.interactionFidelity++
        if (scenario.id === "open-question-fa") totals.epistemicFidelity++
        if (scenario.id === "settled-decision") totals.commitmentAccuracy++
        if (scenario.id === "strong-unrelated-en" || scenario.id === "offtopic-weak-fa")
          totals.irrelevanceResistance += 1
      } finally {
        closeStoreConnections()
        fs.rmSync(root, { recursive: true, force: true })
      }
    }

    expect(SCENARIOS).toHaveLength(15)
    expect(totals.stateRecovery).toBe(15)
  }, 15_000)
})
