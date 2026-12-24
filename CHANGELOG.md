# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Documentation

- Added `SYNC-DESIGN.md`: optional end-to-end-encrypted multi-device sync
  design (Google Drive `appDataFolder` with `drive.appdata` device-flow OAuth,
  no Gmail access, random recovery key, three-way merge with conflict
  retention, conditional push, no automatic upload). Design only; no sync code
  or network calls added. Updated `USER-COVERAGE.md` status.

### Added

- Natural memory speech: injected context, tool descriptions and tool replies
  no longer teach the model to narrate memory work ("let me check my memory",
  "saved"). Context is framed as background the assistant already knows,
  housekeeping is explicitly silent, periodic doctor nagging was removed, and
  save/search replies use quiet wording ("Recorded", "Nothing matched").
  Extraction and reflection prompts were reworded to match.

- Zero-setup cloud folder: `/memory cloud folder [path|off]` picks a sync
  folder from chat — with no argument it detects Google Drive / OneDrive /
  Dropbox folders on this machine and offers them; setting one syncs
  immediately. The chat-chosen folder persists in sync state (config
  `syncFolder` still takes precedence), and `cloud status` now suggests
  detected folders when sync is unconfigured. No sign-in or config editing
  needed for multi-device sync. Google sign-in keeps its one-time OAuth
  client setup (now documented step-by-step).

- Public onboarding pass: `/memory` on an empty store now shows a friendly
  first-run hint (how to save the first memory, where notes live, useful
  next commands, the auto-extraction note) instead of a bare "No memories
  found." README install snippets now use the working GitHub spec (the
  previous bare npm name does not exist), plus uninstall instructions, a
  Windows notes-folder note and an uninstall FAQ entry; applied to English,
  Sorani, Kurmanji, Armenian and Greek READMEs.

- Cloud sync complete (opt-in, off by default): `/memory cloud`
  `login|login wait|logout|status|sync|push|pull|auto on|off|purge` plus
  `private setup|join <key>|off` wired into the plugin (`src/index.ts` +
  new `src/sync-engine.ts`). Standard mode signs in with the user's Google
  account only (OAuth device flow, Drive `appDataFolder`, no key, no Gmail);
  private mode encrypts with the P2a recovery-key envelope. Sync folder
  transport via new `syncFolder` option; Google credentials via
  `googleClientId`/`googleClientSecret` options or env vars. Engine keeps
  token/base/state/conflicts + a rolling pre-sync backup under
  `<dataDir>/sync/`, materializes pulled notes, records conflict losers, and
  never treats a missing remote as a full deletion. Opt-in auto-sync
  (startup + debounced after local writes) stays off until enabled. Provider
  `remove()` + token revoke added. 15 new engine/provider tests (221 total),
  fully offline. Real Google sign-in still needs the owner's one-time OAuth
  client registration.

- Sync P2b providers (`src/sync-provider.ts`, no commands/hooks yet): plain
  no-key snapshot serialize/validate in `src/sync.ts`; `SyncProvider`
  interface (`read`/`write` with etag/`ifMatch`); `FolderSyncProvider`
  (content-hash etags, atomic writes, conditional-write conflicts) and
  `GoogleDriveSyncProvider` (Google OAuth device flow with `drive.appdata`
  scope only, proactive/reactive token refresh, appDataFolder
  create/upload/read, ETag pre-check and 412 mapping to `SyncConflictError`).
  19 new tests (206 total) run fully offline against a fake Google and temp
  folders.

- Sync P2a pure core (`src/sync.ts`, no network/OAuth/commands yet): random
  256-bit recovery keys with Base32 checksum, gzip + AES-256-GCM authenticated
  snapshot envelopes with key fingerprint, strict snapshot validation, and
  deterministic three-way merge that ignores per-device rehearsal fields,
  propagates one-sided deletions, preserves edits against concurrent deletion
  and returns conflict variants. 25 new tests (187 total).

- User coverage map (`USER-COVERAGE.md`) records who the plugin serves,
  known gaps (privacy/offline boundary, multilingual quality, portability,
  teams, large corpora), principles for optional features, and a
  needs-driven sequence instead of claiming universal fit.
- First-run extraction choice: READMEs now state that `autoExtract` is on
  by default, sends the last user message to the configured model, and stages
  results; they show the opt-out while preserving manual tools and local
  retrieval. Sorani, Kurmanji, Armenian and Greek quick starts also explain
  how to list/confirm/reject staged candidates.

