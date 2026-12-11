## Mobile V2 notebooks / 手机与平板的 V2 笔记本

- Penbook now opens, edits and saves V2 notebooks via Obsidian’s mobile vault adapter. New mobile notebooks use the same ZIP64 format as on desktop. Legacy JSON notebooks remain readable.
- Mobile writes append changed entries and publish the checked commit marker last. A stale editor refuses to overwrite synced edits. Unchanged PDF resources are not appended on each pen stroke.
- The portable adapter currently supports archives up to 32 MiB, up to 8 MiB per JSON entry, and 64 MiB expanded in total. Larger notebooks remain intact and can be opened on desktop. The limits apply to the local portable path, not to desktop.
- Tested on Mac with a mobile-mode browser harness (actual editor open, pen, save and reopen), desktop cross-reading, interrupted writes and a competing writer. Not tested on physical phones or tablets.

移动端可新建、打开、编辑、保存 V2 笔记本，无须重新转换桌面或同步过来的文件。此次移动端限制为整个笔记本 32 MiB、单个 JSON 条目 8 MiB、总解压大小 64 MiB。超出限制不替换原件；请在桌面打开。未连接用户的同步服务器或修改其配置。
