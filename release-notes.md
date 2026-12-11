## Faster mobile V2 opening / 移动端打开笔记本

- Detect the archive format and open it using one file session, instead of staging the same large archive twice. Library previews and search load the checked index rather than inflating page contents.
- Prioritize the first visible page over its PDF thumbnail. Visible thumbnails allocate canvases as needed; the primary page reports an actionable error when the host cannot create a canvas.
- The storage format and append-only verification are unchanged. Android still needs to stage the archive once when the host does not support reliable ranges. No simulated mobile or physical-device performance claim is made.
