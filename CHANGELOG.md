# Changelog

## 0.3.67

- Give every populated mobile tool settings strip the full second row, not only pen settings. Keep actions and horizontal scroll in their original order, and avoid adding a row when the selected mode has no contextual controls.

## 0.3.66

- On Android hosts without reliable range reads, prefer a single private, disk-backed WebView snapshot to one temporary vault file per MiB. Keep the bounded block-file fallback, checksum validation, and ZIP64 format. Open the current page before building the thumbnail sidebar.

## 0.3.65

- Restore the original first toolbar. On phones and in narrow mobile panes, give the pen settings toolbar (writing zoom, pen, pencil, highlighter, and other pen options) the full width of the second row. Move its undo and redo buttons beneath it without relocating the color palette.

## 0.3.64

- Keep the writing toolbar full width on phones and in narrow mobile panes. Move navigation and file actions to a second row, leaving the desktop toolbar unchanged.

## 0.3.63

- Fix Android PDF worker startup by packaging separate, verified display and indexing workers. Preapply the low-memory transforms to the pinned PDF.js source at build time instead of applying them a second time in the installed plugin.

## 0.3.62

- Validate Android cache chunks using the actual byte stream and a checksum, rather than rejecting a read on potentially stale temporary-file metadata. Drain pending reads before deleting the cache. Rebuild a damaged read cache once only if the source archive is still the same.

## 0.3.61

- Remove PDF.js's full-length range allocation from Android PDF display and indexing. Bound worker byte caches, requests, image decoding, and visible canvas memory without a notebook-size cap. Oversized content can fall back to partial pages while ink and original PDF bytes remain available.

## 0.3.60

- On Android, validate native range support before using it. For hosts without reliable seeking, keep one read snapshot and verify saved changes by streaming instead of repeatedly staging the full original archive. Retain the last complete ZIP64 generation until the new body is verified. Keep fewer PDF surfaces active and preserve unsaved state on write errors.

## 0.3.59

- On mobile, detect V2 and open it through a single bounded file session; use the notebook index for library summaries and give the visible PDF page priority over thumbnails. Handle unavailable 2D canvases without a generic null dereference.

## 0.3.58

- Remove the mobile V2 notebook size cutoff. Read large PDF resources in ranges and stage and verify changed ZIP64 entries before append; keep the previous generation after interrupted saves. Package contents remain desktop-compatible.

## 0.3.57

- Open, edit, save and create V2 notebooks on the mobile vault adapter, including byte-preserving PDF resources. The same append-only ZIP64 generations work on desktop and with Entry Sync; mobile limits and test coverage are described in the release notes.

## 0.3.56

- Render actual pen taps as round dots from pointer-down through saving and export. Ignore subpixel pointer jitter without rounding away genuine short strokes. Narrow, pressure-sensitive tips no longer paint a diagonal spur where the pen touched.

## 0.3.55

- In the Hand tool, tap tape to reveal or cover it. Dragging pans the page, even if it starts on tape and returns to the start.
- Very short solid ballpoint strokes follow the sampled path with round caps and even width instead of bulging or leaning to one side.
- Use compatible clipping and owner-window APIs for the pen preview, folded notes, recording, and detached canvases. The minimum supported Obsidian version is unchanged.
- Every tagged release checks the real source and metadata with official Obsidian ESLint before publishing and retains the report in Actions.

## 0.3.54

- Edit or read stroke widths in mm in app settings, the toolbar, favorites, and selection. Existing widths and the look of saved ink are unchanged.
- Expand Draw and align inside the pen settings. Flat and round marker tips are compact label-only choices. Lasso filters separate regular ink from highlights.
- A tape preview starts at the pointer’s top-left, stays there on scroll, and matches the new mark. A default tap places tape half the old preview size.
- Ordinary ballpoint taps are round in preview, on the page, and in exports. The selected ballpoint has its own toolbar icon.
- Preserve the last durable V1 save baseline if another edit arrives during a failed write, so closing can safely be retried.

## 0.3.53

- Closing an already saved Penbook no longer queues an extra Obsidian quit-save task. Closing waits for pending edits across every modified page of each affected notebook and surfaces write failures.
- Cancel read-only PDF display work at close instead of waiting for a slow background PDF to open. Already stored PDF bytes are left untouched.

## 0.3.52

- Triple the three built-in highlighter widths to 4.5, 9, and 18. Custom widths, saved ink, and other tools are unchanged.

## 0.3.51

