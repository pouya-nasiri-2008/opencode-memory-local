# Optional cloud sync — design

Status: **P2a–P2d implemented** (2026-12-19; `src/sync.ts`,
`src/sync-provider.ts`, `src/sync-engine.ts`, wired into `src/index.ts` as
`/memory cloud`). Remaining: real-account verification once the owner
registers a Google OAuth client. Local storage stays the default and source
of truth; cloud sync is an explicit opt-in layer.

Owner decision (2026-12-19): the standard cloud mode uses **only the user's
Google account** — no plugin account, no separate recovery key. Data is
protected by Google account access and OAuth; it is not end-to-end encrypted.
Key-based E2EE becomes an optional **private mode**, not a requirement.

## What "sign in with Google" means

Account-based cloud sync "like ChatGPT" maps to **Google Drive's hidden
`appDataFolder`**, not Gmail:

- OAuth gives the plugin an identity and a token for one hidden app folder.
- Scope requested: `https://www.googleapis.com/auth/drive.appdata` only.
  This is a non-sensitive Google scope; it cannot list the user's Drive files,
  read Gmail, or access other apps' data. The folder is invisible in Drive UI.
- No plugin-operated server or plugin registration is needed. The user signs
  in with their own Google account inside the plugin.
- **Standard mode:** one JSON snapshot is stored in that hidden folder. It is
  protected by Google account access, TLS in transit and Google Drive's
  at-rest encryption, but Google can technically read it — the same trust
  level as a file in Drive or cloud history on ChatGPT. No E2EE claim.
- **Optional private mode:** the snapshot is encrypted on-device with the
  P2a recovery-key envelope before upload; Google and token thieves see only
  ciphertext. The user must keep the recovery key; losing it is unrecoverable.
- In both modes Google sees the account, sync times, file size and IP address.

This is not Gmail integration: we do not request Gmail/IMAP access and do not
read mail. The Google account is used as cloud identity/storage.

## User flow (proposed)

Standard mode (default, no key):

1. `/memory cloud login` — Google OAuth 2.0 Device Authorization flow (works
   from a terminal):
   - plugin prints `https://www.google.com/device` and a short user code;
   - user approves with their own Google account in any browser;
   - plugin polls the token endpoint and stores the refresh token locally.
   No key generation, recovery phrase or second registration.
2. `/memory cloud sync` — pull remote snapshot, three-way merge, apply, push
   merged snapshot. `push`/`pull` variants are available for one-way control.
3. On a second device: `/memory cloud login` and `/memory cloud sync` with the
   same Google account. No key entry is needed.
4. `/memory cloud auto on` — opt-in automatic pull on startup and debounced
   push after local writes. Off by default even after login; no command ever
   enables upload implicitly.
5. `/memory cloud logout` removes the local token and revokes it; the remote
   snapshot remains until `/memory cloud purge`.

Optional private mode (key-based E2EE, later):

- `/memory cloud private setup` generates the random recovery key, shows it
  once, and writes the encrypted `.enc` envelope; a second device uses
  `/memory cloud private join <recovery-key>` then `/memory cloud login`.
- Mode switching must be explicit and report that it rewrites the remote
  format; losing the key makes the encrypted remote snapshot unrecoverable.

Slash commands are explicit. Cloud operations are **not** exposed as model
tools in v1, so a model cannot upload memory without the user typing a command.

## Google OAuth setup

Open-source desktop/CLI apps normally need their own Google Cloud OAuth client.
For the first working version the user supplies one (project owner can later
register a shared client for the plugin):

- Enable **Google Drive API** in a Google Cloud project.
- Create an OAuth client of type **TVs and Limited Input devices**.
- Configure the OAuth consent screen; for non-sensitive `drive.appdata` scope,
  publishing status **In production** avoids 7-day testing refresh tokens.
  Google may still show an "unverified app" warning for apps in testing.
- Put `clientId` and `clientSecret` in plugin config or env vars:
  `OPENCODE_MEMORY_GOOGLE_CLIENT_ID`, `OPENCODE_MEMORY_GOOGLE_CLIENT_SECRET`.

