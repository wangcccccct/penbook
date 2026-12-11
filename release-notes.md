# Penbook 0.3.6

- Pen input consumes each coalesced sample once, keeps pressure when the tip pauses, and avoids a layout read per sample. Toggle the pen performance counter from the command palette for a local, temporary view of input-to-preview-submit time.
- Ordinary highlighters use multiply over the actual page, including overlapping strokes. The on-page preview, saved vector ink and exports use the same blending rule.
- The library and page sidebar now share search rules. Navigate to matching text objects; PDF and OCR text with no recorded bounds opens the matching page. An undo no longer loses the search summary of an unloaded V2 page.
- No notebook migration or new disk format. Existing notes, original PDFs, and settings stay intact. The same three attested files install as before.

Requires Obsidian 1.13.0 or later. Reload the plugin to activate the update.
