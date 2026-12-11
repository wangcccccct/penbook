# Penbook 0.3.20

- Optional pen scratch editing of visible characters in ordinary text boxes. Locked, ambiguous or overlapping content stays unchanged. Undo the whole operation in one step.
- Configure your own MyScript-compatible HTTPS Base URL for text and math. Select ink, explicitly send it, preview the result as plain text or LaTeX, then choose whether to replace it. An additional switch is needed on iPhone and iPad.
- Android can separately pair with the local ML Kit companion for Text and Gesture, not Math. Android device connectivity and real model recognition still require device verification.
- Optional external scratch classification sends only the new stroke when it touches an eligible mark. No old text or strokes are sent. If a response is negative, late, ambiguous or absent, keep the original ink. Both providers enabled at once means no dispatch.
- All recognition and external scratch options are off by default. [Setup and sharing details](https://github.com/wangcccccct/penbook/blob/0.3.20/docs/INK-PROVIDERS.md).

Requires Obsidian 1.13.0 or later. Reload the plugin to activate the update.