### Changed

- Cloud sync design revised by owner decision: the standard mode uses only the
  user's Google account via the hidden Drive `appDataFolder` with no recovery
  key or extra registration. It is protected by Google-account access, TLS and
  Drive encryption, and is explicitly not E2EE (same trust level as Drive or
  ChatGPT cloud history). The P2a key-based E2EE envelope remains an optional
  private mode. No runtime, network or OAuth code added yet.

- Corrected English, Sorani, Kurmanji, Armenian and Greek README claims that
  the store was JSON, auto-extraction defaulted off, npm publishing was
  imminent, or all processing was fully local. They now document SQLite,
  GitHub-only installation, the model-call boundary, offline behavior,
  migration/backup format and current test count. This avoids misleading
  privacy and data-removal decisions.

- Freshness markers: memories now distinguish `lastEditedAt` and
  `lastConfirmedAt` from `lastAccessedAt`/rehearsal recency and `updatedAt`.
  Legacy records fall back conservatively to `updatedAt`. `memory_save`
  accepts `confirmFresh:true` only for explicit re-confirmation; supersede
  saves also mark confirmation; candidate corroboration/explicit review
  promote as confirmed. Reading via `memory_get`/touch never changes edit
  or confirmation freshness.

- Continuity benchmark: fixed 15-scenario synthetic multi-session suite
  (`test/continuity.test.ts`, `bun run benchmark:continuity`) measuring
  state recovery, interaction fidelity, commitment accuracy, epistemic
  fidelity, and irrelevance resistance across English, Persian, Sorani,
  Kurmanji and mixed-language prompts. Includes fresh/resume, weak and
  strong prospective queries, project isolation, open vs settled items,
  rejected approaches, blockers, done/next separation and section-aware
  truncation; no private data, network, embeddings or model calls.
  `benchmark:all` runs retrieval and continuity suites together.

### Changed

- Compatibility pass (owner request): CI now tests Bun latest + 1.3.0
  (the declared oldest supported line) across the 4-OS matrix, plus a
  plain-Node core smoke job (Node 22/24, `scripts/node-smoke.mjs`) that
  exercises `node:sqlite` and the legacy JSON fallback. Config paths
  expand `$VAR`/`${VAR}`/`%VAR%` spellings, optional host APIs
  (`session.hook`, `event.subscribe`) are feature-detected so missing
  hooks degrade to tools-only instead of failing load, message parsing
  accepts both hook and stored-message shapes, and the package gains
  `./server` export, `main`, and `engines` metadata.
- Storage backend is now SQLite (`memories.sqlite` via `bun:sqlite`,
  `node:sqlite` fallback): memories and staged candidates persist as JSON
  rows, diff-synced in a transaction per write instead of rewriting a
  whole JSON file on every save. Existing installs migrate lazily on the
  first write (the original JSON files are kept as `*.migrated` next to
  the store); runtimes without SQLite keep the legacy JSON backend.
  Daily backups, `memory_export` and import format are unchanged plain
  JSON. Owner decision 2026-12-18.

### Added

- Performance pass (measured on a synthetic 1000-memory store): per-query
  preparation (normalization, token/skeleton expansion, concept set) is now
  computed once per search instead of once per memory, and
  `normalize`/`tokens`/`conceptSet` are memoized with bounded caches.
  `compactStore` uses an inverted token index with a Jaccard≥0.7 necessary-
  condition gate (implied by similarity ≥0.85) instead of O(n²) pairwise
  similarity — same merges, ~300× faster at 1000 entries (minutes → ~0.25s).
  Auto-compaction on save is amortized (every 25th append past 200 entries;
  manual compact still forces a pass), and save-time similarity is gated by
  the same Jaccard≥0.5 necessary condition for the 0.75 conflict threshold.
  Search/injection measured ~2× faster; rankings unchanged (full benchmark
  suite green).
- Review fixes from an external code review of the human-memory slice:
  extraction now actually forwards each fact's epistemic label into staging
  (it was dropped at the tool boundary, so hypotheses could previously
  corroboration-promote); the continuity-brief parser now collects list
  sections (next/blocked/settled/open questions actually appear); staging
  matches (tombstone, already-active, corroboration) are polarity-guarded
  so a negation-flipped correction cannot silently match its opposite;
  corroboration also accepts cross-language concept-set overlap (≥0.8) and
  widens scope to global when corroborated across projects; lone stopword
  hits no longer qualify for injection relevance slots. Lexicon gained
  `local` and `stored` bridges found along the way.
