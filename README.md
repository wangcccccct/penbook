# Penbook

[English](README.md) | [简体中文](README.zh-CN.md)

**A Goodnotes-inspired handwriting experience for Obsidian.**

Independently implemented from scratch. Not affiliated with or endorsed by Goodnotes.

Penbook is a local handwriting notebook plugin for Obsidian desktop and Android tablets. It supports pressure input from the S Pen through Pointer Events and does not rely on online services at runtime. Each notebook is a self-contained `.penbook` file that stores strokes, pages, images, and the original PDF.

The interface follows Obsidian theme variables and adapts to light and dark themes. Icons use the regular Phosphor Icons style; rounded-rectangle and laser-pointer symbols are drawn separately. No remote icon fonts are used.

The toolbar has two rows: primary tools above and a rounded settings bar for the current tool below. Both rows support touch swipes, horizontal trackpad scrolling, and the mouse wheel. The toolbar includes pen styles, three preset widths, custom width, current and recent colors, page navigation, search, selection, drawing, PDF annotation, export, and page options.

## Screenshots

<p align="center">
  <img src="screenshots/01-writing-canvas.png" alt="Penbook writing canvas" width="49%" />
  <img src="screenshots/02-page-thumbnails.png" alt="Penbook page thumbnails" width="49%" />
</p>
<p align="center">
  <img src="screenshots/03-sticky-note.png" alt="Penbook sticky note" width="49%" />
  <img src="screenshots/04-object-selection.png" alt="Penbook object selection" width="49%" />
</p>
<p align="center">
  <img src="screenshots/05-writing.png" alt="Penbook writing" width="49%" />
  <img src="screenshots/06-overall.png" alt="Penbook toolbar overview" width="49%" />
</p>

## Getting started