- Keep the idle pen tip at the pointer during ordinary scrolling. Its footprint comes from the chosen brush, pressure and page zoom rather than a fixed circle.
- Use the same live and committed brush stroke, including straight-pen and highlighter modes.
- New graphite has fine irregular grain, without bands. Ruler-guided pencil strokes keep existing marks in place as the pencil moves forward or folds back. Auto Shape preserves graphite and highlighter rendering instead of changing pens.
- New rectangular highlighter tips turn across the direction of the stroke. Keep translucent ink underneath the appearance of scanned text, with a separate highlighter color palette.

## 0.3.50

- Drag a selection corner around its fixed opposite corner, or resize one edge without moving the opposite edge. The pointer follows each handle’s direction; shorter edges use dots and compact corners.
- Resizing a shape updates its editable stroke width. Curves stay smooth when thickened; nonuniform resizing does not stretch the painted outline. Page zoom is unchanged.

## 0.3.49

- The table tool first draws a placement frame on the page, then asks for rows and columns. Clicking alone does not open a dialog, and existing tables remain editable as before.

## 0.3.48

- Show the visible length of the current ruler stroke while drawing; retracing already covered ink does not add to it. Ruler-guided strokes do not trigger Auto Shape.
- The ruler's full visible band can be selected without clicking through to the paper. Only the selected ruler shows handles and a Delete action. The same guide works in the writing zoom pane; removing it leaves existing ink intact.
- Redesigned the laser pointer toolbar icon without changing the tool.

## 0.3.47

- Dedicated Auto Shape fits freeform drawing as editable vector geometry: preserve corners, smooth curves and support both within one path. Recognized primitives and ordinary pens behave as before.
- Resizing fitted or selected shapes keeps their document stroke widths; page zoom still magnifies the rendered widths normally.

## 0.3.46

- Undo and redo keep an unchanged PDF background on screen while updating annotations. Preserve the current scroll and zoom, and still repaint when the page or PDF background truly changes.

## 0.3.45

- During a held AutoShape straight line, the starting endpoint stays at touch-down. Continue dragging the other endpoint to adjust length and direction. Other held shapes and ordinary selection controls are unchanged.

## 0.3.44

- The selection width slider updates eligible items on the page as it moves; a completed adjustment is one undo step. The separate line-pattern control still applies only to eligible shapes.
- Use icon-only controls for Reading, Fit width, and the selected sticky-note shape, with accessible names unchanged.

## 0.3.43

- Freehand graphite starts under the pencil and keeps deposited texture in place as a stroke grows or turns back. Existing notes and ruler-guided drawing retain their appearance.
- The toolbar shows the active lasso mode. Choices and direct actions no longer have submenu arrows; favorites and other fixed toolbar actions use icons with accessible labels.

## 0.3.42

- On macOS, a trackpad pinch now uses Chromium's full gesture scale even when Obsidian is zoomed. It changes the notebook zoom without applying a second zoom to the host.
- Keep continuous page gaps steady through pinch previews and commit tiny zoom changes without snapping back.

## 0.3.41

- Opening the ruler centers it in the visible writing area, including the writing zoom panel, without changing the current page or scroll position.
- Ruler-guided strokes use the current line width without pressure variation. Their visible edges align with the ruler; off-ruler strokes keep normal pressure.

## 0.3.40

- On reopening a notebook, restore its last visible page and scroll position, zoom, last used pen, and explicitly chosen page layout. The resume setting is enabled by default on this device and is separate from browsing and search history. Explicit page links still go to their target.

## 0.3.39

- Continuous scrolling is now the default even for large notebooks. Mount only nearby pages, preserve the pointer's paper location through trackpad zoom and touch pinch, and refresh sharp PDF pixels after the gesture settles.
- Text box now uses a boxed T. Writing zoom reuses the previous Text box icon.

## 0.3.38

- When you explicitly reopen a V1 notebook through the desktop file explorer or Penbook, Penbook now verifies and upgrades it in place. Restored or already-open tabs are left alone. Removed the normal context-menu migration entry. The source is archived, and interrupted or conflicting transactions do not overwrite another writer’s file.

## 0.3.37

- Large PDFs can be indexed and rendered without a contiguous allocation equal to the whole file. The desktop range worker caches chunks on demand and uses safe byte offsets in binary PDF cross-reference indexes, including offsets above 2 GiB. Existing Penbook files, PDF bytes and native export limits are unchanged.

## 0.3.36

- Fixed the first save after importing a PDF on Obsidian desktop, as well as subsequent notebook edits and interrupted-write lock recovery. The desktop storage bundle no longer uses renderer dynamic imports for Node file and host APIs. Source PDFs and existing notebook formats are unchanged.

## 0.3.35

- Localize the Penbook interface in Simplified Chinese and English. Follow the Obsidian language and use English for other locales; notebook contents and file locations are unchanged.

