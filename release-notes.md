## Penbook 0.3.53

- Closing a window no longer schedules an extra quit-save task for unchanged Penbooks.
- Closing a tab or window still waits for all pending notebook changes across pages; failures are reported. An in-progress PDF display read is canceled separately, without modifying the original PDF.

## 简体中文

- 已保存的笔记不再让 Obsidian 退出时额外等待。
- 关闭单个标签或整个窗口时，仍会等待相关笔记本各页的未保存改动写完；写入失败会提示。未完成的 PDF 显示读取会单独取消，原 PDF 不变。