- Continuity-brief v1.1 refinements: brief eligibility now requires weak
  queries to also be prospective (a strong unrelated query containing
  "plan"/"should" no longer forces the brief), the brief carries the
  `Interaction:` style line, and truncation drops whole low-priority
  sections instead of slicing mid-sentence at 700 chars. Also fixes
  documentation drift (ARCHITECTURE-HUMAN.md/HANDOFF test counts and
  branch status) flagged in external review.
- Continuity brief synthesis: when a working state exists, fresh and
  weak/prospective turns now lead the injected context with a compact
  deterministic narrative brief (goal, now, next, blocked, settled, still
  open — synthesized from the structured sections, no model call) instead
  of only the raw record line; unrelated strong queries do not force it.
  The full record remains in the block below it for audit/tooling.
- Natural continuity in injection: working state gained an `interaction`
  style field (language/tone/length/humor for the next chat), carried by
  `memory_handoff` and reflection `update_state`; the injection header now
  frames memory as shared history to continue from naturally — without
  announcing searches or citing record ids unless asked — and the footer
  teaches resuming from the working state conversationally on fresh chats.
- Doctor convention reporting (human-memory phase 5): `memory_doctor` now
  reports lessons missing the `procedure` tag and identity clusters larger
  than 8 pinned global records — report-only nudges toward the documented
  procedural/identity conventions, no automatic changes.
- Human-memory architecture foundation (phase 4a): epistemic typing
  (`asserted`/`intention`/`hypothesis`/`uncertain`)
  carried from extraction through staging into injection — hypotheses never
  corroboration-promote and never take injection relevance slots, intentions
  surface only for prospective queries — plus a computed salience factor in
  ranking, cognitive-system classification (working/episodic/semantic/
  procedural/identity as derived views over the same store), and a
  deterministic `memory_consolidate` pass (candidate sweep + per-system
  report + stale-episodic listing). See `ARCHITECTURE-HUMAN.md`.
- 161 tests in total.

## [1.14.0] - 2026-12-15

### Added

- Code-anchored staleness: `memory_save` accepts an optional `anchorPath`;
  the file's SHA-256 at save time is stored with the memory. When the file
  later changes (×0.5 ranking demotion) or disappears (×0.35), search and
  injection demote the memory instead of silently trusting stale facts,
  `memory_why` reports the anchor status, and `memory_doctor` flags
  stale/missing anchors by id. Anchors survive merges (primary text wins)
  and export/import; anchored memories are the only ones that pay a
  filesystem read (cached per search call).
- Injection abstention: memories whose only bridge to the query is
  fuzzy/stem/skeleton matching, or whose penalty-adjusted relevance falls
  below the floor (1.5 — one exact token or one curated lexicon synonym
  qualifies), no longer take relevance slots in the injected context;
  they remain searchable and can still surface via recent/pinned slots.
  Pinned, handoff and working-state memories are unaffected.
  `memory_why` reports abstained matches. Search ranking itself is
  unchanged (benchmark floors intact).
- Reflection can now refresh the working state: `memory_reflect` proposals
  gained an `update_state` action carrying the structured fields, applied
  through the same save-handoff chain (superseding the previous state).
  Working-state memories are protected from merge/drop/supersede actions —
  they change only via `update_state` — and are marked in the reflection
  context. Undo restores the prior state exactly, like every other action
  in the batch.
- Structured working state for continuity: `memory_handoff` now accepts
  working-state fields (goal, status, decisions with reasons, done,
  pending, blockers, rejected approaches with why, next steps, open
  questions) rendered to a compact current-state memory (tagged
  `working-state` + `handoff`, superseding the previous state) that
  fresh and weak-query chats surface right after pinned memories with a
  guaranteed budget share, project-isolated. Decided items are stated as
  established; open questions are explicitly unresolved in the block and
  the injection guidance. Stored as ordinary text+tags, so older versions
  read it as a normal handoff; legacy text-only handoffs are unchanged.
  Benchmark gained a working-state target with exact and cross-lingual
  cases (overall R@1=0.903 over 72 cases, R@10=1.000).
