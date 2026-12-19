<div align="center">

# 🧠 opencode-memory-local

**Local-first long-term memory for OpenCode — your assistant finally remembers you.**

SQLite and Markdown on your computer. Optional cloud sync is off by default and never required; no telemetry. Search and ranking stay local and make no extra model calls; optional auto-extraction sends the last user message to your configured model (see Privacy & safety).

[![CI](https://github.com/pouya-nasiri-2008/opencode-memory-local/actions/workflows/ci.yml/badge.svg)](https://github.com/pouya-nasiri-2008/opencode-memory-local/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/pouya-nasiri-2008/opencode-memory-local?color=success)](https://github.com/pouya-nasiri-2008/opencode-memory-local/releases)
[![Tests](https://img.shields.io/badge/tests-226%20passing-brightgreen)](https://github.com/pouya-nasiri-2008/opencode-memory-local/tree/main/test)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[English](README.md) · [کوردیی سۆرانی](README.ckb.md) · [Kurdî](README.kmr.md) · [Հայերեն](README.hy.md) · [Ελληνικά](README.el.md)

</div>

---

## ✨ What is this?

OpenCode forgets everything when a chat ends. This plugin gives it a **long-term memory**:

- It remembers **facts, preferences, decisions and lessons** about you.
- It remembers **project details** only in that project's folder.
- It keeps a **Markdown notes** folder you can read and edit yourself.
- It puts the relevant memories into each new chat **automatically**.

```text
You:  Remember that I use Docker for deploys and prefer short answers.
AI:   Saved. ✔

— next day, new chat —

AI:   (already knows: Docker deploys, short answers)
```

Everything is stored **on your machine** in two simple things: one SQLite file (`memories.sqlite`, transactional writes — your JSON exports and daily backups stay plain JSON) and a folder of `.md` files.

> 💡 The plugin is the tool. Your stored memories stay on this device. If auto-extraction is enabled, the last user message is sent to your configured model provider; nothing is uploaded to GitHub.

## 🚀 Install

**Compatibility:** OpenCode V2 (server plugin API). Runs on the OpenCode
host (Bun ≥ 1.3) on Windows/macOS/Linux including ARM64; the deterministic
core also runs under Node ≥ 22.18 (SQLite via `node:sqlite` where
available, legacy JSON store otherwise — see `scripts/node-smoke.mjs`).
See [User coverage](USER-COVERAGE.md) for supported user profiles and known limits.

### The easy way (GitHub)

```sh
opencode plugin add github:pouya-nasiri-2008/opencode-memory-local
```

### Manual (any method)

Add the plugin to your OpenCode config:

```jsonc title="~/.config/opencode/opencode.jsonc"
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["github:pouya-nasiri-2008/opencode-memory-local#main"]
}
```

With options:

```jsonc
{
  "plugins": [
    {
      "package": "github:pouya-nasiri-2008/opencode-memory-local#main",
      "options": {
        "maxChars": 3000,
        "stateTtlDays": 14,
        "autoExtract": false,
        "aliases": [["colleague", "همکار", "колега"]]
      }
    }
  ]
}
```

OpenCode reloads plugins on its own. `/reload` forces a full reload.

**Requirements:** OpenCode **V2** on Linux, macOS or Windows. That's it.

### Uninstall

```sh
opencode plugin remove github:pouya-nasiri-2008/opencode-memory-local#main
```

Then restart OpenCode. Your memories stay in the data folder (see [Where is my data?](#-where-is-my-data)) until you delete it yourself.

## ⚡ Quick start

1. Install the plugin and start a chat.
2. Tell it something worth remembering: *"Remember that I deploy with Docker and hate long answers."*
3. The assistant saves it. Next session it is already there.
4. Run `/memory` to see everything you have stored.

You can also add notes by hand:

```sh
mkdir -p ~/.local/share/opencode/memory/notes
printf '# My network\n- NAS at 192.168.1.20\n- VPN uses WireGuard\n' \
  > ~/.local/share/opencode/memory/notes/network.md
```

Then run `/memory sync` (the plugin also syncs on startup). On Windows, create that folder in Explorer instead: `%LOCALAPPDATA%\opencode\memory\notes`.

### Choose how extraction works

`autoExtract` is **on by default**. When a session goes idle, the last user
message is sent to your configured model for extraction; any result is staged
for review/corroboration, not activated immediately. If you want no extra model
calls, set `"autoExtract": false` — manual memory tools and local search still
work. See [Privacy & safety](#-privacy--safety) for details.

## 🗂 What can be remembered?

| Kind | Example | When to use it |
| --- | --- | --- |
| `fact` | "Pouya's timezone is Asia/Tehran" | Stable information |
| `preference` | "Prefers short answers in Persian" | How you like things |
| `decision` | "Use pnpm, not npm, in this repo" | Choices that should stick |
| `lesson` | "The dev server needs `--host 0.0.0.0` on the Pi" | Things learned the hard way |
| `state` | "Currently migrating the auth module" | Temporary context (expires after 14 days by default) |

Each memory can be **global** (all projects) or **project** (only one folder).

## 🛠 Tools the assistant can use

The plugin registers a `memory` namespace. Models see `memory_*`; Code Mode sees `tools.save`, `tools.search`, and so on.

| Tool | What it does |
| --- | --- |
| `memory_save` | Save a fact; pass `supersedes: ["id"]` to hide outdated ones (near-duplicates merge without dropping details; warns on likely conflicts and time-sensitive wording; tags are inferred from known concepts when omitted). Optional `anchorPath` ties the fact to a file's content hash: if the file later changes or disappears, the memory is demoted in ranking and flagged by memory_doctor/memory_why |
| `memory_search` | Search by keyword, tolerates typos and Persian/Arabic spelling variants; note results show the text around the match; expired/superseded entries are hidden |
| `memory_why` | Explain a result: itemised score breakdown (exact, typo, synonym/stem/skeleton matches, tags, shared concepts, antonym/note penalties, negative-feedback factor, recency/familiarity/pinned boosts), rank, link activation and hidden state. With an `id`, explain that one memory against the query; without, the top hits. Read-only — does not rehearse like `memory_get` |
| `memory_feedback` | Mark a memory "not useful" so it ranks lower in future searches (floored demotion — exact searches still find it); pass `useful: true` to undo one dismissal. Notes are file-backed and refuse feedback |
| `memory_list` | List memories: pinned first, then newest; expired/superseded last |
| `memory_get` | Read a full memory or a whole note (explicit reads reinforce its recency) |
| `memory_update` | Edit text/tags/links, pin, change kind, move global/project, supersede old ids |
| `memory_forget` | Delete one or more memories by id (bulk cleanup; notes need file edit + sync) |
| `memory_handoff` | Leave a handoff for the next chat or model; replaces the previous handoff for the same scope. Accepts structured working-state fields (`goal`, `status`, `decisions`, `done`, `pending`, `blockers`, `rejected`, `next`, `openQuestions`, `interaction`) that render to a compact current-state block fresh chats resume from (decided items established, open questions explicitly unresolved, interaction style carried into the next chat) |
| `memory_sync` | Re-index the notes folder |
| `memory_export` | Write all memories to a JSON file (notes stay as Markdown files) |
| `memory_import` | Merge a JSON export (`dryRun` previews without writing); existing ids are never overwritten and near-duplicates merge |
| `memory_doctor` | Local health checks: duplicates, cross-language duplicates, possible conflicts, expired state, stale temporal facts, dormant durable review, duplicate ids, store version, possible secrets, missing files, oversized entries |
| `memory_stats` | Counts, size and tags |
| `memory_compact` | Merge near-duplicates |
| `memory_maintain` | Run episodic maintenance now (delete expired episodes past grace); `dryRun` previews first |
| `memory_review` | Review auto-extracted candidates staged in `candidates.json` (never searched or injected until promoted): `list` shows them with evidence, age and corroborating sessions; `confirm` promotes one to an active memory; `reject` deletes it and tombstones its text so the same fact is not staged again. Candidates also promote automatically when corroborated in a second distinct session, or when the same fact is saved explicitly |
| `memory_reflect` | Review the whole memory store with a model and get proposed cleanup actions (promote/reject candidates, merge/supersede/drop memories, refresh the working state) with reasons — nothing is applied until you confirm the batch (`action=apply`), and the last applied batch can be undone (`action=undo`). Working-state memories are protected from merge/drop/supersede; they change only via `update_state`. Propose spends model tokens |
| `memory_extract` | Ask a model to extract facts and stage them as review candidates (uses tokens) |

### Keeping facts fresh

When a new fact replaces an old one, pass the old id(s) in `supersedes`:

```text
memory_save { text: "The plugin is installed from GitHub", supersedes: ["mem_119a9a79"] }
```

Superseded memories are kept on disk for auditing, but they are hidden from
search results and from the injected context, so stale facts cannot compete
with the current one. `memory_list` still shows them, marked with
`superseded by <id>`. Injected memories now include their ids, which makes this
possible without a separate search.

### Merging without losing details

Saving a near-duplicate never overwrites text blindly. Small wording fixes and
synonyms update the sentence, while sentences from the older version that add
words the newer version lacks are appended. Statements that differ by negation
are never collapsed into one. If the two cannot be combined within a safe size,
both memories stay as separate entries instead of one being truncated. Use
`supersedes` when the old fact is actually wrong and should disappear.

### Temporary state expires

`state` memories describe work in progress, so they fade automatically instead
of aging into false facts. After `stateTtlDays` (14 days by default) they stop
appearing in search and in the injected context; after a further grace period
(`episodeGraceDays`, 30 days by default) startup maintenance deletes them and
prunes links to them — this forgetting policy is automatic and needs no
decision from you. Set `stateTtlDays` to `0` to keep state memories forever,
or `episodeGraceDays` to `0` to keep expired ones on disk. Durable kinds
(`fact`, `preference`, `decision`, `lesson`), notes, and pinned entries are
never touched by maintenance.

### Continuing in a new chat or with another model

Memory lives in one shared local store, so every chat and every model using
this OpenCode install sees the same memories. To hand work over explicitly,
the current assistant can call `memory_handoff` (or you can run
`/memory handoff <text>`) with a short summary: where things stand, what
changed, and the next step. It is saved as a state memory for the current
project, replaces the previous handoff there, and is injected at the start
of the next chat. A fresh chat also sees the current project's recent
memories before unrelated global ones, and the latest handoff surfaces
right after pinned memories when the first message has no strong match —
even under a tight context budget.

Memories can also be **associated** with each other via `links` (set with
`memory_save`, `memory_handoff`, or `memory_update`): when one memory
matches, its linked memories surface with it in search and context, like
one thought reminding you of another. And explicitly reading a memory with
`memory_get` **reinforces** it — its recency and a small familiarity boost
grow with use, while search and injection themselves never modify the
store. State memories still expire on their TTL; durable facts never
auto-delete.

### Backup and move between machines

`/memory export` writes a JSON snapshot. Point it at a file to choose where:

```text
/memory export ~/backups/memory-2026-12-11.json
```

`/memory import <file>` merges a snapshot back; add `--dry-run` to preview
the counts without writing anything. Existing ids are never
overwritten; a fact that already exists under a different id is merged instead
of duplicated, so importing the same file twice is safe. Notes are ordinary
Markdown files, not part of the JSON snapshot — copy `notes/` next to
`memories.sqlite` when moving to a new machine, then run `/memory sync`.

### Optional cloud sync (multi-device)

Off by default. Local storage stays the source of truth; cloud is an explicit
opt-in layer for using the same memories on several machines. Two transports —
pick one:

- **Sync folder (no sign-in, zero setup):** run `/memory cloud folder` —
  it detects Google Drive / OneDrive / Dropbox folders on this machine; run
  `/memory cloud folder <path>` to use one (or any folder kept in sync by
  Drive desktop, OneDrive, Dropbox, etc.). You can also set the plugin
  option `"syncFolder"` instead. The plugin stores one snapshot file there
  and merges safely (it never syncs the live SQLite file).
- **Google sign-in:** a one-time OAuth client from your own Google Cloud
  project is required: open [Google Cloud Console](https://console.cloud.google.com),
  enable the **Drive API**, configure the OAuth consent screen (publish it
  so sign-in tokens do not expire after a week), then create an OAuth client
  of type **TVs and Limited Input devices**. Set `"googleClientId"` /
  `"googleClientSecret"` (or the `OPENCODE_MEMORY_GOOGLE_CLIENT_ID` /
  `OPENCODE_MEMORY_GOOGLE_CLIENT_SECRET` env vars) and run
  `/memory cloud login`. Sign-in happens in your browser; the plugin only
  gets access to its own hidden Drive folder (`drive.appdata`) — not Gmail,
  not your other files, and there is no plugin account to create.

| Command | What it does |
| --- | --- |
| `/memory cloud login` | Sign in with your Google account (browser approval) |
| `/memory cloud folder [path\|off]` | Zero-setup: detect/pick a cloud folder from chat (no sign-in) |
| `/memory cloud status` | Provider, mode, auto-sync, last sync, conflicts |
| `/memory cloud sync` | Pull, three-way merge, push |
| `/memory cloud push` / `pull` | One-way upload / download + merge |
| `/memory cloud auto on\|off` | Auto-sync on startup and after changes (off by default) |
| `/memory cloud logout` | Remove + revoke this device's sign-in |
| `/memory cloud purge` | Delete the remote snapshot and reset sync state |

**Privacy, honestly:** standard mode stores a plain JSON snapshot inside your
own Drive folder. It is protected by your Google account, TLS and Drive
encryption — Google can technically read it, the same trust level as a file in
Drive. For end-to-end encryption use **private mode**:
`/memory cloud private setup` generates a recovery key (shown once — keep it
safe); other devices join with `/memory cloud private join <key>`. In private
mode Google only ever sees ciphertext, but losing the key means losing access
to the cloud copy.

Conflicting edits on two devices merge without data loss: the newer version
wins and the loser is kept in `sync/conflicts.json` on the device that ran the
sync. A missing or corrupt remote snapshot stops sync instead of deleting
local memories, and every applied merge first writes a rolling backup
(`sync/pre-sync-backup.json`). Full design: [`SYNC-DESIGN.md`](SYNC-DESIGN.md).

## 💬 The `/memory` command

`/memory` costs **no model tokens** — it just prints a message.

```text
/memory                 list everything + stats
/memory stats           counts and top tags
/memory doctor          health checks
/memory search <query>  search
/memory get <id>        read one memory / note
/memory pin <id>        always inject this memory
/memory unpin <id>      stop pinning
/memory forget <id>     delete a memory (for notes, edit the file)
/memory compact         merge near-duplicates
/memory maintain [--dry-run]  delete expired episodes now (preview first)
/memory sync            re-index notes
/memory export [file]   write memories to JSON
/memory import <file>   merge memories from JSON (--dry-run previews)
/memory handoff <text>  leave a summary for the next chat/model
/memory extract         extract facts from the latest message (uses tokens)
/memory cloud status    cloud provider/mode/auto/last-sync/conflicts
/memory cloud sync      pull + merge + push (see cloud sync above)
/memory cloud login     sign in with Google in your browser
/memory cloud folder    zero-setup cloud folder (detected suggestions)
/memory cloud private setup   end-to-end encrypted mode (recovery key shown once)
```

## ⚙️ Configuration

All options are optional. Note: `autoExtract` is on by default; if you do not want extra model calls, set it to `false`.

| Option | Default | Meaning |
| --- | --- | --- |
| `dataDir` | OpenCode data dir + `/memory` | Where `memories.sqlite`, legacy migration files, and `backups/` live. `~` and environment variables work. |
| `notesDir` | `<dataDir>/notes` | Your Markdown notes folder. |
| `maxChars` | `3000` | Size budget for the injected memory list. |
| `maxMemoryChars` | auto | Max characters per memory in the injected list. `0` disables the cap; when unset, long entries are shortened only if the budget is tight. |
| `noteIndexChars` | `600` | Size budget for the notes title index. `0` disables it. |
| `stateTtlDays` | `14` | Days before a `state` memory stops being injected. `0` keeps state forever. |
| `episodeGraceDays` | `30` | Days after expiry before startup maintenance deletes an expired state/handoff. `0` keeps expired episodes on disk. |
| `backups` | `7` | Daily backups to keep. `0` disables backups. |
| `inject` | `true` | Set `false` to keep the tools but stop injecting memories. |
| `autoExtract` | `true` | When a session goes idle, send the last user message to the configured model for extraction (deduped and rate-limited). Results are staged as candidates for `memory_review`, never activated directly. Set `false` for no extra extraction calls. |
| `extractModel` | current model | Model used by `memory_extract` / `autoExtract`. |
| `aliases` | — | Extra synonym groups for any language, e.g. `[["colleague", "همکار", "колега"]]`. |
| `syncFolder` | — | Folder for snapshot sync (no sign-in needed). Takes precedence over Google sign-in; or set it from chat with `/memory cloud folder <path>`. See [cloud sync](#optional-cloud-sync-multi-device). |
| `googleClientId` / `googleClientSecret` | env vars | Google OAuth client for `/memory cloud login` (client type "TVs and Limited Input devices"), or `OPENCODE_MEMORY_GOOGLE_CLIENT_ID` / `OPENCODE_MEMORY_GOOGLE_CLIENT_SECRET`. |

## 📍 Where is my data?

| OS | Path |
| --- | --- |
| Linux | `$XDG_DATA_HOME/opencode/memory` or `~/.local/share/opencode/memory` |
| macOS | `~/Library/Application Support/opencode/memory` |
| Windows | `%LOCALAPPDATA%\opencode\memory` |

Inside you will find:

```text
memory/
├── memories.sqlite ← memories + staged candidates (SQLite)
├── memories.json.migrated      ← kept after legacy migration, if present
├── candidates.json.migrated    ← kept after legacy migration, if present
├── lexicon.json    ← optional custom synonyms (any language)
├── notes/          ← your Markdown notes
├── backups/        ← daily JSON snapshots
└── sync/           ← only if cloud sync is used: token, base, state, conflicts, key (private mode)
```

## 🗒 Notes = your personal wiki

- Put `.md` files in the `notes/` folder (or run `memory_sync`).
- Each file becomes one note; the **filename is the title**.
- Only **titles** are injected into chats. The full text is read only when needed — so big notes stay cheap.
- Edit a note, then run `/memory sync`. Notes have stable ids (`note_…`).

## 🧠 How memories are chosen

Injection is relevance-aware, not just "newest first":

1. **Pinned** memories are always included.
2. Then memories that match your current message (same fuzzy matching as search).
3. Then the most recent ones fill the remaining budget.
4. If some memories still do not fit, a compact **index** with their ids is added, so an older fact can still be discovered and read with `memory_get`.

That way an old but relevant memory does not silently disappear behind newer ones.

When the budget is tight, each memory is shortened to a fair share instead of
letting one long entry take everything. The id is always included, so the full
text remains one `memory_get` away. `maxMemoryChars` controls the per-memory cap
(`0` disables it).

**Languages are bridged automatically.** A question in one language can find a
memory written in another — locally, without a model call and without
embeddings:

- **Curated concepts** for everyday words in English, Persian, Arabic, Turkish,
  Kurdish (Sorani and Kurmanji), Armenian, Greek, Russian, Spanish, French and
  German (`حافظه` ↔ memory ↔ память ↔ memoria ↔ ذاكرة).
- **Inflected forms** are matched through a shared stem (`bellek` ↔ `belleği`,
  `память` ↔ `памяти`, `حافظه` ↔ `حافظه‌ها`, `الذاكرة` ↔ `ذاكرة`).
- **Consonant skeletons** handle loanwords across scripts (`پلاگین` ↔ plugin ↔
  плагин, `دیتابیس` ↔ database, `گیت‌هاب` ↔ github). The skeleton table covers
  Latin, Persian/Arabic, Cyrillic, Greek, Armenian, Hebrew and Devanagari.

This is lexical and local, not machine translation: a completely unrelated
paraphrase can still be missed, and not every language has curated concepts yet.
You can add your own synonyms without touching the code (see below).

### Add your own language

Either put a `lexicon.json` next to `memories.sqlite`:

```json
[
  ["colleague", "همکار", "колега", "meslektaş"],
  ["printer", "چاپگر", "принтер", "yazıcı"]
]
```

or set `aliases` in the plugin config to the same array. Each group is just a
list of words that mean the same thing; at least two words are required.

## 🔒 Privacy & safety

- **Local by default; cloud only if you opt in.** Active memories and notes stay on your machine; backups and exports are local files unless you choose to move them. Optional cloud sync (`/memory cloud`) is off until you configure a sync folder or sign in with Google — see [Optional cloud sync](#optional-cloud-sync-multi-device). No telemetry ever.
- **Auto-extraction is the network boundary:** it is on by default. When a session goes idle, the configured model provider receives the last user message for extraction (secret-guarded, deduped across restarts, rate-limited to at most one call per 30s). Set `"autoExtract": false` for no extra extraction calls. Search, ranking and injection remain local and model-free.
- **Safe writes.** SQLite transactions (full-sync + diff per write), plus daily JSON backups and automatic recovery if the file is damaged.
- **Secret guard.** It refuses to save things that look like passwords, API keys, JWTs or `user:pass@host` links. This is a heuristic — still don't paste real secrets.
- **Backups are plain JSON.** Delete them if you remove sensitive memories.

## ❓ FAQ

**Does it work offline?** Storage, search and injection do. Auto-extraction needs your configured model; disable it with `"autoExtract": false` to avoid those additional calls.

**Will it slow down my chats?** No. It adds a small text block, uses no embeddings, and the only extra request is the occasional idle auto-extract call (disable with `"autoExtract": false`).

**Can I use it with any model?** Yes, it is model-agnostic.

**Does it know my other chats?** No. It only knows what was saved to memory.

**How do I back up or move memories?** Copy the whole `memory/` folder, or run `/memory export ~/backups/memory.json` and import it on the other machine. Notes are plain Markdown files, so copy `notes/` too.

**How do I start fresh?** Delete `memories.sqlite` (and any legacy `memories.json`) plus `notes/`, then restart OpenCode.

**How do I uninstall?** Run `opencode plugin remove github:pouya-nasiri-2008/opencode-memory-local#main`, restart OpenCode, and delete the data folder (see [Where is my data?](#-where-is-my-data)) if you also want your memories gone.

## 🧑‍💻 Development

```sh
bun install
bun test
bun run typecheck
```

- `src/core.ts` — storage, search, notes, injection (no OpenCode imports)
- `src/index.ts` — plugin wiring: tools, `/memory`, context hook
- `test/` — unit tests, an end-to-end lifecycle test and a seeded real-world scenario test
- `HANDOFF.md` — current state, settled decisions and release steps for the next maintainer

See [CONTRIBUTING.md](CONTRIBUTING.md) and [RELEASE.md](RELEASE.md).

## 📄 License

[MIT](LICENSE) © Pouya

<div align="center">

**If this plugin helps you, a ⭐ on GitHub makes it easier for others to find it.**

</div>
