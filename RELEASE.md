# Release checklist

Maintainer notes for publishing `opencode-memory-local`.

## One-time setup

1. Pick the GitHub owner name and run:

   ```sh
   ./scripts/set-repo.sh <github-username>
   ```

   This replaces `YOUR_GITHUB_USER` in `package.json`, `README.md` and `README.fa.md`.

2. Create an empty repository named `opencode-memory-local` on GitHub (public),
   then push:

   ```sh
   git remote add origin git@github.com:<github-username>/opencode-memory-local.git
   git push -u origin main
   ```

3. Check that CI passes on the first push.

4. Create an npm access token with **publish** permission for the
   `opencode-memory-local` package (or for all public packages), then add it to
   the GitHub repository as an Actions secret named `NPM_TOKEN`:

   **Settings → Secrets and variables → Actions → New repository secret**

   Alternatively, publish manually from a machine with Node/npm:

   ```sh
   npm login
   npm publish --access public
   ```

## Every release

1. Update the version in `package.json` (semver).
2. Add an entry to `CHANGELOG.md`.
3. Run the full check:

   ```sh
   bun install --frozen-lockfile
   bun test
   bun run typecheck
   npm pack --dry-run
   ```

4. Commit and push:

   ```sh
   git add -A
   git commit -m "release: vX.Y.Z"
   git push
   ```

5. Tag and push the tag. The `publish.yml` workflow tests the package and
   publishes it to npm:

   ```sh
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```

6. Verify:

   ```sh
   npm view opencode-memory-local version
   opencode plugin add opencode-memory-local
   ```

7. Create a GitHub release from the tag (paste the changelog section).

## Installing before npm is ready

Git installs work as soon as the repo is pushed:

```sh
opencode plugin add github:<github-username>/opencode-memory-local
```

To pin a commit or branch:

```sh
opencode plugin add github:<github-username>/opencode-memory-local#main
```

## Notes

- The npm package contains only `src/`, `README*`, `LICENSE`, `CHANGELOG.md` and
  `package.json` (see the `files` field). Tests and examples stay in the repo.
- `prepublishOnly` runs the tests and type check, so a broken build cannot be
  published manually.
- The package ships TypeScript source on purpose: OpenCode executes plugin
  TypeScript with its own runtime, and the docs recommend `"exports": { ".": "./src/index.ts" }`.
- Never commit an `.npmrc` with a token. CI uses the `NPM_TOKEN` secret.