- Requires Obsidian **1.13.0** or later. Download **main.js, styles.css and manifest.json** from [GitHub Releases](https://github.com/wangcccccct/penbook/releases). Place them in your vault’s `.obsidian/plugins/penbook/` directory; leave your existing `data.json` intact. No other runtime files are needed.
- Enable **Penbook** under Obsidian Settings → Community plugins.
- Click the pen icon in the left ribbon or run the Penbook command to create a notebook.
- The default notebook folder is `手写笔记/`; you can change it in plugin settings.
- Write with an S Pen or mouse. Touch pans by default, and two-finger gestures zoom. Finger writing can be enabled in the toolbar menu.
- If the operating system reports the pen side button or eraser end through Pointer Events, Penbook temporarily switches to the eraser.
- Draw a line, circle or oval, rectangle, or triangle and hold the pen briefly. After it snaps, circle the center to rotate or drag inward/outward to resize. Lifting keeps the last displayed pose without moving the writing area. Uncertain shapes stay as ink.
- Enable **涂划擦除** in Penbook settings to erase with the writing pen. Scratch back and forth over a solid handwritten stroke and lift to erase the touched stroke. By default this is off; it does not erase with mouse or finger input.
- Use the lasso to select objects. Drag the selection to move it or its lower-right handle to resize it. The selection toolbar includes rotation, opacity, grouping, locking, layer order, and moving objects between pages.
- Use the text tool to edit existing text or add a text field. The visible system text field supports built-in input methods, and Apple Pencil Scribble if iPadOS and the Obsidian host provide it. Use the object’s edit action to edit it from another tool. The table editor supports cell contents and row/column counts. In reading or hand mode, click a native PDF link to follow it.
- Choose a PDF from the vault, import one from the device, or drop it onto the canvas. Penbook creates a background for each page and stores the original PDF in the notebook.
- Reorder pages by dragging them in the page list. Open page options with the context menu or, on touch devices, the menu in the upper-right corner.
- Open **页面录音** in the page menu to record locally. Only pressing Record requests microphone access. Stop, preview and save explicitly. Audio stays in `Penbook Audio/` as a separate vault attachment, which vault sync may include. Switch pages or tabs and unsaved audio is discarded.
- Closed shapes support no fill, an outline-matching fill, or a separate fill color. Select editable shapes to flip them horizontally or vertically as one undoable action. Older versions do not display all new styling.
- Lasso objects and choose **导出 PNG** for a cropped image. The default is transparent; include paper or PDF content only if wanted, then save or copy the preview.
- In **Export PDF…**, check pages or type a range like `1,3-5`. In the page menu, save a paper-only template to keep the layout without the original background or notes.
- Exports are saved in `手写笔记/导出/`; a Markdown index is saved beside the notebook.
- Use **Copy page link** to link to a page from Markdown. You can also embed a page with a `penbook` code block containing `手写笔记/Notebook.penbook#PAGE_UUID`. Export a preview first to display images.

Default shortcuts include `P` for pen, `E` for eraser, `L` for lasso, `H` for hand, `Ctrl/Cmd+Z` to undo, `Ctrl/Cmd+Shift+Z` to redo, `Ctrl/Cmd+C/V` for the internal selection clipboard, `Delete` to remove a selection, `PageUp/PageDown` to navigate pages, `Ctrl/Cmd+S` to save, and `Escape` to cancel the current stroke or selection.

## Features

- Penbook resumes at the last visible page and scroll position, page zoom and last used pen by default. Under **History and privacy** in the library, **Remember reading position** is separate from recent notebooks and search terms. Positions stay on this device, are not written to notebooks, and are removed when this option is turned off or **Clear history** is used. Explicit page links and search results still open their own destination.

- Fountain, ballpoint, gel, brush, pencil, and round/flat highlighters with independent settings and named favorites.
- Adjustable magnified writing window, a two-sided ruler, and freehand, rectangular and polygon lassos with object-type filters.
- Round stroke caps, flatness, pressure sensitivity, stabilization, solid/dashed/dotted lines, and straight-line assistance. Use preset, custom, or recent colors, HEX input, or sample a color from the page.
- Fine, standard, and whole-stroke erasers. Fine mode removes the exact touched area within the cursor radius; standard mode cuts in short segments of about 3 px. Erased strokes split into separate objects where needed. The eraser includes a size preview, highlighter-only and tape-only modes, and an option to return to the previous tool after erasing.
- Notebook covers and paper gallery, spine colors, standard and custom page sizes, orientation, and built-in planner templates.
- Tape that hides and reveals strokes; laser-pointer dots and lines that fade one second after release; sticky-note colors and resolved state.
- In-place text and sticky-note editing. Configure font size, font, bold, italic, alignment, line spacing, and fixed text mode. Choose a common font or type its family name. On supported systems, explicitly choose to list installed fonts.
- Whole-stroke and partial erasing; lasso selection; move, resize, rotate, opacity, grouping, locking, and layer ordering.
- Lines, arrows, rectangles, ellipses, and triangles, plus text, sticky notes, images, links, and editable tables. Copy or cut selections and paste them into another open notebook.
- Multi-page management, bookmarks, titles, tags, search across text objects and extracted PDF text, a table of contents, and copying or moving pages between notebooks.
- Blank, ruled, grid, dot, Cornell, music, planner, and task-list paper, plus image backgrounds and custom templates.
- Single-page, continuous-scroll, and two-page layouts; reading and immersive modes; left- or right-handed layouts and a bottom toolbar.
- PDF page annotation, merging, reordering, and cropping. Imported bookmarks appear in the table of contents; native internal links follow the corresponding pages. Reading mode supports text selection. Common standard PDF annotations become editable Penbook objects; PDF export writes standard annotation objects and preserves original searchable page text. An embedded annotation archive retains Penbook-specific object details for reimport.
- Native annotations retain their standard subtype, appearance streams, embedded files, comments, and popup/reply relationships. Select, move, resize, rotate, copy, delete, or edit their comments. FreeText text/style edits regenerate the visible appearance. Complex media, 3D, redaction, and form annotations retain their original data and preview; this feature handles interchange rather than adding playback, 3D interaction, form filling, signing, or applying redactions.
- PDF export range and annotation/background options, PNG, SVG with vector strokes, shapes, text, tables, and tape, original-file copies, and Markdown indexes. Images and page backgrounds retain their image representation in SVG.
- Built-in editing and PDF features work offline. Optional [stroke recognition providers and sharing settings](docs/INK-PROVIDERS.md) are off by default. The PDF parser, character maps, fonts and WASM ship with the plugin.

## Build and install

```sh
npm install
npm run build
npm run package
```

The three built files are written to `release/current/penbook/`. GitHub release artifacts are built from the corresponding Git tag; use `gh attestation verify FILE --repo wangcccccct/penbook` to verify their provenance.

## File format and recovery

Desktop notebooks can use V2: a single ZIP64 container with on-demand page access and byte-identical, uncompressed source PDFs. Saves append changes, and an interrupted write can recover the last complete commit. Older V1 JSON notebooks remain readable and editable. The explicit V1-to-V2 conversion writes a separate file and leaves the source unchanged. V2 requires local random access; mobile uses V1 only. Unknown or damaged books are not overwritten.

## Local permissions

Penbook does not run system commands. It filters vault file names when you open a notebook list or file picker; it does not scan note contents at startup. Only the explicit “Copy page link” action writes to the system clipboard. Paste is handled from the event you initiate; copied ink selections stay in memory. Workers for PDFs and erasing are bundled locally; Penbook does not download code or upload documents.

The notebook library stores favorite file paths. Recently opened notebooks and recently used searches are optional and off by default; if enabled, Obsidian may sync the plugin settings. You can clear them in the library. Notebook contents are not saved in this history.

## License

Penbook is licensed under the [MIT License](LICENSE). Third-party components retain their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Thanks to the [Linux.do community](https://linux.do) for its support.