- Negative-retrieval benchmark cases: 8 should-return-nothing queries
  (off-topic English/Persian, generic single terms, typo-only loanword,
  near-miss) measuring the false-injection rate with a regression floor
  (first measured 2026-12-15: clean rate 4/8 — generic and fuzzy-only
  queries still return hits today, which is exactly what a future
  abstention pass must improve). The benchmark report also prints
  per-language recall (fa/en/ru/ckb/kmr) alongside per-category numbers.
- `memory_reflect` tool (and `/memory reflect [propose|apply [batchId]|undo]`):
  a model reviews staged candidates plus active memories and proposes
  cleanup actions (promote/reject candidates; merge, supersede or drop
  active memories) with reasons. Advisor-first as designed: nothing is
  applied until the user confirms the batch, applying snapshots both
  stores so the last batch can be undone exactly, and mechanical actions
  (candidate expiry, corroboration promotion, safe merging) remain the
  only automatic ones. Propose spends one model call; apply/undo do not.
- Trust layer for automatic extraction: extracted facts are now staged in
  `candidates.json` instead of being saved directly, so unvetted text can
  never be searched or injected. A fact crosses into the active store only
  via corroboration in a second distinct session, an explicit save of the
  same fact, or confirmation through the new `memory_review` tool (and
  `/memory review list|confirm <id>|reject <id>`). Candidates expire after
  14 days; rejected texts are tombstoned so the same fact cannot be
  re-staged with different wording; each memory carries provenance
  (`prov`: origin user/extracted/imported, session, batch, evidence quote,
  corroboration, promotion path) shown by `memory_why`, with counts in
  stats and integrity checks in doctor. No auto-active route in this first
  release. Existing stores need no migration (absent prov = legacy).
- Automatic extraction is now on by default (owner decision reversing the
  earlier off-by-default rule): when a session goes idle, durable facts are
  extracted from the last user message with your configured model — the
  ChatGPT-like path — narrowly gated by a persisted dedupe hash
  (`extract-state.json`, survives restarts), a 30s minimum interval, the
  secret guard, and subagent-session skipping. Set `"autoExtract": false`
  to opt out. Search, ranking and injection remain model-free.
- 145 tests in total.

## [1.13.0] - 2026-12-14

### Added

- `memory_feedback` tool (and `/memory feedback <id> [--useful]`): local
  negative feedback. Marking a memory "not useful" demotes it in future
  ranking by a floored multiplicative factor (×1/(1+0.25·dismissals), floor
  ×0.2 — exact searches still find it, and `memory_why` shows the factor);
  `useful:true` undoes one dismissal. Dismissals sum across merges and
  reset when a memory is superseded; notes refuse feedback because they are
  file-backed. No model call; ranking of never-dismissed memories is
  unchanged (benchmark re-verified identical).
- Cross-process store lock: mutating tools and `/memory` write verbs now run
  their read-modify-write section under an atomic-mkdir lock
  (`acquireStoreLock`/`withStoreLock`, Node builtins only), and `writeStore`
  locks internally as well. Two OpenCode processes (e.g. desktop app and
  terminal) can no longer silently lose each other's updates; a lock left by
  a crashed process is stolen after 30s, and waiting past 5s fails loudly
  instead of corrupting the store. Read-only tools and the model-backed
  extract path are unchanged (extract re-reads after the model returns).
- Kurdish coverage in the retrieval benchmark: Sorani and Kurmanji target
  memories plus queries from Sorani, Kurmanji, Persian and English (70 cases
  total; measured R@1=0.929, R@10=1.000, MRR=0.955 — all new Kurdish cases
  rank first). Closing the gaps the new cases exposed:
  - `expandLexicon` now strips Kurdish suffixes when the remainder is a
    known term (Sorani بیرەوەریی -> بیرەوەری, وەڵامەکان -> وەڵام; Kurmanji
    plugînê -> plugîn, mîhengên -> mîheng, bîranîna -> bîranîn), following
    the existing Arabic-article/Persian-plural rule.
  - Lexicon: بیرەوەری (Sorani "memory") joined the memory concept group,
    and a new device concept group (دستگاه/ئامێر/cîhaz/...) was added.
- 123 tests in total.

## [1.12.0] - 2026-12-14

