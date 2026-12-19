# Optional encrypted cloud sync — design

Status: **P2a pure core implemented** (2026-12-19; `src/sync.ts`,
`test/sync.test.ts`). Providers, commands, OAuth and network code are not
implemented yet. Local storage stays the default and source of truth; cloud
sync is an explicit opt-in layer.

## What "sign in with Google" would mean

The user asked for account-based cloud sync "like ChatGPT". For this plugin
that maps to **Google Drive's hidden `appDataFolder`**, not Gmail:

- OAuth gives the plugin an identity and a token for one hidden app folder.
- Scope requested: `https://www.googleapis.com/auth/drive.appdata` only.
  This is a non-sensitive Google scope; it cannot list the user's Drive files,
  read Gmail, or access other apps' data. The folder is invisible in Drive UI.
- No plugin-operated server is needed. Google Drive stores one encrypted
  snapshot; every device with the same recovery key and Google account can
  decrypt and merge it.
- Google necessarily sees the account, sync times, file size and IP address.
  It never sees memory text, tags, notes or paths because encryption happens
  before upload.

This is not Gmail integration: we do not request Gmail/IMAP access and do not
read mail. The Google account is used as cloud identity/storage.

## User flow (proposed)

1. `/memory cloud setup` — generate a random 256-bit sync key, show it once as
   a human-readable recovery key (Base32 groups), store it locally with
   restrictive permissions.
2. `/memory cloud login` — Google OAuth 2.0 Device Authorization flow (works
   from a terminal):
   - plugin prints `https://www.google.com/device` and a short user code;
   - user approves in any browser;
   - plugin polls the token endpoint, stores the refresh token locally.
3. `/memory cloud sync` — pull remote snapshot, three-way merge, apply, push
   merged snapshot. `push`/`pull` variants are available for one-way control.
4. On a second device: `/memory cloud join <recovery-key>` then
   `/memory cloud login` and `/memory cloud sync`.
5. `/memory cloud auto on` — opt-in automatic pull on startup and debounced
   push after local writes. Off by default even after login; no command ever
   enables upload implicitly.
6. `/memory cloud logout` removes the local token and revokes it; the remote
   encrypted snapshot remains until `/memory cloud purge`.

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

Installed-app client secrets are not confidential. They still should not be
committed; the plugin reads them from config/env. The token exchange uses
`https://oauth2.googleapis.com/device/code` and `https://oauth2.googleapis.com/token`;
Drive calls use the v3 REST API with `Authorization: Bearer`.

## Crypto envelope

One remote file: `opencode-memory-sync.enc` in `appDataFolder`.

```
plaintext = UTF-8 JSON snapshot (store memories, including note text)
compressed = gzip(plaintext)
ciphertext = AES-256-GCM(key, random 12-byte IV, compressed, AAD=header)
```

Envelope (JSON, base64 fields):

- `version`: envelope format (start at 1)
- `alg`: `"AES-256-GCM"`
- `keyId`: first 8 hex chars of `SHA-256(key)` — lets devices detect a wrong key
- `iv`, `tag`, `data`

No memory text, names, counts or other plaintext metadata are uploaded. The
remote file has no meaningful filename beyond the fixed name. A new random IV
is generated for every push; the key is never uploaded.

### Key handling

- v1 uses a random recovery key, not a human passphrase, to avoid weak keys.
  Displaying/storing it is the user's responsibility.
- Local files under `<dataDir>/sync/`: `key` (mode 0600 best effort),
  `google-token.json` (refresh/access tokens, mode 0600), `base.json` (last
  synced plaintext snapshot for three-way merge, mode 0600), `state.json`
  (remote revision, timestamps), `conflicts.json` (losers kept for review).
- Losing the recovery key means the remote snapshot cannot be decrypted.
  A passphrase-wrapped key (scrypt) and OS keychain storage are possible later;
  they do not replace the need for a recoverable key.
- Token leakage lets an attacker with Drive access delete or overwrite the
  remote file, but cannot read or forge valid ciphertext without the sync key.
  Auth failures and missing remote files stop the sync instead of deleting
  local data (see Safety).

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
(decrypted remote snapshot). For each record id:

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

Protected: Google/Drive observers and network attackers cannot read memory
content; a stolen refresh token cannot decrypt content; a corrupted/tampered
remote file fails GCM authentication and is not applied.

Not protected: malware or another user on the same unlocked device can read
`memories.sqlite` and `sync/key` (same as today's local store). Google/Drive
availability, quota and account recovery are the user's responsibility. A
user who revokes access or loses the key cannot sync/recover remotely.

Defaults: cloud sync off; no network request from storage/search/injection;
`autoExtract` remains the separate model-call boundary. Enabling cloud sync
does not enable auto-extraction or vice versa.

## Phased implementation

1. **P2a — pure core (no network) — done 2026-12-19:** `src/sync.ts` has
   recovery-key encoding/checksum, AES-256-GCM + gzip snapshot envelopes,
   validation and the three-way merge/conflict logic; `test/sync.test.ts`
   covers roundtrip, wrong key, tamper, merge matrix and determinism.
2. **P2b — providers:** `SyncProvider` interface; local folder provider
   (Dropbox/OneDrive/Drive desktop folder, no OAuth) and Google Drive
   `appDataFolder` provider using device flow + Drive v3; mocked-fetch tests
   for OAuth polling, ETag/412 retry, 401 refresh, missing file, scope.
3. **P2c — commands/state:** `/memory cloud setup|join|login|status|sync|push|pull|auto|logout|purge`,
   local token/key state, config/env client credentials, doctor checks.
4. **P2d — automation and docs:** optional auto pull/push hooks, translations,
   setup guide, real-account manual verification; branch + PR + CI first.

## Deliberately deferred

- Shared/team memory, server-side accounts and permissions.
- Gmail/IMAP access or syncing email.
- Real-time collaborative editing, CRDTs, per-field merge UI.
- Syncing SQLite files directly (unsafe under concurrent writers).
- Default-on cloud sync, telemetry, or any model-callable upload tool.
