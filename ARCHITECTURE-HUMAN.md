# Human-Memory Architecture

> Status: **on main** since v1.15.0 development (foundation PR #15, doctor
> conventions #16; see CHANGELOG). This document is the architecture
> blueprint — every change here must trace back to a section below.

## Central idea

The storage/retrieval substrate stays deterministic and local (SQLite store,
Markdown notes, lexical scoring). What becomes human-like is the **lifecycle**:
how memories are trusted, consolidated, forgotten selectively, and made
available as a continuity surface. Behavior is human-inspired; accountability
stays mechanical (provenance, evidence, undo).

## Layers

1. **Storage core** — `memories.sqlite` (active memories + staging +
   tombstones, transactional; legacy `memories.json`/`candidates.json`
   fallback for runtimes without `bun:sqlite`/`node:sqlite`), notes
   (file-authoritative Markdown). One store file, no per-category files —
   cognitive systems below are derived views over the same rows.
2. **Trust/lifecycle** — ingestion gate, candidate staging, corroboration,
   expiry sweeps, supersede chains, tombstones. Anything extracted is staged
   first; nothing unvetted is searchable or injectable.
3. **Retrieval** — deterministic lexical scoring (`scoreBreakdown`) with
   salience and anchor factors applied at search/injection time. `score()`
   itself stays pure text scoring for explainability.
4. **Context assembly** — pinned → working state → handoff → eligible
   relevant → linked → recent → compact index, under a fair budget.
5. **Model-assisted operations** — extraction and reflection only ever
   *propose*; core code validates, stages, and (only after confirmation)
   applies. Mechanical actions (expiry, corroboration, safe merges) are the
   only automatic ones.

## Cognitive mapping (derived views, not separate stores)

| Cognitive system | Derived from | Status |
|---|---|---|
| Working | memory tagged `working-state` | built (v1.14.0) |
| Episodic | handoff chain + `state` records with session/evidence | built (v1.14.0) |
| Semantic | `fact`/`decision`/`preference` records | built (v1.14.0) |
| Procedural | `lesson` kind (steps in text, `procedure` tag convention) | next |
| Identity | pinned global `preference`/`fact` cluster | next |

`classifySystem` in `src/human.ts` is the single mapping function.

## Epistemic typing and salience

Every memory may carry `epistemic`: `asserted` (default), `intention`,
`hypothesis`, or `uncertain`.

- Extraction labels each fact; invalid/missing labels fold to `asserted`
  for user-stated content and are treated as model claims for extracted
  content (never trusted blindly).
- **Hypotheses never corroboration-promote** — repetition of a speculation
  in a second session does not make it fact; explicit confirmation or an
  explicit save is required. Hypotheses never take injection relevance
  slots (still findable via search, labelled tentative).
- **Intentions** surface in injection only for prospective queries
  (next/plan/today/قدم/بعدی/برنامه…).
- `salienceFactor` is computed at ranking time from epistemic type, origin,
  corroboration, and episodic recency decay — deterministic, never a
  model-claimed confidence number.

## Consolidation and forgetting

- Mechanical: candidate/state expiry sweeps, safe near-duplicate merging,
  anchor-staleness demotion, feedback demotion.
- Judgmental: `memory_reflect` proposes promote/reject/merge/supersede/drop/
  update_state; nothing applies without confirmation; the last batch undoes
  exactly.
- `memory_consolidate` is the deterministic report pass: sweep + counts by
  cognitive system + episodic records untouched for >90 days. Report-only
  for active memories.
- Durable explicit facts never expire by age alone.

## Phases on this branch

- [x] **Phase 4a — Epistemic + salience:** field + coercion, extraction
  prompt/parser, staging rules (hypothesis never self-promotes), injection
  rules (hypothesis excluded, intention prospective-only), salience in
  search/injection ranking, why-reporting.
- [x] **Consolidation report:** `consolidateMemories` sweep + per-system
  counts + stale-episodic listing, via `memory_consolidate` tool.
- [x] **Natural continuity:** interaction style field in working state
  (rendered early, refreshable via reflection `update_state`) + injection
  guidance to treat memory as shared history and resume naturally without
  announcing retrieval or citing ids.
- [x] **Continuity brief:** deterministic narrative synthesis of the
  working state (goal/now/next/blocked/settled/still-open, capped 700
  chars, no model call) leading the injected block on fresh, weak
  prospective, or working-state-relevant turns; unrelated strong queries
  never force it.
- [x] **Phase 5 — Identity/procedural conventions:** documented tag
  conventions (`procedure` tag on lessons, identity = pinned global
  preference/fact cluster) + doctor reporting (report-only).
- [ ] **Phase 6 (parked, dogfood-gated):** auto session-end working-state
  draft through candidate staging; abstention calibration against real use.

## Guardrails (leaving this architecture means violating one of these)

- No second store/database for cognitive categories.
- No embeddings or model calls in the deterministic core.
- No silent judgment actions (delete/supersede/merge by model alone).
- No schema break: new fields are optional with legacy defaults, and old
  versions read new records as ordinary memories.
- Every behavior change needs a test and, where ranking is affected, a
  benchmark measurement.
