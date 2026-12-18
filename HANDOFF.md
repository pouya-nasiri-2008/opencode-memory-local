# Handoff

Last updated: 2026-12-18 · Latest release: **v1.14.0** · Branch: `main`

This is the first document a new maintainer (human or AI agent) should read.
It records the project state, the decisions that must not be reopened, and how
to ship changes without breaking behaviour that was already agreed with the
owner.

## TL;DR

`opencode-memory-local` is a local-first long-term memory plugin for OpenCode.
It stores durable facts, preferences, decisions, lessons, temporary state and a
Markdown notes knowledge base. Everything stays on disk; there are no network
calls, telemetry or embeddings in the core behaviour.

- Repo: https://github.com/pouya-nasiri-2008/opencode-memory-local (public, MIT)
- Install: `opencode plugin add github:pouya-nasiri-2008/opencode-memory-local`
- Tests: `bun test` · Typecheck: `bun run typecheck`
- Current scale: 162 tests in 5 files, all green; CI green; latest release
  published as a GitHub release.

## Settled decisions — do not reopen

These were explicitly agreed with the owner. Treat them as constraints, not
suggestions.

1. **npm publishing is out of scope.** Do not plan it, prepare it or suggest
   it. Distribution is GitHub-only. Only the owner can reverse this, by asking
   explicitly.
2. **Local-first core.** Memory search, merging and injection must not use a
   model, embeddings or network calls. `memory_extract` / `autoExtract` are the
   only model features. Auto-extraction is **on by default since 2026-12-14**
   (owner decision, reversing the earlier off-by-default rule so the plugin
   feels like ChatGPT memory), narrowly gated: session-idle only, persisted
   dedupe + 30s minimum interval, secret guard, subagent sessions skipped,
   `"autoExtract": false` opts out. Extracted facts are staged in
   `candidates.json` (never searched/injected) and cross into the active
   store only via corroboration in a second session, an explicit save of
   the same fact, or `memory_review` confirmation; there is deliberately
   no auto-active route yet. Core ranking/storage stays model-free.
3. **No telemetry, no logging of memory text or secrets.** The secret guard
   (`looksSecret`) must keep refusing passwords/tokens/keys.
4. **Safe merging.** A near-duplicate save must never silently lose detail:
   - a small wording edit (synonym/spelling fix) replaces the old wording;
   - unique older sentences are appended, not discarded;
   - negation differences are never collapsed;
   - if the union would be too large, both memories stay separate;
   - `supersedes` is the explicit way to hide a wrong/stale fact.
5. **Notes are file-authoritative.** Markdown files are the source of truth.
   The newest note revision wins; never stitch two note revisions together.
6. **Temporary `state` memories expire.** Default `stateTtlDays = 14`; expired
   state is hidden from search, injection, merging and compaction, but kept on
   disk for auditing and readable through `memory_get` / `includeExpired`.
   `0` keeps state forever. Durable kinds never expire.
7. **OpenCode V2** is the target. The package ships TypeScript source on
   purpose; do not add a build step.
8. **Runtime dependency budget:** only `@opencode/plugin`, plus Node built-ins.
9. **SQLite primary store (owner decision 2026-12-18, reversing the JSON
   store):** `memories.sqlite` (`bun:sqlite`, `node:sqlite` fallback) holds
   memories + candidates as JSON rows, diff-synced transactionally per
   write. Runtimes with neither keep the legacy JSON backend unchanged.
   Pre-SQLite installs migrate lazily on first write (JSON originals kept
   as `*.migrated`); daily backups and exports stay human-readable JSON.
   The in-memory `Store` model and every caller above the storage layer
   are unchanged — do not leak SQL into `index.ts`. FTS5 is available in
   the same file if search ever needs it; ranking stays in `core.ts`.