## 0.3.34

- Show a New Penbook action beside Obsidian’s other empty-tab actions. The existing notebook wizard uses the configured folder and opens back in the initiating tab.

## 0.3.33

- Keep a shape’s pen width and dash spacing in document units while resizing, rotating, or editing its outline. The same outline is used for the held preview, canvas, SVG, PNG, and PDF.

## 0.3.32

- Rotate and resize a recognized Auto Shape continuously before releasing the mouse or lifting the pen.
- Keep the last visible shape and the actual pointer position on release, without automatically advancing the writing zoom view.

## 0.3.31

- Clarify selection and object toolbar icons, including snapping, stroke width, outline nodes and connector bends. The workflow and toolbar layout are unchanged.

## 0.3.30

- Create connected shapes from directional ports in Quick Diagram mode.
- Add, move, or remove bends and reconnect ends independently of shape resize or outline editing.
- Add searchable editable labels inside local closed shapes, and explicitly change a selected regular shape’s type.

## 0.3.29

- Correct the perspective of a local PNG or JPEG using four movable corners and an explicit preview. The original file and other image instances remain unchanged.

## 0.3.28

- Create a local writable dated planner with linked month and week pages.
- Filter the notebook library by folder and optionally include child folders; user-owned paper templates stay in their gallery.
- Add round and folded sticky note shapes; older notes keep their original appearance.

## 0.3.27

- Add same-page shapes connectors that snap to actual outlines and follow the shapes through a move, resize, rotation or mirror.
- Adjust a connector’s middle segment without detaching its ends. Ordinary lines and arrows remain unchanged; lost links remain visible as editable polylines.

## 0.3.26

- Render Pencil as pressure-sensitive graphite grain rather than a translucent smooth line. The same texture is used for live ink, reopened notes, and export.

## 0.3.25

- Use four corner and four side handles to resize around the shape’s center. Only an ellipse can stretch along one of its own axes; rotate separately.
- Edit a round outline in a separate mode with eight independently movable points on its closed, smooth vector path.
- Keep lasso mode, object filters and snapping in three compact toolbar controls. Show editing actions in a separate floating toolbar for the selected objects.

## 0.3.24

- Add a Penbook-only stylus handwriting mode to the Text tool. A pen hold opens a local writing pad; preview and confirm recognized text before changing the page.
- Circle visible, contiguous text to select actual editable characters. Use recognized scratch, caret and other supported marks only at verified locations.
- Keep ordinary canvas ink, native system text input, and other Obsidian editors unchanged.

## 0.3.23

- Drag an editable selection to a visible adjacent page in continuous or two-page view, with a clear drop target and one undo.
- Preserve object identities, groups, resources and proportions. Cancel on outside or locked targets without changing the selection.

## 0.3.22

- Keep a local gallery of reusable PNG, JPEG, and first-page PDF paper templates.
- Preview, insert, rename, or trash only the selected gallery copy without changing the source or previously inserted pages.

## 0.3.21

- Reorder or hide optional writing tools, reset to the default layout, and keep essential tools available.
- Lock the notebook's main-page zoom without blocking pan, page navigation or the independent writing magnifier.

## 0.3.20

- Add optional scratch-to-delete for editable text and selected-ink recognition through a user-supplied iink endpoint.
- Add Android loopback companion pairing for text and gestures; keep math as a separate iink capability.
- External gesture classification runs only on newly drawn, locally eligible hits. Negative, stale, cancelled and conflicting results preserve ink.

## 0.3.19

- Separate native text editing and canvas ink input. Preserve native input method composition and support system Scribble where Obsidian exposes it.

## 0.3.18

- Give closed shapes a separate fill color and flip editable selections on the page axes.
- Preserve exact PDF line and arrow geometry on reimport without replacing external native edits, and keep PNG exports of mirrored objects in bounds.

## 0.3.17

- Add opt-in page recordings with local preview and playback. Audio is saved as separate vault attachments, never embedded in PDF exports or templates.

## 0.3.16

- Add cropped PNG export for selected objects with preview, optional page/PDF background, and explicit vault save or clipboard copy.

## 0.3.15

- Choose PDF export pages visually or with a typed range, preserving the original page order and valid links.
- Save a paper-only template without the source background or annotations; keep complete page templates as a separate option.
- Explain native export limits for V2 PDFs over 32 MiB before reading the original.

## 0.3.14

- Add notebook-library favorites, sorting, scoped search, and optional recent notebooks and search terms.
- Show the library immediately and load visible covers and metadata on demand.

## 0.3.13