### Added

- `memory_why` tool (and `/memory why`): explain why a memory ranks for a
  query — itemised score breakdown from the same code path as ranking
  (exact phrase/tokens, typo, lexicon synonym, stem and loanword-skeleton
  matches, tag hits, shared concepts, antonym/note penalties, recency,
  familiarity and pinned boosts), plus rank, link-activation provenance and
  hidden (superseded/expired) state. With an `id` it explains that one
  memory against the query; without one, the top search hits. Read-only:
  unlike `memory_get` it does not rehearse the memory. Ranking itself is
  unchanged (benchmark floors re-verified).
- Retrieval benchmark (`test/benchmark.test.ts`, `bun run benchmark`): a
  fixed synthetic multilingual dataset (25 target memories + 150 unrelated
  fillers, 61 queries across exact, cross-lingual, loanword-skeleton,
  typo/inflection, paraphrase and antonym-discrimination categories)
  scored with recall@1/@5/@10 and MRR, with regression floors per overall
  and per category. First measured run (2026-12-14): R@1=0.951,
  R@10=1.000, MRR=0.970; all discrimination cases rank first. A scale
  variant past 300 memories exercises the inverted-index candidate path.
- Multi-OS/arch CI: the test/typecheck workflow now runs on Ubuntu and
  Windows, each on x64 (`ubuntu-latest`/`windows-latest`) and ARM64
  (`ubuntu-24.04-arm`/`windows-11-arm`), covering the platform path handling
  the plugin promises in the README and verifying aarch64 install/runtime.
  The ARM64 runners are cloud VMs, not Raspberry Pi hardware, so they do
  not cover Pi performance, SD-card `fsync` behaviour or peripherals.
  macOS was in the matrix briefly on 2026-12-14 and
  removed the same day: GitHub-hosted macOS arm64 jobs were repeatedly
  cancelled after ~15 minutes in queue with zero steps ("job was not
  acquired by Runner of type hosted", capacity constraints) — a GitHub-side
  shortage, not a test failure. Restore `macos-latest` when hosted runners
  are acquired reliably again; plugin macOS runtime support is unchanged,
  only CI coverage is paused.
- 113 tests in total.

## [1.11.1] - 2026-12-13

### Added

- Live-use Persian lexicon bridges: a real-use friction sweep found that
  natural Persian questions missed English memories — "مشکل آیکن‌های گمشده"
  returned an unrelated Bluetooth memory and a laptop-buying question came
  back empty. New concept groups for icon (آیکون/آیکن), missing (گمشده),
  and university (دانشگاه); buy now also covers the بخرم/بخر/میخرم verb
  forms, and status/latest gains bare جدید/تازه/new. The colloquial پای
  ("Pi") is deliberately not bridged: in Persian it literally means "leg".
- 102 tests in total.

## [1.11.0] - 2026-12-13

### Added

- Doctor integrity checks: `memory_doctor` now flags duplicate memory ids
  (which make get/update hit the wrong entry) and unsupported store
  versions newer than this build understands, before silent data loss.
- Kind inference for omitted kinds: when a save omits `kind`, strong
  wording cues now classify it (temporary wording -> `state`, decision
  wording -> `decision`, lesson/preference cues likewise); explicit kinds
  always win, and the result notes the inference.
- Adaptive guidance for smaller/weak models: tight context budgets now
  get a compact footer so memory lines keep the room, and an empty search
  result ends with a concrete next step (other keywords/language, or save
  it now if durable).
- 101 tests in total.

## [1.10.0] - 2026-12-13

### Added

- Cached scale index: the plugin server caches the inverted search index
  per store-file version (mtime/size/count key) and reuses it across
  searches and context injections, rebuilding once after writes. Results
  are unchanged (guarded by the brute-force equivalence test); rare-term
  searches on a 1000-memory synthetic store drop to ~10ms each.
- Stronger model-side memory habits: the injected footer now tells the
  model to save at the moment it learns something durable, supersede the
  old entry when corrected instead of adding a competing duplicate, and
  periodically run doctor to clean up stale/conflicting entries; the save
  and handoff tool descriptions carry the same decisions at call time.
- Better autonomous cleanup: `memory_forget` (and `/memory forget`)
  accepts multiple ids in one call and prunes links to deleted entries;
  doctor's dormant review now also covers durable memories read long ago
  (untouched 180+ days, not just never-read), and conflict reports suggest
  which entry to keep (pinned, else newer).
- 98 tests in total.

## [1.9.0] - 2026-12-12

### Added

- On-demand maintenance: a new `memory_maintain` tool (and
  `/memory maintain [--dry-run]`) lets the model run the episodic
  forgetting policy immediately — with a dry-run preview of the exact ids
  that would be deleted — instead of waiting for the next startup.
- Dormant durable review: doctor now lists old, never-read, unpinned
  durable memories (untouched for 180+ days) as review candidates. It is
  report-only — the assistant decides supersede/forget during review.
- 96 tests in total.

## [1.8.0] - 2026-12-12

### Added

- Model-side memory guidance: the injected footer and tool descriptions now
  spell out scope/kind choices, search-before-answering-history-questions,
  and when to leave a handoff; handoff guidance also says to call it at the
  end of a work session or before switching chats/models. When a save (or
  extraction) supplies no tags, up to four are inferred from known concepts
  in the text (`inferTags`), keeping retrieval quality up without burdening
  the caller.
- Semantic concept scoring and a scale candidate index: retrieval now adds
  a capped bonus when query and memory concept sets overlap strongly
  (full paraphrases beat partial exact matches), backed by everyday
  synonym groups (car, fast, buy, begin/start, difficult, use). Above 300
  memories, search and context scoring first narrow to candidates via
  inverted indexes (exact, fuzzy head, stem prefix, skeleton, concept)
  that are a proven superset of brute-force hits; results are unchanged.
- 94 tests in total.

## [1.7.0] - 2026-12-12

### Added

- Autonomous episodic forgetting: expired state/handoff memories are now
  deleted by startup maintenance after a grace period (`episodeGraceDays`,
  30 by default; 0 keeps them forever), with links to deleted episodes
  pruned. The policy is owned by the plugin/assistant — durable facts,
  notes, and pinned entries are never touched by it.
- Doctor now also suggests which entry to keep for same-language
  duplicates (pinned, else newer), matching the existing cross-language
  duplicate guidance.
- 90 tests in total.

## [1.6.0] - 2026-12-11

### Added

- Fresh-chat handoff priority: with no query or only a weak match, the
  latest handoff now surfaces right after pinned memories (project-scoped
  first), so a new chat or model resumes from it even under a tight budget;
  its line length is reserved during context packing. Strong queries still
  rank their exact matches first.
- Query-aware note snippets: search results for notes now show the text
  around the first match (exact, concept alias, or small typo) instead of
  always showing the opening line, so results explain why the note matched.
- Import previews everywhere: `previewImport` in the core, used by the
  `memory_import` dry run and the new `/memory import <file> --dry-run`
  flag, reports added/merged/skipped/invalid counts without writing.
- 88 tests in total.

## [1.5.0] - 2026-12-11

### Added

- Antonym-aware ranking: memories that only carry the opposite side of the
  query (for example `long` for a `short` query) are down-ranked instead of
  winning on unrelated exact tokens. Pairs covered: short/long,
  always/never, today/yesterday, today/tomorrow, open/close. Memories that
  mention both sides (like “short, not long”) are not penalized.
- Faster `memory_doctor` on large stores: duplicate/conflict checks now run
  in a single pass over precomputed token sets, and the character-bigram
  similarity is only computed for pairs whose token jaccard can actually
  reach the thresholds. Results are unchanged; a synthetic 1000-memory
  store drops from ~76s to ~15s on the Pi (and proportionally less on
  realistic, varied stores).
- Real-use ranking fixes: long reference notes no longer outrank short
  curated memories on generic queries, and build/status vocabulary
  (`build`/`ساخت`, `status`/`وضعیت`, `latest`/`آخرین`, `current`/`فعلی`,
  DeepSeek brand forms) now bridges languages. Both were found by using
  the live tools the way a fresh session would.
- Cross-chat/cross-model continuity: fresh chats now see the current
  project's recent memories before unrelated global ones, and a new
  `memory_handoff` tool (plus `/memory handoff <text>`) lets the current
  chat/model leave a one-paragraph state summary that replaces the previous
  handoff for the same scope and is injected into the next chat.
- Next-step and decision vocabulary (`next`/`قدم بعدی`, `decision`/`تصمیم`)
  now bridges languages, so natural Persian questions reach handoff and
  decision memories written in English.
- Smarter saves: `memory_save` now warns at write time when the new fact
  likely conflicts with an active memory (negation or replaced value) or
  when time-sensitive wording was saved as a durable kind instead of
  `state`. The warning names the conflicting ids; nothing is auto-deleted.
- Cross-language duplicate warnings: saving the same fact again in another
  language (which character similarity cannot see) is detected via
  language-neutral concept sets and reported by id, without merging across
  languages. This also added the missing `plugin` concept group and the
  `گیتهاب` spelling variant.
- Human-inspired layering: memories can now carry association `links`
  (set via save/handoff/update, preserved across merge/export/import);
  linked memories surface in search (two-hop spreading activation) and in
  context after direct hits. Explicit `memory_get` reads reinforce a
  memory's recency (`lastAccessedAt`/`accessCount`, shown in stats and
  list output) without changing its edit time, and doctor reports links
  pointing at missing memories. Search and injection stay read-only.