10. **Compatibility matrix (owner request 2026-12-18):** OpenCode V2 server
   plugin API only (no V1 API resurrection). Supported: Bun ≥1.3 as the
   plugin host (CI tests latest + 1.3.0 on 4 OSes) and Node ≥22.18 for the
   deterministic core (`node:sqlite` where available, legacy JSON
   otherwise — CI smoke via `scripts/node-smoke.mjs`). Optional host APIs
   (`session.hook`, `event.subscribe`) are feature-detected: missing hooks
   degrade to tools-only instead of failing plugin load. Message-shape
   parsing accepts both model-request hook messages and stored
   `session.context` messages. Package exposes `.` and `./server` exports
   plus `main` for older loaders.

## Working with the owner

- Pouya communicates in **Persian** and prefers concise, plain Persian
  explanations. Code, comments, commit messages and docs are in English.
- Work on **one problem at a time**, solve it thoroughly, then move on.
  Generalise the fix instead of patching one example.
- The owner gave full authority over the project, but keep changes explainable
  and reversible.
- When a fact changes, save it with `supersedes` so stale memories cannot
  mislead a later session.
- Before calling something done: run tests + typecheck, check the real store,
  update README/CHANGELOG, commit, push, watch CI.

## Architecture

```text
src/core.ts     storage, search/ranking, lexicon scoring, merging, expiry,
                notes sync, doctor, stats, context injection, export/import.
                No OpenCode imports; fully unit-tested.
src/lexicon.ts  multilingual concept groups, script-aware skeletons, aliases.
src/index.ts    Plugin.define wiring: tools, /memory command, context hook,
                option parsing, note auto-sync.
test/           unit tests + end-to-end lifecycle + seeded real-world scenario
                + retrieval benchmark (recall@k/MRR floors; `bun run benchmark`).
```

Data model (`Memory`): `id`, `text`, `tags`, `pinned`, `scope`
(`global`/`project`), `project`, `kind` (`fact`, `preference`, `decision`,
`lesson`, `state`), `source` (notes), `links`, `lastAccessedAt`,
`accessCount`, `supersededBy`, `expiresAt`,
`createdAt`, `updatedAt`.

Storage layout (defaults, all overridable):

- `$XDG_DATA_HOME/opencode/memory/memories.sqlite` (primary store; legacy
  `memories.json`/`candidates.json` migrate on first write, kept as
  `*.migrated`; daily JSON backups in `backups/`)
- `$XDG_DATA_HOME/opencode/memory/notes/*.md` (indexed into memory)
- `$XDG_DATA_HOME/opencode/memory/exports/` (JSON snapshots)
- `lexicon.json` next to `memories.json` extends the vocabulary.

Important mechanics:

- Hidden means superseded **or** expired (`isHidden` / `isExpired`). Search,
  context injection, merge targets and compaction must all respect it.
- Context injection order: pinned → latest handoff (fresh/weak-query chats
  only) → query-relevant → linked-to-relevant → recent (current project's
  first). When the budget is tight, each memory gets a fair share; the rest
  gets a compact id index.
- Association and rehearsal: `links` spread activation in search (two hops,
  0.6 decay) and surface linked memories in context; only explicit
  `memory_get` reads call `touchMemory` (search/injection never write), and
  recency uses `lastTouchedAt` while `updatedAt` stays the edit time.
- Explanation is not a second scorer: `score()` delegates to
  `scoreBreakdown()` (components always sum to the total) and
  `searchMemories()` is `searchScored()` sliced, so `memory_why`
  (`explainMemory`/`explainSearch`) reports the exact ranking provenance —
  including link activation and hidden state — and stays read-only
  (no rehearsal, unlike `memory_get`).
- `expandLexicon` strips known suffixes only when the remainder is itself a
  lexicon term (Arabic ال, Persian ها, Kurdish یی/ەکان/ەکە and — in folded
  form, since tokens are accent-stripped — Kurmanji e/en/ene/eke/a). The
  known-remainder guard is what makes this safe; do not strip blindly.
- Retrieval layers: `score()` adds a capped concept-overlap bonus
  (jaccard >= 0.5) so full paraphrases beat partial exact matches; above
  300 memories, `searchCandidateIds` narrows scoring to a proven superset
  of possible hits (exact/fuzzy-head/stem/skeleton/concept indexes) with
  identical results — guarded by a brute-force equivalence test. The
  plugin server caches that index keyed by store-file mtime/size/count
  (`getSearchIndex`); any write through the plugin changes the stat key
  and rebuilds it once.
