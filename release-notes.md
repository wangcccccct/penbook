## Android PDF memory limits

- The Android display and import workers now use sparse PDF byte caching. Previously the bundled PDF.js range reader still allocated a typed array for the full PDF before processing the first page. Android now uses a 32 MiB per-document raw-byte cache, also limiting outstanding ranges and image decode work.
- Android uses smaller page rasters and keeps fewer nearby page surfaces active. Large or unsupported embedded bitmaps can be withheld in the phone preview; complex pages may fall back rather than render at the cost of exhausting memory. The original PDF and ink remain intact. This is not a notebook size limit.
- Mac-native codec tests compare the actual pinned workers, including equivalent output for JPEG/PNG and the oversized-image guard. No Android phone or simulator was used.
