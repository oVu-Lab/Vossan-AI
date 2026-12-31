# Wave 2 · v8.5 交接

已验证代码为 `1e30060b7ce9c766fc179d8b8426f0931e08df43`。PR #49 未合并，未启动 Wave 3。查询文档提交可运行 `git log -1 --format=%H -- docs/design/welcome-v5-plan/WAVE2_HANDOFF.md`。

## 复现步骤

使用本机独立 Chromium 和已有 Playwright。若自动定位失败，指定 PLAYWRIGHT_MODULE_PATH 与 PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH。按顺序执行以下命令。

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

如果调整地形着色器，先构建，再运行 `node e2e/welcome-v5-verify.mjs --posters-only --update-posters`，重新构建后核验。普通矩阵不重写海报。

## 实测证据

- 76 张截图，0 项失败。1440×900、1280×720、1024×768、768×1024、390×844、375×667、360×800 和 2100×900 均通过。手机中间态、键盘指令、锁定读数、路由回跳、冷访请求和静态降级均列入检查。
- 持续阻断 WelcomeLiveDemo、welcome-demo、welcome-blueprints、welcome-stage、welcome-fx，验证局部降级保留主体及入口。延迟引擎下载后排队第四次输入，满链和 6465 XP 保持有效。手动切换标签再点击路线入口会返回对应标签。
- 任务、习惯和 LV13 冲击均做可见合成像素差分。六帧的变化量在 5,210 至 11,990 像素之间。XP 单调追赶、峰值保持、切换标签和首次越级均有回归。
- 本地报告为 `/tmp/vossan-v85-snaps/matrix.json`。重点截图包括 `1440-light-idle.png`、`1440-dark-overdrive.png`、`1440-dark-lv13-impact.png`、`375-dark-step-1.png`、`768-light-linked.png` 和两张 `1440-*-full.png`。截图与日志均未纳入仓库。
- 七项 CI 通过，应用测试 849 项，Worker 241 项。首屏 JS 161,113 B，欢迎页样式 8,481 B，舞台 31,432 B，反馈 3,045 B，演示 11,033 B，入口 95 B，蓝图 3,338 B，全局样式 50,584 B。海报暗色 44,254 B，亮色 28,553 B。见 [进度记录](WAVE2_PROGRESS.md)。
