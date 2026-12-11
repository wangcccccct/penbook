## Large mobile V2 notebooks / 手机和平板的大笔记本

- Removed the 32 MiB mobile notebook limit without loading the entire notebook into memory. Embedded PDFs are opened through bounded reads, and only changed ZIP64 entries are appended. Existing notebooks and desktop compatibility are unchanged.
- Android uses a local temporary chunk cache. Some older iOS hosts use a temporary native file copy for bounded reads. Allow enough local disk space; if the host doesn't expose safe reads or the disk is full, the previous notebook is kept intact. Per-JSON-entry and editor ink/image memory safeguards remain; these are not PDF or notebook file size limits.
- Tested with a real synthetic 70 MiB embedded PDF on Mac simulations of both mobile adapters: open, edit, append, reopen, verify all PDF bytes, and recover after an interrupted write. Physical Android/iOS devices were not tested.

移除 32 MiB 整本限制，大 PDF 分块读取。保留单条 JSON、笔迹和图片的移动端内存保护；临时磁盘空间不足或宿主不支持安全读写时不替换原件。笔记本格式不变。
