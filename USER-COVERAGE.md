# User coverage and product boundaries

Last reviewed: 2026-12-19. This is a practical coverage map, not a promise that every user's workflow is supported. The project is specifically an **OpenCode V2 server plugin**.

## User groups

| User need / profile | Current support | Known limit | Priority / next step |
|---|---|---|---|
| Personal, single-device memory | **Strong** — SQLite store, local notes, backups, import/export | Memory quality still depends on what gets saved/extracted and what retrieval matches | Keep this as the simple default |
| Privacy-conscious / offline use | **Partial** — storage, search, ranking and injection are local by default; opt-in cloud sync (/memory cloud) is off until configured; no telemetry | `autoExtract` is on by default and sends the last user message to the configured model for extraction; disable with `autoExtract: false` for no extra extraction calls | Make the network boundary prominent in every locale; preserve a no-extra-model-calls setup |
| OpenCode newcomers | **Strong for getting started** — one-command GitHub install, quick start, friendly first-run hint on an empty store, uninstall docs | Advanced paths still assume developer knowledge (Google OAuth client creation, lexicon files, cloud transports) | Keep the first-run path under five steps; fix friction reported in public issues |
| Power users | **Strong** — scoped memories, kinds, pins, anchors, TTL, links, feedback, review/reflection, import/export, configurable budgets | No first-class UI for browsing/editing every field | Keep CLI/tools complete; improve discoverability |
| Multiple projects | **Strong** — project/global scopes and project-aware context assembly | Global facts can still be over-broad if saved with the wrong scope | Explain scope choice and test isolation |
| Multilingual users | **Partial/strong for curated languages** — lexical bridges for English, Persian, Sorani, Kurmanji, Armenian, Greek and others; custom aliases | Coverage is uneven; this is lexical matching, not translation; translated READMEs now reflect the current storage/privacy defaults, but full feature parity still needs work | Gather opt-in misses before expanding lexicon; keep translations aligned with releases |
| Multi-device users | **Implemented** — optional Google-account sync via Drive's hidden `appDataFolder` (no recovery key in standard mode; Google-account access, not E2EE) or a sync folder, plus optional key-based E2EE private mode and a zero-setup folder path (`/memory cloud folder` with auto-detected Drive/OneDrive/Dropbox folders); `/memory cloud` commands + opt-in auto-sync; see [`SYNC-DESIGN.md`](SYNC-DESIGN.md) | Real-account Google sign-in not yet verified until an OAuth client is registered; copying a live SQLite DB through a cloud drive remains unsafe (never do it) | Verify with a real Google account once the OAuth client exists; keep cloud optional and never required |
| Teams / shared memory | **Not supported as a team product** | No accounts, permissions, shared workspace service, or multi-user conflict policy | Keep out of scope until there is a concrete team use case |
| Very large corpora / semantic recall | **Good for personal stores** — SQLite + deterministic lexical index and bounded caching | No vector/semantic backend; quality/latency at very large corpus sizes is not yet a product guarantee | Benchmark realistic sizes before adding an optional retrieval backend |
| Strictly local model processing | **Available by opt-out** — disable `autoExtract`; manual save and local retrieval remain | Default auto-extraction calls the user's configured model | Explain this clearly; do not describe the default as fully offline |

## Principles for broad coverage

1. **One safe local core, optional edges.** Cloud sync, model-assisted extraction and future integrations must be explicit, independently disableable layers. Search and context assembly must keep working offline.
2. **No surprise data movement.** State exactly what leaves the device, when, and to which configured model/service. Never claim “100% local” while auto-extraction is enabled.
3. **Progressive complexity.** A newcomer should be able to install and use `/memory`; power features remain opt-in/discoverable rather than burdening everyone.
4. **No false universality.** Language bridges, benchmarks and platform support must be described at the level actually tested.
5. **Compatibility is measured.** Keep Bun/OS and Node-core CI; test real OpenCode plugin API behavior separately from pure core tests.

## Near-term sequence

- **P0 — Trustworthy documentation (done 2026-12-19):** aligned English, Sorani, Kurmanji, Armenian and Greek READMEs on SQLite storage, default auto-extraction, GitHub-only installation and the model-call/privacy boundary; added an English first-run choice.
- **P1 — First-run clarity (done 2026-12-19):** translated quick starts now explain that auto-extraction stages candidates, how to review/confirm/reject them, and how to opt out. Next: improve candidate-review and project/global scope help in the full command/tool reference.
- **P2 — Multi-device sync (implemented 2026-12-19):** [`SYNC-DESIGN.md`](SYNC-DESIGN.md) specifies opt-in sync via Google Drive's hidden `appDataFolder` (OAuth device flow, no Gmail/Drive-wide access). Owner decision 2026-12-19: standard mode signs in with the user's Google account only, with no recovery key; data is protected by Google-account access and TLS/Drive encryption, not E2EE. Key-based E2EE is the optional private mode. Shipped: P2a crypto/merge core (`src/sync.ts`), P2b providers (`src/sync-provider.ts`), P2c/P2d engine + `/memory cloud` commands + auto hooks + private mode (`src/sync-engine.ts`, `src/index.ts`), docs in five locales. Remaining: real-account verification after the owner registers a Google OAuth client; installed-plugin update follows the merge.
- **P3 — Dogfood evidence:** collect only user-authorized, synthetic/minimal failure examples; measure retrieval/continuity before changing ranking or adding cognitive metadata.

## Explicit non-goals for “all users”

This plugin will not become a generic memory service for every coding agent, a team cloud database by default, or a semantic-search system that silently uploads prompts. “Broadly useful within OpenCode” is the realistic goal; conflicting needs are handled through clear opt-in modes, not one universal behavior.
