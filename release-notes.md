# Penbook 0.3.4

- Handwriting now displays as real SVG paths. Pressure outlines, dashed ink and erased regions scale with the page.
- Supported PDF text and graphics display as original glyphs and paths. Embedded raster images stay raster. Scan-only pages and pages with unsupported operators, fonts or excessive vector complexity automatically use the existing PDF.js canvas renderer.
- The original PDF remains byte-for-byte unchanged. V2 opens pages by range; no conversion or migration is required for existing V2 notebooks.

## Install or update

Download **penbook.zip**, extract it, and copy the entire `penbook` folder into your vault's `.obsidian/plugins/` folder. Preserve your existing `data.json` settings. Keep `storage.cjs` and the bundled PDF assets, then reload the plugin. The standalone assets are not a complete installation. `SHA256SUMS.txt` lists asset checksums.

Desktop V2 requires local random-access storage; mobile V2 remains unavailable. Existing legacy notebooks are unaffected. An explicit V1-to-V2 upgrade keeps the original.
