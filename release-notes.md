## Penbook 0.3.37

- Fixed an allocation error when importing or opening a PDF of 2 GiB or more. The PDF worker now reads the bytes it needs without allocating a buffer for the whole document.
- Fixed offsets above 2 GiB in binary PDF cross-reference indexes. The original PDF bytes and notebook format are unchanged. Existing whole-PDF export limits are unchanged. A PDF object that needs more than 64 MiB at once, or a damaged index that requires loading the whole PDF, is not handled by the large-file reader.

## 简体中文

- 修复 2 GiB 以上 PDF 导入和打开时的内存分配失败，按需读取，不为整份文件分配连续内存。
- 修复二进制 PDF 交叉引用中超过 2 GiB 的位置。原始 PDF 字节、笔记本格式和原有的整份 PDF 导出限制均未改变。单个对象需一次读取超过 64 MiB、或损坏索引需整份重建的 PDF，不支持此大文件读取路径。