- `memory_doctor` now also finds cross-language duplicates (the same fact
  stored in two languages) via concept-set overlap and suggests which one
  to keep (pinned, else newer); it only reports, never merges or deletes.
- 85 tests in total.

## [1.4.0] - 2026-12-11

### Added

- Everyday preference words now bridge languages (`prefer`/`ترجیح`,
  `short`/`کوتاه`, `long`/`بلند`, `answer`/`پاسخ`, `Persian`/`فارسی`,
  `simple`/`ساده`). Found by a real-world test against the owner's actual
  memory store: “prefers short answers in Persian” previously missed the
  Persian preference memory. Antonyms stay in separate groups, so “long
  answers” does not surface the short preference first.
- Permanent real-world scenario test (`test/real-world.test.ts`): a seeded,
  weeks-old synthetic store exercised through multilingual search, fair
  context injection, daily save/merge flows, doctor conflict checks, state
  expiry, notes sync and export/import — distilled from the ad-hoc
  real-world run that found the lexicon gap, with the source file verified
  untouched. Private memories are never used in CI.
- `memory_doctor` signal quality: duplicates and oversized checks now only
  consider active memories (hidden history is not noise), “very long” means
  over 1500 chars instead of 500, and doctor newly reports possibly stale
  temporal facts (today/now wording untouched for 30+ days) and possible
  secrets by id/title only — never the suspected text itself.
