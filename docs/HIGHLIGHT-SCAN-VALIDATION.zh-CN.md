# 荧光标注与扫描字的可读性
以「看起来在文字下方」为目标，不重排文档、也不把扫描图假装成可编辑文字。扫描件里的字和纸是同一张图的像素，因此用乘色保留深色字，而不是提取或移动字。“笔记中原有前后关系”和“荧光视觉”是两件事。本测试不承诺彩色墨迹完全不变色，也不承诺任意低对比扫描在很多道深色高亮重叠后依旧清晰。

Noteshelf 3 Android 5.5.7 的本地只读对照：从 `pdfexport/FTPdfCreator.renderHighlighterStrokes` 到 `pdfexport/render/FTStrokeRenderer.blendHighlighterOnPage`，原文件完成后收集荧光笔、生成有透明通道的覆盖并追加；后者的 `blendHighlighterStroke` 下发 PDF Multiply 混合。只证明该版导出通路，不推断编辑器的物理层或同笔折返实现。未使用 Noteshelf 代码或素材。

Penbook 回归用程序生成纯图片 PDF，并检查该页确实无文本层；另外对照可搜索文字 PDF。Mac 后台 Chromium 截取真实笔迹预览和已提交页，对照 PNG 导出/解码、PDF 重新加载及笔记序列化重开。圆笔尖及新的矩形笔尖分别验证：采样纸面 RGB 238/238/238→231/182/181，灰边 128/128/128→124/98/97，深色笔画 21/21/21→20/16/16。红色样例纸面与灰边的 RGB 加权亮度差保留约 82%，保留深色笔画；一次折返仍只乘一次；不同笔画相交则真实叠加，另核验浅黄和深蓝。并不改变旧文档或叠色逻辑。

```sh
PENBOOK_TEST_BROWSER="/Applications/Helium.app/Contents/MacOS/Helium" node tests/highlight-reading-browser.mjs
PENBOOK_TEST_BROWSER="/Applications/Helium.app/Contents/MacOS/Helium" PENBOOK_TEST_RECT_HIGHLIGHTER=1 node tests/highlight-reading-browser.mjs
```
