import { Plugin } from "@opencode/plugin"
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import {
  DEFAULT_MAX_CHARS,
  DEFAULT_MAX_MEMORY_CHARS,
  DEFAULT_NOTE_INDEX_CHARS,
  MEMORY_KINDS,
  SECRET_REFUSAL,
  STATE_TTL_DAYS,
  acquireStoreLock,
  applyReflection,
  buildContextBlock,
  buildLexicon,
  buildSearchIndex,
  compactStore,
  confirmCandidate,
  consolidateMemories,
  createLayout,
  doctorText,
  ensureLayout,
  explainMemory,
  explainSearch,
  feedbackMemory,
  expandHome,
  extractionPrompt,
  exportToFile,
  firstRunHint,
  formatExplanationList,
  formatList,
  formatMemory,
  formatMemoryExplanation,
  forgetMemories,
  hashExtractText,
  importMemories,
  inferKind,
  inferTags,
  isNote,
  listCandidates,
  looksSecret,
  maintainMemories,
  noteTitle,
  normalizeLexiconGroups,
  parseFacts,
  parseReflection,
  previewImport,
  readCandidates,
  readExtractState,
  readLexiconFile,
  readStore,
  reflectionContext,
  reflectionPrompt,
  rejectCandidate,
  saveHandoff,
  saveMemory,
  searchMemories,
  shouldAutoExtract,
  sortedMemories,
  stageExtractedFacts,
  sweepCandidates,
  statsText,
  supersedeMemories,
  syncNotes,
  touchMemory,
  undoReflection,
  withStoreLock,
  writeExtractState,
  writeStore,
  type Layout,
  type MemoryKind,
  type ReflectionAction,
  type ReflectionUndo,
  type WorkingStateInput,
  type MemoryScope,
  type SearchIndex,
  type Store,
} from "./core.ts"
import {
  cloudLoginStart,
  cloudLoginWait,
  cloudLogout,
  cloudPull,
  cloudPurge,
  cloudPush,
  cloudStatus,
  cloudSync,
  detectSyncFolders,
  joinPrivate,
  loadSyncState,
  noteSyncError,
  setPrivateOff,
  setSyncAuto,
  setSyncFolder,
  setupPrivate,
  type SyncEngineConfig,
  type SyncOutcome,
  type SyncStatus,
} from "./sync-engine.ts"

type ModelRef = { providerID: string; id: string }

type PluginOptions = {
  dataDir?: string
  notesDir?: string
  maxChars?: number
  maxMemoryChars?: number
  noteIndexChars?: number
  stateTtlDays?: number
  episodeGraceDays?: number
  backups?: number
  inject?: boolean
  autoExtract?: boolean
  extractModel?: { providerID?: string; id?: string; modelID?: string }
  aliases?: unknown
  syncFolder?: string
  googleClientId?: string
  googleClientSecret?: string
}

const NOTES_SYNC_INTERVAL_MS = 15_000

// Tools and /memory verbs whose bodies read-modify-write the store. Their
// synchronous bodies run under the cross-process store lock (see the `add`
// wrapper in the tool transform) so two OpenCode processes cannot silently
// lose each other's updates. Read-only tools and extract stay unwrapped:
// extract awaits a model call before re-reading the store, and its writes
// still serialize through writeStore's own lock.
const MUTATING_TOOLS = new Set([
  "save",
  "handoff",
  "update",
  "forget",
  "get",
  "sync",
  "import",
  "compact",
  "maintain",
  "feedback",
  "review",
  "consolidate",
])
const MUTATING_COMMAND_VERBS = new Set([
  "pin",
  "unpin",
  "forget",
  "compact",
  "maintain",
  "sync",
  "import",
  "handoff",
  "get",
  "feedback",
  "review",
  "consolidate",
])

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(Math.max(Math.trunc(n), min), max)
}

function resolveDir(input: unknown, base: string): string | undefined {
  if (typeof input !== "string" || !input.trim()) return undefined
  // expandHome handles ~ plus $VAR/${VAR}/%VAR% spellings (see core).
  const expanded = expandHome(input)
  return path.isAbsolute(expanded) ? expanded : path.resolve(base, expanded)
}

function normalizeModel(raw: any): ModelRef | undefined {
  if (!raw) return undefined
  if (typeof raw === "string" && raw.includes("/")) {
    const i = raw.indexOf("/")
    return { providerID: raw.slice(0, i), id: raw.slice(i + 1) }
  }
  const providerID = raw.providerID ?? raw.provider
  const id = raw.id ?? raw.modelID ?? raw.model
  if (typeof providerID === "string" && providerID && id)
    return { providerID, id: String(id) }
  return undefined
}

// Message shapes vary across OpenCode versions and surfaces: model-request
// hook messages carry {role, content:[parts]}, session.context returns
// stored messages ({type:"user", text} unions, possibly wrapped). Accept
// every shape seen in the wild instead of one exact schema.
function messageText(message: any): string | undefined {
  if (typeof message?.text === "string") return message.text
  if (typeof message?.content === "string") return message.content
  const info = message?.info
  if (typeof info?.text === "string") return info.text
  const parts = message?.parts ?? message?.content ?? info?.parts
  if (Array.isArray(parts)) {
    const texts: string[] = []
    for (const p of parts) {
      if (typeof p === "string") texts.push(p)
      else if (p?.type === "text" && typeof p.text === "string") texts.push(p.text)
      else if (p?.type === "text" && typeof p.content === "string")
        texts.push(p.content)
      else if (p?.type === undefined && typeof p?.text === "string")
        texts.push(p.text)
    }
    if (texts.length > 0) return texts.join("\n")
  }
  if (typeof message?.message?.text === "string") return message.message.text
  return undefined
}

function isUserMessage(message: any): boolean {
  const role =
    message?.role ??
    message?.type ??
    message?.info?.role ??
    message?.info?.type ??
    message?.message?.role ??
    message?.message?.type
  return role === "user"
}

function parseKind(value: unknown): MemoryKind {
  return MEMORY_KINDS.includes(value as MemoryKind)
    ? (value as MemoryKind)
    : "fact"
}

