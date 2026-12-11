## Android worker packaging

- Fix the PDF.js sparse worker signature changed error in the installed plugin. Earlier builds already contained the desktop sparse transform, and Android tried to apply a second transform expecting the unmodified worker.
- Build and verify all PDF worker variants from the pinned PDF.js source. On-device code selects a packaged worker without patching its text. Android keeps its 32 MiB original-byte cache and the V2 notebook format is unchanged.
- Tested the actual packaged Android display and indexing workers on Mac, including the raw-byte cache and equivalent PDF rendering. No Android device or simulator was used.
