# Contributing

Thanks for taking the time to improve `opencode-memory-local`.

New maintainer (human or AI)? Read [HANDOFF.md](HANDOFF.md) first: it records
the current state and the decisions that should not be reopened.

## Development

```sh
bun install
bun test
bun run typecheck
```

- `src/core.ts` has no OpenCode imports and is fully unit-tested.
- `src/index.ts` wires the core into OpenCode (tools, `/memory`, context hook).
- Add a test in `test/core.test.ts` for every behavior change in the core.

## Guidelines

- Keep the plugin dependency-free at runtime except for `@opencode/plugin`.
- Do not add network calls or telemetry. Memory must stay local.
- Never log memory text or secrets.
- Prefer small, focused changes. Explain the user-visible behavior in the PR.
- Update `CHANGELOG.md` under an `Unreleased` heading for user-facing changes.
- Run the tests and type check before opening a PR; CI runs both.

## Release (maintainers)

See [RELEASE.md](RELEASE.md).
