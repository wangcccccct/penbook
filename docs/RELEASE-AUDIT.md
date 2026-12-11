# Penbook 0.3.5 release review

This audit covers the current release; older GitHub releases remain available as history. The minAppVersion is 1.13.0 because Penbook now uses Obsidian's declarative setting definitions. No notebook format was bumped.

| Review area | Change and validation |
| --- | --- |
| Releases | The release workflow builds from a clean checkout of the version tag with the locked dependencies. It verifies GitHub artifact attestations for `main.js`, `styles.css` and `manifest.json` before uploading those three files, and no custom ZIP or checksum attachment. These same files contain the desktop storage, PDF worker, fonts, maps and decoders. The three-file test loads the actual main.js with no sidecar modules. |
| Behavior | Removed shell-based font discovery. The UI offers built-in choices and manual family names; the supported local-font permission is requested only when its menu item is selected. The explicit **Copy page link** command writes to the system clipboard; an actual user paste event provides text or image data; ink selection clipboard stays in memory. |
| Source | `npm run lint` runs Obsidian's recommended rules over the TypeScript plugin source; `npm run build` checks types. The source uses native declarative settings, owning-window DOM operations/timers where applicable, CSS classes for static styling, and keyboard events without deprecated key codes. No general-purpose shell, dynamic `require` or external source is used by plugin code. |
| CSS | Uses native scrollbars and contextual scroll hints, without scoped scrollbar vendor styles. Explicit state and CSS classes replace `:has()`; no `!important`, `display: contents` or `break-after: column` workarounds are needed. |
| Dependencies | The legacy JSON migration parser is pinned to `stream-json@3.9.0`. The lockfile also pins a patched `minimatch` for the development-only lint tree. Check both using `npm audit --registry=https://registry.npmjs.org`. |

## Behavior that remains intentional

- The library button and a file-picker dialog enumerate vault **paths** through the official API, then filter by the requested file type. The library loads only matched .penbook metadata for the search. There is no enumeration on plugin startup and no reading of unrelated vault files. Read/write operations are scoped to selected notebooks, source attachments, or explicit command outputs. Users without desktop random access can still use V1; a large file is not silently read wholesale on mobile.
- The two bundled module worker variants for PDF reading and indexing and the bundled eraser worker run locally. Embedded PDF assets, including decoders, are used offline; Penbook does not download remote code, upload documents or depend on a shell. These behaviors can still appear in a static report and should not be hidden.
- Desktop V2 deliberately uses Node filesystem operations for bounded range reads and transactional writes; the adapter must be the desktop local filesystem. V2 files created by earlier releases still open unchanged. Explicit V1 migration writes a new notebook, verifies it and retains the original.

## Reproduce

Run `npm ci --ignore-scripts`, `npm run lint`, `npm run package`, and `node tests/three-assets.mjs release/current/penbook --large`. The latter creates a synthetic 2,000-page ~2.15 GB PDF and a corresponding legacy notebook; allow several GB of scratch disk space. `npm run test:vector` and `npm run test:vector-browser` check vector output; the headless browser check requires a locally installed Chromium binary in `PENBOOK_TEST_BROWSER`. The unbundled storage tests separately exercise last-page I/O, edits, and recovery after an interrupted writer.

Once published, obtain each of the three attachments from the release and run `gh attestation verify FILE --repo wangcccccct/penbook --signer-workflow wangcccccct/penbook/.github/workflows/release.yml --source-ref refs/tags/0.3.5`. Attestations apply to exact bytes, not just a filename or checksum list.

## Official Obsidian scan on each version

From the repository root, `npm run lint` uses the [official Obsidian community ESLint plugin](https://github.com/obsidianmd/eslint-plugin) with its recommended configuration. It scans the shipped source plus `manifest.json`, `package.json`, and `LICENSE`. The generated release package, build/configuration scripts, fixtures, and tests are not plugin source and remain excluded. Desktop-only source is not excluded.

The tagged release workflow installs the committed lockfile and runs the same scan once before building or publishing. The run shows totals grouped by rule and retains a versioned `obsidian-eslint-<version>` Actions artifact (source revision, versions, summary, and diagnostics; 90 days). Errors block the release. Warnings remain visible and do not block it. That report is not added to the three Obsidian release attachments. For the same local report: `npm run lint:release -- /path/outside/the/repo`.
