# Penbook 0.3.2

- Add ZIP64-backed desktop notebooks. Page ink loads on demand, and embedded PDFs are kept byte-for-byte and read in ranges.
- Add an explicit command to upgrade a legacy notebook to a verified V2 copy; the original remains untouched.
- Append checked saves, retain the last complete save after an interruption, and reject conflicting writes.

## Install or update

Download **penbook.zip**, extract it, and copy the whole `penbook` folder into your vault's `.obsidian/plugins/` folder. Keep `storage.cjs` and the bundled PDF resources. When updating, preserve your existing `data.json` settings. Reload Penbook in Obsidian. The separate assets are not a complete installation; `SHA256SUMS.txt` lists their checksums.

Desktop V2 requires local random-access storage. Mobile V2 support has not been verified and is not enabled in this release. An upgrade from V1 creates a separate V2 copy, so keep the original if you still use it on mobile.