This is a one-time developer/app registration, not a user sign-up. Installed-app
client secrets are not confidential. They still should not be committed; the
plugin reads them from config/env. The token exchange uses
`https://oauth2.googleapis.com/device/code` and `https://oauth2.googleapis.com/token`;
Drive calls use the v3 REST API with `Authorization: Bearer`.

## Remote snapshot formats

### Standard mode (plain JSON, default)

One remote file: `opencode-memory-sync.json` in `appDataFolder`.

```
{
  "format": "opencode-memory-sync",
  "version": 2,
  "memories": [ ... ]
}
```

The memories payload is the same shape as a memory export and is validated
through the same coercion/validation rules before applying. No key file is
created in this mode.

### Optional private mode (E2EE envelope)

One remote file: `opencode-memory-sync.enc` in `appDataFolder`.

```
plaintext = UTF-8 JSON snapshot (store memories, including note text)
compressed = gzip(plaintext)
ciphertext = AES-256-GCM(key, random 12-byte IV, compressed, AAD=header)
```

Envelope (JSON, base64 fields) implemented in `src/sync.ts`:

- `version`: envelope format (1)
- `alg`: `"AES-256-GCM"`
- `keyId`: first 8 hex chars of `SHA-256(key)` — lets devices detect a wrong key
- `iv`, `tag`, `data`

A random 256-bit recovery key is rendered as grouped Base32 with a checksum
(typo detection). It is generated once, shown once, stored locally with
restrictive permissions and never uploaded. A new random IV is generated for
every push. No memory text or other plaintext metadata reaches Drive in this
mode. Losing the key means the remote snapshot cannot be decrypted.

Local state under `<dataDir>/sync/` (mode 0600 best effort):

- `google-token.json` — refresh/access tokens
- `base.json` — last synced snapshot for three-way merge
- `state.json` — remote revision, timestamps and selected mode
- `conflicts.json` — losing conflict variants kept for review
- `key` — only in private mode

## What is synced

- v1: active/superseded/expired memory records and Markdown-note records
  (notes are already stored as records with `source: "notes/..."`), so a pull
  can materialize note files in `notesDir`. Local review candidates, pending
  reflection state, extraction dedupe state, backups and the SQLite file itself
  are **not** synced.
- Device-local observation fields (`lastAccessedAt`, `accessCount`) are ignored
  when comparing records and keep the local device's values. This prevents a
  read on one device from creating false content conflicts.
- Content/metadata fields include text, tags, pinned, scope, kind, project,
  source, links, provenance, anchor, epistemic, supersededBy, expiresAt,
  negativeFeedback, createdAt/updatedAt and freshness markers.
- Project-scoped records carry absolute project paths. They sync as records,
  but only surface on a device whose project path matches; cross-machine path
  remapping is a later feature. Global memories work everywhere.

## Merge and conflict rules

Three inputs: `base` (last synced snapshot), `local` (current store), `remote`
(pulled remote snapshot; decrypted first in private mode). For each record id:

- `local == remote` (ignoring local fields): keep it.
- only local changed from base: keep local.
- only remote changed from base: take remote.
- record present remotely only, absent in base and local: remote addition.
- record absent remotely, local unchanged from base: remote deletion (delete).
- both changed differently:
  - if one side deleted and the other edited: keep the edited record (avoid
    accidental data loss); report a conflict.
  - if both edited: winner is the record with newer `updatedAt`, then newer
    `lastEditedAt`/`lastConfirmedAt`, then deterministic lexicographic content
    hash. The losing record is saved in local `conflicts.json`, not silently
    dropped.
- New records created on both devices get different ids, so both survive.
- A missing remote file when `base` exists is **not** treated as deletion of all
  local data; it stops with an error until the user explicitly resets/pushes.
- Merge order is deterministic (sort by `createdAt`, then id). Applying a merge
  writes an automatic local backup/export first, materializes note files
  (`notesDir`), then writes the store through the existing lock/backup path.

Push is conditional: Google Drive updates send `If-Match` with the ETag seen
during pull; a 412 means another device wrote first, so the plugin re-pulls,
merges and retries. Folder fallback compares the current content hash before
atomic rename. Revision ids are stored in `sync/state.json`.

