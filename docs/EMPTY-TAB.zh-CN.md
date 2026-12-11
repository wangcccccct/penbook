# 新标签页的新建 Penbook

空白「新标签页」的原生操作列表会出现「新建 Penbook」。它使用原有的新建笔记本向导、所选纸张与设置里的笔记本文件夹。同名不会覆盖；从哪个空白标签点的，就打开在哪个标签。如果这个标签已关闭或已打开另一份文件，就另外打开标签，不覆盖用户导航。

Obsidian 当前没有公开注册空白标签动作的接口。Penbook 使用公开的工作区事件、view 类型和 WorkspaceLeaf.openFile，动作元素仅追加在真正 EmptyView 的操作列表中；宿主不再提供相同结构时不显示。移除插件会移除自己添加的按钮和监听，不改其他动作。外观继承主机按钮样式。交互实现独立，参考 [Obsidian 工作区 API](https://docs.obsidian.md/plugins/user-interface/workspace) 与 [Excalidraw 的同类入口](https://github.com/zsviczian/obsidian-excalidraw-plugin/blob/2.29.3/src/core/managers/DrawingCreationUI.ts)。