- Corrupt-store quarantine: before a write replaces an unreadable
  `memories.json`, the corrupt bytes are preserved as
  `memories.corrupt-<timestamp>.json` for manual recovery, and a corrupt file
  is never copied into the daily backup slot. Reads stay non-mutating and
  keep recovering from the newest valid backup.
- Temporal and frequency words now bridge languages (`now/currently`,
  `today`, `yesterday`, `tomorrow`, `always`, `never`), each in its own
  group so antonyms and different days never match each other.
- 72 tests in total.

## [1.3.0] - 2026-12-11

### Added

- Fair context budget: when the injected memory list is too large, each memory
  is shortened to a fair share instead of letting a few long entries push
  everything else into the compact index. Full text stays available through
  `memory_get`. New `maxMemoryChars` option (`0` disables the cap).
- `memory_doctor` now flags possible conflicts between active memories when a
  negation or a numeric value differs (for example `port 22` vs `port 2222`),
  and points at the ids to supersede.
- Temporary `state` memories now expire after `stateTtlDays` (14 days by
  default). Expired state is hidden from search and context injection, kept on
  disk for auditing, and can be inspected with `includeExpired` or
  `memory_get`. `0` keeps state forever; durable kinds never expire.
- JSON export/import through `memory_export`/`memory_import` and
  `/memory export|import`. Imports are additive and idempotent: existing ids are
  never overwritten and near-duplicates merge instead of duplicating. Notes stay
  as Markdown files and are copied separately.
- 63 tests in total (unit plus an end-to-end lifecycle test) covering
  context-budget, conflict, expiry and export/import behaviour.

## [1.2.0] - 2026-12-11

### Added

- Relevance-aware context injection: pinned memories first, then memories that
  match the current user message, then the newest ones. When some memories do not
  fit, a compact index with their ids is injected so older facts remain
  discoverable through `memory_get`/`memory_search`.
