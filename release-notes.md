## Penbook 0.3.38

- Legacy V1 notebooks upgrade in place when explicitly reopened from the desktop file explorer or the Penbook library. Restoring a tab or starting Obsidian does not upgrade it. The normal context-menu upgrade is no longer needed.
- Penbook verifies the new notebook before writing it to the original path and keeps the old bytes in a hidden backup. If a migration is interrupted and the original path is missing, use **Recover interrupted notebook migration** and enter the original vault-relative path. The recovery command never overwrites a file at that path.

## 简体中文

- 从桌面文件列表或 Penbook 笔记本列表重新打开旧 V1 笔记本时，会在原路径自动升级。启动时恢复的标签和当前已开的文档不迁移，已移除日常右键升级选项。
- 新版本校验完成后才写到原路径，旧文件保留在隐藏备份里。若中断后原路径暂时不见，用命令面板的「恢复中断的笔记本迁移」并输入原来的库内路径；不会覆盖该路径的新文件。
