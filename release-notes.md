# Penbook 0.3.3

- Reduce memory use when first importing PDFs of at least 64 MiB by deferring image data that the indexing pass does not need. Rendering and the embedded PDF stay unchanged.
- Recheck large legacy migration, last-page rendering, and save interruption recovery on macOS.

On the same synthetic 2,000-page, 2.15 GB PDF on macOS, peak process memory for first import decreased from 2.60 GB to 558 MB. This is a test result, not a guarantee for every PDF.

## Install or update

Download **penbook.zip**, extract it, and copy the whole `penbook` folder into your vault's `.obsidian/plugins/` folder. Keep `storage.cjs` and the bundled PDF resources. When updating, preserve your existing `data.json` settings. Reload Penbook in Obsidian. The separate assets are not a complete installation; `SHA256SUMS.txt` lists their checksums.

Desktop V2 requires local random-access storage. Mobile V2 support has not been verified and is not enabled in this release. An upgrade from V1 creates a separate V2 copy, so keep the original if you still use it on mobile.
