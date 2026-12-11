# Third-party notices

Penbook uses the following open-source packages. The distribution embeds reusable copyright notices and license texts in the header of `main.js`, including the PDF.js font and image decoding components. The original Clipper JavaScript maintains its copyright and Boost Software License notice.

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

V2 containers use zip.js (BSD-3-Clause) and stream-json / stream-chain (BSD-3-Clause); their licenses are embedded in the shipped distribution. For large V2 PDF imports only, Penbook applies a narrow transformation to its dedicated PDF.js indexing worker so it doesn't eagerly fetch raw image pixels when walking text resources. The viewing/rendering worker retains PDF.js behavior and resolves software image decoder modules from the included distribution rather than the network. PDF.js is licensed under Apache-2.0.
