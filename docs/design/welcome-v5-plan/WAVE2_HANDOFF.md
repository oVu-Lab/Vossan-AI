# Wave 2 · v9.0 交接

交付分支为 `feat/obsidian-cobalt-mecha`，停在 PR #49。通过 `git log -1 --format=%H -- docs/design/welcome-v5-plan/WAVE2_HANDOFF.md` 查询交付提交。视觉与交互见 [设计方案](WELCOME_REFACTOR_PLAN.md)，实测与预算见 [生产验证](WAVE2_PROGRESS.md)。

## 文件入口

- `src/presentation/marketing/welcome/sections/HeroHangar.tsx` 定义首屏文案、原生锚点、点击排除与锁焦输入。
- `stage/scheduler.ts`、`stage/scenes/relayField.ts` 和 `stage/shaders/relayField.glsl.ts` 负责绘制与时序。海报文件只放在 `welcome/fallback/`。桌面与手机画布尺寸、拼接位置和 welcome.css 的背景比例必须同步。
- `demo/engine/ledger.ts` 是奖励数值来源。计时器与冲刺共用一次性专注奖励。页尾通过 `demo/progress.ts` 获取演示总分，首屏不导入演示引擎。
- `routeStyles.ts` 只拦截欢迎入口的可选包错误，保留其他页面的全局处理。

## 验收复现

依次执行以下非浏览器检查。无需安装新依赖。

```sh
npm run typecheck
npm run test:architecture
BUNDLE_BUDGET_VERBOSE=true npm run build
npm test
npm run test:worker
npm run worker:bundle:check
npm run worker:config:check:deploy
node e2e/welcome-v5-budget.mjs --gate=V7
```

浏览器使用 Playwright MCP 和独立无头 Chromium。通过 `docs/design/welcome-v5-plan/tools/_shared.mjs` 的 startCspStaticServer 提供本地 dist。在已有本地服务的情况下，以下命令只准备 MCP 回调文件，ORIGIN 为该服务的 127.0.0.1 地址。

```sh
node e2e/welcome-v5-verify.mjs --mode=matrix --mcp="$ORIGIN" --snap-dir="$PWD/.playwright-mcp/vossan-v9"
```

按文件编号 0 到 23 逐个将回调传入 Playwright MCP 的 browser_run_code_unsafe。每个回调独立启动浏览器、创建空白上下文并返回报告。检查每份报告的 failures，并汇总 screenshots、metrics 与冷访 cold 数组。准备回调本身不代表通过。本次执行将回调放在项目忽略目录，实拍与汇总另存于 `/tmp/vossan-v9-matrix/`。

断点为 1440×900、1280×720、1024×768、768×1024、390×844、375×667、360×800、2100×900。1440 双主题检查 6400 → 6440 → 6470 → 6505、冲顶与回落、重复冲刺、撤回和各下半页锚点。若只改视觉，先用四帧确认，再从零相位画布导出双主题海报。不要把本机截图、运行日志或生成的回调提交到仓库。
