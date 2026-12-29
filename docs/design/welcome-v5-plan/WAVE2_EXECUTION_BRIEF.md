# Vossan-AI Wave 2 (v5.0 R3) 远程过夜执行速查手册

> **防失忆黄金规则**：任何新会话或上下文压缩后，**先读 `WAVE2_PROGRESS.md` + 本手册**，再按 §1 行号表**只读当前阶段对应行段**，严禁通读 1,789 行全文或重做已提交阶段。所有临时截图/日志统一写入 `/tmp/vossan-wave2-artifacts/`，严禁污染 git 工作区或 `docs/screenshots/`。

- **主蓝图**：`docs/design/welcome-v5-plan/WELCOME_REFACTOR_PLAN.md`（1,789 行，施工唯一权威）
- **跨页参照**：`docs/design/welcome-v5-plan/SITEWIDE_DOPAMINE_ARCHITECTURE.md`（1,046 行，仅对照共用 ABI/色板，Wave 2 禁改工作台页）
- **跨平台工具**：`docs/design/welcome-v5-plan/tools/{preflight-env.mjs,capture-welcome-poster.mjs,wave2-v3-verify.mjs,_shared.mjs}`
- **阶段边界**：Wave 2 交付顺序 `W2-A -> W2-B1 -> W2-B2 -> Verify/Polish`；W3-P6..P9 属后续 Wave 3，除非指令明确要求否则止步于 Wave 2 完备验收。

## 1. 精确章节行号导航表（WELCOME_REFACTOR_PLAN.md）

| 主题 | 章节 | 精确行号 | 关键验收锚点 |
|---|---|---|---|
| 开工总索引与阶段门禁 | `§0` | L5–L19 | W2-A/B1/B2/W3 交接件与证据边界；旧 v3 橙色上限与三步轨道已作废 |
| W2-A 清单与净减硬闸 | `§6.1`, `§6.3`, `§6.4` | L11, L1353–L1361, L1494, L1502–L1522, L1548 | 文件白名单、行上限、A1/A2/A3 回收（2432/1024/704 B）、实收净减 `>= 3,584 B`、回退条件 |
| W2-B1 构图与五断点坐标 | `§3.1–3.2`, `§3.4.1`, `§6.1`, `§6.3–6.4` | L12, L419–L525, L797–L832, L1362–L1366, L1509, L1523, L1549 | 5 断点（1440/1280/1024/390/360）、双窗五格、4 芯片、单 reducer、再净减 `>= 96 B` |
| W2-B2 反馈/音效/初帧 | `§2`, `§3.5`, `§6.1`, `§6.3–6.4` | L13, L222–L415, L834–L840, L1367–L1369, L1510, L1524, L1550 | 4 档 Juice、单触音与动态反馈分离、静音/光敏预算、增量 `<= +384 B`、可仅回退 fx |
| Snap / 198 盘面规则 | `§3.3` | L527–L691（核心 TS L540–L629；测试枚举 L1526） | `project/place/swap`、Snap vs Manual 198 态、4 可达解、24 三片路径、65 Snap 历史、六步盲点 |
| 6400->6475->6505 XP 账本 | `§3.4` | L693–L832（`settle()` L707–L782；48 组合 L832；概要 L254） | 6 奖励键、不变式 `6400+15n+35f+40k`、计时竞态、48 合法账本组合 `16×{00,10,11}` |
| 98 + 40 色对迁移 | `§1.2–1.3.2` | L57–L193（色板 L57–L89；98+40 表 L91–L148；亮色 L150–L176；测试同步 L178–L193） | 25 色板、98 正向对（64 文+24 图+10 实底文）+ 40 外缘诊断 + 4 禁用；`welcomeContrast.test.ts` 行级同步（参考 L1648, L1780） |
| GLSL 公式与像素渲染核 | `§5.1–5.6` | L997–L1341（六锚点/总量 L999–L1041；ABI `pack35` L1043–L1078；GLSL L1080–L1277；FBO/Bloom L1279–L1337；海报 L1339–L1341） | 单上下文六锚点、GLSL ES 3.00 函数与分段相位积分、Kawase Bloom、`1344×184` @ `stepTo(1.2)` 海报 |
| 54 TestID 映射与契约 | `§6.2` | L1380–L1468（54 固定 ID L1384–L1439；10 动态前缀+9 锚点 L1441–L1461；规则 L1463–L1468） | `49+3+2=54` 固定 ID + 10 前缀 + 9 锚点、`welcomeContracts.test.ts` 自匹配修正 |
| 逐关字节硬闸与失败回退 | `§6.3–6.4` | L1504–L1554（表 L1504–L1513；回收 L1515–L1524；硬闸 L1528–L1530；分包/裁减 L1532–L1542；回退 L1544–L1554） | 同工具链父子差值、距内控留足 `>= 1,536 B`、三级裁减顺序、严禁改脚本或第 5 规避包 |
| 验收协议与 19 项 EGM 闭环 | `§7.1–7.4`, 附录 B, EGM 表 | L1558–L1680（`stepTo` L1558–L1567；镜头矩阵 L1569–L1605；冷启动 L1607–L1625；10 否决 L1627–L1640）；L1682–L1761；L1763–L1789 | 严格 CSP、双回放零差异、540 主矩阵+25 专项镜头、12 P0 + 7 P1 工程闭环 |
| 全站共用 ABI 与迁移参照 | `SITEWIDE_DOPAMINE_ARCHITECTURE.md` | L1–L15（索引）、L16–L302（§1）、L303–L581（§2 Wave 4 公共系统） | 仅对照共用类型/音阶/色板；Wave 2 绝不触碰 Wave 4/5 工作台页 |