- Restrict pen-hold shape recognition to common basic shapes, with better rejection of ambiguous strokes.
- Refine a recognized shape while still holding the pen; lift to commit, or cancel without writing. Keep manual shape tools unchanged.
- Fix display and SVG export of older manually drawn triangles.

## 0.3.12

- Add opt-in scratch-to-erase using a stylus, with exact visible ink hits and one-step undo.
- Keep normal ink and unrecognized or unpainted gestures unchanged; preserve protected and non-ink objects.

## 0.3.11

- Add separate round and flat highlighter nibs and a gel pen, with independent brush settings.
- Keep legacy strokes intact and new solid nibs consistent across vector, PNG and editable PDF output.

## 0.3.10

- Save named pen presets and apply them without changing regular pen defaults or existing strokes.

## 0.3.9

- Add precise double-sided ruler snapping, a move handle, and direct angle entry.
- Add adjustable writing-window margins and line height, plus optional guides and controlled line advance.

## 0.3.8

- Add rectangular selection and persistent object-type filters without replacing freehand and polygon lassos.
- Reduce work when saving dense V2 pages without changing the file format.

## 0.3.7

- Add a magnified writing window with pressure-sensitive ink and optional line advance.
- Add a rotatable ruler with optional snapping, a polygon lasso, and selection alignment, distribution and snapping.
- Add a local session diagnostics command for erase and geometry failures. No notebook format or settings migration.

## 0.3.6

- Fix coalesced input sampling and pressure retention; add an opt-in local ink performance counter.
- Apply multiply consistently to ordinary highlighters in preview, drawing and export.
- Unify notebook and library searches, navigate to text matches, and preserve indexes when undo restores lazy V2 pages. No storage migration.

## 0.3.5

- Install with only the three standard Obsidian assets, built and attested from a release tag.
- Bundle desktop storage, the PDF worker, and all offline PDF resources. Preserve existing V2 notebooks and interrupted-write recovery.
- Remove shell-based font discovery and use declarative settings (Obsidian 1.13+). Restore native scrollbar styling and update popout and keyboard handling.
- Update the streaming V1 migration dependency.

## 0.3.4

- Display editable ink as scalable SVG geometry, including erased/cut paths and supported page objects.
- Display supported PDF graphics and embedded font glyphs as source-derived SVG paths; retain small embedded images as raster. Complex or scan-only pages fall back to the existing PDF.js renderer.
- Keep V2 random-access storage, original PDF bytes, background viewport and text-selection overlay. The vector preview uses a bounded per-page probe.

## 0.3.3

- Reduce memory use when first importing PDFs of at least 64 MiB by deferring image data that the indexing pass does not need. Rendering and the embedded PDF stay unchanged.
- Recheck large legacy migration, last-page rendering, and save interruption recovery on macOS.

## 0.3.2

- Add ZIP64-backed desktop notebooks. Page ink loads on demand, and embedded PDFs are kept byte-for-byte and read in ranges.
- Add an explicit command to upgrade a legacy notebook to a verified V2 copy; the original remains untouched.
- Append checked saves, retain the last complete save after an interruption, and reject conflicting writes.

## 0.3.1

- Use Obsidian's settings heading and CSS APIs to satisfy current community review checks.
- Keep the release manifest name aligned with the directory listing and terminate its description with accepted punctuation.

## 0.3.0

- Preserve standard annotation subtypes, original appearance streams, comments, attachments, popup/reply relationships, and form values when importing and exporting PDFs.
- Select, move, resize, rotate, copy, delete, and edit comments on native annotations. Keep their source PDF embedded when copying them to another notebook.
- Preserve FreeText appearances until text/style changes; regenerate the appearance and retain font size/color when edited.
- Preserve complex/native annotations as movable objects with their original data and a preview. This does not add media playback, 3D interaction, form filling, digital signing, or applying redactions.
- Add regression coverage for 26 subtypes at four page rotations, plus links/popups, attachment bytes, replies, hidden fields, radio groups, deletion, and transformed copies.
- Package installable release assets with local PDF resources, licenses, and SHA-256 checksums.

## 0.2.0

- Keep every imported PDF embedded in the notebook, including files above 150 MB. Use chunked encoding, bounded caches, and shared PDF export resources.
- Copy and cut selections across notebooks, including their image resources and groups.
- Edit table cells and change row/column counts.
- Export strokes, text, shapes, tables, and tape as SVG vectors.
- Import PDF outlines and follow native PDF links; preserve destinations when merging pages.
- Convert common standard PDF annotations into editable objects and export standard annotation objects. Preserve Penbook-specific details in an embedded annotation archive.
- Crop PDF pages with support for rotated pages and native text selection.
- Bundle PDF.js 6.4.299; keep the PDF parser and its assets local.
