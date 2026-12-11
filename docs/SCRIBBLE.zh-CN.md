# Penbook 随手写

这个功能只在 Penbook 的「文本」工具中工作，不会接管 Obsidian 的 Markdown 或搜索框，也不会改变钢笔、铅笔等自由绘图。原生文字框保留系统输入；iPad 是否可用 Apple Pencil 随手写取决于系统和 Obsidian。

1. 在「文本」工具点「随手写」。功能默认关闭，手动选择已配置的 iink 服务或 Android 本机伴侣才启用；仅当 iink 设置允许 iPhone 和 iPad，它们才有外部选项。
2. 笔尖稳定按住，打开靠近笔尖的临时手写区。在可确认的已有文字位置按住时，结果插入该处；在空白处使用会新建文字。活动的文字框也可从「随手写」菜单选择「在当前选区手写」，使用结果会替换实际选中的文字。
3. 可写多笔，点击「识别」才发送本次手写区的新笔画。识别文字会先显示，可以修改；点击「使用这段文字」才改页面，可撤销。关闭、已改页或识别失败不写入。
4. 在现有文字旁画手势时，只把这一笔交给选定服务判断。圈选明确的同一段文字会在真实编辑框中选中字符，可复制、替换；跨框或不连续范围不扩大；跨行只有实际完整圈中的连续范围才选择。能明确命中的涂划只删命中字素，可撤销。Android 支持的插入记号可打开手写区；明确的分合、换行手势会先提示确认。不同接口返回的标签不同，不保证每个服务有全部手势。

不会发送旧笔迹、旧文字、周围内容、文件名或截图，也不会改 PDF 原件。Android 本机伴侣只接受设备自己的回环地址；iink 服务由你配置。没有默认公网识别服务。识别手写公式仍是独立的数学识别功能。

Mac 后台合成数据测试不等于实际 iPad 或 Android 触控笔、实际第三方服务或实际手势识别率。

接口参考：[Google Digital Ink 手势表（英文）](https://developers.google.com/ml-kit/vision/digital-ink-recognition?hl=en#gestures)、[MyScript 4.5 JIIX 手势返回](https://developer.myscript.com/docs/cloud/4.5/reference/jiix/#gesture-item-block)、[Apple Pencil 和 Scribble](https://developer.apple.com/design/human-interface-guidelines/apple-pencil-and-scribble)。