## 2. 今日实测基线与硬门禁红线表

- **基线测量点**：分支 `feat/obsidian-cobalt-mecha`，父提交 `26bbc5d05cc68c5124b29e917c3e92186dc05741`（与本次 Prep Commit 在全部源码/构建产物上零字节差异）
- **度量口径**：`BUNDLE_BUDGET_VERBOSE=true npm run build`（`scripts/check-bundle-budget.mjs`，Node `zlib.gzipSync(..., { level: 9 })`，`1 KB = 1024 B`）

| 指标 | 今日实测基线 | 计划目标 / 上限 | Wave 2 硬门禁红线 |
|---|---|---|---|
| `/welcome` 首屏 JS（15 chunks，gzip-9） | **164,997 B** (`161.13 KB`；raw `513,743 B`，br11 `144,936 B`) | 目标 `162.5 KB` (`166,400 B`)；CI 硬限 `180 KB` (`184,320 B`) | **W2-A 净减 `>= 3,584 B` -> 裸并集上限 `<= 161,413 B` (`157.63 KB`)**（含 768 B 准备 `<= 162,181 B` 且 `<= 162,187 B`）；**未过严禁进入 W2-B1** |
| `/welcome` 首屏 JS（W2-B1 关口） | 承接 W2-A 实测值 | 表上限 `162,091 B` (`158.30 KB`) | 在 W2-A 基础上再净减 `>= 96 B`（裸上限 `<= 161,317 B`，含准备 `<= 162,085 B`） |
| `/welcome` 首屏 JS（W2-B2 关口） | 承接 W2-B1 实测值 | 表上限 `162,475 B` (`158.67 KB`) | 增量 `<= +384 B`（裸上限 `<= 161,701 B`，含准备 `<= 162,469 B`；净线 `<= 162,816 B`，距内控 `164,352 B` 余量 `>= 1,536 B`） |
| 全局 CSS (`main-*.css`) | **51,289 B** (`50.09 KB` gz9；raw `310,196 B`) | 目标 `50.44 KB`；软/硬限 `52.50 / 55.00 KB` | 禁止全局 Tailwind/CSS 膨胀；不触碰 `src/index.css`、`src/obsidian-mecha.css` |
| 路由 CSS (`welcome-css-*.css`) | **6,316 B** (`6.17 KB` gz9；raw `28,362 B`) | 目标 `11.87 KB`；软/硬限 `12.00 / 14.00 KB` | `<= 12.00 KB` 目标，`<= 14.00 KB` 硬限 |
| 懒包 `welcome-stage` | **38,482 B** (`37.58 KB` gz9；raw `117,125 B`) | 目标 `33.57 KB`；上限 `34.00 / 42.00 KB` | 0 hit `eval`/`new Function` |
| 懒包 `welcome-fx` | **1,493 B** (`1.46 KB` gz9；raw `3,920 B`) | 目标 `5.84 KB`；上限 `6.00 KB` | `<= 6.00 KB` |
| 其它懒包 (`WelcomeLiveDemo` / `WelcomeMechaVisuals`) | `13,350 B` (`13.04 KB`) / `8,303 B` (`8.11 KB`) | 目标 `welcome-demo <= 28 KB` / `welcome-blueprints <= 14 KB` | 严禁被首屏静态闭包误吸纳 |
| 显示字体 `saira-condensed-latin-700-normal.woff2` | `17.39 KB` raw | 硬限 `25.0 KB` raw | `scripts/prerender.mjs` 阻塞检查 |
| AVIF 海报（dark / light） | **13,634 B** (`13.31 KB`) / **9,865 B** (`9.63 KB`)；合计 `23,499 B` | 单张 `<= 60 KB` (`61,440 B`) | §6.1 禁改 `public/` 旧海报（仅停引用）；新海报放 `W/fallback/hero-poster-{dark,light}.avif` |
| 单测与 7/7 CI 基线 | `npm test`: **829/829** (108 文件)；`test:worker`: **241/241** (31 文件) | 7/7 CI 全部 exit 0，0 skip，0 放宽 | 每关必跑：`typecheck`、`test:architecture`、`build`、`test`、`test:worker`、`worker:bundle:check`、`worker:config:check:deploy` |

