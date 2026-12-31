# Wave 2 · v7.6 最终验证记录

PR #49 的运行代码和验证脚本已在 `102537204cd70ee4d7efcdc7fa505fbfa4319763` 完成，分支为 `feat/obsidian-cobalt-mecha`。后续交接提交只更新本目录两份记录。用 `git log -1 --format=%H -- docs/design/welcome-v5-plan/WAVE2_PROGRESS.md` 查询这份记录的提交。

## 本次修复

- 控制台使用独立、穿透指针的瞬态画布。任务、习惯和专注结算从各自动作位置飞向 XP 槽。首次跨级增加扇形碎片与冲击光刃。演出结束释放画布缓冲。Hero 继续使用原 WebGL2 舞台。
- XP 主条单调追赶已入账的目标。首次升级在 410 至 580 毫秒保持旧等级的金色满槽，随后从新等级的零点充到剩余进度。标签切换保留结算状态。
- 断链、回退和拒绝在允许动态时给出 120 毫秒横向衰减和红色边缘反馈。合法更换起手保持正常确认。
- 三条路线分别记录首次完成。三者共享一个可逆的 65 XP 位。满链锁定未选项并同步切换提示。视差离窗回中，Hero 与演示独立限流，低阶间隔为 80 毫秒。
- 修正移动端尾屏光刃焦点与四组 SVG 实色标记的描边。

## 实测包体

生产构建使用 gzip-9，海报列原始文件大小。运行 `node e2e/welcome-v5-budget.mjs --gate=V7` 得到 `BUDGET_GATE_PASS`。

| 资源 | 字节 |
|---|---:|
| /welcome 首屏 JS | 159,700 |
| 全局 CSS | 50,584 |
| welcome.css | 6,571 |
| welcome-stage | 31,616 |
| welcome-demo | 10,986 |
| WelcomeLiveDemo | 95 |
| welcome-fx | 3,035 |
| welcome-blueprints | 3,339 |
| 暗色 AVIF | 53,614 |
| 亮色 AVIF | 44,623 |

## 验证结果

七项 CI 全部退出 0。应用测试 849/849，Worker 测试 241/241。对照 Prep Base `0d7c594bde58e46e4de15624e86d2c1f22961dc9` 得到 `PROTECTED_FILES_OK` 与 `FROZEN_FILES_OK`，改动均为 0 字节。

生产 Matrix 使用隔离 Chromium，六个断点、双主题、60 张实拍、0 项失败。检查了手机首尾屏、模块蓝图、任务与习惯飞线、LV13 冲击与进度条、切换标签及减少动态路径。实拍与报告在本机 `/tmp/vossan-v76-snaps/`，未纳入版本控制。复验说明见 [Wave 2 交接](WAVE2_HANDOFF.md)。
