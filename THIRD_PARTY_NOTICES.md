# Third-party notices

Penbook uses the following open-source packages. Their license texts are included in `licenses/` in the built plugin where the package provides a separate license file. The Clipper JavaScript source is retained as `licenses/clipper-lib.js` with its copyright and Boost Software License notice.

| Package | Version | License |
| --- | --- | --- |
| `@phosphor-icons/core` | 2.1.1 | MIT |
| `clipper-lib` | 6.4.2 | Boost Software License 1.0 |
| `pdf-lib` | 1.17.1 | MIT |
| `@pdf-lib/standard-fonts` | 1.0.0 | MIT |
| `@pdf-lib/upng` | 1.0.1 | MIT |
| `pako` | 1.0.11 | MIT and zlib |
| `tslib` | 1.14.1 | 0BSD |
| `pdfjs-dist` | 6.4.299 | Apache-2.0 |
| `perfect-freehand` | 1.2.3 | MIT |
| `polygon-clipping` | 0.15.7 | MIT |
| `robust-predicates` | 3.0.3 | Unlicense |
| `splaytree` | 3.2.3 | MIT |

The complete package metadata and dependency versions are recorded in `package-lock.json`. These third-party components remain under their respective licenses; the MIT license for Penbook does not replace or alter them.

V2 containers use zip.js (BSD-3-Clause) and stream-json / stream-chain (BSD-3-Clause); the shipped distribution includes their license files. For large V2 PDF imports only, Penbook applies a narrow transformation to its dedicated PDF.js indexing worker so it doesn't eagerly fetch raw image pixels when walking text resources. The viewing/rendering worker is the original pdfjs-dist build. PDF.js is licensed under Apache-2.0.