- `memory_doctor` checks duplicates, negation/value conflicts, missing note
  files, oversized entries, stale project paths, empty entries, expired state,
  dormant durable review (180d+, never read, unpinned; report-only), and
  dangling supersedes/links, plus integrity: duplicate memory ids and
  unsupported newer store versions. Doctor also reports lessons missing
  the `procedure` tag and identity clusters over 8 pinned global records
  (convention nudges, report-only — see ARCHITECTURE-HUMAN.md).
- `/memory` does not spend model tokens.

## Local development

```sh
bun install --frozen-lockfile
bun test
bun run typecheck
```

If `bun` is not on `PATH` on this machine, the binary used previously was at
`/tmp/opencode/bun/bun-linux-aarch64/bun` (temporary; find or install Bun if it
is gone).

CI runs both commands on every push and tag
(`.github/workflows/ci.yml`). The publish workflow
(`.github/workflows/publish.yml`) skips its npm step cleanly when no token is
configured; that is expected and must not be “fixed”.

## Release and installation

For every user-facing change:

1. Add tests first; make them fail, then pass.
2. Update `CHANGELOG.md` (new `## [X.Y.Z] - YYYY-MM-DD` section).
3. Bump `package.json` version and the README test badge count.
4. Run `bun test && bun run typecheck`, then commit and push `main`.
5. Wait for CI green.
6. Tag locally and push the tag **before** creating the release:

   ```sh
   git tag vX.Y.Z
   git push origin vX.Y.Z
   gh release create vX.Y.Z --title "..." --notes-file /tmp/notes.md
   ```

7. Update the installed plugin and verify it live:

   ```sh
   opencode plugin update 'github:pouya-nasiri-2008/opencode-memory-local#main'
   opencode plugin list     # run from $HOME; a random repo dir reports none
   opencode plugin check    # should say "<commit> (current)"
   ```

8. Verify against the real store through the plugin tools (`doctor`, `stats`,
   `export` + `import --dryRun`) or a **copy** of `memories.json`. Never run
   destructive experiments on the real store.
9. Save a `state` memory describing the release and supersede the previous
   release-state memory.

## Known pitfalls

- **`coerceMemory` must preserve every `Memory` field.** A field missing there
  is silently dropped on the next read/write (this already happened once with
  `expiresAt`).
- Corrupt stores are quarantined on write (`memories.corrupt-*.json`) and
  never copied into the daily backup; `readStore` stays non-mutating and
  recovers from the newest valid backup until a write lands.
