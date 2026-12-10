# opencode-memory-local

Local-first long-term memory for [OpenCode](https://opencode.ai): durable facts, preferences, decisions,
lessons, project-scoped memories and a Markdown notes knowledge base — stored as plain files on your
machine and injected into new sessions automatically.

- **No cloud, no embeddings, no per-turn model calls.** Memory is a JSON file plus a folder of Markdown notes.
- **Survives every new chat.** Relevant memories are injected into the system prompt before each model call.
- **Project-aware.** Mark a memory as `project` and it only appears in that directory.
- **Notes as a knowledge base.** Drop `.md` files in a folder; only their titles are injected, full text is
  read on demand — cheap for your context window.
- **Safe by default.** Atomic writes, daily backups, duplicate merging and a heuristic that refuses to
  store obvious passwords, tokens and keys.
- **Optional model extraction.** Off by default; enable it if you want the plugin to decide what to remember.

## Requirements

- OpenCode **V2** (`opencode --version`).
- Any OS that runs OpenCode (Linux, macOS, Windows).

## Install

### From GitHub

```sh
opencode plugin add github:pouya-nasiri-2008/opencode-memory-local
```

Pin a branch or commit if you prefer:

```sh
opencode plugin add github:pouya-nasiri-2008/opencode-memory-local#main
```

### From npm

```sh
opencode plugin add opencode-memory-local
```

### Manual config

```jsonc title="~/.config/opencode/opencode.jsonc"
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["opencode-memory-local"]
}
```

With options:

```jsonc
{
  "plugins": [
    {
      "package": "opencode-memory-local",
      "options": {
        "maxChars": 3000,
        "autoExtract": false
      }
    }
  ]
}
```

### From a local checkout

```sh
git clone https://github.com/pouya-nasiri-2008/opencode-memory-local
cd opencode-memory-local
bun install   # or: npm install
```

```jsonc
{
  "plugins": ["/absolute/path/to/opencode-memory-local"]
}
```

Local paths are not dependency-managed by OpenCode, so install the package's dependencies once yourself.
Git and npm installs do this automatically.

OpenCode reloads plugins automatically. `/reload` forces a full reload.

## Quick start

1. Install the plugin and start a chat.
2. Say something durable: _"Remember that I deploy with Docker and hate long answers."_
3. The agent calls `memory_save`. On the next session the fact is already in context.
4. Run `/memory` to inspect what is stored.

You can also write notes directly:

```sh
mkdir -p ~/.local/share/opencode/memory/notes
printf '# My network\n- NAS at 192.168.1.20\n- VPN uses WireGuard\n' \
  > ~/.local/share/opencode/memory/notes/network.md
```

Then run `/memory sync` (or wait — the plugin syncs on startup and before model calls).

## Tools

The plugin registers a `memory` namespace. Models see these as `memory_*`; Code Mode exposes them as
`tools.save`, `tools.search`, and so on.

| Tool | What it does |
| --- | --- |
| `memory_save` | Save a fact/preference/decision/lesson. Near-duplicates are merged. Refuses secrets. |
| `memory_search` | Keyword search with typo tolerance (works with Persian/Arabic variants too). |
| `memory_list` | List memories, pinned first, then most recent. |
| `memory_get` | Read a full memory or the whole content of a note. |
| `memory_update` | Edit text/tags, pin, change kind or move between global and project scope. |
| `memory_forget` | Delete a memory by id. |
| `memory_sync` | Re-index the notes folder. |
| `memory_doctor` | Local health checks: duplicates, missing note files, oversized entries, stale projects. |
| `memory_stats` | Counts, size, tags. |
| `memory_compact` | Merge near-duplicates. |
| `memory_extract` | Ask a model to extract durable facts from a text. Spends tokens; opt-in. |

## Commands

`/memory` never spends model tokens — it renders a synthetic message.

```text
/memory                 list everything + stats
/memory stats           counts and top tags
/memory doctor          health checks
/memory search <query>  search
/memory get <id>        read one memory / note
/memory pin <id>        always inject this memory
/memory unpin <id>      stop pinning
/memory forget <id>     delete a memory (notes: edit the file instead)
/memory compact         merge near-duplicates
/memory sync            re-index notes
/memory extract         extract facts from the latest message (spends tokens)
```

## How it works

At every model call the plugin appends a small block to the system prompt:

```xml
<memory>
Durable memory about the user, their environment and lessons learned...
- 📌 User's name is Pouya [name, identity]
- ⚙ Editing plugin files triggers a reload [opencode, plugin]
- The workspace is /home/me/app [project] [workspace]
Notes available (find with memory_search, read with memory_get): network, deploy
When you learn a new durable fact ... save it with memory_save ...
</memory>
```

- Pinned memories come first, then most recently updated ones.
- `maxChars` caps the memory list; `noteIndexChars` caps the notes index.
- Only note **titles** are injected. The full body is read with `memory_get` when it matters.
- Project memories are injected only when `ctx.location.directory` matches their saved project.

Writes use a temp file, `fsync` and `rename`, so a crash cannot leave a half-written store. The previous
version is copied to `backups/` once a day (last 7 by default).

## Notes knowledge base

- Location: `<dataDir>/notes` (default `~/.local/share/opencode/memory/notes`), configurable via `notesDir`.
- Every `*.md` file becomes one memory whose title is the filename.
- New, changed and deleted files are detected. Notes have stable ids (`note_...`).
- Notes are not injected in full — that keeps context small even with large notes.
- Notes cannot be edited with `memory_update`/`memory_forget`; edit the file, then `/memory sync`.

## Configuration

| Option | Default | Description |
| --- | --- | --- |
| `dataDir` | OpenCode data dir + `/memory` | Where `memories.json` and `backups/` live. `~` is expanded. |
| `notesDir` | `<dataDir>/notes` | Markdown knowledge base folder. |
| `maxChars` | `3000` | Budget for the injected memory list. |
| `noteIndexChars` | `600` | Budget for the notes title index. `0` disables it. |
| `backups` | `7` | Daily backups to keep. `0` disables backups. |
| `inject` | `true` | Set `false` to keep the tools but stop injecting memories. |
| `autoExtract` | `false` | Run model extraction after every turn (extra model call/tokens). |
| `extractModel` | session/default model | Model used by `memory_extract` / `autoExtract`. |

Default data locations:

| OS | Path |
| --- | --- |
| Linux | `$XDG_DATA_HOME/opencode/memory` or `~/.local/share/opencode/memory` |
| macOS | `~/Library/Application Support/opencode/memory` |
| Windows | `%LOCALAPPDATA%\opencode\memory` |

Existing installations of the original plugin keep working: the default path is unchanged.

## Privacy

- Everything stays in local files under `dataDir`.
- The plugin never sends memory to a provider on its own. Memories become part of the prompt only when
  that session talks to a model, exactly like the rest of your context.
- `memory_save`/`memory_update` refuse strings that look like credentials (password with a value, API
  keys, JWTs, `user:pass@host` URLs). This is a heuristic, not a guarantee — don't paste secrets.
- `autoExtract` is off by default because it adds a model call after every turn.
- Backups are plain JSON in `backups/`; delete them if you remove sensitive memories.

## Design notes

- Retrieval is lexical: exact substring, token overlap and character-bigram similarity. That is fast,
  dependency-free and good enough on small memory sets (hundreds of entries). There is no embedding
  index on purpose.
- Global and project memories never merge into each other.
- Notes are never merged into plain memories.
- The store is a single JSON file; writes are serialized by the process and atomic at the filesystem level.
- Version 2 store format is forward-compatible: unknown fields are ignored, missing fields get defaults.

## Troubleshooting

**Tools are missing.** Check `opencode plugin list`, then `/reload`. Look for plugin errors in
`~/.local/share/opencode/log/opencode.log` (role=server).

**Notes don't show up.** Make sure they are `.md` files directly inside `notesDir`, then run `/memory sync`.
Empty files are skipped.

**A memory was not recalled.** Run `/memory search <keyword>`. Search is lexical; if the wording differs
a lot, search a tag or a rarer word.

**The store got corrupted.** The plugin tries the newest backup automatically on read. You can also copy
`backups/memories-YYYY-MM-DD.json` over `memories.json` while OpenCode is stopped.

**Too much context is used.** Lower `maxChars` and `noteIndexChars`, or unpin rarely needed memories.

## Development

```sh
bun install
bun test
bun run typecheck
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines and [RELEASE.md](RELEASE.md) for the publish checklist.

The only runtime dependency is `@opencode/plugin`. Source layout:

```text
src/core.ts    storage, search, notes, formatting, injection (no OpenCode imports)
src/index.ts   plugin wiring: tools, command, context hook, optional extraction
test/          unit tests for the core
```

## License

MIT
