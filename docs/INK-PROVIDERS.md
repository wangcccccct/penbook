# Penbook 笔迹识别

书写、编辑、PDF 与本地涂划不需要联网。新增识别及外部涂划默认关闭，设置保存在此设备上；配对密钥和 API 密钥从 Obsidian 密钥库选择，不写入笔记。保存设置不自动发请求。

## MyScript 兼容 HTTPS 服务

在 Penbook 设置填写自己的 **Base URL**。可以带端口及代理路径；插件补齐对应的 `/api/v4.0/iink/recognize/` 或旧 `/api/v4.0/iink/batch/`，没有默认公网服务器。服务须有有效证书并允许实际 Obsidian 请求来源。桌面及 Android 受主开关控制；iPhone/iPad 还需单独开启。

圈选完整可见的墨迹，点击「手写转文本」或「数学识别」，确认发送，再预览文字或 LaTeX。只有确认替换才改页面，可一次撤销。关闭窗口、原选区失效、服务拒绝或超时，都不替换。服务只收到当前选区必要的相对坐标，不收到文件名、旧文字、图片或整页；服务本身的保留政策由服务方决定。

[官方 MyScript iink 4.5 REST](https://developer.myscript.com/docs/cloud/4.5/rest/architecture/) · [当前 Text、Math 和 Gesture endpoint](https://developer.myscript.com/docs/cloud/4.5/rest/new-api/) · [Gesture JIIX 的 scratch 标签](https://developer.myscript.com/docs/cloud/4.5/reference/jiix/#gesture-item-block)

## Android 本机 ML Kit 伴侣

这是独立的 Android App，不是 MyScript 服务。目前 Mac 合成构建和加密合同已验证，Android 设备上的 Obsidian WebView 连通和模型识别仍待实测。伴侣中手动下载相应模型并启动本机服务。把它显示的 Base URL 和配对密钥分别填入 Penbook 的 Android 伴侣设置，显式测试连接。连通测试不发送墨迹。配置只接受当前设备 `127.0.0.1`；请求和返回的笔迹数据经过配对加密。不开放局域网、不自动寻找别的服务或重试。通知里的停止按钮可结束服务；系统可能回收 App，若端口或配对变更，请用 App 当时显示的值。

本机支持文字（语言取决于已下载模型）和手势，**不支持数学**。套索之后选「本机转文字」，发送和替换仍需分别确认。 [Google ML Kit Digital Ink Android 英文指南](https://developers.google.com/ml-kit/vision/digital-ink-recognition/android?hl=en) · [官方手势和模型列表](https://developers.google.com/ml-kit/vision/digital-ink-recognition/base-models?hl=en)

## 可选外部涂划判断

「涂划擦除」和「涂划删除文本」决定在本地可处理的对象。另行启用外部手势判断后，新的一笔真实碰到可擦除对象才会询问指定服务，所以普通书写也可能发送。未发送旧笔迹、旧文字或被抹掉的内容。**开启时不再要求先划满五程才询问。** 服务只判断这一笔是否是擦除手势，是否命中、擦什么和撤销仍在 Penbook 本地决定。两种外部手势同时启用时不向任一方发送；未启用外部手势时，原本的本地模式仍可使用。未命中、重叠不确定、出错、超时、改页或已继续写时保留笔迹。
