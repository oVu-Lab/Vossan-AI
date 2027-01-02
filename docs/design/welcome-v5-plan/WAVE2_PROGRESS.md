# Wave 2 · v9.0 生产验证

分支 `feat/obsidian-cobalt-mecha`，起点 `9f66a2cdba638e5ab5a17404e524f91e39fe2882`，Prep Base `0d7c594bde58e46e4de15624e86d2c1f22961dc9`。

## 交付变化

移除 CommandCore、resonance、heroSessionState、heroSnapshot 及绑定旧控件的测试。保留 50 个固定 TestID、8 个动态前缀与 9 个锚点。独立演示覆盖 32 种分数组合及 120 种完成顺序。撤回再完成只能恢复原值。

## 实拍与排障

- 首轮四帧暴露了光流拥挤和次链接背景过亮。第二轮降低射线密度、收窄暖光与泛光，拉开标题字距，调整手机留白。定稿四帧位于 `/tmp/vossan-v9-snaps/`。
- 定稿后生成双构图 AVIF，执行一次完整矩阵。可见浏览器在冷载期间收到了真实鼠标事件，改用隔离的无头 Chromium 复核，四个懒包请求均为零。
- 暗色 1440 用例发现旧连携与升级徽标曾共用底色。恢复独立徽标样式，重新构建并复核该用例。首个可绘帧使用调度时间，避免 lite 档首次采样时出现负年龄。真实时钟下首击和再次点击均触发绘制。
- 8 个断点 × 双主题通过。24 个用例最终 0 失败，52 张矩阵截图。1440 暗色与亮色 LV 13 演出分别有 11,269 与 11,965 个像素通过可见差分。详见 `/tmp/vossan-v9-matrix/matrix.json`，包含定向复核记录。
- 布局审计无水平溢出，无小于 44×44 CSS px 的受检操作，无被遮挡的首屏操作。严格 CSP 下无 style 节点和内联样式。静态扫描 eval 与 new Function 命中为 0。双主题对比测试覆盖 98 组正例、40 组边界和 4 项反例。
- 慢加载、四个可选包独立失败、主题持久化、键盘焦点、三档切换、减弱动态效果与 vfx=off 均通过。对 /、/welcome、/welcome/ 另做了可选包错误事件拦截检查。

## 门禁

7/7 CI 通过。主测试 835/835，Worker 241/241，均为零跳过。架构检查首次启动遇到沙盒 IPC 限制，授权环境中完成。完整 CI 后对徽标与 lite 帧时间修复做了定向生产构建、预算、契约 8/8、舞台测试 27/27 和浏览器复核。未重复完整 CI 或全矩阵。

| 资源 | 最终字节 | KB | 上限 KB |
| --- | ---: | ---: | ---: |
| 首屏 JS | 158362 | 154.65 | 161.80 |
| 全局 CSS | 50584 | 49.40 | 52.50 |
| welcome.css | 5589 | 5.46 | 12.00 |
| welcome-stage | 31757 | 31.01 | 34.00 |
| welcome-fx | 2210 | 2.16 | 6.00 |
| welcome-demo | 10342 | 10.10 | 28.00 |
| welcome-blueprints | 3337 | 3.26 | 14.00 |
| 暗色 AVIF | 57251 | 55.91 | 60.00 |
| 亮色 AVIF | 56757 | 55.43 | 60.00 |

JS 和 CSS 按预算脚本的 gzip 字节计，AVIF 按文件大小计。V7 返回 BUDGET_GATE_PASS。相对 Prep Base 返回 PROTECTED_FILES_OK 与 FROZEN_FILES_OK。未增加依赖，未合并 PR #49，未启动 Wave 3。

## /welcome v10

首屏改用原创矢量字标和双层弧形光学场。WebGL2 随页面启动，静态模式使用同源着色器生成的横竖屏 AVIF。试玩在结算升级时替换仪表画面，保留原有 XP 账本和同步启动事件。

生产包首屏 JS 155.98 KB gzip，路由 CSS 7.20 KB gzip。7 项检查通过，主测试 835 项、Worker 241 项。Playwright 覆盖 1440、1280、768、390、360 双主题以及静态和分包失败降级。预算入口复用生产脚本，浏览器验收沿用 public/_headers 的 CSP。

## /welcome v11 · Kinetic HUD

从 `5e7599f` 保留首屏光场、字标、仪表、拖拽和 XP 引擎。静态入口共用原生 HudTrigger，试玩和蓝图通过懒加载的 LockRail 共享弹簧选中轨。移动抽屉的档位横排，保留键盘回焦。

生产 gzip 预算实测首屏 JS 156.25 KB，路由 CSS 9.09 KB，demo 10.01 KB，blueprints 3.51 KB，stage 31.27 KB，fx 2.16 KB。7/7 检查通过，主测试 837 项，Worker 241 项。相对 Prep Base `0d7c594` 检查结果为 PROTECTED_FILES_OK、FROZEN_FILES_OK。

Playwright 在 public/_headers 的 CSP 下验证双主题、10 种视口、3 个频道、6400 → 6505 XP 升级及防重复奖励、键盘启动、静态和分包失败降级。六张实拍保存在本机 `/tmp/vossan-v11-snaps/`，未入库。

## /welcome v12 · 交互试玩与产品介绍

在 f1183fa 上实现研究矩阵的七项设计。任务轨道、冲刺光环、35 天矩阵与等级演出读取现有账本；首屏采用单层 CTA，下层七区以产品内容为主。未增加依赖。对照 0d7c594 通过 PROTECTED_FILES_OK、FROZEN_FILES_OK。对照 5e7599f 光场、海报与 HeroHangar 受保护部分通过 V10_OPTICS_OK，HeroHangar 整文件与 f1183fa 一致。

本地 7/7 CI 通过，主测试 838 项，Worker 241 项。生产 gzip 首屏 JS 156.46 KB，路由 CSS 6.76 KB，demo 9.65 KB，blueprints 1.90 KB，stage 31.26 KB，fx 2.31 KB。welcome 分包动态代码扫描 0 命中。

Playwright MCP 在生产 CSP 下通过 24/24 用例，覆盖双主题 8 种尺寸、6400 → 6505 XP、切换与撤回、键盘、静态模式及分包失败。复核六张实拍后收窄晋级光线并调整计时数字，验收图保存在 /tmp/vossan-v12-snaps/，未入库。