- Cross-process writes are serialized by an atomic-mkdir store lock
  (`acquireStoreLock`/`withStoreLock`; `writeStore` locks internally too,
  same-process nesting is depth-counted). Mutating tool bodies MUST stay
  synchronous — the tool wrapper releases the lock when the body returns,
  so an `await` added there would silently drop the protection. `extract`
  is deliberately unwrapped (it awaits a model, then re-reads the store;
  its writes still pass through `writeStore`'s lock). Stale locks (30s) from
  crashed processes are stolen; wait timeout is 5s and fails loudly.
- Negative feedback (`memory_feedback`) is a floored multiplicative
  demotion in `scoreBreakdown` (×0.2 floor), never a deletion: exact
  searches must still find heavily dismissed memories. Feedback is
  query-independent by design (there is no per-query dismissal state);
  merges sum the counts, superseding resets them, and notes refuse
  feedback because they are file-authoritative.
- Candidate staging is a separate file (`candidates.json`) by design, not a
  status field: search/injection/merge paths read only the main store, so
  no reader can leak unvetted text, and older versions simply ignore the
  file. Do not add candidate reads to search/injection. Promotion moves a
  record between files under the same store lock; `prov` must stay in
  `coerceMemory` (unknown fields are dropped on read by design) with a
  round-trip test. Candidates expire after 14 days (swept at startup and
  at staging); rejected texts are tombstoned in the same file. Staging
  matches (tombstone/already-active/corroboration) are polarity-guarded
  (negation/value flips never match) and accept cross-language concept-set
  overlap ≥0.8; corroboration across projects widens scope to global on
  promotion. The extraction tool boundary must forward `epistemic` —
  dropping it there silently disabled the hypothesis rules once.
- Reflection (`memory_reflect`) is advisor-first on top of staging:
  propose (one model call) → user-confirmed apply → undo restores both
  stores from an in-memory snapshot (last batch only; proposals also live
  only in server memory). Judgment actions stay confirmed-only; never let
  reflection apply unconfirmed. Working-state memories are protected from
  merge/drop/supersede reflection actions — they change only via the
  `update_state` action (same handoff chain), and are marked in the
  reflection context so the model treats them as the current record.
- Injection abstention (`eligibleForInjection`): fuzzy/stem/skeleton-only
  bridges never take relevance slots, and penalty-adjusted relevance must
  clear 1.5 (one exact token or one curated lexicon synonym qualifies).
  Boosts never qualify a memory. Pinned/handoff/working-state bypass via
  their own slots; ineligible memories remain searchable and can surface
  through recent/index. The negative benchmark measures search hits, so
  its clean rate does not move with abstention — injection behavior is
  covered by context-injection tests instead. Recalibrate the floor only
  against measured runs, never to make a test pass.
- Code anchors (`anchorPath` on save) store path+SHA-256; status is checked
  live via `anchorStatusOf` only for anchored memories (cached per search
  call). `score()` stays pure-text: the ×0.5/×0.35 demotion applies in
  `searchScored` and context injection ranking on top of it. Anchors ride
  through merges (primary text's anchor wins) and must stay in
  `coerceMemory`'s whitelist with validation (64-hex hash).
- Working state is a handoff-chain member (tags `handoff` +
  `working-state`, kind state): a newer plain handoff supersedes it and
  vice versa, keeping one latest continuity record per scope. It renders
  as structured text with hard caps (scalars 300 chars, lists 6×120,
  total 3000) in priority order (goal/status/next first) — no schema
  change, old versions read it as a normal memory. Injection guarantees
  its line alongside the handoff on fresh/weak-query chats only; strong
  queries make it compete on relevance like everything else. The optional
  `interaction` field carries the next chat's style (language/tone/length)
  and renders right after status; header/footer guidance frames memory as
  shared history to continue from naturally — ids stay visible in injected
  lines for tooling, but the model is told not to cite them unless asked.
  On fresh, weak-prospective, or working-state-relevant turns the block
  leads with a deterministic continuity brief synthesized from the
  structured sections (no model call); unrelated strong queries never
  force it.
- Do not merge notes into plain memories, and never stitch note revisions.
- A new hidden/expired state must be excluded in **all** of: search, context,
  merge candidates, compaction and conflict checks.
- Injected context lines must stay single-line; keep ids visible so
  `memory_get` works. Do not let one long memory consume the whole budget.
- Doctor's pairwise checks are gated on token jaccard >= 0.5 (below that the
  0.75 similarity threshold is mathematically unreachable). Do not
  reintroduce per-pair `similarity()` calls — on a 1000-memory store that
  was ~76s on the Pi; the gated single pass is ~15s on synthetic
  template-heavy data and far less on realistic stores. The cross-language
  duplicate pass reuses the same precomputed token/concept/negation/number
  sets; keep it that way.
- Cross-language duplicates are only ever warned about (concept-set
  jaccard >= 0.8 at save time), never auto-merged: merging would stitch
  two languages into one memory. Keep the newer wording via `supersedes`.
- Persian پای (colloquially "the Pi") is deliberately NOT a `pi` synonym:
  literally it means "leg", so query bridges must not treat it as hardware.
  Likewise short loanwords whose skeleton is under 4 consonants (آیکن →
  `kn`) cannot cross languages via skeletons and need a concept group.
- The injected footer and tool descriptions are the model-side guidance
  surface: keep them concise (the footer is paid on every request) and
  deterministic. `inferTags`/`inferKind` only fill fields when the caller
  supplies none; supplied values are never rewritten. Budgets <= 800 chars
  swap in the short footer so weaker models spend room on memories, not
  instructions. The footer teaches four habits:
  save at learning time, supersede on correction, search before answering
  history questions, periodic doctor review, and handoff at session end.
- Autonomous maintenance (`maintainMemories`, run at startup) deletes only
  expired, unpinned state/handoff episodes past `episodeGraceDays` and
  prunes their links. Durable kinds, notes, and pinned entries are exempt;
  `episodeGraceDays: 0` disables deletion.
- Bulk forget (`forgetMemories`) deletes plain memories by id in one write
  and prunes links to them; notes are reported skipped (file-backed) and
  unknown ids as missing. Doctor's dormant review uses last-touch time
  (180d+), so read-once-long-ago entries are review candidates too.
- Update the README badge and CHANGELOG test totals; they drifted before.
- `gh release create` fails if the tag does not exist yet — create and push the
  tag first.
- Run `opencode plugin list` / `plugin check` from `$HOME`; outside the config
  context they can report “No plugins found”.
- `opencode plugin update memory` does not work; always pass the full GitHub
  source string.
- Keep the core free of model calls. If a feature seems to need semantics
  beyond keywords, stop and discuss trade-offs instead of quietly adding an
  embedding dependency.
- Windows/macOS path handling must use `node:path`; no string concatenation.
- `superseded` and `expired` memories must stay readable for auditing; hiding
  is not deletion.

## Roadmap and next steps

Done: multilingual search (11 languages, scripts, custom lexicon), relevance
injection, `memory_why` score explanations, `memory_feedback` negative
feedback, cross-process store lock, candidate staging trust layer for extracted facts, structured working-state continuity, safe merging, `supersedes`, fair context budget, doctor conflict
checks, state expiry, JSON export/import, end-to-end lifecycle test, seeded
real-world scenario test, chat/model handoffs (`memory_handoff`),
project-first ordering for fresh chats, associative links and
access-reinforced recency, a multilingual retrieval benchmark with
recall@k/MRR regression floors (first measured 2026-12-14:
R@1=0.951, R@10=1.000, MRR=0.970 over 61 cases; extended the same day
with Sorani/Kurmanji targets and queries — 70 cases, R@1=0.929,
R@10=1.000, MRR=0.955, every Kurdish case rank 1; negative cases added
2026-12-15 measure false injection honestly — clean rate 4/8 today
(generic/fuzzy-only queries still hit), per-language recall printed:
fa 1.000, en 0.933, ru 0.400 (R@10 1.000), ckb/kmr 1.000), and multi-OS CI
(Linux/Windows on x64 and ARM64 — `ubuntu-latest`, `windows-latest`,
`ubuntu-24.04-arm`, `windows-11-arm`; the ARM64 runners are cloud VMs, not
Raspberry Pi hardware. macOS was dropped 2026-12-14 after hosted arm64 jobs
were cancelled unacquired after ~15 min in queue — restore `macos-latest`
when GitHub capacity recovers; macOS runtime support itself is unchanged).

Deliberately not done: semantic matching of completely unrelated sentences.
Without a model or embeddings it is not honest to promise it, and the
local-first decision rules those out.

Best next move: **use the plugin daily and fix real friction**, in this order:

1. Collect concrete failures from actual sessions (missed recall, wrong merge,
   noisy injection, confusing output).
2. Turn each into a failing test, then a minimal general fix.
3. Re-check the real store and the installed plugin after every change.
4. Avoid speculative features; this project improves through real use.

Doctor signal quality is deliberate: duplicates and oversized checks only
consider active memories, “very long” means over 1500 chars (shorter entries
are truncated fairly in context instead of flagged), and doctor also reports
possibly stale temporal facts and possible secrets by id/title only.

## First 15 minutes checklist

1. Read this file and `CHANGELOG.md`.
2. `git status` and `git log --oneline -5`; the tree should be clean.
3. `bun test && bun run typecheck`.
4. If the memory plugin is installed, search memory for
   `opencode-memory-local` and read the latest release-state memory.
5. Run `opencode plugin list` from `$HOME` to confirm the installed commit.
6. Pick one real problem, reproduce it on a copy of the store, write a test,
   then fix it.
7. Reply to Pouya in Persian when reporting back.
