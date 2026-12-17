// Human-memory-inspired layer (experimental branch): cognitive categories,
// epistemic typing and salience over the existing record store. Pure
// functions over structural memory-like inputs; no I/O and no model calls —
// core.ts owns persistence and applies these factors during ranking and
// context injection. Nothing here silently mutates a store.

export type EpistemicType =
  | "asserted"
  | "intention"
  | "hypothesis"
  | "uncertain"

export type MemorySystem =
  | "working"
  | "episodic"
  | "semantic"
  | "procedural"
  | "identity"

export interface MemoryLike {
  id?: string
  kind?: string
  tags?: string[]
  scope?: string
  pinned?: boolean
  epistemic?: string
  prov?: {
    origin?: string
    corroboratedBy?: string[]
    promoted?: string
  }
  createdAt?: number
  updatedAt?: number
  lastAccessedAt?: number
}

/** Epistemic status of a record; legacy records default to asserted. */
export function epistemicOf(m: MemoryLike): EpistemicType {
  const e = m.epistemic
  return e === "intention" || e === "hypothesis" || e === "uncertain"
    ? e
    : "asserted"
}

/**
 * Map a record onto the five cognitive systems. This is a derived view over
 * kind/tags/pinned — there are no separate stores per system.
 */
export function classifySystem(m: MemoryLike): MemorySystem {
  const tags = m.tags ?? []
  if (tags.includes("working-state")) return "working"
  if (m.kind === "lesson") return "procedural"
  if (
    m.pinned &&
    m.scope !== "project" &&
    (m.kind === "preference" || m.kind === "fact")
  )
    return "identity"
  if (m.kind === "state" || tags.includes("handoff")) return "episodic"
  return "semantic"
}

const EPISTEMIC_BASE: Record<EpistemicType, number> = {
  asserted: 1,
  intention: 0.85,
  uncertain: 0.7,
  hypothesis: 0.35,
}

const DAY_MS = 86_400_000

/**
 * Computed salience multiplier in [0.15, 1]: epistemic base modulated by
 * origin trust, corroboration and episodic recency decay. Deterministic
 * and derived from stored fields only — never a model-claimed confidence.
 */
export function salienceFactor(m: MemoryLike, now = Date.now()): number {
  let f = EPISTEMIC_BASE[epistemicOf(m)]
  const origin = m.prov?.origin
  if (origin === "extracted") f *= 0.9
  else if (origin === "imported") f *= 0.95
  if ((m.prov?.corroboratedBy?.length ?? 0) > 0) f *= 1.05
  if (classifySystem(m) === "episodic") {
    const touched = Math.max(m.updatedAt ?? 0, m.lastAccessedAt ?? 0)
    const ageDays = touched > 0 ? Math.max(0, (now - touched) / DAY_MS) : 0
    f *= Math.max(0.3, Math.exp(-ageDays / 90))
  }
  return Math.min(1, Math.max(0.15, f))
}

const PROSPECTIVE_CUES = new Set([
  "next",
  "plan",
  "plans",
  "planned",
  "today",
  "should",
  "todo",
  "upcoming",
  "roadmap",
  "قدم",
  "بعدی",
  "برنامه",
  "امروز",
])

/** Whether the query is future-oriented (intention memories may surface). */
export function isProspectiveQuery(tokens: string[]): boolean {
  return tokens.some((t) => PROSPECTIVE_CUES.has(t))
}

export type ConsolidationReport = {
  bySystem: Record<MemorySystem, number>
  staleEpisodic: string[]
  candidates: number
}

/**
 * Deterministic consolidation report: memory counts per cognitive system
 * and episodic records untouched for over 90 days. Report-only — actual
 * expiry/judgment actions stay with sweep/reflection paths.
 */
export function consolidateReport(
  memories: MemoryLike[],
  candidateCount: number,
  now = Date.now(),
): ConsolidationReport {
  const bySystem: Record<MemorySystem, number> = {
    working: 0,
    episodic: 0,
    semantic: 0,
    procedural: 0,
    identity: 0,
  }
  const staleEpisodic: string[] = []
  for (const m of memories) {
    const sys = classifySystem(m)
    bySystem[sys]++
    if (sys === "episodic") {
      const touched = Math.max(m.updatedAt ?? 0, m.lastAccessedAt ?? 0)
      if (touched > 0 && now - touched > 90 * DAY_MS && m.id)
        staleEpisodic.push(m.id)
    }
  }
  return { bySystem, staleEpisodic, candidates: candidateCount }
}
