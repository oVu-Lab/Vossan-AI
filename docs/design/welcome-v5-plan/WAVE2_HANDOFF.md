# Wave 2 · v7.6 交接

- PR #49 位于 `feat/obsidian-cobalt-mecha`，保留未合并状态。
- 已验证代码提交为 `102537204cd70ee4d7efcdc7fa505fbfa4319763`，起点为 `f233830565e2fa0644a93c0e0650284ec3a1580a`。本次文档提交的完整 SHA 可用 `git log -1 --format=%H -- docs/design/welcome-v5-plan/WAVE2_HANDOFF.md` 获取。
- 版本边界为欢迎页和验证脚本。没有新增依赖，没有改动公共样式、部署头、业务页或其他冻结文件。后续阶段未启动。

## 复验顺序

使用现有本地 Playwright 和独立 Chromium。若两者未在默认路径，设置 `PLAYWRIGHT_MODULE_PATH` 与 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`。先完成生产构建，后续测试和截帧均读取同一份 dist。

```sh
npm run typecheck
npm run test:architecture
BUNDLE_BUDGET_VERBOSE=true npm run build
npm test
npm run test:worker
npm run worker:bundle:check
npm run worker:config:check:deploy
node e2e/welcome-v5-budget.mjs --gate=V7
node e2e/welcome-v5-verify.mjs --mode=matrix
```

7/7 CI 退出 0，应用与 Worker 分别通过 849 和 241 项测试。包体按 gzip-9 计，首屏 JS 159,700 B，全局 CSS 50,584 B，路由 CSS 6,571 B，舞台 31,616 B，演示 10,986 B，演示入口 95 B，反馈 3,035 B，蓝图 3,339 B。沿用 v7.5 原始海报，暗色 53,614 B，亮色 44,623 B。

## 可见性证据

Matrix 在严格 CSP 下顺序运行，覆盖 1440×900、1280×720、1024×768、390×844、360×800、2100×900 的暗亮主题。60 张截图，0 项失败。截图文件与 `matrix.json` 位于本机 `/tmp/vossan-v76-snaps/`。

验证器冻结同一时刻，分别截取显示与隐藏控制台覆盖层的合成画面。在覆盖层范围内，任一 RGB 通道差值超过 32 即计入，要求每帧至少 120 个像素。覆盖层同时必须满足 `pointer-events: none`。这样可以发现画布有内容却被实底挡住的回归。

| 实拍事件 | 暗色变化像素 | 亮色变化像素 |
|---|---:|---:|
| 任务 | 11,230 | 10,687 |
| 习惯 | 5,049 | 5,182 |
| LV13 | 11,282 | 11,931 |

人工复核文件包括 `1440-dark-planner-impact.png`、`1440-light-lv13-impact.png`、`1440-dark-modules.png` 与 `390-light-launch.png` 及其对应主题。等级验收同时检查旧级 100%、切换标签后的峰值、新级 0% 与重放不重复计分。详细改动见 [验证记录](WAVE2_PROGRESS.md)。
