# Release checklist

Maintainer notes for `opencode-memory-local`.

> **Distribution is GitHub-only.** npm publishing is explicitly out of scope
> and must not be planned or prepared unless the owner reopens that decision.
> The `publish.yml` workflow skips its npm step cleanly when no token exists;
> that is expected.

## Every release

1. Update the version in `package.json` (semver).
2. Add a `## [X.Y.Z] - YYYY-MM-DD` entry to `CHANGELOG.md`.
3. Update the README test badge to the current test count.
4. Run the full check:

   ```sh
   bun install --frozen-lockfile
   bun test
   bun run typecheck
   ```

5. Commit and push `main`:

   ```sh
   git add -A
   git commit -m "release: vX.Y.Z"
   git push origin main
   ```

6. Wait for CI to pass on `main`.
7. Create and push the tag **before** creating the release (a release cannot
   target a tag that does not exist yet):

   ```sh
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```

8. Create the GitHub release:

   ```sh
   gh release create vX.Y.Z \
     --title "vX.Y.Z — short summary" \
     --notes-file /tmp/release-notes.md
   ```

9. Update and verify the installed plugin:

   ```sh
   opencode plugin update 'github:pouya-nasiri-2008/opencode-memory-local#main'
   opencode plugin list     # run from $HOME
   opencode plugin check    # should report "<commit> (current)"
   ```

10. Verify against real data with the plugin tools (`doctor`, `stats`,
    `export`, `import` with `dryRun`) or a copy of `memories.json`. Never run
    destructive experiments on the live store.
11. Save a `state` memory describing the release and supersede the previous
    release-state memory.

## Install paths

```sh
# latest main
opencode plugin add github:pouya-nasiri-2008/opencode-memory-local

# or pin a ref
opencode plugin add github:pouya-nasiri-2008/opencode-memory-local#vX.Y.Z
```

## Notes

- The plugin ships TypeScript source on purpose; OpenCode runs it directly.
- Runtime dependencies stay limited to `@opencode/plugin` and Node built-ins.
- `prepublishOnly` still runs tests and typecheck if a manual pack is ever
  attempted; it does not publish anything.
- Never commit tokens or `.npmrc` credentials.