## Safety and threat model

### Standard mode (default)

- **Protected:** TLS in transit; other Google accounts; other Drive apps
  (the `drive.appdata` scope is limited to this app's own hidden folder);
  accidental upload (no network until explicit cloud commands or opted-in
  auto-sync); malformed/foreign-format remote payloads fail validation before
  the local store is touched; a local backup is written before applying.
- **Not protected:** Google can technically access the plaintext snapshot
  (same trust level as storing a file in Drive or using ChatGPT cloud
  history); anyone who obtains the user's Google account or a valid refresh
  token can read or replace the remote snapshot until access is revoked;
  malware or another user on the same unlocked device can read
  `memories.sqlite` and the local token file (same as today's local store).
- Drive availability, quota and account recovery are the user's
  responsibility. `opencode-memory-sync.json` must never be described as
  end-to-end encrypted.

### Optional private mode (E2EE)

- Adds protection against Google/Drive observers and a stolen refresh token
  (the token can at most delete or overwrite ciphertext); tampered/corrupted
  files fail GCM authentication and are not applied.
- Not protected: malware or another user on the same unlocked device can read
  `memories.sqlite` and `sync/key`; losing the recovery key means the remote
  snapshot cannot be decrypted or recovered.

Defaults: cloud sync off; no network request from storage/search/injection;
`autoExtract` remains the separate model-call boundary. Enabling cloud sync
does not enable auto-extraction or vice versa.

## Phased implementation

1. **P2a — pure E2EE core (no network) — done 2026-12-19:** `src/sync.ts` has
   recovery-key encoding/checksum, AES-256-GCM + gzip snapshot envelopes,
   validation and the three-way merge/conflict logic; `test/sync.test.ts`
   covers roundtrip, wrong key, tamper, merge matrix and determinism. Kept for
   the optional private mode and reusable merge logic.
2. **P2b — providers (done 2026-12-19):** `src/sync-provider.ts` has the
   `SyncProvider` interface (`read`/`write` with etag/`ifMatch`),
   `FolderSyncProvider` (content-hash etags, atomic rename) and
   `GoogleDriveSyncProvider` (device-flow helpers, proactive + reactive token
   refresh, appDataFolder list/metadata/media/create/upload, ETag pre-check
   and server-412 mapping to `SyncConflictError`). Plain snapshot
   serialize/validate lives in `src/sync.ts`. `test/sync-provider.test.ts`
   covers folder roundtrip/conflicts and a fake Google for scope, polling,
   slow_down, denied, timeout, 401-refresh retry, missing file and 412.
   Standard mode uses no key.
3. **P2c — standard commands/state (done 2026-12-19):** `/memory cloud
   login|login wait|status|sync|push|pull|auto on|off|logout|purge` in
   `src/index.ts`; engine state (`token.json`, `base.json`, `state.json`,
   `conflicts.json`, rolling `pre-sync-backup.json`) under `<dataDir>/sync/`;
   credentials from plugin options or `OPENCODE_MEMORY_GOOGLE_CLIENT_ID` /
   `OPENCODE_MEMORY_GOOGLE_CLIENT_SECRET`; folder transport via the
   `syncFolder` option. No key or setup step in standard mode.
4. **P2d — automation, private mode, docs (done 2026-12-19):** opt-in auto
   hooks (startup sync + debounced sync after mutating tools/commands);
   `/memory cloud private setup|join <key>|off` using the P2a envelope with
   note materialization on pull; READMEs (English, Sorani, Kurmanji,
   Armenian, Greek) document setup, commands and the privacy boundary.
   Left: real-account verification with a registered OAuth client.

## Deliberately deferred

- Shared/team memory, server-side accounts and permissions.
- Gmail/IMAP access or syncing email.
- Real-time collaborative editing, CRDTs, per-field merge UI.
- Syncing SQLite files directly (unsafe under concurrent writers).
- Default-on cloud sync, mandatory E2EE keys, telemetry, or any
  model-callable upload tool.