- Cross-language search and injection: questions in one language find memories in
  another via curated concept groups for English, Persian, Arabic, Turkish,
  Kurdish (Sorani/Kurmanji), Armenian, Greek, Russian, Spanish, French and
  German. No model calls and no embeddings.
- Morphology handling: articles (`الذاكرة` ↔ `ذاكرة`), Persian plurals
  (`حافظه‌ها` ↔ `حافظه`) and inflected forms (`bellek` ↔ `belleği`,
  `память` ↔ `памяти`).
- Script-aware consonant skeletons for loanwords across Latin, Persian/Arabic,
  Cyrillic, Greek, Armenian, Hebrew and Devanagari (`پلاگین` ↔ plugin ↔ плагин).
- User-extensible lexicon: `aliases` config option and an optional
  `lexicon.json` next to `memories.json`, for any language not covered yet.
- Synonyms and fuzzy matching only match whole words and 4+ character terms, so
  short words like `است` or fragments like `کد` inside `کدام` cannot produce
  false hits. Tags are matched by whole word too.
- 48 unit tests in total, covering relevance ordering, multilingual matching,
  safe merging, storage recovery and false-positive guards.

### Changed

- Safe merging: small edits update the wording, unique sentences from the older
  version are appended, and negation differences are kept instead of collapsed.
  If the combined text would be too large, both memories stay separate instead
  of being truncated. Explicit `supersedes` still hides replaced facts.

## [1.1.0] - 2026-12-11

### Added

- `supersedes` option on `memory_save` and `memory_update`: replaced memories are
  kept for auditing but hidden from search results and from the injected context,
  so stale facts cannot override current ones.
- Injected memories now include their id, letting the model supersede a fact it
  saw in context without an extra search.
- `memory_search` accepts `includeSuperseded` to inspect hidden entries.
- `memory_list` marks superseded entries, `memory_stats` counts them and
  `memory_doctor` reports dangling supersede links.
- Four new unit tests for supersede behaviour (25 total).

### Fixed

- The secret guard now only treats a bare 4+ digit number as suspicious when it
  sits in the same clause as the secret word. Text such as "secret is not set;
  see github.com/user-2008/repo" is no longer refused.
- One extra unit test covers the refined secret guard (26 total).
- README translations: Sorani Kurdish (`README.ckb.md`), Kurmanji Kurdish
  (`README.kmr.md`), Armenian (`README.hy.md`) and Greek (`README.el.md`).

### Changed

- Redesigned every README with a centered header, badges, language switcher and a
  plain-language structure.
- Rewrote the Sorani and Kurmanji READMEs in more natural, conversational Kurdish
  with a short summary at the top.

### Removed

- The Persian README (`README.fa.md`) and its language-switcher entry.

## [1.0.0] - 2026-12-10

### Added

- Local-first long-term memory stored as `memories.json` plus a Markdown notes folder.
- Automatic injection of memories and note titles into the system prompt.
- Memory kinds: `fact`, `preference`, `decision`, `lesson`, `state`.
- Global and project-scoped memories; project memories only appear in their directory.
- Tools: `memory_save`, `memory_search`, `memory_list`, `memory_get`, `memory_update`,
  `memory_forget`, `memory_sync`, `memory_doctor`, `memory_stats`, `memory_compact`,
  `memory_extract`.
- `/memory` command with `list`, `stats`, `doctor`, `search`, `get`, `pin`, `unpin`,
  `forget`, `compact`, `sync`, `extract`.
- Markdown notes knowledge base with stable ids, automatic sync and a title index.
- Fuzzy keyword search with Persian/Arabic normalization (`ی/ي`, `ک/ك`, ZWNJ, diacritics)
  and small-typo tolerance.
- Near-duplicate merging on save (`0.9`) and compaction (`0.85`).
- Atomic writes (`fsync` + `rename`), daily backups (7 by default) and automatic
  recovery from the newest valid backup when the store is unreadable.
- Secret heuristic that refuses passwords, tokens, API keys, JWTs and
  `user:pass@host` URLs.
- Configurable `dataDir`, `notesDir`, `maxChars`, `noteIndexChars`, `backups`,
  `inject`, `autoExtract` and `extractModel`.
- Cross-platform default data directories (Linux, macOS, Windows).
- Optional background extraction, off by default to avoid extra model calls.
- 21 unit tests and TypeScript type checking.
