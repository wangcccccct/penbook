# Penbook 0.3.5

- The three standard Obsidian files are now a complete installation. Desktop notebook storage, the PDF worker, and its fonts, character maps and decoders are bundled.
- Existing notebooks still open without conversion. Explicit V1-to-V2 conversion preserves the source, and V2 PDF pages remain readable on demand.
- Removed shell-based font discovery, switched to native declarative settings, improved popout compatibility, and updated the streaming JSON dependency.
- Each of the three attached files is built from this Git tag and verified with a GitHub artifact attestation.

Requires **Obsidian 1.13.0 or later**. For a manual install or update, place `main.js`, `manifest.json` and `styles.css` in your vault’s `.obsidian/plugins/penbook/` folder and leave existing `data.json` settings intact. No other runtime files are required. V2 continues to require desktop random-access storage.