## 3. 一键受保护文件防误改校验命令

将 `PREP_SHA` 设为本次 Prep Commit SHA（若未传则默认父基线 `26bbc5d05cc68c5124b29e917c3e92186dc05741`，两者在全部 22 个受保护路径上字节完全一致）。**任何输出非空即立刻判定违规并回滚**：

```bash
BASE_SHA="${PREP_SHA:-26bbc5d05cc68c5124b29e917c3e92186dc05741}"
CHANGED=$(git diff --name-only "$BASE_SHA" -- \
  src/domain/complianceReleaseGate.test.ts \
  src/presentation/design-system/accessibilityContrast.test.ts \
  src/presentation/legal/legalPolicyAccess.test.ts \
  public/_headers \
  src/server/security/securityHeaders.ts \
  src/index.css \
  src/obsidian-mecha.css \
  src/main.tsx \
  src/App.tsx \
  src/presentation/marketing/WelcomeConsentDialog.tsx \
  src/presentation/components/LegalFooter.tsx \
  wrangler.jsonc wrangler.pages.jsonc wrangler.worker.jsonc \
  src/presentation/design-system/MechaVfxLayer.tsx \
  graphify-out/ \
  docs/ARCHITECTURE_GRAPH.md \
  docs/screenshots/)
if [ -n "$CHANGED" ]; then echo "PROTECTED_FILE_VIOLATION:"; echo "$CHANGED"; exit 1; else echo "PROTECTED_FILES_OK (0 bytes changed)"; fi
```

同时遵守 `WELCOME_REFACTOR_PLAN.md` §6.1（L1349）附加冻结边界：禁止修改 `package.json`、`package-lock.json`、`scripts/`、`public/`、`index.html`、`MarketingChrome.tsx`、`AppWelcomeLaunchFlow.tsx`、`src/aaa-mecha-redesign.css`、工作台业务页及保留导出/选择器（`focus-timer-dial`、`.obs-vfx-badge`、`data-vfx-xp-target="true"`、`FEATURE_ICONS`、`WaitlistForm`）。

## 4. 远程环境 10 秒预检与安全降级协议（REMOTE PREFLIGHT）

开工第 1 条命令执行 10 秒离线预检（零外网下载、零包安装）：

```bash
node docs/design/welcome-v5-plan/tools/preflight-env.mjs
```

预检输出 JSON 字段 `mode` 决定本次视觉/海报执行通道（**`sharp@0.35.5` 已随 `node_modules` 传递安装并支持原生 AVIF 编解码；`playwright-core` 不在 `package.json` 中**）：