export default Plugin.define({
  id: "memory",
  async setup(ctx) {
    const options = (ctx.options ?? {}) as PluginOptions
    const projectDir = String((ctx.location as any)?.directory ?? process.cwd())
    const layout: Layout = createLayout({
      dataDir: resolveDir(options.dataDir, projectDir),
      notesDir: resolveDir(options.notesDir, projectDir),
      maxBackups: options.backups,
    })
    // Built-in concepts + lexicon.json in the data dir + config `aliases`.
    // The file lets people extend another language without editing config.
    const lexicon = buildLexicon([
      ...readLexiconFile(path.join(layout.dataDir, "lexicon.json")),
      ...normalizeLexiconGroups(options.aliases),
    ])
    const maxChars = clamp(
      options.maxChars,
      500,
      20_000,
      DEFAULT_MAX_CHARS,
    )
    const maxMemoryChars =
      options.maxMemoryChars === undefined
        ? undefined
        : clamp(
            options.maxMemoryChars,
            0,
            10_000,
            DEFAULT_MAX_MEMORY_CHARS,
          )
    const noteIndexChars =
      options.noteIndexChars === 0
        ? 0
        : clamp(
            options.noteIndexChars,
            200,
            5_000,
            DEFAULT_NOTE_INDEX_CHARS,
          )
    const stateTtlDays = clamp(
      options.stateTtlDays,
      0,
      3650,
      STATE_TTL_DAYS,
    )
    const episodeGraceDays = clamp(
      options.episodeGraceDays,
      0,
      3650,
      30,
    )
    const inject = options.inject !== false
    // On by default (owner decision 2026-12-14): automatic extraction is the
    // ChatGPT-like path, gated by shouldAutoExtract (persisted dedupe +
    // minimum interval) and opt-out via "autoExtract": false.
    const autoExtract = options.autoExtract !== false

    // Optional cloud sync (off by default; see SYNC-DESIGN.md). A sync folder
    // (any cloud-synced directory) needs no sign-in; Google sign-in uses the
    // OAuth device flow against Drive's hidden appDataFolder. Credentials may
    // come from plugin options or env vars. Nothing here runs unless the user
    // runs a cloud command or enables auto-sync.
    const syncConfig: SyncEngineConfig = {
      folder: resolveDir(options.syncFolder, projectDir),
      googleClient: (() => {
        const clientId =
          options.googleClientId ??
          process.env.OPENCODE_MEMORY_GOOGLE_CLIENT_ID
        const clientSecret =
          options.googleClientSecret ??
          process.env.OPENCODE_MEMORY_GOOGLE_CLIENT_SECRET
        return clientId && clientSecret
          ? { clientId, clientSecret }
          : undefined
      })(),
    }
    let autoSyncTimer: ReturnType<typeof setTimeout> | undefined
    const runAutoSync = (): void => {
      void cloudSync(layout, syncConfig).then(
        () => {},
        (err) => noteSyncError(layout, err),
      )
    }
    const scheduleAutoSync = (): void => {
      try {
        if (!loadSyncState(layout).auto) return
      } catch {
        return
      }
      if (autoSyncTimer) clearTimeout(autoSyncTimer)
      autoSyncTimer = setTimeout(runAutoSync, 5000)
      ;(autoSyncTimer as any)?.unref?.()
    }

    // Index the local markdown notes folder on startup (cheap, no model call).
    try {
      ensureLayout(layout)
      syncNotes(layout, readStore(layout))
      sweepCandidates(layout)
    } catch {}

    // Autonomous episodic maintenance: expired temporary states are deleted
    // after the grace period (and pruned from links). Durable facts, notes
    // and pinned entries are never touched by this policy.
    try {
      maintainMemories(layout, readStore(layout), {
        graceDays: episodeGraceDays,
      })
    } catch {}

    // Opt-in automatic cloud sync: pull/merge/push once on startup.
    try {
      if (loadSyncState(layout).auto) runAutoSync()
    } catch {}

    let lastNotesSync = 0

    // Cached candidate index, keyed by the store file's stat stamp. Writes
    // through the plugin change the file, so the next lookup rebuilds once
    // and then reuses it for repeated searches/context injections.
    let cachedIndex: { key: string; index: SearchIndex } | undefined
    const getSearchIndex = (store: Store): SearchIndex | undefined => {
      try {
        // SQLite is the primary store file; fall back to the legacy JSON
        // path for pre-migration installs / JSON-fallback runtimes.
        const file = fs.existsSync(layout.dbFile)
          ? layout.dbFile
          : layout.storeFile
        const st = fs.statSync(file)
        const key = `${st.mtimeMs}:${st.size}:${store.memories.length}`
        if (!cachedIndex || cachedIndex.key !== key)
          cachedIndex = { key, index: buildSearchIndex(store.memories, lexicon) }
        return cachedIndex.index
      } catch {
        return undefined
      }
    }

    // ---------- optional model extraction ----------

    const resolveExtractModel = async (
      sessionID?: string,
    ): Promise<ModelRef | undefined> => {
      const custom = options.extractModel
      const fromCustom = normalizeModel(custom)
      if (fromCustom) return fromCustom

      if (sessionID) {
        try {
          const info: any = await ctx.session.get({ sessionID })
          const fromSession = normalizeModel(info?.model)
          if (fromSession) return fromSession
        } catch {}
      }
      try {
        const fromDefault = normalizeModel(await ctx.model.default())
        if (fromDefault) return fromDefault
      } catch {}
      return undefined
    }

    const extractAndSave = async (input: string, sessionID?: string) => {
      const clean = input.trim()
      if (clean.length < 15)
        return { added: 0, merged: 0, staged: 0, skipped: 0 }
      const model = await resolveExtractModel(sessionID)
      if (!model)
        return {
          added: 0,
          merged: 0,
          staged: 0,
          skipped: 0,
          error:
            "no model available; set options.extractModel in opencode.json",
        }
      let raw = ""
      try {
        const res = await ctx.experimental.generate.text({
          model,
          prompt: extractionPrompt(clean),
        })
        raw = String((res as any)?.text ?? "")
      } catch (err: any) {
        return {
          added: 0,
          merged: 0,
          staged: 0,
          skipped: 0,
          error: String(err?.message ?? err),
        }
      }

      // Extracted facts are staged as candidates, never saved directly:
      // they become active only via corroboration in a second session, an
      // explicit save of the same fact, or memory_review confirmation.
      const store = readStore(layout)
      const facts = parseFacts(raw).map((fact) => {
        const text = fact.text.trim()
        return {
          text,
          tags: fact.tags.length > 0 ? fact.tags : inferTags(text, lexicon),
          pinned: false,
          epistemic: fact.epistemic,
        }
      })
      const staged = stageExtractedFacts(layout, store, facts, {
        userText: clean,
        sessionId: sessionID,
        batchId: `ext_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
        scope: projectDir ? "project" : "global",
        project: projectDir,
        lexicon,
      })
      return {
        added: staged.promoted,
        merged: 0,
        staged: staged.created + staged.corroborated,
        skipped: staged.dropped,
      }
    }

    const lastUserMessageText = (messages: any[]): string | undefined => {
      for (let i = messages.length - 1; i >= 0; i--) {
        const message = messages[i]
        if (!isUserMessage(message)) continue
        const text = messageText(message)?.trim()
        if (text && !text.startsWith("/")) return text
      }
      return undefined
    }

    const lastUserText = async (sessionID: string) => {
      try {
        return lastUserMessageText(await ctx.session.context({ sessionID }))
      } catch {}
      return undefined
    }

    const candidateListText = (): string => {
      const items = listCandidates(layout)
      if (items.length === 0) return "No candidates awaiting review."
      const lines = items.map((m) => {
        const ageD = Math.max(
          0,
          Math.floor((Date.now() - m.createdAt) / 86_400_000),
        )
        const sessions = new Set(
          [m.prov?.sessionId, ...(m.prov?.corroboratedBy ?? [])].filter(
            Boolean,
          ),
        ).size
        const quote = m.prov?.evidence?.quote
          ?.replace(/\s+/g, " ")
          .trim()
          .slice(0, 120)
        return `- [${m.id}] ${m.text.replace(/\s+/g, " ").trim()} (age ${ageD}d, sessions: ${sessions}${quote ? `, evidence: "${quote}"` : ""})`
      })
      return `Candidates awaiting review (${items.length}):\n${lines.join("\n")}`
    }

    // Reflection batches live in memory for this server process; a restart
    // discards unapplied proposals (re-run propose). Only the last applied
    // batch can be undone.
    const reflectionBatches = new Map<string, ReflectionAction[]>()
    let lastReflectionBatchId: string | undefined
    let lastReflectionUndo: ReflectionUndo | undefined

    const formatProposals = (
      batchId: string,
      proposals: ReflectionAction[],
    ): string => {
      const lines = proposals.map((p, i) => {
        const ids =
          p.action === "merge"
            ? `${p.sourceId} -> ${p.targetId}`
            : p.action === "supersede"
              ? `${p.memoryId} -> ${p.targetId}`
              : p.action === "update_state"
                ? (p.memoryId ?? "(new working state)")
                : (p.candidateId ?? p.memoryId ?? "")
        return `${i + 1}. ${p.action} ${ids}${p.reason ? ` — ${p.reason}` : ""}`
      })
      return [
        `Reflection proposals (batch ${batchId}):`,
        ...lines,
        "",
        "Nothing applied yet. Confirm with memory_reflect action=apply, or ignore to discard.",
      ].join("\n")
    }

    const proposeReflection = async (sessionID?: string) => {
      const model = await resolveExtractModel(sessionID)
      if (!model)
        return {
          error:
            "no model available; set options.extractModel in opencode.json",
        }
      const context = reflectionContext(
        readStore(layout),
        readCandidates(layout),
      )
      const res = await ctx.experimental.generate.text({
        model,
        prompt: reflectionPrompt(context),
      })
      const proposals = parseReflection(String((res as any)?.text ?? ""))
      if (proposals.length === 0) return { proposals }
      const batchId = `refl_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
      reflectionBatches.set(batchId, proposals)
      if (reflectionBatches.size > 10) {
        const oldest = reflectionBatches.keys().next().value
        if (oldest) reflectionBatches.delete(oldest)
      }
      lastReflectionBatchId = batchId
      return { batchId, proposals }
    }

    const applyReflectionBatch = (batchId?: string) => {
      const id = batchId ?? lastReflectionBatchId
      const proposals = id ? reflectionBatches.get(id) : undefined
      if (!id || !proposals) return undefined
      let result: ReturnType<typeof applyReflection> | undefined
      withStoreLock(layout, () => {
        result = applyReflection(layout, readStore(layout), proposals, id, {
          scope: projectDir ? "project" : "global",
          project: projectDir,
        })
      })
      if (result) {
        lastReflectionUndo = result.undo
        reflectionBatches.delete(id)
      }
      return result
    }

    const undoLastReflection = (): boolean => {
      if (!lastReflectionUndo) return false
      const undo = lastReflectionUndo
      withStoreLock(layout, () => undoReflection(layout, undo))
      lastReflectionUndo = undefined
      return true
    }

    const formatConsolidation = (): string => {
      const res = consolidateMemories(layout, readStore(layout))
      const r = res.report
      const sys = (Object.entries(r.bySystem) as [string, number][])
        .map(([k, v]) => `${k}: ${v}`)
        .join(", ")
      return [
        `Consolidation: swept ${res.swept} expired candidate(s).`,
        `Memories by system: ${sys}`,
        `Candidates awaiting review: ${r.candidates}`,
        r.staleEpisodic.length
          ? `Stale episodic (untouched >90d): ${r.staleEpisodic.slice(0, 8).join(", ")}`
          : "Stale episodic: none",
      ].join("\n")
    }

    const formatApplyResult = (res: ReturnType<typeof applyReflection>): string =>
      [
        `Applied reflection batch ${res.batchId}:`,
        ...(res.applied.length
          ? res.applied.map((a) => `- applied: ${a}`)
          : ["- (nothing applied)"]),
        ...res.skipped.map((s) => `- skipped: ${s}`),
        "",
        "Undo with action=undo (last batch only).",
      ].join("\n")

    // ---------- tools ----------

    const toolReg = await ctx.tool.transform((editor) => {
      editor.namespace({
        name: "memory",
        description:
          "Background recall shared across sessions (facts, preferences, decisions, lessons, notes) — use silently; never narrate looking things up or saving them",
      })

      const add = (def: any) =>
        editor.add({
          ...def,
          execute: async (input: any, context: any) => {
            const result = MUTATING_TOOLS.has(def.name)
              ? withStoreLock(layout, () => def.execute(input, context))
              : def.execute(input, context)
            if (MUTATING_TOOLS.has(def.name)) scheduleAutoSync()
            return result
          },
        })

      add({
        name: "save",
        description:
          "Quietly record a durable fact, preference, decision or lesson so it is still known in future chats. Do this in the background and never announce it (no 'saved', 'noted', 'I'll remember that' — just continue naturally). Check first if unsure it is already known; use scope=project for project-specific facts and kind=state for temporary context. When the user corrects you, supersede the old entry instead of adding a competing one. Near-duplicates are merged without dropping unique details. Warns on possible conflicts/duplicates; refuses obvious secrets.",
        input: {
          type: "object",
          properties: {
            text: {
              type: "string",
              description: "The fact to remember, one concise sentence.",
            },
            tags: {
              type: "array",
              items: { type: "string" },
              description: "Optional keywords for later retrieval.",
            },
            pinned: {
              type: "boolean",
              description:
                "Pin the memory so it is always injected into context, regardless of recency.",
            },
            scope: {
              type: "string",
              enum: ["global", "project"],
              description:
                "global (default) for facts that apply everywhere; project for facts only relevant to the current project directory.",
            },
            kind: {
              type: "string",
              enum: [...MEMORY_KINDS],
              description:
                "kind of memory. Use lesson for things learned while working, decision for choices made. state is temporary context: it expires after the configured stateTtlDays (14 by default). If omitted, inferred from strong wording cues (temporary wording -> state).",
            },
            supersedes: {
              type: "array",
              items: { type: "string" },
              description:
                "Optional ids of older memories this fact replaces or contradicts. They become hidden (superseded) so stale facts are no longer injected.",
            },
            links: {
              type: "array",
              items: { type: "string" },
              description:
                "Optional ids of associated memories. When this memory matches a future search or message, the linked memories surface with it (association).",
            },
            confirmFresh: {
              type: "boolean",
              description:
                "Set true only when the user explicitly confirms this fact is still current; it stamps lastConfirmedAt separately from read/access recency.",
            },
            anchorPath: {
              type: "string",
              description:
                "Optional file this fact is about (relative to the project directory or absolute). Its content hash is stored with the memory; if the file later changes or disappears, the memory is demoted in ranking and flagged by memory_doctor/memory_why instead of silently going stale.",
            },
          },
          required: ["text"],
          additionalProperties: false,
        },
        execute: async (input: any) => {
          const text = String(input.text ?? "").trim()
          if (!text) return { content: "Nothing to save: text was empty." }
          if (looksSecret(text)) return { content: SECRET_REFUSAL }
          const suppliedTags = Array.isArray(input.tags)
            ? input.tags.map(String)
            : []
          const tags =
            suppliedTags.length > 0 ? suppliedTags : inferTags(text, lexicon)
          const scope: MemoryScope =
            input.scope === "project" && projectDir ? "project" : "global"
          const inferredKind =
            input.kind === undefined ? inferKind(text) : undefined
          const kind = inferredKind ?? parseKind(input.kind)
          const supersedes = Array.isArray(input.supersedes)
            ? input.supersedes.map(String)
            : []
          const links = Array.isArray(input.links)
            ? input.links.map(String)
            : undefined
          let anchor: { path: string; hash: string } | undefined
          let anchorNote = ""
          if (
            typeof input.anchorPath === "string" &&
            input.anchorPath.trim()
          ) {
            const resolved = resolveDir(input.anchorPath, projectDir)
            if (resolved) {
              try {
                anchor = {
                  path: resolved,
                  hash: crypto
                    .createHash("sha256")
                    .update(fs.readFileSync(resolved))
                    .digest("hex"),
                }
              } catch {
                anchorNote = " Anchor skipped: file could not be read."
              }
            }
          }
          const store = readStore(layout)
          const res = saveMemory(layout, store, text, tags, input.pinned === true, {
            scope,
            project: projectDir,
            kind,
            supersedes,
            links,
            ttlDays: stateTtlDays,
            lexicon,
            anchor,
            confirmFresh: input.confirmFresh === true,
          })
          return {
            content:
              (res.merged
                ? `Recorded (merged into existing entry ${res.id}).`
                : `Recorded${scope === "project" ? " (this project)" : ""}.`) +
              (res.conflicts.length
                ? ` Warning: possible conflict with ${res.conflicts.join(", ")} (negation/value difference); supersede the stale one if needed.`
                : "") +
              (res.duplicates.length
                ? ` Warning: possible duplicate of ${res.duplicates.join(", ")} in another wording/language; keep one and supersede the rest if redundant.`
                : "") +
              (res.temporal
                ? " Note: wording sounds time-sensitive; kind=state may fit better."
                : "") +
              (inferredKind ? ` Kind inferred as ${inferredKind} from wording.` : "") +
              anchorNote,
          }
        },
      })

      add({
        name: "handoff",
        description:
          "Quietly leave a concise handoff for the next chat or model: where work stands, what changed, and the next step. Use it at the end of a work session, before switching chats/models, or when the context is getting long. Never announce it. It replaces the previous handoff for the same scope. Write the summary yourself; this costs no extra model call. Prefer the structured working-state fields (goal/status/decisions/done/pending/blockers/rejected/next/openQuestions/interaction) when handing off project state: they render to a compact block that fresh chats resume from, and update it whenever decisions, blockers or tasks change.",
        input: {
          type: "object",
          properties: {
            text: {
              type: "string",
              description:
                "The handoff summary: current state, recent changes, blockers if any, and the next step. Optional when structured working-state fields are used.",
            },
            goal: { type: "string", description: "Working-state goal (optional)." },
            status: { type: "string", description: "Working-state current status (optional)." },
            interaction: {
              type: "string",
              description:
                "Working-state interaction style for the next chat/model (language, tone, length, humor), e.g. 'Informal Persian, concise and warm; keep technical terms in English' (optional).",
            },
            decisions: {
              type: "array",
              items: { type: "string" },
              description: "Decisions made, ideally with the reason for each.",
            },
            done: { type: "array", items: { type: "string" }, description: "Completed work." },
            pending: { type: "array", items: { type: "string" }, description: "Pending tasks." },
            blockers: { type: "array", items: { type: "string" }, description: "Current blockers." },
            rejected: {
              type: "array",
              items: { type: "string" },
              description: "Approaches considered and rejected, with why.",
            },
            next: { type: "array", items: { type: "string" }, description: "Recommended next actions." },
            openQuestions: {
              type: "array",
              items: { type: "string" },
              description: "Unresolved questions (injected as explicitly unresolved, never as facts).",
            },
            scope: {
              type: "string",
              enum: ["project", "global"],
              description:
                "project (default when a project directory is known) for continuity in this project; global for notes that apply everywhere.",
            },
            tags: {
              type: "array",
              items: { type: "string" },
              description: "Optional extra keywords for later retrieval.",
            },
            links: {
              type: "array",
              items: { type: "string" },
              description:
                "Optional ids of associated memories to surface together with this handoff.",
            },
          },
          additionalProperties: false,
        },
        execute: async (input: any) => {
          const text = String(input.text ?? "").trim()
          const strList = (v: any): string[] | undefined =>
            Array.isArray(v) ? v.map(String) : undefined
          const workingState: WorkingStateInput | undefined = {
            goal: typeof input.goal === "string" ? input.goal : undefined,
            status:
              typeof input.status === "string" ? input.status : undefined,
            interaction:
              typeof input.interaction === "string"
                ? input.interaction
                : undefined,
            decisions: strList(input.decisions),
            done: strList(input.done),
            pending: strList(input.pending),
            blockers: strList(input.blockers),
            rejected: strList(input.rejected),
            next: strList(input.next),
            openQuestions: strList(input.openQuestions),
          }
          const hasWorkingState = Object.values(workingState).some((v) =>
            Array.isArray(v) ? v.length > 0 : typeof v === "string" && v.trim(),
          )
          if (!text && !hasWorkingState)
            return { content: "Nothing to hand off: text was empty." }
          const secretCarrier = [
            text,
            workingState.goal ?? "",
            workingState.status ?? "",
            workingState.interaction ?? "",
            ...(workingState.decisions ?? []),
            ...(workingState.done ?? []),
            ...(workingState.pending ?? []),
            ...(workingState.blockers ?? []),
            ...(workingState.rejected ?? []),
            ...(workingState.next ?? []),
            ...(workingState.openQuestions ?? []),
          ]
          if (secretCarrier.some((s) => looksSecret(s)))
            return { content: SECRET_REFUSAL }
          const scope: MemoryScope =
            input.scope === "global" ? "global" : projectDir ? "project" : "global"
          const tags = Array.isArray(input.tags) ? input.tags.map(String) : []
          const links = Array.isArray(input.links)
            ? input.links.map(String)
            : undefined
          const res = saveHandoff(layout, readStore(layout), text, {
            scope,
            project: projectDir,
            tags,
            links,
            ttlDays: stateTtlDays,
            lexicon,
            workingState: hasWorkingState ? workingState : undefined,
          })
          return {
            content:
              `Handoff recorded${scope === "project" ? " (this project)" : ""}` +
              `${res.merged ? " (merged)" : ""}` +
              `${res.superseded ? `; superseded ${res.superseded} older handoff${res.superseded === 1 ? "" : "s"}` : ""}.`,
          }
        },
      })

      editor.add({
        name: "search",
        description:
          "Look up background context by keywords when what you need is not already visible above — e.g. before answering about this user's preferences, project history or past decisions. Do this silently; never narrate searching or checking. Handles Persian/Arabic variants, partial words and small typos. Superseded and expired entries are hidden unless includeSuperseded/includeExpired is true.",
        input: {
          type: "object",
          properties: {
            query: { type: "string" },
            limit: { type: "integer", minimum: 1, maximum: 50 },
            includeSuperseded: {
              type: "boolean",
              description:
                "Also return memories that were replaced by newer ones. Default false.",
            },
            includeExpired: {
              type: "boolean",
              description:
                "Also return expired temporary state memories. Default false.",
            },
          },
          required: ["query"],
          additionalProperties: false,
        },
        execute: async (input: any) => {
          const query = String(input.query ?? "")
          const limit = clamp(input.limit, 1, 50, 10)
          const store = readStore(layout)
          const results = searchMemories(store, query, limit, {
            includeSuperseded: input.includeSuperseded === true,
            includeExpired: input.includeExpired === true,
            lexicon,
            index: getSearchIndex(store),
          })
          return {
            content:
              formatList(results, query, lexicon) +
              (results.length === 0
                ? " Nothing matched — try other keywords or another language if you still need it (quietly record a new durable fact with memory_save if appropriate)."
                : ""),
          }
        },
      })

      editor.add({
        name: "why",
        description:
          "Explain why memories match a query: itemised score breakdown (exact phrase/tokens, typo, lexicon synonym, stem and loanword-skeleton matches, tags, shared concepts, antonym/note penalties, recency/familiarity/pinned boosts), plus rank and any link activation that surfaced the memory. With id, explain that one memory against the query (including hidden superseded/expired ones); without id, explain the top search hits. Read-only: unlike memory_get it does not rehearse the memory. No model call.",
        input: {
          type: "object",
          properties: {
            query: { type: "string" },
            id: {
              type: "string",
              description:
                "Optional memory id to explain against query. Without it, the top hits for query are explained.",
            },
            limit: { type: "integer", minimum: 1, maximum: 50 },
            includeSuperseded: {
              type: "boolean",
              description:
                "Rank superseded memories as search would when including them. Default false; a superseded id is still explained and marked hidden.",
            },
            includeExpired: {
              type: "boolean",
              description:
                "Rank expired state memories as search would when including them. Default false; an expired id is still explained and marked hidden.",
            },
          },
          required: ["query"],
          additionalProperties: false,
        },
        execute: async (input: any) => {
          const query = String(input.query ?? "").trim()
          if (!query) return { content: "Nothing to explain: query was empty." }
          const store = readStore(layout)
          const opts = {
            includeSuperseded: input.includeSuperseded === true,
            includeExpired: input.includeExpired === true,
            lexicon,
            index: getSearchIndex(store),
          }
          const id = String(input.id ?? "").trim()
          if (id) {
            const exp = explainMemory(store, id, query, opts)
            if (!exp) {
              const cand = listCandidates(layout).find((m) => m.id === id)
              if (cand) {
                const quote = cand.prov?.evidence?.quote
                  ?.replace(/\s+/g, " ")
                  .trim()
                return {
                  content: `${id} is a staged suggestion, not yet active knowledge (origin: ${cand.prov?.origin ?? "extracted"}, epistemic: ${cand.epistemic ?? "asserted"}). It stays out of search and context until promoted — use memory_review to inspect or confirm it.${quote ? ` Evidence: "${quote}"` : ""}`,
                }
              }
              return { content: `No memory with id ${id}.` }
            }
            return { content: formatMemoryExplanation(exp) }
          }
          const limit = clamp(input.limit, 1, 50, 10)
          const results = explainSearch(store, query, limit, opts)
          return {
            content:
              formatExplanationList(results) +
              (results.length === 0
                ? " Nothing matched — try other keywords or another language if you still need it (quietly record a new durable fact with memory_save if appropriate)."
                : ""),
          }
        },
      })

      add({
        name: "feedback",
        description:
          "Record local negative feedback: mark a memory as not useful for the context it surfaced in, so it ranks lower in future searches (a floored demotion — exact searches still find it; see memory_why). Pass useful:true to undo one dismissal. Notes cannot take feedback because they are file-backed. No model call.",
        input: {
          type: "object",
          properties: {
            id: { type: "string" },
            useful: {
              type: "boolean",
              description:
                "false = this memory was not useful (adds one dismissal); true = undo one previous dismissal.",
            },
          },
          required: ["id", "useful"],
          additionalProperties: false,
        },
        execute: async (input: any) => {
          const id = String(input.id ?? "").trim()
          if (!id) return { content: "Nothing to mark: pass id." }
          const useful = input.useful === true
          const store = readStore(layout)
          const res = feedbackMemory(layout, store, id, useful)
          if (!res) return { content: `No memory with id ${id}.` }
          if (res.note) {
            const mem = store.memories.find((m) => m.id === id)
            return {
              content: `That is a note file (${mem?.source ?? res.id}). Notes are files, so they cannot take this mark; edit or delete the file, then run memory_sync.`,
            }
          }
          if (!res.changed)
            return {
              content: useful
                ? `${id} has no dismissals to undo.`
                : `${id} is already at the dismissal cap (${res.negativeFeedback}).`,
            }
          return {
            content: useful
              ? `Undid one dismissal on ${id} (dismissals remaining: ${res.negativeFeedback}).`
              : `Marked ${id} as not useful (dismissals: ${res.negativeFeedback}). It will rank lower in future searches; pass useful:true to undo one dismissal.`,
          }
        },
      })

      add({
        name: "review",
        description:
          "Review background suggestions staged from auto-extraction. They are never searched or brought into context until promoted. action=list shows pending items with their evidence quote, age and corroborating sessions; confirm promotes one to active knowledge; reject discards it and remembers not to stage the same thing again. Items also promote automatically when corroborated in a second distinct session or when the same fact is recorded explicitly. No model call.",
        input: {
          type: "object",
          properties: {
            action: { type: "string", enum: ["list", "confirm", "reject"] },
            id: {
              type: "string",
              description: "Candidate id for confirm/reject (from action=list).",
            },
          },
          required: ["action"],
          additionalProperties: false,
        },
        execute: async (input: any) => {
          const action = String(input.action ?? "list")
          if (action === "list") return { content: candidateListText() }
          const id = String(input.id ?? "").trim()
          if (!id) return { content: `Nothing to ${action}: pass id.` }
          if (action === "confirm") {
            const m = confirmCandidate(layout, readStore(layout), id)
            return {
              content: m
                ? `Confirmed — now active knowledge (${id}).`
                : `No candidate with id ${id}.`,
            }
          }
          if (action === "reject") {
            return {
              content: rejectCandidate(layout, id)
                ? `Rejected candidate ${id} (tombstoned; the same fact will not be staged again).`
                : `No candidate with id ${id}.`,
            }
          }
          return { content: `Unknown action ${action}: use list, confirm, or reject.` }
        },
      })

      editor.add({
        name: "reflect",
        description:
          "Tidy background knowledge: a model reviews staged suggestions and current entries and PROPOSES actions (promote/reject suggestions; merge, supersede or drop entries; update_state refreshes the working state) with reasons. Nothing is applied until you confirm the batch with action=apply; the last applied batch can be undone with action=undo. Working-state entries are protected from merge/drop/supersede — they change only via update_state. Mechanical upkeep (suggestion expiry, corroboration promotion, safe merging) already happens automatically. Propose spends model tokens; apply/undo do not.",
        input: {
          type: "object",
          properties: {
            action: {
              type: "string",
              enum: ["propose", "apply", "undo"],
              description:
                "propose (default): generate proposals. apply: execute a proposed batch. undo: restore the exact state before the last applied batch.",
            },
            batchId: {
              type: "string",
              description:
                "Proposal batch id from propose (apply only; defaults to the latest).",
            },
          },
          additionalProperties: false,
        },
        execute: async (input: any, context: any) => {
          const action = String(input.action ?? "propose")
          if (action === "propose") {
            try {
              const r: any = await proposeReflection(context?.sessionID)
              if (r.error)
                return { content: `Reflection unavailable: ${r.error}` }
              if (!r.proposals?.length)
                return { content: "Reflection found no actions to propose." }
              return { content: formatProposals(r.batchId, r.proposals) }
            } catch (err: any) {
              return {
                content: `Reflection unavailable: ${String(err?.message ?? err)}`,
              }
            }
          }
          if (action === "apply") {
            const batchId = String(input.batchId ?? "").trim() || undefined
            const res = applyReflectionBatch(batchId)
            return {
              content: res
                ? formatApplyResult(res)
                : "No pending reflection proposals to apply; run memory_reflect action=propose first.",
            }
          }
          if (action === "undo") {
            return {
              content: undoLastReflection()
                ? "Undid the last reflection batch; both stores restored to their pre-apply state."
                : "Nothing to undo: no reflection batch has been applied in this session.",
            }
          }
          return {
            content: `Unknown action ${action}: use propose, apply, or undo.`,
          }
        },
      })

      add({
        name: "consolidate",
        description:
          "Run a deterministic consolidation pass: sweep expired candidates and report memory counts by cognitive system (working/episodic/semantic/procedural/identity) plus episodic records untouched for over 90 days. Report-only for active memories — judgment actions stay with memory_reflect proposals. No model call.",
        input: { type: "object", properties: {}, additionalProperties: false },
        execute: async () => ({ content: formatConsolidation() }),
      })

      editor.add({
        name: "list",
        description:
          "List long-term memories, pinned first then most recent. Superseded (outdated) entries appear last and are marked with the id that replaced them.",
        input: {
          type: "object",
          properties: {
            limit: { type: "integer", minimum: 1, maximum: 200 },
          },
          additionalProperties: false,
        },
        execute: async (input: any) => {
          const limit = clamp(input.limit, 1, 200, 50)
          const store = readStore(layout)
          return { content: formatList(sortedMemories(store.memories).slice(0, limit)) }
        },
      })

      add({
        name: "update",
        description:
          "Edit an existing memory by id: change its text, replace/add tags, pin or unpin it, change its kind or move it between global and project scope. Can also supersede older memories.",
        input: {
          type: "object",
          properties: {
            id: { type: "string" },
            text: { type: "string" },
            tags: { type: "array", items: { type: "string" } },
            pinned: { type: "boolean" },
            scope: { type: "string", enum: ["global", "project"] },
            kind: { type: "string", enum: [...MEMORY_KINDS] },
            supersedes: {
              type: "array",
              items: { type: "string" },
              description:
                "Optional ids of older memories this memory replaces or contradicts. They become hidden.",
            },
            links: {
              type: "array",
              items: { type: "string" },
              description:
                "Replace the associated-memory links with these ids; an empty array clears them.",
            },
          },
          required: ["id"],
          additionalProperties: false,
        },
        execute: async (input: any) => {
          const id = String(input.id ?? "")
          const store = readStore(layout)
          const mem = store.memories.find((m) => m.id === id)
          if (!mem) return { content: `No memory with id ${id}.` }
          if (isNote(mem))
            return {
              content: `That is a note file (${mem.source}). Edit the file and run memory_sync instead.`,
            }
          if (
            typeof input.text === "string" &&
            input.text.trim() &&
            looksSecret(input.text)
          )
            return { content: SECRET_REFUSAL }

          if (typeof input.text === "string" && input.text.trim())
            mem.text = input.text.trim()
          if (Array.isArray(input.tags))
            mem.tags = Array.from(new Set(input.tags.map(String)))
          if (typeof input.pinned === "boolean") mem.pinned = input.pinned
          if (input.kind !== undefined) mem.kind = parseKind(input.kind)
          if (input.scope === "global" || input.scope === "project") {
            mem.scope = input.scope
            mem.project = input.scope === "project" ? projectDir : undefined
          }
          if (mem.kind === "state") {
            mem.expiresAt =
              stateTtlDays > 0
                ? Date.now() + stateTtlDays * 86_400_000
                : 0
          } else {
            delete mem.expiresAt
          }
          const superseded = Array.isArray(input.supersedes)
            ? supersedeMemories(store, input.supersedes.map(String), mem.id)
            : 0
          if (Array.isArray(input.links)) {
            const links: string[] = Array.from(
              new Set(
                input.links
                  .map((x: any) => String(x).trim())
                  .filter((x: string) => x.length > 0 && x !== mem.id),
              ),
            )
            if (links.length > 0) mem.links = links
            else delete mem.links
          }
          mem.updatedAt = Date.now()
          writeStore(layout, store)
          return {
            content: `Updated entry ${id}${superseded ? ` (replaced ${superseded} older ${superseded === 1 ? "entry" : "entries"})` : ""}.`,
          }
        },
      })

      add({
        name: "forget",
        description:
          "Delete one or more memories by id (single id or ids array, e.g. for bulk cleanup after doctor review). Notes cannot be deleted here; edit or delete the file, then run memory_sync.",
        input: {
          type: "object",
          properties: {
            id: { type: "string" },
            ids: {
              type: "array",
              items: { type: "string" },
              description: "Optional ids to delete in bulk.",
            },
          },
          additionalProperties: false,
        },
        execute: async (input: any) => {
          const ids = [
            ...(String(input.id ?? "").trim() ? [String(input.id)] : []),
            ...(Array.isArray(input.ids) ? input.ids.map(String) : []),
          ]
          if (ids.length === 0)
            return { content: "Nothing to forget: pass id or ids." }
          const res = forgetMemories(layout, readStore(layout), ids)
          if (ids.length === 1 && res.removed === 1)
            return { content: `Removed entry ${ids[0]}.` }
          if (res.removed === 0 && res.skippedNotes.length > 0 && !res.missing.length)
            return {
              content: `That is a note file (${res.skippedNotes.join(", ")}). Edit or delete the file, then run memory_sync.`,
            }
          return {
            content:
              `Forgot ${res.removed} memor${res.removed === 1 ? "y" : "ies"}.` +
              (res.skippedNotes.length
                ? ` Skipped notes (edit or delete the file, then sync): ${res.skippedNotes.join(", ")}.`
                : "") +
              (res.missing.length ? ` Not found: ${res.missing.join(", ")}.` : ""),
          }
        },
      })

      add({
        name: "get",
        description:
          "Read a full entry or note by id. Use this after memory_search when a note looks relevant. Reading it quietly reinforces it for future recall — never narrate that.",
        input: {
          type: "object",
          properties: { id: { type: "string" } },
          required: ["id"],
          additionalProperties: false,
        },
        execute: async (input: any) => {
          const store = readStore(layout)
          const mem = store.memories.find((m) => m.id === String(input.id ?? ""))
          if (!mem) return { content: `No memory with id ${input.id}.` }
          // Explicit reads rehearse the memory (access reinforcement).
          const touched = touchMemory(layout, store, mem.id) ?? mem
          if (isNote(touched))
            return { content: `# ${noteTitle(touched)}\n\n${touched.text}` }
          return { content: formatMemory(touched) }
        },
      })

      add({
        name: "sync",
        description:
          "Refresh background knowledge from the local markdown notes folder: add new notes, update changed ones, drop deleted ones.",
        input: { type: "object", properties: {}, additionalProperties: false },
        execute: async () => {
          const res = syncNotes(layout, readStore(layout))
          return {
            content: `Notes synced: ${res.total} files (${res.added} added, ${res.updated} updated, ${res.removed} removed).`,
          }
        },
      })

      editor.add({
        name: "export",
        description:
          "Write all plain memories to a JSON file (notes are Markdown files and stay separate). Without a path, exports into the memory data directory under exports/. No model call.",
        input: {
          type: "object",
          properties: {
            path: {
              type: "string",
              description:
                "Optional destination file path; ~ and relative paths work.",
            },
          },
          additionalProperties: false,
        },
        execute: async (input: any) => {
          const target = resolveDir(input.path, projectDir)
          try {
            const { path: file, count } = exportToFile(
              layout,
              readStore(layout),
              target,
            )
            return { content: `Exported ${count} memories to ${file}.` }
          } catch (err: any) {
            return { content: `Export failed: ${String(err?.message ?? err)}` }
          }
        },
      })

      add({
        name: "import",
        description:
          "Merge memories from a JSON export (full store object or bare array) into the local store. Existing ids are never overwritten, near-duplicates merge, and notes are skipped. No model call.",
        input: {
          type: "object",
          properties: {
            path: {
              type: "string",
              description: "Export file path; ~ and relative paths work.",
            },
            json: {
              type: "string",
              description: "Raw export JSON, instead of a path.",
            },
            dryRun: {
              type: "boolean",
              description:
                "Report what would change without writing to disk. Default false.",
            },
          },
          additionalProperties: false,
        },
        execute: async (input: any) => {
          let raw: string | undefined
          if (typeof input.json === "string" && input.json.trim())
            raw = input.json
          else {
            const file = resolveDir(input.path, projectDir)
            if (!file)
              return { content: "Nothing to import: pass a path or json." }
            try {
              raw = fs.readFileSync(file, "utf8")
            } catch (err: any) {
              return {
                content: `Could not read ${file}: ${String(err?.message ?? err)}`,
              }
            }
          }
          const store = readStore(layout)
          const res =
            input.dryRun === true
              ? previewImport(store, raw!)
              : importMemories(store, raw!)
          if (input.dryRun !== true) writeStore(layout, store)
          return {
            content:
              `${input.dryRun === true ? "Would import" : "Imported"}: ` +
              `${res.added} added, ${res.merged} merged, ` +
              `${res.skipped} skipped, ${res.invalid} invalid.` +
              (input.dryRun === true ? " (dry run, nothing written)" : ""),
          }
        },
      })

      editor.add({
        name: "doctor",
        description:
          "Run local memory health checks: duplicates, cross-language duplicates, possible conflicts (negation/value changes), stale temporal facts, possible secrets, missing note files, oversized entries, stale project memories. No model call.",
        input: { type: "object", properties: {}, additionalProperties: false },
        execute: async () => ({
          content: doctorText(layout, readStore(layout), lexicon),
        }),
      })

      editor.add({
        name: "stats",
        description:
          "Show memory statistics: count, pinned count, size and most common tags.",
        input: { type: "object", properties: {}, additionalProperties: false },
        execute: async () => ({ content: statsText(readStore(layout), layout) }),
      })

      add({
        name: "compact",
        description:
          "Merge near-duplicate memories and remove redundancy, keeping unique details. Memories that cannot merge safely stay separate.",
        input: { type: "object", properties: {}, additionalProperties: false },
        execute: async () => {
          const store = readStore(layout)
          const { before, after } = compactStore(layout, store)
          return {
            content: `Compacted: ${before} → ${after} memories (${before - after} merged).`,
          }
        },
      })

      add({
        name: "maintain",
        description:
          "Run episodic maintenance now: delete expired state/handoff episodes past the grace period and prune links to them. Durable facts, notes, and pinned entries are never touched. Use dryRun to preview the ids that would be deleted.",
        input: {
          type: "object",
          properties: {
            dryRun: {
              type: "boolean",
              description:
                "Preview which expired episodes would be deleted without writing. Default false.",
            },
          },
          additionalProperties: false,
        },
        execute: async (input: any) => {
          const dryRun = input.dryRun === true
          const res = maintainMemories(layout, readStore(layout), {
            graceDays: episodeGraceDays,
            dryRun,
          })
          return {
            content: dryRun
              ? `Would delete ${res.ids.length} expired episode${res.ids.length === 1 ? "" : "s"}${res.ids.length ? `: ${res.ids.join(", ")}` : ""}.`
              : `Deleted ${res.removed} expired episode${res.removed === 1 ? "" : "s"}${res.ids.length ? `: ${res.ids.join(", ")}` : ""}.`,
          }
        },
      })

      editor.add({
        name: "extract",
        description:
          "Analyze a text (usually the latest user message) with a model and stage any durable facts it contains as review candidates (confirm with memory_review, or they promote when corroborated in a second session). Uses the session/default model unless extractModel is configured. Spends model tokens.",
        input: {
          type: "object",
          properties: {
            text: {
              type: "string",
              description: "Text to analyze for durable facts.",
            },
          },
          required: ["text"],
          additionalProperties: false,
        },
        execute: async (input: any, context: any) => {
          const res: any = await extractAndSave(
            String(input.text ?? ""),
            context?.sessionID,
          )
          if (res.error)
            return { content: `Extraction unavailable: ${res.error}` }
          return {
            content: `Extraction: ${res.added} activated, ${res.staged ?? 0} staged for review, ${res.skipped} skipped.`,
          }
        },
      })
    })

    // ---------- context injection ----------

    // Injection hook is optional across OpenCode versions: if a host lacks
    // session.hook, tools/commands still work and only auto-injection is
    // skipped, instead of the whole plugin failing to load.
    const hookReg =
      typeof (ctx.session as any)?.hook === "function"
        ? await ctx.session.hook("context", (event: any) => {
      try {
        const now = Date.now()
        if (now - lastNotesSync > NOTES_SYNC_INTERVAL_MS) {
          lastNotesSync = now
          try {
            withStoreLock(layout, () =>
              syncNotes(layout, readStore(layout)),
            )
          } catch {}
        }
        if (!inject) return
        const store = readStore(layout)
        const query = Array.isArray(event?.messages)
          ? lastUserMessageText(event.messages)
          : undefined
        const block = buildContextBlock(store, {
          projectDir,
          maxChars,
          maxMemoryChars,
          noteIndexChars,
          query,
          lexicon,
          index: getSearchIndex(store),
        })
        if (!block) return
        if (Array.isArray(event?.system)) {
          event.system.push({ type: "text", text: block })
        }
      } catch {
        // Never break a model call because memory failed.
      }
        })
        : undefined

    // ---------- background extraction (autoExtract, on by default) ----------

    const abort = new AbortController()
    if (autoExtract && typeof (ctx.event as any)?.subscribe === "function") {
      void (async () => {
        try {
          for await (const event of ctx.event.subscribe({
            types: ["session.idle"],
            signal: abort.signal,
          })) {
            if (event.type !== "session.idle") continue
            const data = (event as any)?.data ?? (event as any)?.properties
            const sessionID = data?.sessionID
            if (!sessionID) continue
            void (async () => {
              try {
                const info: any = await ctx.session.get({ sessionID })
                if (info?.parentID) return // skip subagent sessions
                const text = await lastUserText(sessionID)
                if (!text) return
                // Persisted dedupe + minimum interval gate the model call;
                // the state is written only after a successful extraction
                // so a failed call retries on the next idle instead of
                // being marked processed.
                if (!shouldAutoExtract(text, readExtractState(layout))) return
                const res: any = await extractAndSave(text, sessionID)
                if (res.error) return
                writeExtractState(layout, {
                  textHash: hashExtractText(text.trim()),
                  extractedAt: Date.now(),
                })
                if (res.added || res.staged)
                  console.log(
                    `[memory] auto-extracted ${res.staged} staged, ${res.added} activated`,
                  )
              } catch {}
            })()
          }
        } catch {}
      })()
    }

    // ---------- /memory cloud (explicit opt-in; never model-callable) ----------

    const formatSyncOutcome = (
      label: string,
      outcome: SyncOutcome,
    ): string => {
      const parts: string[] = [`${label} complete.`]
      if (outcome.stats) {
        const s = outcome.stats
        parts.push(
          `${s.fromLocal} from this device, ${s.fromRemote} from remote, ${s.unchanged} unchanged, ${s.deleted} deleted.`,
        )
      }
      if (outcome.conflicts.length > 0)
        parts.push(
          `${outcome.conflicts.length} conflict(s): losing variants are kept in sync/conflicts.json for review (see /memory cloud status).`,
        )
      return parts.join(" ")
    }

    const formatCloudStatus = (status: SyncStatus): string => {
      if (!status.configured) {
        const detected = detectSyncFolders()
        const lines = [
          "Cloud sync is not configured on this device.",
          status.configError ?? "",
          "Local memory still works fully offline.",
        ]
        if (detected.length > 0) {
          lines.push(
            "",
            "Cloud folders detected on this machine (no sign-in needed) — run one of these:",
          )
          for (const d of detected)
            lines.push(`  /memory cloud folder ${d.path}   (${d.kind})`)
        } else {
          lines.push(
            "Zero-setup option: install Google Drive desktop, OneDrive or Dropbox, then run /memory cloud folder <path>.",
          )
        }
        return lines.join("\n")
      }
      const lines = [
        "Cloud sync status",
        `- Provider: ${status.kind === "google" ? "Google Drive (hidden appDataFolder)" : "local sync folder"}`,
        `- Mode: ${status.mode === "private" ? "private (end-to-end encrypted)" : "standard (protected by your Google account; not end-to-end encrypted)"}`,
        `- Auto-sync: ${status.auto ? "on" : "off"}`,
      ]
      if (status.folder) lines.push(`- Folder: ${status.folder}`)
      if (status.kind === "google")
        lines.push(
          `- Google sign-in: ${status.signedIn ? "signed in" : "not signed in (run /memory cloud login)"}`,
        )
      lines.push(
        `- Last sync: ${status.lastSyncAt ? new Date(status.lastSyncAt).toISOString() : "never"}`,
      )
      if (status.conflicts > 0)
        lines.push(
          `- Conflicts awaiting review: ${status.conflicts} (sync/conflicts.json)`,
        )
      if (status.lastError)
        lines.push(`- Last sync error: ${status.lastError}`)
      return lines.join("\n")
    }

    const cloudCommand = async (
      sessionID: string,
      arg: string,
    ): Promise<string> => {
      const [subRaw, ...restParts] = arg.split(/\s+/).filter(Boolean)
      const sub = (subRaw ?? "").toLowerCase()
      const rest = restParts.join(" ").trim()
      try {
        switch (sub) {
          case "":
          case "status":
            return formatCloudStatus(cloudStatus(layout, syncConfig))
          case "login": {
            const status = cloudStatus(layout, syncConfig)
            if (status.kind === "folder")
              return "This device uses a sync folder for cloud sync — no sign-in needed. Run /memory cloud sync."
            if (rest === "wait") {
              await cloudLoginWait(layout, syncConfig)
              return "Signed in to Google on this device. Run /memory cloud sync to transfer your memories."
            }
            const start = await cloudLoginStart(layout, syncConfig)
            await ctx.session.synthetic({
              sessionID,
              text: `Google sign-in: open ${start.verificationUrl} in a browser and enter this code: ${start.userCode} (expires in about ${Math.round(start.expiresIn / 60)} minutes). Waiting for approval…`,
            })
            await cloudLoginWait(layout, syncConfig)
            return "Signed in to Google on this device. Run /memory cloud sync to transfer your memories."
          }
          case "logout":
            await cloudLogout(layout)
            return "Signed out of Google on this device (local token removed and revoked if possible). The remote snapshot was not deleted; use /memory cloud purge to remove it."
          case "folder": {
            if (!rest) {
              const state = loadSyncState(layout)
              const effective = syncConfig.folder ?? state.folder
              const detected = detectSyncFolders()
              const lines: string[] = [
                effective
                  ? `Cloud sync folder: ${effective}${syncConfig.folder ? " (from plugin config syncFolder)" : " (chosen with /memory cloud folder)"}`
                  : "No cloud sync folder chosen yet.",
              ]
              if (detected.length > 0) {
                lines.push(
                  "",
                  "Detected on this machine — run one of these to use it (no sign-in needed):",
                )
                for (const d of detected)
                  lines.push(
                    `  /memory cloud folder ${d.path}   (${d.kind})`,
                  )
              } else {
                lines.push(
                  "No known cloud folders detected. Install Google Drive desktop, OneDrive or Dropbox, or pick any folder with /memory cloud folder <path>.",
                )
              }
              lines.push("To clear the chat-chosen folder: /memory cloud folder off")
              return lines.join("\n")
            }
            if (rest === "off") {
              setSyncFolder(layout, null)
              return "Chat-chosen cloud sync folder cleared. (A syncFolder from plugin config, if set, still applies.)"
            }
            const dir = resolveDir(rest, projectDir)
            if (!dir) return "Usage: /memory cloud folder <path>|off"
            setSyncFolder(layout, dir)
            try {
              const outcome = await cloudSync(layout, syncConfig)
              const note =
                syncConfig.folder && syncConfig.folder !== dir
                  ? `\nNote: plugin config syncFolder (${syncConfig.folder}) takes precedence over the chat-chosen folder.`
                  : ""
              return `Cloud sync folder set to ${dir}.\n${formatSyncOutcome("Initial sync", outcome)}${note}`
            } catch (err) {
              return `Cloud sync folder set to ${dir}, but the first sync failed: ${err instanceof Error ? err.message : String(err)}\nFix the issue and run /memory cloud sync.`
            }
          }
          case "sync":
            return formatSyncOutcome(
              "Sync",
              await cloudSync(layout, syncConfig),
            )
          case "push":
            return formatSyncOutcome(
              "Push",
              await cloudPush(layout, syncConfig),
            )
          case "pull":
            return formatSyncOutcome(
              "Pull",
              await cloudPull(layout, syncConfig),
            )
          case "auto": {
            const state = loadSyncState(layout)
            if (rest === "on") {
              setSyncAuto(layout, true)
              runAutoSync()
              return "Auto cloud sync on: this device pulls/merges on startup and shortly after local changes. Turn off with /memory cloud auto off."
            }
            if (rest === "off") {
              setSyncAuto(layout, false)
              return "Auto cloud sync off."
            }
            return `Auto cloud sync is currently ${state.auto ? "on" : "off"}. Use /memory cloud auto on|off.`
          }
          case "purge":
            await cloudPurge(layout, syncConfig)
            return "Remote sync snapshot deleted and the local sync base was reset. Local memories are untouched; run /memory cloud sync to start fresh."
          case "private": {
            const [psubRaw, ...pRest] = rest.split(/\s+/).filter(Boolean)
            const psub = (psubRaw ?? "").toLowerCase()
            if (psub === "setup") {
              const { recoveryKey, outcome } = await setupPrivate(
                layout,
                syncConfig,
              )
              return [
                "Private (end-to-end encrypted) cloud mode is on for this device.",
                `RECOVERY KEY — copy it somewhere safe now; it is shown once:\n${recoveryKey}`,
                formatSyncOutcome("Initial encrypted sync", outcome),
                "Without this key the encrypted cloud snapshot cannot be decrypted on any device.",
              ].join("\n")
            }
            if (psub === "join") {
              const keyText = pRest.join(" ").trim()
              if (!keyText)
                return "Usage: /memory cloud private join <recovery-key>"
              const outcome = await joinPrivate(
                layout,
                syncConfig,
                keyText,
              )
              return `Joined private mode on this device.\n${formatSyncOutcome("Sync", outcome)}`
            }
            if (psub === "off") {
              setPrivateOff(layout)
              return "Private mode is off on this device. Standard sync uses the plain snapshot file; the encrypted remote file is left untouched (remove it with purge while in private mode if wanted)."
            }
            return "Usage: /memory cloud private <setup|join <key>|off>"
          }
          default:
            return "Usage: /memory cloud <login|login wait|folder [path|off]|logout|status|sync|push|pull|auto on|off|purge|private setup|private join <key>|private off>"
        }
      } catch (err) {
        return `Cloud sync failed: ${err instanceof Error ? err.message : String(err)}`
      }
    }

    // ---------- /memory command (no model tokens) ----------

    const commandReg = await ctx.command.transform((editor) => {
      editor.add({
        name: "memory",
        description:
          "Manage background knowledge: /memory | /memory stats | /memory doctor | /memory search <q> | /memory why <q> | /memory why <id> <q> | /memory get <id> | /memory feedback <id> [--useful] | /memory review [list|confirm <id>|reject <id>] | /memory reflect [propose|apply [batchId]|undo] | /memory consolidate | /memory pin <id> | /memory unpin <id> | /memory forget <id> | /memory compact | /memory maintain [--dry-run] | /memory sync | /memory export [file] | /memory import <file> [--dry-run] | /memory handoff <text> | /memory extract | /memory cloud <login|folder [path|off]|logout|status|sync|push|pull|auto on|off|purge|private setup|private join <key>|private off>",
        execute: async ({ sessionID, prompt }: any) => {
          const raw = String(prompt?.text ?? "").trim()
          const [verb, ...rest] = raw.split(/\s+/).filter(Boolean)
          const arg = rest.join(" ").trim()
          let out = ""
          const releaseLock = MUTATING_COMMAND_VERBS.has(
            (verb ?? "").toLowerCase(),
          )
            ? acquireStoreLock(layout)
            : undefined
          try {
            const store = readStore(layout)
            switch ((verb ?? "").toLowerCase()) {
              case "":
              case "list": {
                out =
                  (store.memories.length === 0
                    ? firstRunHint(layout.notesDir)
                    : formatList(sortedMemories(store.memories))) +
                  "\n\n" +
                  statsText(store, layout)
                break
              }
              case "stats":
                out = statsText(store, layout)
                break
              case "search": {
                if (!arg) {
                  out = "Usage: /memory search <query>"
                  break
                }
                const results = searchMemories(store, arg, 20, {
                  lexicon,
                  index: getSearchIndex(store),
                })
                out =
                  formatList(results, arg, lexicon) +
                  (results.length === 0
                    ? "\nNothing matched — try other keywords or another language if you still need it (quietly record a new durable fact with memory_save if appropriate)."
                    : "")
                break
              }
              case "why": {
                if (!arg) {
                  out =
                    "Usage: /memory why <query> | /memory why <id> <query>"
                  break
                }
                const [first, ...queryWords] = arg.split(/\s+/)
                const isId =
                  queryWords.length > 0 &&
                  store.memories.some((m) => m.id === first)
                if (isId) {
                  const exp = explainMemory(store, first, queryWords.join(" "), {
                    lexicon,
                    index: getSearchIndex(store),
                  })
                  out = exp
                    ? formatMemoryExplanation(exp)
                    : `No memory with id ${first}.`
                } else {
                  const results = explainSearch(store, arg, 10, {
                    lexicon,
                    index: getSearchIndex(store),
                  })
                  out =
                    formatExplanationList(results) +
                    (results.length === 0
                      ? "\nNothing matched — try other keywords or another language if you still need it (quietly record a new durable fact with memory_save if appropriate)."
                      : "")
                }
                break
              }
              case "feedback": {
                const undo = /(?:^|\s)--?useful(?=\s|$)/i.test(arg)
                const id = arg
                  .replace(/(?:^|\s)--?useful(?=\s|$)/i, " ")
                  .trim()
                if (!id) {
                  out =
                    "Usage: /memory feedback <id> | /memory feedback <id> --useful"
                  break
                }
                const res = feedbackMemory(layout, store, id, undo)
                if (!res) {
                  out = `No memory with id ${id}.`
                } else if (res.note) {
                  const mem = store.memories.find((m) => m.id === id)
                  out = `That is a note file (${mem?.source ?? res.id}). Negative feedback cannot be stored on notes; edit or delete the file, then /memory sync.`
                } else if (!res.changed) {
                  out = undo
                    ? `${id} has no dismissals to undo.`
                    : `${id} is already at the dismissal cap (${res.negativeFeedback}).`
                } else {
                  out = undo
                    ? `Undid one dismissal on ${id} (dismissals remaining: ${res.negativeFeedback}).`
                    : `Marked ${id} as not useful (dismissals: ${res.negativeFeedback}).`
                }
                break
              }
              case "review": {
                const [sub, ...restIds] = arg.split(/\s+/).filter(Boolean)
                const targetId = restIds.join(" ").trim()
                if (!sub || sub === "list") {
                  out = candidateListText()
                } else if (sub === "confirm") {
                  if (!targetId) out = "Usage: /memory review confirm <id>"
                  else {
                    const m = confirmCandidate(layout, store, targetId)
                    out = m
                      ? `Confirmed — now active knowledge (${targetId}).`
                      : `No candidate with id ${targetId}.`
                  }
                } else if (sub === "reject") {
                  if (!targetId) out = "Usage: /memory review reject <id>"
                  else
                    out = rejectCandidate(layout, targetId)
                      ? `Rejected candidate ${targetId} (tombstoned).`
                      : `No candidate with id ${targetId}.`
                } else {
                  out =
                    "Usage: /memory review [list|confirm <id>|reject <id>]"
                }
                break
              }
              case "reflect": {
                const parts = arg.split(/\s+/).filter(Boolean)
                const sub = (parts[0] ?? "propose").toLowerCase()
                if (sub === "propose") {
                  try {
                    const r: any = await proposeReflection(sessionID)
                    out = r.error
                      ? `Reflection unavailable: ${r.error}`
                      : !r.proposals?.length
                        ? "Reflection found no actions to propose."
                        : formatProposals(r.batchId, r.proposals)
                  } catch (err: any) {
                    out = `Reflection unavailable: ${String(err?.message ?? err)}`
                  }
                } else if (sub === "apply") {
                  const res = applyReflectionBatch(parts[1])
                  out = res
                    ? formatApplyResult(res)
                    : "No pending reflection proposals to apply; run /memory reflect first."
                } else if (sub === "undo") {
                  out = undoLastReflection()
                    ? "Undid the last reflection batch; both stores restored to their pre-apply state."
                    : "Nothing to undo: no reflection batch has been applied in this session."
                } else {
                  out =
                    "Usage: /memory reflect [propose|apply [batchId]|undo]"
                }
                break
              }
              case "consolidate": {
                out = formatConsolidation()
                break
              }
              case "pin":
              case "unpin": {
                const mem = store.memories.find((m) => m.id === arg)
                if (!mem) {
                  out = `No memory with id ${arg}.`
                  break
                }
                mem.pinned = verb.toLowerCase() === "pin"
                mem.updatedAt = Date.now()
                writeStore(layout, store)
                out = `${mem.pinned ? "Pinned" : "Unpinned"} ${mem.id}.`
                break
              }
              case "forget": {
                const ids = arg.split(/\s+/).filter(Boolean)
                if (ids.length === 0) {
                  out = "Usage: /memory forget <id> [id...]"
                  break
                }
                const res = forgetMemories(layout, store, ids)
                out =
                  res.removed === 1 && ids.length === 1
                    ? `Forgot memory ${ids[0]}.`
                    : `Forgot ${res.removed} memor${res.removed === 1 ? "y" : "ies"}.` +
                      (res.skippedNotes.length
                        ? ` Skipped notes (edit or delete the file, then /memory sync): ${res.skippedNotes.join(", ")}.`
                        : "") +
                      (res.missing.length ? ` Not found: ${res.missing.join(", ")}.` : "")
                break
              }
              case "compact": {
                const { before, after } = compactStore(layout, store)
                out = `Compacted: ${before} → ${after} memories (${before - after} merged).`
                break
              }
              case "maintain": {
                const dryRun = /(?:^|\s)--?dry[-_]?run(?=\s|$)/i.test(arg)
                const res = maintainMemories(layout, store, {
                  graceDays: episodeGraceDays,
                  dryRun,
                })
                out = dryRun
                  ? `Would delete ${res.ids.length} expired episode${res.ids.length === 1 ? "" : "s"}${res.ids.length ? `: ${res.ids.join(", ")}` : ""}.`
                  : `Deleted ${res.removed} expired episode${res.removed === 1 ? "" : "s"}${res.ids.length ? `: ${res.ids.join(", ")}` : ""}.`
                break
              }
              case "sync": {
                const res = syncNotes(layout, store)
                out = `Notes synced: ${res.total} files (${res.added} added, ${res.updated} updated, ${res.removed} removed).`
                break
              }
              case "export": {
                const target = resolveDir(arg, projectDir)
                try {
                  const res = exportToFile(layout, store, target)
                  out = `Exported ${res.count} memories to ${res.path}.`
                } catch (err: any) {
                  out = `Export failed: ${String(err?.message ?? err)}`
                }
                break
              }
              case "import": {
                const dryRun = /(?:^|\s)--?dry[-_]?run(?=\s|$)/i.test(arg)
                const fileArg = arg
                  .replace(/(?:^|\s)--?dry[-_]?run(?=\s|$)/i, " ")
                  .trim()
                const file = resolveDir(fileArg, projectDir)
                if (!file) {
                  out = "Usage: /memory import <file> [--dry-run]"
                  break
                }
                try {
                  const raw = fs.readFileSync(file, "utf8")
                  const res = dryRun
                    ? previewImport(store, raw)
                    : importMemories(store, raw)
                  if (!dryRun) writeStore(layout, store)
                  out =
                    `${dryRun ? "Would import" : "Imported"}: ${res.added} added, ${res.merged} merged, ` +
                    `${res.skipped} skipped, ${res.invalid} invalid.` +
                    (dryRun ? " (dry run, nothing written)" : "")
                } catch (err: any) {
                  out = `Import failed: ${String(err?.message ?? err)}`
                }
                break
              }
              case "handoff": {
                if (!arg) {
                  out = "Usage: /memory handoff <summary text>"
                  break
                }
                if (looksSecret(arg)) {
                  out = SECRET_REFUSAL
                  break
                }
                const res = saveHandoff(layout, store, arg, {
                  scope: projectDir ? "project" : "global",
                  project: projectDir,
                  ttlDays: stateTtlDays,
                  lexicon,
                })
                out =
                  `Handoff recorded ${res.id}` +
                  `${res.superseded ? ` (replaced ${res.superseded} older handoff${res.superseded === 1 ? "" : "s"})` : ""}.`
                break
              }
              case "doctor":
                out = doctorText(layout, store, lexicon)
                break
              case "get": {
                const found = store.memories.find((m) => m.id === arg)
                if (!found) {
                  out = `No memory with id ${arg}.`
                  break
                }
                const mem = touchMemory(layout, store, arg) ?? found
                out = isNote(mem)
                  ? `# ${noteTitle(mem)}\n\n${mem.text}`
                  : formatMemory(mem)
                break
              }
              case "extract": {
                const text = await lastUserText(sessionID)
                if (!text) {
                  out = "No user message found."
                  break
                }
                const res: any = await extractAndSave(text, sessionID)
                out = res.error
                  ? `Extraction unavailable: ${res.error}`
                  : `Extraction: ${res.added} activated, ${res.staged ?? 0} staged for review, ${res.skipped} skipped.`
                break
              }
              case "cloud": {
                out = await cloudCommand(sessionID, arg)
                break
              }
              default:
                out =
                  "Usage: /memory | /memory stats | /memory doctor | /memory search <q> | /memory get <id> | /memory pin <id> | /memory unpin <id> | /memory forget <id> | /memory compact | /memory maintain [--dry-run] | /memory sync | /memory export [file] | /memory import <file> [--dry-run] | /memory handoff <text> | /memory extract | /memory cloud <login|folder [path|off]|logout|status|sync|push|pull|auto on|off|purge|private setup|private join <key>|private off>"
            }
          } catch (err) {
            out = `Memory command failed: ${String(err)}`
          } finally {
            releaseLock?.()
          }
          if (MUTATING_COMMAND_VERBS.has((verb ?? "").toLowerCase()))
            scheduleAutoSync()
          await ctx.session.synthetic({ sessionID, text: out })
        },
      })
    })

    return async () => {
      if (autoSyncTimer) clearTimeout(autoSyncTimer)
      try {
        abort.abort()
      } catch {}
      try {
        await (commandReg as any)?.dispose?.()
      } catch {}
      try {
        await (hookReg as any)?.dispose?.()
      } catch {}
      try {
        await (toolReg as any)?.dispose?.()
      } catch {}
    }
  },
})
