# Penbook 铅笔：参考实现与回归

## 对照了什么

- [p5.brush README 与快速指南](https://github.com/acamposuribe/p5.brush/blob/df7e4a47e3b969fbcc357c8076808de919f6f06b/README.md#quick-start)、[笔刷和采样](https://github.com/acamposuribe/p5.brush/blob/df7e4a47e3b969fbcc357c8076808de919f6f06b/src/stroke/stroke.js)、[渲染说明](https://github.com/acamposuribe/p5.brush/blob/df7e4a47e3b969fbcc357c8076808de919f6f06b/docs/rendering.md)和仓库示例。HB、2B、2H 由颗粒、散布、透明度、笔尖间距和压力曲线区分；路径被拆成直段和弧，以笔画种子、采样编号及路径压力计算有深有浅的点，避免固定横向车道。常见示例是静态草图；[路径式 API](https://github.com/acamposuribe/p5.brush/blob/df7e4a47e3b969fbcc357c8076808de919f6f06b/src/core/primitives.js#L213) 的 `endStroke` 才触发该条路径绘制，不能据此推断它像实时手写那样每帧只追加。该项目 [MIT](https://github.com/acamposuribe/p5.brush/blob/df7e4a47e3b969fbcc357c8076808de919f6f06b/LICENSE.md)，普通构建用 p5.js 2.x，独立构建也用 WebGL2；Penbook 不引入。
- MyPaint 的 [输入队列](https://github.com/mypaint/mypaint/blob/master/gui/freehand.py)、[笔画命令](https://github.com/mypaint/mypaint/blob/master/lib/command.py)、[栅格表面更新](https://github.com/mypaint/mypaint/blob/master/lib/layer/data.py)、[libmypaint 的逐点笔刷](https://github.com/mypaint/libmypaint/blob/master/mypaint-brush.c)：输入位置、压感、倾角、时间先按顺序排队，再把新样本送到画布。引擎用移动距离、当前/基准笔尖半径以及可配置的时间项决定本次新增多少落点，并把不足一个的余量留给下一次；在两点间插值压力等数据，已经写入表面的笔迹不回迁。这是实时栅格绘制，不包含 Penbook 的可编辑矢量、PDF 导出或尺边行为。MyPaint 主程序 [GPL-2.0-or-later](https://github.com/mypaint/mypaint/blob/master/Licenses.md)，独立 [libmypaint 为 ISC](https://github.com/mypaint/libmypaint/blob/master/COPYING)；笔刷资源[以各自声明为准](https://github.com/mypaint/mypaint-brushes/blob/master/Licenses.md)。
- Noteshelf 3 Android 5.5.7 本地参考：铅笔分支按尺寸取大小两种 alpha 笔尖纹理，经 shader 与笔的颜色结合，实际资源有细密且渐变的透明度，并不是用几个平行车道拼出纹理。能看到笔尖分支和纹理处理，不能从中推出触控设备的确切实际采样率或专有插值。没有复制第三方源码、纹理或预设。

## Penbook 取舍

上一版的细颗粒共用六条固定横向采样带，而且粗 6→16 时同一路程的颗粒数不变，粒子被拉开、形成平行条纹。新铅笔在路径的固定纸面距离上采样，使用相互独立的纵横偏移和更密的小粒子：笔越宽加粒子，不是仅把旧粒子拉大。轻压颗粒浅而疏，重压逐渐增密；纸面微小变化和颗粒种子固定，延伸、回折不改变已画部分。沿尺以当前设定粗细、固定中性压力及一个固定的贴边位移绘制；本笔不触发 AutoShape。识别成图形时重新拟合几何和用同一石墨笔描边，不换成圆珠笔。未换引擎、未引入纹理 PNG；新的颗粒配方只用于新画的铅笔，读旧文件仍依据原记录选择原配方。

## 同路对比

在 Mac 后台 Chromium 合成直线，同坐标用 2/6/16 的宽度和 .1/.5/.9 的压力；比原版本，宽 6 的轻压横截面平行槽显著收平，宽 16 各压力下沿线周期明暗起伏约由 22% 减至 2–6%；真实宽度和压力反应仍保留。还复验了普通书写的 16 个逐帧折返，尺顶/尺底与放大书写窗的贴边折返，实际吸附、松手、JSON/V2 重开和 Canvas/SVG/PNG/PDF。回归入口为 `npm run test:graphite` / `npm run test:ruler-graphite` / `npm run test:ink-hover`；没有用真实手写本或前台设备。