1. **`mode === "FULL_VISUAL_AND_POSTER"`**（Node >= 22 + npm + Playwright + Chromium + SwiftShader WebGL2 `readPixels` + AVIF 编码器全通过）：
   - 完整执行严格 CSP `stepTo` 截帧（覆盖 14 帧/v5.0 R3 镜头矩阵与 5 断点 `1440/1280/1024/390/360`）、视觉自审（输出一律写入 `/tmp/vossan-wave2-artifacts/`，绝不提交 PNG）与双主题 AVIF 海报重拍（遵守 §5.6 `1344×184` @ `stepTo(1.2)` 且每张 `<= 60 KB`，可用 `docs/design/welcome-v5-plan/tools/capture-welcome-poster.mjs` 或 v5 扩展脚本）。
2. **`mode === "VISUAL_ONLY_NO_AVIF"`**（Playwright + Chromium + SwiftShader WebGL2 可用，仅缺 AVIF 编码器）：
   - 完成全部截帧与视觉自审；运行海报抓取时加 `--png-only` 输出 PNG 到 `/tmp/vossan-wave2-artifacts/posters/`，在 `WAVE2_HANDOFF.md` 首行标注 `[PENDING_LOCAL_POSTER_ENCODE]` 并附本地 AVIF 编码命令。
3. **`mode === "CODE_AND_CI_ONLY"`**（缺 Playwright、Chromium 或 SwiftShader WebGL2，或远程无外网无法下载）：
   - **严禁死循环安装**（禁止反复 `npm install`、`npx playwright install`、`apt-get`）；**严禁伪造“已视觉通过”或“已重拍 AVIF 海报”**！
   - **照常完成 100% 非浏览器交付**：W2-A + W2-B1 + W2-B2 全部业务代码、全部单测（含 198 盘面枚举、48 账本组合、98+40+4 对比度、54+10+9 TestID 契约与调度/退路/音效单测）、`BUNDLE_BUDGET_VERBOSE=true npm run build` 逐关包体硬闸、受保护文件 0 改动校验与 7/7 CI 全绿，逐阶段 commit 并 `git push origin feat/obsidian-cobalt-mecha`。
   - **收尾必须生成 `docs/design/welcome-v5-plan/WAVE2_HANDOFF.md`**，首行显式写入 `[PENDING_LOCAL_VISUAL_AND_POSTER]`，列出各阶段 SHA、实测字节表与我醒来后在本机一键补跑的精确命令（含 `npx -p playwright-core node ...` 运行 verify 截帧/5 断点验收及双主题 AVIF 海报重拍）。

## 5. Checkpoint 断点续传协议（WAVE2_PROGRESS.md）

每完成一个阶段（`W2-A` -> `W2-B1` -> `W2-B2` -> `Verify/Polish`），**必须**顺序执行以下 4 步再进入下一阶段：

1. 跑通当前阶段专属单测 + `BUNDLE_BUDGET_VERBOSE=true npm run build` + §3 受保护文件校验 + 7/7 CI（任一硬闸失败须先修复或按 §6.4 回退，不得带病进入下一关）。
2. 覆盖更新 `docs/design/welcome-v5-plan/WAVE2_PROGRESS.md`，固定记录以下字段：
   - `Current Phase`（`W2-A` / `W2-B1` / `W2-B2` / `Verify` / `Done`）与 `Preflight Mode`
   - `Last Green Commit SHA` 与 `Prep Base SHA`
   - `Bundle Measurements`（`/welcome` 首屏 JS gzip-9 精确字节、相对 `164,997 B` 净增减、以及 `welcome.css` / `welcome-stage` / `welcome-fx` / `welcome-demo` 字节）
   - `Gates Passed`（7/7 CI 状态 + `npm test` / `test:worker` 通过用例数 + `PROTECTED_FILES_OK`）
   - `Completed Files & Next Exact Step`（已完成条目、下一阶段精确起点与 `WELCOME_REFACTOR_PLAN.md` 待读行号、未闭环风险或 `[PENDING_LOCAL_VISUAL_AND_POSTER]` 清单）
3. 核查 `git status --short` 无截图/临时产物，做独立清晰 commit（如 `feat(welcome): W2-A stage clock and initial bundle reclaim`、`feat(welcome): W2-B1 hero board and unified ledger`、`feat(welcome): W2-B2 juice choreography and verify harness`、`chore(welcome): W2 verify and handoff`）。
4. 在最终收尾（及每个重大阶段检查点，若远程允许推送）执行 `git push origin feat/obsidian-cobalt-mecha`，确保所有已验证进度持久化到远端分支。
