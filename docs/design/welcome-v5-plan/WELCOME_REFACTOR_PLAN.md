# Vossan AI · v5.0 R3 | 个人成长 OS 与「留一格」

**施工图 A · 2026-12-28**　PR #49 · 制作人指定 `feat/obsidian-cobalt-mecha` @ `26bbc5d`。本轮只交蓝图。Wave 1 保持，获批后从 W2-A 开始。工作台另见同目录 SITEWIDE_DOPAMINE_ARCHITECTURE.md。

## 0　开工索引 · 每次只取当前关口

**两秒读产品，三秒敢动手，十五秒看懂一次取舍。** 首屏先认得 Vossan AI 的本地成长工具，再让访客用它们安排一次被来电打断的学习。第一下要有触感。首构要能解释为何留五分钟。正式用户的第一次使用从空白本机开始。这里的时间是待检验目标。

| 关口 | Neon 的输出 | Helium 的输出 | 无证据就停 |
|---|---|---|---|
| W2-A | §6.1 路径白名单，抽下层交互、保留 SSR 地标和原功能 | §5.1–5.5 单时钟、六锚点、FBO 退路，§6.3 双闭包测量 | 先取同工具链父版，实收净减 ≥3584 B，含准备 ≤162187 B。未过不得写 B1 |
| W2-B1 | §3.1–3.3 五端坐标、产品入口、吸附和手动、可逆提示，§6.2 真实宿主 | §3.3–3.4.1 纯投影、单账本、两入口和原测试逐行同步 | 再净减 ≥96 B。手动 198 态、首局 24 条三片路径、48 账本、54+10+9 个宿主逐项核实 |
| W2-B2 | §2、§3.5 首触、静音与无障碍，§7.2 双端真冷屏 | 静态单触音与动态反馈分离，时钟、GL、WAAPI、网络故障 | §7.2.2 不教规则的真人门；一笔一声、同一目标。不可用熟练演示员代验 |
| W3-P6/P7/P8/P9 | §4.1–4.10 原顺序落下层，旧入口无引用再撤 | §6.4 逐包归属，§7 真实生产与验证构建对照 | 每关守体积、保护边界和原七门。工作台、App、全局壳留到独立 PR |

**交接件。** 每关只交变更路径差异、父子产物静态与无交互请求并集、指定场景的前后截图和未通过清单。动手前读本表、§6.1 封存并集与本关链接。规则以 §3、帧级参数以 §2/5、字节以 §6.3 为准。旧结论不构成放行。任何代理都不能自行缩掉手机交互、改口径、以截图推断计分或以估算代替实际字节。

**证据边界。** 本轮按现役 demoEngine.ts 与 demoEngine.test.ts 逐行核对。其它源码行号沿用前次定位。全篇为拟施工合同，盘面和色对属于数学核算。未执行构建、测试、浏览器或用户研究。附录 B 原文保留，仅作历史快照。1.5% 橙色上限、三步光学日轨及固定顺序引导均为 [SUPERSEDED BY v5.0]。

## 1　首屏的玩法与视觉语言

### 1.1　把被打断的时间做成可以改写的地形

第一眼先认出 **VOSSAN AI · Personal growth OS**、本地与开源承诺以及八项能力。接着看见一条被来电切开的学习时间带。数字把 15m 和 10m 变成真实落点。焦点是用哪一项工具，主动给什么留位置。即使静音、隐藏积分、停用粒子，访客也能看见取舍并进入实际产品。

#### 设计依据与可推翻的预测 · R3

研究提供方向。下列分钟数、频率、颜色和通过线是本产品的设计选择，不能把快感、学习成效、留存或多巴胺水平写作已获实验证明的结论。

| 来源 | 从研究取用的判断 | 具体规则与可见输出 | 会使本方案失败的观察 |
|---|---|---|---|
| [Hunicke、LeBlanc、Zubek 2004，MDA](https://aaai.org/papers/ws04-04-001-mda-a-formal-approach-to-game-design-and-game-research/) | 从规则、运行中的行为及体验三层回查 | 五格、一次不可跨越的来电、互斥的时间预算 → 同一组片换序改边 → 折带真的接通，来电后还知道下一步 | 交换 P 与 F 后，只改颜色不改结果 |
| [Ryan、Rigby、Przybylski 2006，SDT 与游戏](https://selfdeterminationtheory.org/SDT/documents/2006_RyanRigbyPrzybylski_MandE.pdf) | 自主感与胜任感和乐趣相关，联结感有社会情境 | 选择先后、主动撤回，三种等价构筑，保留用户定下的下一步。单人可完成所有核心内容，协作只在双方原有授权范围 | 不选推荐、关激励或不分享就失去功能 |
| [Sweetser、Wyeth 2005，GameFlow](https://doi.org/10.1145/1077246.1077253) | 挑战、技能、可控性、目标和反馈一起评估 | 先显示一条目标与两个时窗。选片立即报空间差，任意时长构思，主动换窗增加难度。候选边 120ms 画完，真实排演 3000ms，等待永不扣分 | 只能读教程，或停下来想就丢进度 |
| [Gollwitzer、Sheeran 2006，执行意图](https://doi.org/10.1016/S0065-2601(06)38002-1) | 预先把明确情境与下一动作配对 | 来电后第一格影响回想。工作区可写“当…就…”，保存稳定关联键，只在用户指定的情境再出现时给一条可收起的 44px 行 | 仅凭时间接近、同名、AI 推测产生边或代替确认 |
| [Deci、Koestner、Ryan 1999，外部奖赏元分析](https://pubmed.ncbi.nlm.nih.gov/10589297/) | 某些预期的、附带条件的外部奖赏可能损及内在动机，信息性反馈有不同作用 | 先显示完成了什么、保住了什么，再显示可隐去的 XP。连携不乘分，休息无债，关闭奖励后任务、日历、复盘与真实进度全可达 | 先问积分才知道做了什么，或用进度损失逼签到 |
| [Sheldon、Lyubomirsky 2012，HAP](https://pubmed.ncbi.nlm.nih.gov/22361725/) | 珍视已有变化和体验多样性值得检验，研究场景与本产品不同 | 周复盘让本人保留一件有用的方法，下一周期只选一个变量替换。连续相同结果压缩成静态印记，音量与亮度永不随天数增加 | 第三周只剩更大的数字、更密的火花与更长门槛 |
| [Kao 2020，The effects of juiciness in an action RPG](https://doi.org/10.1016/j.entcom.2020.100359) | 该游戏实验中两端强度的表现均较差，不能外推一个通用最优强度 | 草稿无粒子，单项、因果边、首次突破分别只有一个表现所有者。日常 T3 两次/10min 封顶，静默时只留结果 | 弱反馈无法判断成功，或取消、重做和真正突破一样响 |
| [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/) 与 [2.3.1 解释](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html) | 文本与非文本对比、键盘、暂停、光敏分别验收 | 本项目采用 44px 热区、双主题实底、无拖动等价入口、停动画和零全屏闪。不能以 16ms 持续时间替代实际面积和亮度验收 | 单靠色相辨别成败，或用平均帧率替代逐帧检查 |

#### 构图与运动语言

一条从左下挑起、在中缝错跃、从右上落回的双面宽带。切口沿阅读方向前倾，角度 12°。五格只有刻痕，没有五个方盒。镂空让底色穿过，压在带面上的数字与标志独立对齐。仅有一处暖色实心主入口。大号窄体字、短横向刻痕、纸带背面与唯一的折线阴影构成轮廓。禁止贴图三维件、圆形雷达、满屏网格和价值无关的计数器。

| 状态 | 底面 / 主形 / 操作与结果的视觉权重 | 形变与色面 | Standard 表现上限 |
|---|---|---|---|
| idle | 60 / 30 / 10 | 五枚压痕，volt 主面、深蓝背面、两条错位的 1px 白缝。亮版仅主 CTA 与单个刻芯可黄 | 静态完整轮廓，零粒子，零自动计分 |
| 编辑 | 58 / 30 / 12 | 已放片占满相应齿距，未用格保持负形。选 Focus 时中央分界合并 | 28ms 键内压弹、120ms 接合，新边有一次局部短脉冲。无弹分、无震、无升调 |
| 已连候选 | 55 / 31 / 14 | 折点按真实边换位，线为断续预览，剩余 0m 时边保留，缺口显示文字原因 | 仅局部形变。两条虚线也不给庆祝 |
| 排演 | 52 / 32 / 16 | 按时间预算等分扫过五格，遇到来电有一次明显的过桥停顿。经过预览边时边依次显为实线 | 只在用户主动运行后出现，随暂停冻结 |
| 已验证单边 | 52 / 30 / 18 | 对应一处开口折回，止于实际关联片。没有预留时停在这里 | T2 12 粒，640ms 清场。单动作 T1 6 粒 |
| 首次构筑 | 44 / 30 / 26 → 56 / 30 / 14 | 唯一空位变成有底色的签名切口，两束从已验证的片汇合。回声做远端折返、节拍做相邻双折、接续在断口穿插 | T3 36 粒，940ms 归静。新形态留在纸带上，不循环追光 |
| 真升级 | 同首构 | 用真实旧条满格、换级、余值代替构筑标的主镜头；新构筑若同笔发生放在次行 | 同一个 T3，不叠两个冲击 |

这些数字分配视觉注意力，不是饱和像素配额。响应时间、像素避让和峰值许可均另验。两条带在工作台分别缩成计划与实际，留白保持可选。

### 1.2　封闭色板

PR #49 仅在欢迎页现有的亮 `.wx-root` 和暗 `.dark .wx-root` 首个声明块内写入下列 25 个实值。Wave 4 在工作台主题根增加同值 `--vs-*`；保留欢迎页两块字面量并作逐键等值守卫，防止当前解析器读不到 var()。欢迎页不得静态引用全站主题入口。未列入的旧 `--wx-cel-shadow` 过渡期仅作装饰别名，原消费者移除后删。

| 路由变量 | 共用语义变量 | 暗 | 亮 | 允许用途 |
|---|---|---|---|---|
| `--wx-canvas` | `--vs-canvas` | `#070A21` | `#FFFAE8` | 通栏底色，画布清边与 CSS 共用 |
| `--wx-plate-1` | `--vs-plate-1` | `#0F1739` | `#FFFFFF` | 标题、浮字底片、输入区 |
| `--wx-plate-2` | `--vs-plate-2` | `#14234D` | `#DEF5FF` | 相邻行、选中页、读数底片 |
| `--wx-graphite` | `--vs-graphite` | `#202E5A` | `#E1E9F8` | 压下与次级面，无透明叠色 |
| `--wx-seam` | `--vs-seam` | `#394579` | `#D6B862` | 仅分割装饰，不表达状态 |
| `--wx-ink` | `--vs-ink` | `#FFF9EB` | `#12143F` | 正文、输入、日期 |
| `--wx-ink-muted` | `--vs-ink-muted` | `#C0CFFF` | `#394367` | 次文、占位、注解、未选图标、分界 |
| `--wx-cobalt` | `--vs-cobalt` | `#8FAFFF` | `#2339C2` | 任务、焦点外环、下划线链接 |
| `--wx-ice` | `--vs-ice` | `#58ECFF` | `#00587C` | 计时、信息、连接 |
| `--wx-ignite-text` | `--vs-ignite-text` | `#FF965B` | `#A62B0A` | 协同、动作提示 |
| `--wx-emerald-text` | `--vs-emerald-text` | `#50F4B6` | `#006146` | 习惯、完成、有效 |
| `--wx-gold-text` | `--vs-gold-text` | `#FFDB4B` | `#784700` | 等级、纪录、奖励 |
| `--wx-berry-text` | `--vs-berry-text` | `#FF99CC` | `#991056` | 错误、重试、个人最好标识 |
| `--wx-ignite` | `--vs-ignite` | `#FF6A1A` | `#C84306` | 实色强调按钮，专用 on-ignite |
| `--wx-on-ignite` | `--vs-on-ignite` | `#05070B` | `#FFFFFF` | 仅在 ignite 上 |
| `--wx-sun` | `--vs-sun` | `#FFDB38` | `#FFDA15` | 升级片、亮版主 CTA |
| `--wx-punch` | `--vs-punch` | `#FF7246` | `#FF683D` | 关联片、压条 |
| `--wx-mint` | `--vs-mint` | `#36EDB4` | `#12E7AE` | 习惯片与条头 |
| `--wx-volt` | `--vs-volt` | `#3045E5` | `#263BDD` | 大块折带、已选填充 |
| `--wx-on-warm` | `--vs-on-warm` | `#070A21` | `#12143F` | sun / punch / mint 实底字 |
| `--wx-on-volt` | `--vs-on-volt` | `#FFFFFF` | `#FFFFFF` | 仅在 volt 上 |
| `--wx-emerald` | `--vs-emerald` | `#36EDB4` | `#006146` | 非文字图形 |
| `--wx-gold` | `--vs-gold` | `#FFDB38` | `#784700` | 非文字图形 |
| `--wx-focus` | `--vs-focus` | `#8FAFFF` | `#2339C2` | 控件外侧 2px 指示，间距 3px |
| `--wx-guard` | `--vs-guard` | `#0F1739` | `#FFFFFF` | 动态区不透明文字托底 |

固定尺度也成对下沉。`--wx-hair:1px`，`--wx-ring:2px`，`--wx-ring-gap:3px`，`--wx-hit:44px`，`--wx-unit:8px`，`--wx-cut:12px`，`--wx-max:1344px`，`--wx-z-field:1`，`--wx-z-content:10`，`--wx-z-sticky:20`，`--wx-z-impact:35`。Wave 4 同名换 `--vs-` 前缀。运行量 `--wx-charge`、`--wx-xp`、`--wx-tail`、`--wx-seek-progress` 均为 0..1，`--wx-dx` 和 `--wx-dy` 为带 px 的输入，初值 0。其他效果色只许从表内线性混合得到，不能承载文字或唯一状态。

### 1.3　可直接参数化的对比度表

每个通道 `s = byte / 255`。若 `s ≤ 0.04045`，线性值为 `s/12.92`，否则为 `((s+0.055)/1.055)^2.4`。`L = 0.2126R + 0.7152G + 0.0722B`。对比度为 `(max(L₁,L₂)+0.05)/(min(L₁,L₂)+0.05)`。表格只展示到两位，断言用原始浮点值。主体文字含占位、禁用说明、错误与焦点提示一律 ≥4.5，大字与有意义的非文字 ≥3。四种底均完全不透明。

| 主题 | 前景 | canvas | plate-1 | plate-2 | graphite |
|---|---|---:|---:|---:|---:|
|暗|ink|18.62|16.64|14.52|12.50|
|暗|ink-muted|12.67|11.32|9.88|8.51|
|暗|cobalt|9.07|8.11|7.07|6.09|
|暗|ice|13.83|12.36|10.79|9.29|
|暗|ignite-text|9.09|8.12|7.09|6.10|
|暗|emerald-text|13.92|12.44|10.86|9.35|
|暗|gold-text|14.41|12.88|11.24|9.68|
|暗|berry-text|9.94|8.89|7.75|6.68|
|暗|emerald|12.96|11.59|10.11|8.71|
|暗|gold|14.37|12.85|11.21|9.65|
|暗|focus|9.07|8.11|7.07|6.09|
|亮|ink|16.78|17.54|15.54|14.37|
|亮|ink-muted|9.25|9.67|8.57|7.92|
|亮|cobalt|8.25|8.62|7.64|7.07|
|亮|ice|7.48|7.82|6.93|6.41|
|亮|ignite-text|6.76|7.07|6.26|5.79|
|亮|emerald-text|7.18|7.50|6.65|6.15|
|亮|gold-text|7.44|7.78|6.89|6.38|
|亮|berry-text|7.84|8.19|7.26|6.72|
|亮|emerald|7.18|7.50|6.65|6.15|
|亮|gold|7.44|7.78|6.89|6.38|
|亮|focus|8.25|8.62|7.64|7.07|

实心操作件的后两列为填色本身相对四种外底的最低值，仅作边界诊断。凡低于 3 的填色必须另外画 1px ink 外边，最差 12.50 / 14.37。外侧焦点环始终隔着 3px 原底，禁止落在彩色填充或渐变上。

| 填充 | 配字 | 暗字比 | 亮字比 | 暗填色边缘最低 | 亮填色边缘最低 |
|---|---|---:|---:|---:|---:|
|ignite|on-ignite|7.04|4.93|4.58|4.04|
|sun|on-warm|14.37|12.77|9.65|1.13|
|punch|on-warm|7.21|6.10|4.84|2.36|
|mint|on-warm|12.96|10.91|8.71|1.32|
|volt|on-volt|6.76|7.63|1.94|6.25|

**40 个外缘诊断值。** 下列填色与外底直接相邻时按非文字 3:1 判定，需描边的组以独立 ink 轮廓复测。

| 主题 | 填色 | canvas | plate-1 | plate-2 | graphite | 轮廓要求 |
|---|---|---:|---:|---:|---:|---|
| 暗 | ignite | 6.82 | 6.10 | 5.32 | 4.58 | 可直接用 |
| 暗 | sun | 14.37 | 12.85 | 11.21 | 9.65 | 可直接用 |
| 暗 | punch | 7.21 | 6.45 | 5.62 | 4.84 | 可直接用 |
| 暗 | mint | 12.96 | 11.59 | 10.11 | 8.71 | 可直接用 |
| 暗 | volt | 2.89 | 2.59 | 2.26 | 1.94 | 加 1px ink |
| 亮 | ignite | 4.71 | 4.93 | 4.37 | 4.04 | 可直接用 |
| 亮 | sun | 1.31 | 1.37 | 1.22 | 1.13 | 加 1px ink |
| 亮 | punch | 2.75 | 2.88 | 2.55 | 2.36 | 加 1px ink |
| 亮 | mint | 1.54 | 1.61 | 1.42 | 1.32 | 加 1px ink |
| 亮 | volt | 7.30 | 7.63 | 6.76 | 6.25 | 可直接用 |

- 背景与文字共 8×4×2 = 64 对，emerald、gold、focus 图形另 24 对，实底字 10 对，合计 98 对正向值。暗色正文最差 6.09，亮色 5.79，实色字最差 4.93。10 组填色边缘逐背景检查，暗 volt、亮 sun/punch/mint 必须有 ink 外缘。XP 的填充显示于 plate-1 轨槽，填充末端另用 ink 画 2px 刻线，完成和未完成分别有勾和空缺。
- 普通、hover、pressed、focus-visible、selected、pending、disabled、visited 均从上述集合选色。hover 改标记位置，pressed 换 graphite，disabled 加文字和断线，不给文字或祖先降 opacity。链接有下划线，失败同时给图标及短句。
- 下列测试变更只针对路由自身 `welcomeContrast.test.ts`。受保护的 `accessibilityContrast.test.ts`、法律与合规测试原样保持。禁止用历史常量表替代正在发布的 CSS。
- 浏览器按文字实际背板、祖先透明度与控件邻域二次核验。采样抗锯齿外的实心笔画和同层底色，配合 computed style 复算。小字没有实心像素时按前景与实际底板算，逐帧确认背板覆盖文字包围盒。强制颜色用系统 Canvas、CanvasText、Highlight，去光场，保留边框和勾。这里确认的是色对数学，运行时 AA 留给 §7。

### 1.3.1　亮色的形状与接缝

1. 大底使用低饱和浅奶白 `#FFFAE8`，交替面退成冷白蓝 `#DEF5FF` 和 `#E1E9F8`。禁止用另一片黄底托黄按钮。折带的静态可见色面只用 `#263BDD` 与它的深色折面，交界为 1px 内缝；idle 珊瑚面积为零。黄只落在主 CTA 和一根进度端刻的内芯。主 CTA 亮版 `#FFDA15` 与文字 `#12143F` 为 12.77:1，直接对奶白仅 1.31:1，必须加 1px 深墨轮廓。按钮 2px 小圆角、一个 12px 背片斜口，字不旋转，不做贴纸状白边、描字、网点、厚重偏移阴影或散落星芒。
2. `MarketingChrome.tsx:200–211,331–343,582–589` 的 header/footer 不是纯色像素。`aaa-mecha-redesign.css:3104–3106` 实际为亮 rgba(238,240,236,.92)、暗 rgba(3,4,7,.90)，且有 blur、边线和进度轨。`src/presentation/pages/WelcomePage.tsx:50–53` 已传 rootClassName，`MarketingChrome:693–705` 壳、main 与 footer 同根。仅在该路由内封实底，保持冻结文件、边线的 1px 占位和 2px 滚动进度功能，保留原键盘导航。
3. 顶部桥接属于 Hero 开头的原有空间，底部桥接属于末区下内边距，**不额外占一行**。亮边从 #EEF0EC、暗边从 #030407 开始，前 8px 纯色，后 56px 用 sRGB 线性渐变进入各自 canvas。末区在 footer 前镜像退回。首尾带下禁画 GL、海报、噪声与光晕，标题直接用 ink。边缘处亮 ink 15.29、muted 8.43，暗 ink 19.53、muted 13.29。标题跨渐变只许 ink；亮版对各通道最低值 `#EEF0E8` 仍足够。导航、进度和 footer 的本职 1px 线不算异常色阶。
4. 只替换 #49 本页的 `.wx-root` 后代。/about、/pricing、其它公开页无该根，原 CSS、色值、SEO、链接及 DOM 不动。直接加载、SPA 来回、滚动到顶、滚到底、切主题、GL 故障各截帧。取 x=12、W/2、W−12 且避开文字、装饰线的 3×3 平底样本，比较壳内实色与桥接前 8px，同一 sRGB 栈各通道差 0。中段比较相邻无内容水平扫描行，任一通道跳变 >1 byte 就退回。将 header 设为透明而声称同色不通过。

```css
/* 整段放在原 @layer wx 内；固定颜色仅作壳接缝，未增加语义角色 */
.wx-root { --wx-edge:#EEF0EC; }
.dark .wx-root { --wx-edge:#030407; }
.wx-root .obs-header, .wx-root .obs-footer {
  background:var(--wx-edge) !important;
  backdrop-filter:none !important;
  border-color:transparent !important;
}
.wx-root .obs-header > span.block { background-color:transparent !important; }
.wx-root .wx-hero {
  background:linear-gradient(to bottom,var(--wx-edge) 0 8px,var(--wx-canvas) 64px) top / 100% 64px no-repeat;
}
.wx-root .wx-final {
  background:linear-gradient(to top,var(--wx-edge) 0 8px,var(--wx-canvas) 64px) bottom / 100% 64px no-repeat;
}
.wx-root .obs-footer a, .wx-root .obs-footer button { min-block-size:44px !important; }
```

上两条根声明须合入原首块。`--wx-edge` 是路由专用桥接值，不列入 25 个语义 token。Hero 与末区的底色由根提供，渐变以外保持透明。末区底部 padding 至少 64px，包含在其最小高内。共享 CTA 的 `.obs-cta-face`、箭头、3px 色条和 :before/:after 需在本页同步核对 computed style。Hero 中限定 `.wx-root .wx-hero-launch-btn .obs-cta-face` 与其直接 SVG，文字和图标取 on-warm 或 on-ignite，压掉旧 shadow 与渐变，原 3px 条改为同一墨色。前景活动光带必须走文字安全区外。

### 1.3.2　welcomeContrast.test.ts 行级同步

基准套件实际是两个 it。亮暗 39 个正向阈值与 3 个负向阈值共 42 个数值检查，解析存在性另算。新值会使三条旧负例变为合法正例。下表按旧行定位，同一提交同步 CSS、规则与 fixture，保留负向检查的目的。

| 基准行 | 必须实施 | 拒绝做法 |
|---|---|---|
| L6、8–18、41–43 | 保留从实际 welcome.css 解析。两主题第一块各含 25 个六位 hex 与一个 edge，逐名断言存在、无重复、role 值和 §1.2 相等。单独读取 edge，不计入 25。 | 先出现只含布局的 .wx-root、将首块换成变量引用、从测试文件自身取色 |
| L20–38 | L22 分段点改 .04045，其余 WCAG 权重与未舍入比较保留。两个分段点之间无 8 位整数色值，旧色对结果不被改写。 | 先 toFixed 再比较或使用透明层名义底色 |
| L45–69 | 暗 18 条正向均保留。L47–50 ink×4，51–54 muted×4，55–57 cobalt×3，58–61 ice×4，62–64 ignite-text×3。 | 删除任一配对或降到 3 |
| L70 | cobalt / graphite 改正向 ≥4.5，实算 6.09。新增真实反例 volt / graphite =1.94，断言 <3，且此按钮必须有独立 ink 外缘。 | 跳过旧测试或无条件取反 |
| L73–101 | 亮 21 条正向均保留。L75–82 两墨×4、83–85 cobalt×3、86–88 ice×3、89–91 ignite-text×3、93–96 ignite 图形×4，后四最低 4.04。 | 用当前不再使用的旧主题 fixture 求通过 |
| L102 | cobalt / graphite 改正向 ≥4.5，实算 7.07。新反例 sun / canvas =1.31，断言 <3，独立检查实际轮廓。 | 黄底直接贴奶白作为唯一控件边缘 |
| L103 | ice / graphite 改正向 ≥4.5，实算 6.41。新反例 seam / graphite =1.58，断言 <3。 | 用分割线单独表示选中 |
| L104–105 前 | 按上表枚举其余角色。额外负例 `on-volt` 白压暗 ignite =2.87，断言 <4.5。渲染时检查每种实底控件的真实字色与外缘。 | 删除所有反例或改动全局保护测试 |

计数方法固定。取前 8 个文本角色×4 底×2 主题，3 个图形角色×4 底×2 主题，5 个实底字×2 主题，共 98。再取 5 种填色对 4 底×2 主题共 40 个外缘诊断，已包含 L93–96。按 `theme|fg|bg|purpose` 去重，不能把旧 39 再相加。四个禁止组合独立对真实 CSS 求值。低于 3 的填色外缘另验 ink，不得断言所有填色自身都 ≥3。

### 1.4　CSS 工艺

以下是布局摘录。唯一的第一行与唯一的 @layer wx 块保留，根选择器的变量和布局合并。

```css
@layer wx-fallback, wx;
@layer wx {
  .wx-root { color:var(--wx-ink); background-color:var(--wx-canvas); }
  .wx-root .wx-keybed { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:8px 16px; }
  .wx-root .wx-key { position:relative; min-inline-size:44px; min-block-size:44px; }
  .wx-root .wx-key:focus-visible { outline:2px solid var(--wx-focus); outline-offset:3px; }
  .wx-root [data-wx-contrast="true"] { color:var(--wx-ink); background:var(--wx-guard); }
  .wx-root .wx-hero-launch-btn.obs-cta-focal { filter:none !important; }
  @media (min-width:768px) and (max-width:1359px) {
    .wx-root .wx-keybed { column-gap:12px; }
  }
  @media (max-width: 767px) {
    .wx-root .wx-keybed { grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px 10px; }
  }
}
```

- 全文件第一行严格如上。每个逗号后的选择器也带 `.wx-root`，含主题、媒体、伪类。§3.2 的 keybed 分档与本节同选择器合并，只声明一份 grid 和 gap。布局子项 `min-inline-size:0`，长文 `overflow-wrap:anywhere`。仅背景层裁切。只给伪元素做 12px 斜切，按钮本身保留完整矩形命中与焦点框。1px 装饰切口不能冒充输入边界。
- 允许一个连续色面串起多行、每行一条分隔、一道实色压边、局部 2px 方向阴影。数字用 tabular-nums。每个区只允许一个有轮廓的操作组，组内用空白和短线分隔。禁止重复的四边描边盒、渐变外发光字、整面 blur、滤镜叠影、随机 RGB 分离和等宽三卡价格墙。
- 覆盖未分层 `aaa-mecha-redesign.css:3152` 的 filter 必须处理层优先级，先移除欢迎页旧工具类，无法移除的共享 CTA 只对 §1.3.1 与本节列出的路由内壳、按钮和触控边界强制覆盖，实测 computed filter 为 none。不能靠提高普通选择器权重越过未分层规则。
- 允许 CSS class、data 属性切换、SVG 几何属性、WAAPI 和验证过的数值 CSSOM `element.style.setProperty('--wx-…',value)`。禁止 CSS 文本写入、内联 style 标签、JSX 静态 style 块、插入规则、动态求值、动画库自动注入样式、运行时下载字体。JS 禁用时主要标题、锚点及入口仍有语义。

## 2　Vossan Juice Engine | 收据、时钟与反馈

### 2.1　一份业务事实，一份呈现

#### 双文档共用执行表 · JUICE/5-R3

| Context | T1 | T2 | T3 | T4 |
|---|---|---|---|---|
| showcase | 装饰停 16，抵达 196，前条 316，尾条 576 | 停 24，抵达 184，前条 304，尾条 564，640 清 | 停 32，抵达 250，370 定形，450 换标，590 余值，850 追平，940 清 | 启动键 120 起蓄，720 满，松手 click 一次，取消 120。排演取真实 3000 |
| daily | 背片 .982，0–16 停，16–140 回传，4 粒 | 16–180 送达，180–420 退尾，12 粒，表现间隔 ≥850 | 0–240 汇合，240–440 换标，440–680 填余，24 粒，无闪 | 真实业务进度 q，普通操作不要求长按 |
| quiet | 仅准备时 90ms 预设反馈 | 关闭 | 仅 settled，0–160 收，160–380 到达，380–620 留结果，≤12 粒，无闪无震 | 实际时钟或呼吸 phase，不套 720ms |
| read | 仅原生焦点 | 关闭 | 关闭 | 关闭 |

单位 ms。showcase 的完整时序在 A §2.2。其它情境按本表取上限。局部图标可提前终止，不能再起一条奖励时间线。daily T3 间隔 ≥30s 且滚动 10min ≤2 次，提示音间隔 ≥180ms、峰值乘 .65，quiet 结束音另行允许。showcase 仅首次突破可有 16ms 局部冲击，所有 Reset 之间仍 ≥1800ms，普通波 ≥358ms。页面隐藏、文字输入或弹层出现即停，不补播。设备降级和用户关闭效果优先。

#### 首局触感 · 两份图共用

这四行是用户体验的递进顺序。M1、M2 是零奖励的本地编辑提示。业务 Tier 1/2/3 仍分别是单项、真实关联、首次突破，Tier 4 仍只描述持续输入。不得用修改层号的方式让一次编辑触发两套特效。

| 用户所见 | 键内与场内时序（ms） | 听感、触觉与限制 |
|---|---|---|
| ① M1 放第一片 | 指针或键盘按下，0–28 背片 Y+1px、scale .968。松开后 0–52 回至 1.012，52–112 归 1。落位确认后在齿距内扫一条 2×14px 短刻，0–96 走 18px，120 合齿 | 已开声时一次轻触音，获准的微触觉在静音时最多一次。零奖、零顿帧、零粒子。加载中只给实按，不能先报落位 |
| ② M2 新的候选关系 | 复用同一次 M1 按下。可见新边替代普通短刻，0–40 两端各向内 2px，40–120 画完虚线，120–176 端点从 3px 收回 2px。两边同现只动一条，另一条立即静态显示 | 沿用本次触音，绝不再起第二声。无升调、无冲击、不消耗已见奖励。拆除时 96ms 回收到原点 |
| ③ T3 首次构筑 | 真实排演满 3000 后才起。0–32 停装饰、250–266 受限命中、370–450 留白盖印、590–850 追条、940 静止 | Standard 上限 36 粒，一组形态双音。未跨级只走到真实进度，绝不出现假满条 |
| ④ T3 首升 LV13 | 独立首获交易过线，250–370 注满，370–450 换级，450–590 填余，850 追平，940 静止 | 1046.50 与 1318.51 Hz 同起。若和构筑同笔优先等级，另一结果仅入摘要。全程单个冲击、一个目标 |

**归属。** M1/M2 只用于 showcase 中的试排片。共用 `input` 与编辑投影，不调 `commit`、不发 Frame、不改任何收据。可撤回的按压从原生 down 开始。只有用户激活一枚可用片时才允许薄端口同步 `tap(atMs)` 一次，声音表示接触。CSS 与单音无需等待 D/F/S。只有领域确认本次修改后，动态 D 才按 `added=next.mask & ~prev.mask` 选择 M1/M2；added 有多位时依 4、2、1 取最高位。动作桥按 (epoch,seq) 去重，同一按压不能由 pointerup 与 click 各发一次。非片键、仅预览、故障重放、不合法落位提示、撤销与重做不发奖励音。撤片可有同样的物理点击手感，不演正向边。

**上限。** 两个编辑过渡分别用 `cubic-bezier(.2,0,.15,1)` 和 `cubic-bezier(.16,1,.30,1)`。同一槽只存一条时间线，连续操作取最新状态。M2 至少隔 358ms，同一区域滚动 1s 最多两次普通脉冲；其余即时静态画线。静音或音频失败时 M1 按下 .960、首回 1.020，刻尾在 96ms 内滞后 24ms，禁止额外亮度。Lite 只改刻色 ≤80ms，减动或强制色直接换形，无动效和触觉。quiet/read、表单、日常业务均不继承试排音。

**同一语法。** 名称“留一格 / Make Room”。P=Plan，F=Focus，C=Recall，R=Rest。四个轴按顺序为方向 Aim、深入 Depth、回想 Recall、照顾 Care。边 1=接题 Prime、2=提取 Retrieve、4=调息 Pace。有效组合 3=回声 Echo、6=节拍 Rhythm、5=接续 Return。为避免同名混用，代码的边只写 `prime/retrieve/pace`，形态只写 `echo/rhythm/return`。草稿边可逆，收据边须有证据。两条有效边、一个确实留下的空位和已确认结果才构成 Synergy。任何一个条件缺失都不显示构筑完成。没有秒数连击窗，等待、慢速操作和休息都不使有效边过期。

**试用边界。** 每轮 6400 XP，LV12 的 400/500=80%。t1、t2、run、journal 各 15，focus:slot 35，plan:fit 40。后者仅由有效排演产出的首份双边方案入账，独立于具体形态与用户速度。试排、换序、刷时长与点击量不发奖。只有 #demo 的 Planner 与 Habits 能记普通四项。标准路径为合格首次 +35+40=6475，t1 后 6490，run 后 6505。无方案上限 6495，全额 6535。工作台没有试用奖项，使用原领域 XP，所有协同额外 XP 恒为 0。试用不写正式数据。

**接口。** `createJuice(ports:Ports, initial:Policy):Juice`。`input/charge` 不给分，`commit(receipt)` 仅消费事实，`reset(scope)` 仅清本轮，`dispose()` 拆 owner。`proof=demo|local|confirmed`。交易按 (scope,tx) 幂等，`delta=after−before`。每笔至多一个 Frame、一个接收目标和一条音效。展示层不得给分或识别业务事实。W4 迁纯类型、纯时序与反馈内核，保留路由轻桥。演示求解器、计分、会话、GL 场景及舞台验证器留在欢迎页。正式跨页证据归应用层适配器，设计系统只读不可变摘要。

#### 共享 ABI · 逐字段一致

```ts
export type Tier = 1 | 2 | 3 | 4
export type Context = 'showcase' | 'daily' | 'quiet' | 'read'
export type Tone = 'cobalt' | 'ice' | 'ignite' | 'emerald' | 'gold'
export type Level = 'minimal' | 'standard' | 'max'
export type Phase = 'idle' | 'armed' | 'running' | 'settled'
export type Heat = 'idle' | 'pulse' | 'link' | 'fit'
export type Form = 'none' | 'echo' | 'rhythm' | 'return'
export type Axes = readonly [number,number,number,number]
export type LinkMask = 0 | 1 | 2 | 3 | 4 | 5 | 6
export type Weave = Readonly<{
  edges:LinkMask; fresh:LinkMask; reserved:boolean; axes:Axes
  form:Form; firstFit:boolean
}>
export type Pt = readonly [number,number] // 视口 CSS px，左上原点
export type Proof = 'demo' | 'local' | 'confirmed'
export interface Receipt {
  readonly scope:string       // demo:epoch 或本地工作区的不透明短 ID
  readonly tx:string          // 重试、StrictMode、双视图共享
  readonly item:string        // 业务实体 + 合法计分周期，不放用户文字
  readonly source:string      // 注册视图 ID
  readonly at:number          // 单调毫秒
  readonly proof:Proof
  readonly before:number
  readonly after:number
  readonly qualified:boolean  // 首个可信事实，恢复净值永远为 false
  readonly weave:Weave
  readonly milestone:'none'|'level'|'pr'|'goal'|'unlock'|'session'|'profile'|'rank'
  readonly tone:Tone
  readonly origin:Pt
}
export interface Policy {
  ctx:Context; phase:Phase; requested:Level; effective:Level
  paused:boolean; reduced:boolean; sound:boolean; alive:boolean
  allowCompletionSound:boolean; allowHaptic:boolean
}
export interface Frame {
  at:number; heat:Heat; weave:Weave; tier:Tier; delta:number
  milestone:Receipt['milestone']
  origin:Pt; target:Pt; tone:Tone; charge:number; label:string
}
export interface Clock {
  now():number
  schedule(at:number, fn:()=>void):()=>void
  registerVerifySeekable(fn:(tMs:number)=>void):()=>void
}
export interface CueSink {
  arm(e:Event):void
  hit(frame:Readonly<Frame>, policy:Readonly<Policy>):void
  lock(atMs:number):void
  tap(atMs:number):void
  mute():void
  dispose():void
}
export interface Juice {
  input(k:'hover'|'down'|'cancel'|'release', id:string, p:Pt, at:number):void
  charge(id:string, value:number, at:number):void
  commit(r:Readonly<Receipt>):Readonly<Frame>|null
  setPolicy(p:Readonly<Policy>):void
  reset(scope:string):void
  dispose():void
}
export type Ports = {
  clock:Clock; sound:CueSink
  resolve:(src:Pt)=>Pt|null; draw:(f:Readonly<Frame>)=>void
  report:(text:string)=>void; clear:()=>void
}
export declare function createJuice(ports:Ports, initial:Policy):Juice
```

- `W/juiceTypes.ts` 提供类型，工厂函数实现在动态 `F/comboEngine.ts`。签名中的 declare 只描述导出，不写成运行时代码。保留这个路径是为了迁移，内部无点击累计器。核心不导入 React、路由、领域 reducer 或 OGL。
- `input → 原业务命令 → 原子提交 → receipt → frame → sink`。仅真实结算进入 commit。草稿预览直接接受无副作用的布局投影，编辑色片不能调用 commit。拒绝不属于当前 scope、非有限数、时间倒退和已见 tx。同毫秒使用事务序；重试保留原 tx。见过的 tx 即使静默、挂起或离屏也不可重播。屏幕恢复后从状态读取静态结果。
- `Weave.edges` 为本次已证实的边，fresh 只含从未兑现者，必须是 edges 子集。axes 为非负整数四元组，form 非 none 必须符合保留条件与真凭据。边或等级缺少证明时仅更新事实。空值 `{edges:0,fresh:0,reserved:false,axes:[0,0,0,0],form:'none',firstFit:false}`。无权访问正文、密钥、联系人、饮食记录或任务标题。标签为本地白名单，禁止把领域源对象挂在 Frame。
- 业务可回退，不允许 sink 重做写入。标记 qualified 的事实来自首次确认，不能从正 delta 反推。撤销、净额恢复、重播、去重、纯草稿、旧时间线、read、paused、alive=false 不出奖励帧。首次真实跨过当前级或里程碑另有唯一事件键，触发条件由领域层认定。优先级为真实等级 > PR/目标/解锁/首次建档/段位/有效静默结算 > 首次构筑 > 首条新边 > 普通确认。T4 只接收输入进度。无 XP 的有效构筑在正式站可有结果标，不能显示 +0 XP。
- `Clock.now` 使用 performance 单调毫秒。验证驱动接收秒且只在边界换算一次。每个截止时刻有唯一 owner，卸载取消调度、音包、RAF 和 observer。切主题不重建账本。Wave 4 的 `vossan:juice-v1` 若启用仅是可选只读出口。禁止从 DOM 事件回灌计分。旧事件的 routine/ceremony 不能用于构造新 XP。

```ts
// 纯候选，调用前必须过 scope、幂等、撤销与数据验证，调用后再取情境上限。
function select(r:Readonly<Receipt>): readonly [Tier, Heat] | null {
  if (r.after < r.before) return null
  if (r.milestone !== 'none' || (r.qualified && r.weave.firstFit))
    return [3,'fit']
  if (!r.qualified) return null
  return r.weave.fresh !== 0 ? [2,'link'] : [1,'pulse']
}
```

若 wait/quiet/read/输入遮罩令效果降为零，仍完成合法业务写入和静态可访问输出。若 T3 冷却或用户禁大演出，直接保留结果标；不把被挡的 T3 排入下一页。

### 2.2　时序，单位 ms

精细指针进入 90ms 后锁定，邻键横移 45ms，离开滞后 120ms。只移动背景缺口，位移 `clamp(-3,0.09×偏心距,3)` px。键盘聚焦立即描边，无 hover 等待。showcase 的普通业务键（试排片除外）按下在 38ms 内压到 0.972 并下移 1.5px，曲线 `cubic-bezier(.35,0,.88,.42)`。以下 t=0 为业务收据到达，T4 单独按按下时刻计。顿帧仅冻结装饰 transform，数据、指针、倒计时和主线程不停。

| 层 | 0 到命中 | 命中与传导 | 落点和回弹 | 清场 |
|---|---|---|---|---|
| T1 微打击 | 0–16 压片定住，16–72 放至 1.018 | 16–196 一条弧，源切口亮 90，6 粒 | 196–316 前条，316–576 尾条，位震 1.2/−0.6px | 480 浮字撤，576 归零 |
| T2 关联 | 0–24 停，24–88 背片放至 1.034 | 24–184 沿已证实边单向送达，双线、12 粒 | 184–304 推进，304–564 追尾，2/−1px。折面展开 184–484 | 640 清浮字，实线留作结果，不依赖超时 |
| T3 突破 | 0–32 收拢，32–112 弹到 1.05 | 32–250 收束，250–266 局部冲击，250–670 单个开口波，36 粒 | 250–370 冲至满条，370–450 翻级，450–590 填余数，590–850 尾条。称号 370–610 从 1.14 缩到 1。位震 3/−1.5px | 850 两条重合，940 只留新等级、色边和余数 |
| T4 蓄力 | 0–120 仍可短按，120–720 连续加压 | 归一化 q=clamp((t−120)/600,0,1)，4 槽随 q 填，最后 100ms 纸带边缘内收 6px | 满蓄仅锁定，松手触发一次原操作。取消后 120ms 复位。完成型计时取实际进度 q，不复用 720ms 假时长 | 主 CTA 释放不拦截导航，计时则等领域结算，蓄力本身 0 XP |

- 上表 T3 的满条仅限跨级。若只获形态，250–370ms 两束指向那一格留白，370–450ms 盖上形态名，450–590ms 条只到真实分子，590–850ms 追平，940ms 停。结算合并总净额一次，新形态不把条虚推到满格。排演中的 0–3000ms 用 §3 时间轴，不复制启动键时序。
- 路径进度 `u^0.62`，主条 `cubic-bezier(.16,1,.30,1)`。尾条令 `d=max(0,(t−tTail)/1000)`，`z=.62, ω=24, b=ω√(1−z²)`，`s=1−exp(−zωd)(cos(bd)+zω/b·sin(bd))`。截在 [0,1]，260ms 后硬贴目标。新命中从当前可见值继续，跨级先满再换量程。旧帧回调携带 revision，过期即丢弃。
- 阻尼位震 `A·exp(−32d)·sin(2π·13d)`，d 从命中起计秒，128ms 后为 0。只动纸带装饰、条头和图标，绝不动根节点、正文、焦点圈、输入或按钮命中盒。移动端幅度乘 0.5。曲线映射现有 SNAPPY 420/32/0.8、DETENT 520/28/0.65、DRAWER 380/34/0.85，三数依次为 stiffness/damping/mass。无 motion 的层用预采样 16 个 WAAPI 关键帧。
- 浮字槽桌面 144×36，移动 104×28。候选顺序为动作上缘外 12px、相邻空白方向外 12px、记分板预留槽。按整段扫掠包围盒检查 18px 上浮和 1.08 缩放，距任一文字、输入、按钮、焦点、对话框和安全边界 ≥8px。Hero 例外使用 §3.2 的两行状态区，槽内只做数字翻换；其余页面移动默认直接入槽。候选全部冲突则同步更新静态 HUD。每屏最多 2 个，Hero 同时只保留 1 个。100ms 内同来源合并显示实际增量之和，保留逐笔收据。
- 路径先试直连三次贝塞尔，法向偏移 `min(64px,0.18×距离)`。与扩张 8px 的禁区相交就沿键盘外侧沟槽，仍相交则断成首尾两段。浮字与飞行同一帧重算布局，滚动、地址栏伸缩、文字放大时先取消危险段。弹窗开启立即停止所有页面层表现。
- XP 值立即更新到语义输出，动画条为 aria-hidden 镜像。读屏单一 `role=status aria-live=polite aria-atomic=true` 每 600ms 批量合并，升级优先。播报示例 “Journal complete. 15 XP. Level 13, Pathmaker.” 无逐帧播报。数字可在明细重读，所有决策均不限时。

### 2.3　声音与静音

现状 `sound.ts` 以 `meridian_ui_sound_enabled === 'true'` 开声，事件 `meridian:sound-pref-change` 和 storage 同步，默认关。`getAudioContext` 私有。`SOUND_CUE_LIMITS` 声明 120ms / 0.08，但现有 `levelUp` 叠音尾部到 650ms，`xp` 到 225ms。v5 独立短提示不调用这两支长音，不以 force 穿透静音。

| 动作 | Hz 与波形 | A / D / S 时长 / R，ms | S 电平 / 峰值 | 触发 |
|---|---|---|---|---|
| 可选锁定 | 1046.50 sine | 2 / 4 / 0 / 12 | .30 / .009 | 仅 showcase、max、精细指针且用户选开。只用于启动入口，350ms 一次，编辑片无 hover 音 |
| 落片触音 | 740.00 sine | 2 / 6 / 4 / 14 | .30 / .012 | 仅已启声的可用片 click，单音 26ms，每 180ms 至多一次，不与同笔命中叠放 |
| 真实单项 | 392.00 triangle | 3 / 14 / 10 / 41 | .36 / .032 | T1，一笔一次 |
| 接题 / 提取 / 调息 | 493.88 / 587.33 / 659.25 sine | 3 / 14 / 14 / 43 | .38 / .034 | T2 取一枚，依次按边 1 / 2 / 4；只查 fresh，多位取最高位 4 > 2 > 1 |
| 首构 | 回声 783.99、节拍 880.00、接续 987.77，各自与 392.00 同时起，均 sine | 3 / 17 / 18 / 52 | .35 / .032 + .016 | 按形态取一组，无音序、无随机数。已有形态不重复发声 |
| 升级 / PR | 1046.50 sine + 1318.51 sine | 3 / 20 / 22 / 65，同起 | .34 / .034 + .019 | 取代同笔构筑或边，110ms 收尾 |
| 蓄满 | 329.63 → 659.25 sine | 4 / 14 / 16 / 54 | .33 / .026 | 达满一次，取消不补声 |
| 安静结算 | 523.25 sine | 6 / 18 / 14 / 64 | .30 / .021 | 仅用户开启完成提示且进入结果页 |

**唯一选声规则。** `hit(frame,policy)` 同步读取当笔的 milestone、weave、tier 与当前策略，不从标签猜。先过滤未开声、挂起、失活、read 与冷却。quiet 仅 settled 并获 allowCompletionSound 的 T3 用 523.25。其它情境 T3 有 level/pr/goal/unlock/rank 取升级组，profile/session 仅用 392 单音，milestone 为 none 且 firstFit 才按 form 选首构和声。T2 无 fresh 禁响。T4 仅启动键从下方越过 q=1 的首次满蓄帧可发声，排演 q 不发声。锁定走单独的 `lock(atMs)`，只在 owner 完成上述过滤且允许指针锁定时调用。取消、拒绝和未提交的试排不调用 hit。时间戳按同一单调钟限流，声音失败不能回滚 commit。

1. 在可信 pointerdown、有效 keydown、触摸 pointerup 和原生 click 的同步栈执行 `arm`。仅当用户已开声且浏览器允许时创建或恢复一次会话 context，主增益先置 0，不播放探测音。已明确关闭时不主动创建设备，首次打开声音的同一次手势解锁。禁止 await import 后才 resume。权限被挡、挂起或接口缺失即保持静音，下次真实手势重试，旧队列不补播。
2. PR #49 的薄端口只留 context、主增益、解锁、节流与 740Hz 单触音。音阶、和声与奖励包络仍由动态 F 接入同一端口。共享外壳仍使用原私有 context，不能假称可取得它。外壳启声已有一次 confirm，120ms 内跳过本地反馈。路由退出关闭自身 context，绝不关闭共享实例。Wave 4 将端口接到 sound.ts 同一个 context。
3. 声音开关以原设置为准。用公开 `isSoundEnabled / setSoundEnabled / useSoundSettings`，写失败读回为关。关闭时在 8ms 内把主增益降到 0，停止并断开所有源。ADSR 从 0.0001 指数上升、衰减到表列峰值乘 S、维持后至 0.0001，尾端断开。showcase 同源间隔 ≥120ms，同时至多两振荡器，合成峰值 ≤0.06，单次 ≤120ms。背景页、阅读态和 quiet 计时进行中不发声。showcase 的 3s 计时自身无滴答，期间其它已确认动作仍按表处理。
4. 仅 showcase 的标准与高档在静音时把普通业务按钮（试排片除外）的背片压缩改为 0.963，回弹增加 0.008。尾条在原 260ms 窗内先保持 28ms，剩余 232ms 等比跑完原曲线，结束时间不变。经偏好允许且有硬件时只调用现有 `triggerMicroHaptic('detent')` 一次，120ms 内不重发，禁止默认长振。首个合法动作后让 `hero-sound-cue` 中的声波图标亮 480ms 一次，保留可访问名 “Sound off”。不弹窗、不写入开启偏好。减少运动模式只留静态提示。

**冷屏同步路径。** 首个可信 pointerdown / keydown 先走 arm。首片只在可信 click、输入未取消、试排未锁定且声音偏好为开时尝试 tap。AudioContext 仍 suspended 时不排队，不用 resolve 回调补声。可听时增益节点一次包络 `(0,.0001) → (2,.012) → (8,.0036) → (12,.0036) → (26,.0001)`，横坐标为 ms，740Hz 正弦一枚，26ms 停止并断开。共用 180ms 防重时标，启声 confirm 也占时标，旧长声禁止叠加。音频不能阻塞操作。F 到达不得二次响应编辑。

背景键面由 CSS :active 在下一帧压入；极短按由相同静态委托在 release 触发一次本地 WAAPI 回弹。滑出、滚动、取消立即回中，不等网络。D 晚到时只呈现最后有效布局，过了 176ms 不重放滞后的脉冲。即便 F 或 S 失败，D 仍可绘制预演。微触觉只有当前可用、用户允许、静音、Standard 或以上且无减动时通过现有 detent 端口一次，间隔 ≥180ms，端口未到就略过，禁止为它拉入整个库。

### 2.4　能力、情境和光敏预算

| UI 档 → 现有枚举 | 常规 / 关联 / 升阶上限 | 图形预算 | 降级反馈 |
|---|---|---|---|
| Lite → minimal | 0 / 0 / 0 粒 | AVIF 或 SVG 静帧，无 GL，无镜震、空间飞行、持续 RAF | ≤80ms 局部颜色切换，保留实际数字、勾、等级和 Reset |
| Standard → standard | 6 / 12 / 36 | 动作时 scale .75，DPR ≤1.25；待机只显示已蓄势色形，交互唤醒后最长 4.8s 即回静态 | 环境循环受 effects.ambientMotion 限制，禁止擅自开启 max 特性 |
| Overdrive → max | 10 / 24 / 72 | scale 1，DPR ≤1.5；视口内用 5.6s 正弦，4.8s 停，输入后 60fps，上限见 §5 | 多出的粒子只扩到折带外侧，不增闪烁与音量 |
| reduced-motion | 0 / 0 / 0 | 最高优先级，无位移、缩放、时间抖动、粒子、视差、惯性、闪帧、自动卷动或触觉 | 同步更新语义与静态色块，计时每秒显示，声音仍由独立开关决定 |

`resolveHudIntensity(requested,signals)` 保持原签名与优先级。依次 reducedMotion、reducedTransparency、saveData、低电未充电且 <20% 取 minimal。并发核数或内存 GB ≤4、可见采样 2s <50fps 取至多 standard。`requestedLevel` 保持，显示 `cappedReason`。优先复用已有 owner 的 `useHudIntensity` 结果，不在欢迎页新挂第二个写 `documentElement.dataset.hudIntensity` 的 hook。缺失时只做同规则的只读适配。性能 governor 可向下再限，不能抬高。

| Context | 入口 | 允许与冷却 | 休眠 |
|---|---|---|---|
| showcase | /welcome、可玩营销、建卡确认 | 整条纸带联动，T2 仅新因果边，T3 仅首次构筑或真实突破，T4 可取消 | 无交互不自动爆发，离屏停止 |
| daily | 工作台 | T1 局部 0.65 倍，T2 仅跨真实关联的证据，T3 视觉演出至少间隔 30s，最多 2 次/10min，超额合并为静态记录 | 空闲 2s 停帧，无循环辉光 |
| quiet | 专注、呼吸 | 进行中屏蔽跨页协同演出、声、震与跨页弹字，只映射真实进度。结果页允许一次 T3 级结算，其他奖励进摘要 | 暂停、隐藏冻结视觉，不重置业务时钟 |
| read | 法律、阅读区 | 不注册 Juice、声音、WebGL、动画或振动，不弹出奖励 | 仅常规焦点与链接状态 |

光敏预算在同一运行期共享，不能由游戏 Reset 清空。全屏亮度阶跃次数为 0。冲击只在 T3，持续 16ms，连续两次起点 ≥1800ms，面积 ≤13.987%，逐像素相对亮度正增量 ≤0.08，禁止饱和红来回切换。普通波相隔 ≥358ms。滚动 1 秒内同一片区域最多两次有意的亮暗反转，其他命中只改形状、进度或文字。不在慢帧设备模拟 16ms 闪光，预测帧间隔 >20ms、后台恢复、帧时不稳直接跳过。检测整屏合成结果，动效时长和频率两个数字不能替代 WCAG 2.3.1 验收。

#### 图形与时钟停止条件

无用户意图的首帧是静态折带。任何自动环境运动累计至 5s 前停下，或在首帧同步提供常驻 44×44 的“暂停动态效果”开关。#49 默认前者，max 的 5.6s 是正弦周期，不是必须播放时长。点停、系统减动、VFX Lite、模态或后台均进入静帧，不能阻断原业务计时。由用户开始的长期操作有可达的暂停与结束。

## 3　Deck 0 | 留一格

### 3.1　先认出产品，再决定怎么排

**固定阅读顺序。** 先是品牌和产品类别，再是能做的事，然后才有一个可玩的学习示例。不开场遮罩、不轮播定位文案。保留题名 Make Room 作为这一次试排的名称。副句和能力入口不随盘面、得分、声画开关消失。关掉全部特效后也要清楚产品范围。

| 层 | 1440×900 · x=48…1392 | 390×844 · x=16…374 |
|---|---|---|
| 顶栏 | 原品牌、导航、偏好和入口，预留 59 | 品牌、启动和抽屉，预留 59 |
| 主标题组 | 唯一 H1 `VOSSAN AI`，同一基线右侧 24px 处为 `Personal growth OS`，后者 28/32 | H1 50/54，下方 `Personal growth OS` 18/22，居中 |
| 四特质 | `Local-first`、`Free & open source`、`Your AI key`、`Optional E2EE` | 同文，2×2，有序读完两行，无徽章底板 |
| 能力入口 | 单一整行链接 `Planner · Focus · Habits · Goals · AI Coach · Workouts · Nutrition · Breathing`，靠右 14px 下箭头，href=#modules | 链接内分两行 `Planner · Focus · Habits · Goals` 与 `AI Coach · Workout · Food · Breath`，右侧一枚箭头 |
| 细操作 | 声音、LV12、400/500、Snap、Swap、Reset | 声音和重置仅图标，Snap 有压入态与 aria-pressed |
| 画面 | Before 15m 占 x48…816，x816…880 为来电，After 10m 占 x880…1392 | x16…214 三齿、x214…242 来电、x242…374 两齿 |
| 反馈 | `Make room · 25m study plan` 和 `0/2 links · Keep 5m free` | 同文，上行提示学习安排，下行双缺口和 5m 留空符号 |
| 选片 | Focus 10m　Plan 5m　Rest 5m　Recall 5m | 首行 Focus / Plan，次行 Rest / Recall，时长不省略 |
| 操作 | Undo 跨前两列，右两列同一按钮按状态显示 `Check` / `Run 3s` / `Pause` / `Resume` | 第三行 Undo / 当前操作 |
| 导航 | LAUNCH VOSSAN　Try live demo | LAUNCH VOSSAN　Try demo |
| 起步说明 | `Demo only. A new workspace is empty.` | 同文，始终可见 |

**语义接力。** 能力入口保留八个可见词作为链接名，`Explore eight tools in Vossan AI` 只作补充说明，不用 aria-label 覆盖可见文字。进入 #modules 时只聚焦标题，保留上次预览选择。首个默认预览用 Planner 呼应时间片。手机 Workout/Food/Breath 分别对应 workouts/nutrition/breathing。#demo 只接管这场试用，三模式与原 #modules 八个独立样例有各自标题。点击正式启动按钮直接走原同意流程，无需赢得任何结果。

### 3.2　五个断点的施工坐标

Hc 取页头流内实高向上取整。`MarketingChrome.tsx:211` 的 h-14 为 56px，L331–343 的 2px 轨与 L200 的 1px 下线保守并入。1280×720 可用 720−59=661px。表格从顶部开始依次为 **上边、标题组、缝、四特质、缝、能力入口、缝、折带场、缝、操作区、缝、双 CTA、缝、说明、下边**。全局 border-box，清除原生 margin、fieldset 内边与隐含最小宽。不得再加分区 py、min-h-screen 或绝对定位内容。

| 视口 | 正文高度分解 | 正文 | 含 56 / 含 59 | 保守余量 |
|---|---|---:|---:|---:|
| 1440×900 | 16+92+4+26+4+48+12+280+12+136+16+60+8+22+20 | 756 | 812 / 815 | 85 |
| 1280×720 | 8+76+2+22+0+44+4+240+8+120+10+52+4+20+10 | 620 | 676 / 679 | 41 |
| 1024×768 | 12+72+4+22+2+44+8+252+10+120+12+56+6+20+16 | 656 | 712 / 715 | 53 |
| 390×844 | 10+76+4+44+4+44+6+248+8+160+12+52+6+20+12 | 706 | 762 / 765 | 79 |
| 360×800 | 8+70+2+44+2+44+4+240+8+160+10+52+4+20+10 | 678 | 734 / 737 | 63 |

y 为左闭右开，59px 壳，英文默认字号。Hc=56 时所有 y 减 3。1280 档只占 620px；保留 72/76 标题、240px 场与 56px ×2 的操作键。四特质改成实词单行，产品类别移入标题组，八模块入口独占原来的信息轨。41px 余量允许页头另多 3px、文字实测额外占 6px 后仍有 32px。字体本身改变墨迹和字宽，只有换行或实际盒高增加才会吃掉余量。

| 宽 | 标题组 | 四特质 | 八模块入口 | 折带场 | 操作区 | 双 CTA | 本机说明 |
|---:|---|---|---|---|---|---|---|
| 1440 | 75–167 | 171–197 | 201–249 | 261–541 | 553–689 | 705–765 | 773–795 |
| 1280 | 67–143 | 145–167 | 167–211 | 215–455 | 463–583 | 593–645 | 649–669 |
| 1024 | 71–143 | 147–169 | 171–215 | 223–475 | 485–605 | 617–673 | 679–699 |
| 390 | 69–145 | 149–193 | 197–241 | 247–495 | 503–663 | 675–727 | 733–753 |
| 360 | 67–137 | 139–183 | 185–229 | 233–473 | 481–641 | 651–703 | 707–727 |

左右边按页内坐标，G 为来电净缝，s 为每 5 分钟一个齿的宽度。窗坐标右端不含。更换时窗只把左窗改为 2s，右窗改为 3s。H 为折带场高度，h 是其中的图形带。

| 宽 | 边 / W | G / s | 前窗 / 后窗 x | H / h | 操作区列与行算式 | 各列起点 |
|---|---|---|---|---|---|---|
| 1440 | 48 / 1344 | 64 / 256 | 48…816 / 880…1392 | 280 / 184 | 4×324 + 3×16，2×64+8 | 48,388,728,1068 |
| 1280 | 48 / 1184 | 64 / 224 | 48…720 / 784…1232 | 240 / 144 | 4×287 + 3×12，2×56+8 | 48,347,646,945 |
| 1024 | 48 / 928 | 48 / 176 | 48…576 / 624…976 | 252 / 156 | 4×223 + 3×12，2×56+8 | 48,283,518,753 |
| 390 | 16 / 358 | 28 / 66 | 16…214 / 242…374 | 248 / 152 | 2×174 + 1×10，3×48+16 | 16,200 |
| 360 | 16 / 328 | 28 / 60 | 16…196 / 224…344 | 240 / 144 | 2×159 + 1×10，3×48+16 | 16,185 |

| 宽 | 两 CTA 的 x 与宽 | 特质列与行 |
|---|---|---|
| 1440 | 464:288、768:208，缝16 | 4×324，行高26 |
| 1280 | 396:272、684:200，缝16 | 4×287，行高22 |
| 1024 | 280:264、560:184，缝16 | 4×223，行高22 |
| 390 | 16:218、242:132，缝8 | 2×174，2×20+4 |
| 360 | 16:200、224:120，缝8 | 2×159，2×20+4 |

#### 布局必须满足的等式

- 外宽 `min(1344px,100% - 2×侧边)`。宽 ≥1360 且高 ≥820 优先取大档。其余宽 ≥1280 或宽 1024–1279 且高 <744 取矮档垂直尺寸。剩余 1024–1279 取中档。x 由实际 W 和列间距求出，≥1360 列缝 16，768–1359 为 12，手机 10。768–1023 侧边 24、四列 ≥171、垂直取矮档。375–767 用 390 档，其下用 360 档。以实际 host.clientWidth 算 W，滚动条不得靠 100vw 越出。
- 宽 ≥1024 侧边 48，手机 16。H=280/240/252/248/240。G 在 ≥1200 为 64，768–1199 为 48，手机 28。分数像素按累计端点 round 后取差。H1 Saira Condensed 700，字号/行盒 88/92、72/76、68/72、50/54、46/50，字距 −.02em。大档 `clamp(72px,6.12vw,88px)`，移动 `clamp(46px,calc(13.333334vw - 2px),50px)`。类别用 Plus Jakarta Sans 28/32、24/28、22/26、18/22、17/20。桌面行内 baseline，手机上下行。中文正常系统回落。标题与其说明相邻，实际墨迹不相交。
- 四特质沿用 HeroHangar 的真实 ul/li，手机 14/20 JetBrains Mono，最长 18 字符 ×8.4=151.2px ≤159，列内不再放图标。能力入口整条为一个链接，手机两行各 20px，上下各 2px。最长 34 字符 ×8.4 +14 箭头 +8 间隔 +12 两侧 =319.6px ≤328。桌面能力入口 15/22，不超过 80 字符 ×9+34=754px，W<754 用手机两行。链接的焦点描边内收。说明 14/20，36 字符 ≤302.4px。禁用数字和英文连字，所有计算还须验字体实宽。
- 折带场从上到下 `44+4+h+4+44`。顶行按声音、等级、output、Snap、Swap、Reset 顺序，桌面列 `76 96 minmax(0,1fr) 84 84 76`，间距 12。移动列 `44 48 minmax(0,1fr) 50 48 44`，间距 4。360 中间列 74px，14px 等宽 400/500 占 58.8px。LV12 按钮切换明细，显示 Σ6400，同步将详情写入最下行 `6400 XP · 80% · WAYFINDER`，同一操作折回。条槽在 output 内 y=32..38，x=4..列宽−4。Snap 切换吸附，Swap 对调整窗。音量与重置图标保留可读名称。间距不足 10 时焦点改用内描 2px，3px 实底隔离。
- 两窗为透明原生 button，各宽 n×s、高 h，同级装饰 canvas 在底层。名称始终报 Before/After、容量、已用和剩余。数字从可用 15m/10m 变成实际余量，不能显示已学习 25m。G 内居中 16px 听筒，不单独成为按钮。桌面数字 60/52/52，行盒 64/56/56，标签 14。移动使用下表独立安全行。切窗只动装饰层。底部两行 14/20 上下各余 2。行内最多 36 个英文字符；带图时 ≤28。新提示替换首行，编辑态第二行始终报边数和空位。结果时第一行可为 `LV13 PATHMAKER · Rhythm`，第二行 `+15 XP · 5m free`，940ms 回常态。浮字限槽内翻换，16/20 最多 28 字符，不向上漂。
- 四片共用表面，标签 16/22，手机 14/20。最长 9 字符，16 图标、8 缝、10 LED、8 缝、左右共 16，合计 133.6px ≤159。左侧位置表示占地，单齿为 x=1..15，双齿为 1..7 与 9..15，高 4。末端 LED 为勾、断口或退片线。图标与底片可动，文本和命中盒本身不缩放。桌面 Undo 与检查键各跨两列，手机各占一列。有效后 Run 用 volt 实底与 on-volt 配字，外缘依 §1.3。
- **360 的折带局部坐标。** 场 y=233..473，头栏 233..277，画面 281..425，状态 429..473。最窄窗仍为 120×144。四片 x=16/185，y=481/537，第三排 y=593。所有键 159×48。默认五齿中心 x=46、106、166、254、314。Swap 后 x=46、106、194、254、314。最后一个中心距右侧边 30px。以下 y 以画面起点为 0，390 同法取 h=152。

| 移动画面 | 局部位置 | 避让硬条件 |
|---|---|---|
| 窗头 | 分钟 y=0..40，字号 36，Before/After y=40..58，14/18，数字等宽 | 3 位图文如 15m ≤64.8px，Before ≤50.4px，分别居中。上方不可另塞剩余图例 |
| 关系 | 可动区 y=66..h−34。短边 y=72，长边 y=h−40，最窄为 72/104。中心间隔 32px | 听筒中心 (缝中,h/2)，16×16。长边过缝在听筒下方 ≥16px。实际边最多两条。符号仅在各自端点绘制，不能再铺第三条轨道 |
| 齿位名 | y=h−26..h−6，14/20。Plan、Rest、Recall、Free 或跨两格居中的 Focus | 6×8.4+8=58.4px ≤60。实际 Range >s−8 时先换 5 字符 `Think`，可访问名仍为 Recall。若仍不够，使用对应键形状和单字母，完整名留在键与读屏输出 |
| 预演 | 当前候选最多一条，若已有 2 条则只在对应端点画 8px 缺口 | 轨迹在字窗外 8px 截止，短边 y=72 与标题底差 14px，长边距齿名上缘 14px。笔宽 1.5/2，点半径 ≤3，连线无 Bloom。短长共端点按 y 分流，禁止端头重合 |

移动端使用 §5.4 的分轨覆盖规则。Pace 与 Prime 若同现并有跨窗 Prime，则跨窗走下轨。无空位时手动同窗 P、F、R 不能挤在同一窗内。窄屏禁止把 PC 曲线缩放进小窗。

- 主键只由 `LaunchCta` 生成。13 字符、14px mono、.12em tracking、左右 64、内箭 14、gap 8、边与 padding 预留 8，宽上界 225.04px，桌面最窄 264。移动在欢迎路由内锁 `.obs-cta-face` 左右各 10、字号 14、字距 .06em，含 14 箭、8 缝与 8 外沿约 170.12px，≤200。次按钮 14px mono，移动 `Try demo` 8 字符+箭 14+gap 6+横向 16=103.2≤120，桌面 `Try live demo`。两按钮同高。后者跳 #demo，不启动计时。取得保留案后仅替换次键文本，分别为 `Try Echo`、`Try rest`、`Use cue`，均 ≤8 字符，辅助名补全作用与试用属性。锚点恒为 #demo，进入后同一保留栏优先展示相关工具；仅由显式激活把焦点送到该工具标题，不自动播放、不改任务。移除或重置后恢复原标签。
- Hc 含顶安全区，底部 inset 单计。手机可再容纳 79/63px。如 360 端另有 34px 底安全区，仍余 29px。字库加载前和 fonts.ready 后分别量 Range、line-box、scrollWidth、实际热区、跨行数与焦点位置。超宽时先用缩写、再增加轨道高度。200% 字号、非基准译文、320px 回流或异形安全区超账，允许纵向自然增长，禁根裁切、禁强压字号。五个标准端 100% 字号仍须一屏。
- 层序为 z0 海报、z1 GL、z2/3 底片与等比 SVG、z10 内容、z20 Demo 粘栏、z35 已避让浮字、z36 不拦截的开场边缘、z40 壳，原对话框再上。画布 pointer-events:none、aria-hidden。焦点顺序为能力入口、声音、明细、Snap、换窗、重置、前后窗、四片、Undo、Run、启动、下跳。不存在 hover 独占能力。

```css
/* 合入 §1.4 的 @layer wx。以宿主实际可用宽映射同一组断点。 */
.wx-root .wx-board { --wx-board-h:240px; --wx-gap:28px; }
@media (min-width:375px) { .wx-root .wx-board { --wx-board-h:248px; } }
@media (min-width:768px) { .wx-root .wx-board { --wx-board-h:240px; --wx-gap:48px; } }
@media (min-width:1024px) and (max-width:1279.98px) and (min-height:744px) {
  .wx-root .wx-board { --wx-board-h:252px; }
}
@media (min-width:1200px) { .wx-root .wx-board { --wx-gap:64px; } }
@media (min-width:1360px) and (min-height:820px) { .wx-root .wx-board { --wx-board-h:280px; } }
.wx-root .wx-board { display:grid;grid-template-rows:44px minmax(0,1fr) 44px;row-gap:4px;block-size:var(--wx-board-h); }
.wx-root .wx-windows { display:grid;grid-template-columns:3fr 2fr;column-gap:var(--wx-gap);min-inline-size:0;position:relative; }
.wx-root .wx-windows[data-early="true"] { grid-template-columns:2fr 3fr; }
.wx-root .wx-windows > button { min-inline-size:44px;min-block-size:44px;position:relative; }
.wx-root .wx-windows > canvas { position:absolute;inset:0;width:100%;height:100%;pointer-events:none; }
.wx-root .wx-keybed { display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px 12px;grid-auto-rows:56px; }
.wx-root .wx-keybed > [data-edit] { grid-column:span 2; }
@media (min-width:1360px) { .wx-root .wx-keybed { column-gap:16px; } }
@media (min-width:1360px) and (min-height:820px) { .wx-root .wx-keybed { grid-auto-rows:64px; } }
@media (max-width:767px) {
  .wx-root .wx-keybed { grid-template-columns:repeat(2,minmax(0,1fr));column-gap:10px;grid-auto-rows:48px; }
  .wx-root .wx-keybed > [data-edit] { grid-column:span 1; }
}
```

### 3.3　玩法定义 | 约束可以学会，答案由人选择

**物件。** 注意力只能放在一个地方。时窗 A 在来电前，B 在来电后，容量 3/2 或 2/3，一格 5 分钟。来电是不可用时间，不画成要打败的敌人。每种片每局一份。按钮只编辑日程，不能据此断言访客学习、休息、跑步或已完成工作。

| 片 / 固定后缀 | 价 | 真实决策 | 放置图案与预览 | 能力分量 |
|---|---:|---|---|---|
| F · Focus / focus | 2 | 给同一件事连续 10m，不得跨来电拆分。排演必有 F | 两齿合成连续长面，中刻缩短为 4px。虚线尖先指向着陆窗 | Depth 2 |
| P · Plan / level | 1 | 写下工作入口。让它成为专注前最后一个已安排动作 | 单个斜切入口，图标 16×16，线宽 1.5 | Aim 1 |
| R · Rest / rest | 1 | 在同一时窗把留给自己的休息放在专注之前或之后 | 两道平行短口，mint 装饰，非颜色线索为停顿符 | Care 1 |
| C · Recall / habits | 1 | 来电后先回想上一段，切断直接翻答案的习惯 | 空心返折箭头。实际回想卡只在本人选择后打开 | Recall 1 |

`core-satellite-` 与 `core-switch-led-` 共用该后缀。level 和 habits 是自动化历史后缀，界面与辅助技术只读当前动作语义。试用向量是时间分配，不是用户智力或健康评分。

#### 不可交换的三个条件

1. **接题 Prime，bit 1。** 从 A 到 B 读已占用的片，P 的下一个片就是 F。P 写下的提示能跨来电保存，窗尾空白不删除提示。
2. **提取 Retrieve，bit 2。** F 在 A，且 B 的第一片为 C。A 尾可以是休息。把 C 放在 F 旁边但仍在同窗不成立。
3. **调息 Pace，bit 4。** F 和 R 在同一窗内紧邻，前后均可。来电不自动算休息。空白既不算 R 也不能换 XP。

必须恰有两条不同的边、至少一格完整留白，且完成真实的 3s 排演。预览用条件虚线，不能先发收据。三个条件若同时成立，P 必须紧前于 F，R 必须紧随 F 且同窗，C 必须在后窗首位。A 容量最多 3，无法容纳 P+F+R 的 4 格，因此不会出现 mask 7。

```ts
type Piece = 'P'|'F'|'C'|'R'
type WindowId = 'a'|'b'
type Board = Readonly<{
  cut:2|3; a:readonly Piece[]; b:readonly Piece[]; active:WindowId
}>
type Projection = {
  mask:LinkMask; left:number; axes:Axes; form:Form; playable:boolean
}
const slots = (xs:readonly Piece[]) =>
  xs.reduce((n,x)=>n+(x==='F'?2:1),0)
function project(b:Board):Projection {
  const all=[...b.a,...b.b]
  if ((b.cut!==2 && b.cut!==3) || !['a','b'].includes(b.active) ||
      all.some(v=>!['P','F','C','R'].includes(v)) ||
      new Set(all).size!==all.length || slots(b.a)>b.cut ||
      slots(b.b)>5-b.cut) throw new RangeError('invalid draft')
  const a=b.a.join(''), z=b.b.join(''), seq=a+z
  const p=seq.includes('PF')
  const c=a.includes('F') && z.startsWith('C')
  const rest=(s:string)=>s.includes('RF')||s.includes('FR')
  const r=rest(a)||rest(z)
  const m=Number(p)+2*Number(c)+4*Number(r)
  if (m===7) throw new RangeError('invalid edges')
  const left=5-slots(all)
  const form:Form=left<1?'none':m===3?'echo':m===6?'rhythm':m===5?'return':'none'
  return {mask:m as LinkMask,left,form,playable:seq.includes('F'),
    axes:[+seq.includes('P'),2*+seq.includes('F'),+seq.includes('C'),+seq.includes('R')]}
}
const start:Board={cut:3,a:[],b:[],active:'a'}
function place(b:Board,k:Piece):Board {
  const loc=b.a.includes(k)?'a':b.b.includes(k)?'b':null
  if (loc) return {...b,[loc]:b[loc].filter(x=>x!==k),active:loc}
  const v=b.active, other=v==='a'?'b':'a', t=[...b[v],k]
  const n=v==='a'?b.cut:5-b.cut
  if (slots(t)>n) return b
  return {...b,[v]:t,active:slots(t)===n && slots(b[other])<5-n ? other : v}
}
function swap(b:Board):Board {
  return {cut:b.cut===3?2:3,a:b.b,b:b.a,active:b.active==='a'?'b':'a'}
}
```

先校验输入是数组、元素是四个标量之一且交易属于当前 epoch。求解器仅用于合法新状态，损坏输入保留前态并报告失败，不能将异常传到渲染树。F 在数组里始终一个符号，在物理场里始终两齿。两窗各自从左向右紧排，不允许隐含空洞。

#### 两种落位，只有一套判定

**Snap 默认开。** 在 15/10 的固定情境里帮助对齐玩家已选的片。F 占前窗两个相连齿，C 以回想为目的插在后窗开头。前窗只剩一格能紧邻 F。P 和 R 谁先选谁占它。P 在 F 前，R 在 F 前还是后取决于玩家相对 F 的选择次序。再放另一张只占后窗空位，绝不变成第三条有效关系。这是一次真实取舍，保住提纲还是给自己休息。预影必须把下一张会占谁的空间画出来。没有自动选片、自动计时、自动纠错或首轮保送奖。

**手动。** 关 Snap 即按原位继续，点窗选落点，沿用 place。Swap 将整窗连同片交换并进入手动，连按两次还原布局，不暗中重开吸附。手动可从空盘搭出全部 198 态，唯一能把中断提前得到 Return。想切回 Snap 时，在按钮预演前后窗的变化，激活后按当前 A 再 B 顺序重新吸附所有已选片，cut 回到 3，Undo 一步恢复模式、次序、cut、active 和局面。切换或点击时永不改 kept。

```ts
type Draft =
  | { mode:'snap'; picks:readonly Piece[]; board:Board }
  | { mode:'manual'; board:Board }
function snap(picks:readonly Piece[],active:WindowId='a'):Draft {
  if(picks.length>4 || new Set(picks).size!==picks.length ||
     picks.some(k=>!['P','F','R','C'].includes(k))) throw Error('bad selection')
  const [near,extra]=picks.filter(k=>k==='P'||k==='R')
  const a:Piece[]=picks.filter(k=>k==='F'||k===near)
  if(a[0]==='F' && a[1]==='P') a.reverse()
  const b:Piece[]=picks.includes('C')?['C']:[]
  if(extra) b.push(extra)
  return {mode:'snap',picks:[...picks],board:{cut:3,a,b,active}}
}
function edit(d:Draft,k:Piece):Draft {
  if(d.mode==='manual') return {mode:'manual',board:place(d.board,k)}
  const p=d.picks
  return snap(p.includes(k)?p.filter(x=>x!==k):[...p,k],d.board.active)
}
function toggleSnap(d:Draft):Draft {
  return d.mode==='snap'?{mode:'manual',board:d.board}:
    snap([...d.board.a,...d.board.b],d.board.active)
}
function runKind(d:Draft) {
  const p=project(d.board)
  if(p.form!=='none') return 'run'
  return d.mode==='manual' && p.playable ? 'practice' : 'check'
}
```

初始与整轮重置用 `snap([])`。旧 `start` 是手动空盘 fixture。Snap 时点击任一窗只预览这窗能接哪些片及容量，active 是查看侧，不修改落位。手动 active 则表示真正落点。两态都可用键盘。所有拒绝、重复序号和无效状态维持原板面。投影只接受经内部正规化的 Board，界面不得另存或提交一份可任意指定的 mask。撤片从 picks 删除后重排，若撤前窗伙伴会让后窗伙伴进入前窗，按下即出现移动后的轮廓，释放才生效。切换前后片集合恒等。

#### 四个可达答案与它们改变的下一步

下文的斜线代表一次固定中断。表中 F 的宽为 2。空位由剩余容量计算。`Swap` 对调两段及其中的片，第二次点回到原局。它改变哪段先发生，不可偷移单片。每种结果得到的工具都能从 #demo 手工使用，构筑只改变默认入口与先后顺序，关反馈也能执行。

| 前段 / 后段 | 原因与轴向量 | 结果轮廓 | 真正改变的下一次操作 |
|---|---|---|---|
| 15/10 · PF / C | 1+2，[1,2,1,0] | Echo。起笔在 P，穿过中缝后回折到 C，留白在右端 | #demo 的主建议变成“先想再看”。出现 `Recall first`，答案遮住直到本人点 Reveal。提示与解答来自当前试用任务，翻看不给分 |
| 15/10 · FR / C | 2+4，[0,2,1,1] | Rhythm。短折压在 F 的尾部，长折落到 C | `Pause after`。本次试用专注结束后先显示可跳过的休息提示，再显示回想入口，无强迫倒计时 |
| 15/10 · RF / C | 2+4，同上 | 同一 Rhythm，短折在 F 前，印记不多一枚 | `Pause first`。提示移到开始前，用户可直接继续。重排后的回传不能沿旧方向 |
| 10/15 · P / FR | 1+4，[1,2,0,1] | Return。左侧留白，跨缝提示抵达 F，末端短折归 R | `Resume with cue`。从试用任务标题构成一个可编辑的下一步。用户确认后才传 FOCUS_HANDOFF，结束后显示休息提示 |

#### 六步盲点与成功条件

按画面阅读顺序点完四键，看到五分钟消失，再点占住尾齿的 R，随后检查结果。这是按规则手推的一条路径，未观察到真实访客。前五步均为草稿，分数始终 6400。

| 步 / 秒 | 玩家点什么 | 手动追加 | 默认 Snap | 不读提示也能看到的差别 |
|---|---|---|---|---|
| 1 / .85 | Focus | F / 空 | F / 空 | 10m 双齿咬合，两个 5m 端口和后窗缺口保留。第一下即有键内压弹 |
| 2 / 2.10 | Plan | FP / 空，无边 | PF / 空，1 边 | 入口片落在 F 前，接上第一个缺口。F 合理让位，之前与之后的预影各一帧可查 |
| 3 / 3.30 | Rest | FP / R | PF / R，1 边、5m 空 | 只剩 5m。第二位仍为空心，R 未紧邻 F。两个不同的需求争用同一位置 |
| 4 / 4.60 | Recall | FP / RC，无边 | PF / CR，2 边、0m 空 | 链路齐了，最右留白变成带斜纹的实齿。Check 不会谎称成功 |
| 5 / 6.10 | 再点 Rest | FP / C，1 边 | PF / C，2 边、5m 空 | 缺口被释放，Check 变为 Run 3s。若撤 Plan 则重排为 FR / C，改得另一种工具 |
| 6 / 7.00 | 确认 | Practice 仅得计时槽 | Run 到期得 Echo | 同样的选择与操作数，手动状态只有一条边。默认态 10.00s 结算，10.25s 汇合，10.94s 静止 |

**最难的盲点。** 第四步后直接按 Undo 会撤 C，回到 PF / R，仍未解决。Snap 此时仅以两处相同的折返符号提示缺少 C，把多余的后窗 R 标为可退出。再按 C 和 R 得 PF / C，按 Run 生效。反复按 Check 只重复静态解释，不扣分、不播放长倒计时。只点一片六次则回空盘，按固定四键循环保留到每轮末尾才检查，只会交出满盘或空盘，无法通过。

**三种策略的差异。** 在 Snap 中 P 抢到前窗时，P/F 的相对次序由吸附处理，但 R→F 与 F→R 会改变休息提示的时机。把 Plan 换成 Rest 会改变下层工具。手动模式保留次序难题，从默认前窗连续追加 P、F、C 形成回声，F、P、C 只成一边；中断提前后 P / FR 才能接续。四个解共用唯一 plan:fit，换解得到不同用法，不另给分。

#### 概率账 · 不得写进营销文案

| 样本空间 | 独立推导 | 可说明的事 |
|---|---|---|
| 手动全部局面 | 枚举四符号不重复有序子集（含空），在每个间隙切分，按容量过滤。每方向无 F 43、有 F 56，99×2=198；其中 112 含 F，可以 Run 或 Practice。留一格且有 F 共 48；恰有两边且有空位 4，另有两边满格 4 | 4/198=2.02% 是不同布局中的解密度。active、撤销栈与输入顺序不计，不是首访成功率 |
| 连按三张不同片，不选窗、不换模式 | 4×3×2=24 条等权序列。默认 A 机械追加只接受 PFC、FRC、RFC 三条。Snap 只需集合为 {P,F,C} 或 {R,F,C}。前者 6 条 PF/C，后者 3 条 FR/C、3 条 RF/C | 同条件从 3/24=12.5% 到 12/24=50%。这里只计能启动首构的草稿，尚未按 Run |
| Snap 全部选择史 | 长度 0…4 的历史各 1、4、12、24、24 条，合计 65。折叠次序相同的可见布局各 1、4、8、8、3 个，共 24 个，其中有 3 个解，都已包含在 198 内 | 24 条三击路径与 24 个布局计数相同但分母不同，切勿相加 |
| Snap 四枚全选 | 全部 24 个排列必满格，0 个解。再撤 P 或 R 任一，保留 F 和 C，均得到合法解。撤 F 或 C 不合法 | 4 个等权撤法有 2 个成功，96 条“排列+撤片”路径中 48 条可 Run。若看懂二选一，24 种满盘输入次序均可一撤修复 |
| 只保留正确三件 | C、F 和一种伙伴均在才成立。缺 F 或 C 的三片集合各 6 种；先补缺片，再撤一位伙伴 | 所有 24 条三片开局均能在第 6 次操作之前备好计划，第 6 次可 Run。可达性不能替代实测完成率 |

**条件敏感度。** 只在前三张互异的假设下，令 a 为已合格时直接按 Run 并按时看见结果的比例，b 为其余路径里继续到满盘、尝试撤片并愿意按时运行的比例，r 为其中撤对的比例。只分析“直达或一次修复”的分支，若前三张等权，模型值为 `0.5a+(1−0.5a)br`。取 a=.8、b=.8、r=.75 得 .76；若 b=.4、r=.5 则仅 .52。两者都是假设。重复点、先摸窗、退站、加载失败与跳过均会改变实际人群，必须按 §7.2.2 留在真实分母。不能对外宣称 76% 成功率。

#### 可观察的非文字引导

1. 空盘不代放 F。前窗以同一形状的双齿浅刻映射 Focus；后窗第一齿和 Recall 用同向折返角，最右一齿保留底色、两根 12×3px 断边和 `5m`。底栏左侧两枚 10×6 未闭合扣、右侧一枚 12×10 开口，间距 6。上面的游戏文字只解释当下。静态 CSS 与 2D 先画，不等下载。
2. hover 或键盘 focus 立即显示候选轮廓，不触发计分或交易。触屏 down 显示本地压片，D 已到则 1 RAF 内加轮廓，离开或 cancel 清。touch 首次激活直接放，不要求长按。预影为新位置 1px 虚边、旧位置 1px 短杠，释放 120ms 合齿，不让字横飞。离线 D 未到时只显示真实按压与忙碌。
3. 一条新边合上一枚开扣，连接仍为虚线。若完整留白将被占，先在该齿出现两道 45°、宽 1px、间距 5px 的平行斜纹。满盘后保持纹样，P 和 R 的两个键同时出现相同的退出角。预览撤 P 与撤 R 分别展示会保留的两条边和不同工具图标。永远不替用户点亮唯一“正确键”。非满盘缺 F 或 C 则以双齿或返折缺口提示，不在错误窗闪红。
4. 新手模式取 `project(edit(d,k).board)` 做一层反事实，最多四次投影。手动时对比同 cut 的固定有效目标，按各窗“现有子序列等于目标前缀”最长长度 j，代价 `len(now)+len(goal)−2j`，两窗相加。并列先保留 F，再按四解表顺序。只建议移走一个不符前缀的片或补一片，不在运行时遍历全空间。满盘撤片预演同时展示保留另一种选择的可能。
5. 操作后底行 `1/2 links · 5m free` 按实际值更新，最多两扣。首行只显示一条结果，依次优先拒绝原因、失去留白、缺 F、缺 C 或伙伴、已就绪。采用 `Keep Plan or Rest?`、`Focus needs 10m together.`、`What comes after the call?`、`Ready · 5m protected`。手动不能对 Return 强求 C。按真实缺项和撤片结果发 aria-live，触屏、键盘、无色和减动同义。聚焦不改变选择。

#### 运行状态与 15 秒参考剧本

| 状态 | 唯一操作结果 |
|---|---|
| editing | 可选窗、编辑、换模式、Swap。成功变化才压栈，深复制 Draft，最多 16 份。Undo 恢复上一完整状态；预览、拒绝和单纯查看不入栈。Hero 与 #demo 都从同一 selector 取 runKind |
| check | Snap 未解或手动缺 F 时原键为 Check。D 就绪后激活在 140ms 内就地标两扣和留白缺口，若 D 仍在途则按 §6.3 立即显示忙碌，补做 Check 也只能说明原因，不进计时、不设 deadline、不出收据。键始终可操作，禁假 disabled。已确认的重复检查只留静态原因 |
| run / practice | `Run 3s` 或 `Practice 3s`。由 reducer 验证当前模式与盘面，冻结快照，唯一计时器启动。running 变 Pause，Undo 变 Cancel。其它编辑键 aria-disabled 并守事件分支。手动练习未解只可尝试计时槽 |
| running / paused | 暂停保留真实毫秒，恢复另建调度版本。隐藏页面暂停排演，页面内切换 demo tab 或滚动不暂停。取消恢复草稿、历史和上次保留案 |
| result | 只对到期冻结快照结算一次。下一次编辑回 editing，不改 kept。无效练习不能覆盖旧结果。再排有效方案只更新方法与差异，已领不重复。两处 Reset 共用整轮 RESET，清空历史并回 Snap，不能清设备安全冷却 |

参考路径为 0.90s 点 F、2.40s 点 R、4.10s 点 C、5.20s 可再放 P 看见满盘、6.40s Undo 恢复、7.00s Run、10.00s 结算、10.25s 合拢、10.94s 稳定。无需刻意等待，三片后随时可以启动。手动对照先关 Snap，前窗 P、F，后窗 C。接续对照从空盘 Swap、选前窗、P、选后窗、F、R。结果以真正 3000ms 为准，首触时间不能当作倒计时起点。

排演轨迹从本地计时器启动时算。0–240ms 锁定折角。五格每格 480ms，扫过前窗后在来电处停 240ms，再按剩余格推进，2880–3000ms 合拢。第 i 格起点 `240+480i+(i≥cut?240:0)`。填空格时只露出底色，不能把空格画成已执行任务。第 j 条关系到两端最后一格均被扫过时才显实线，抵达时间 `max(end(i),end(k))`。这是计划演示，不把动画时间写为日程时长。真正 T1/T2/T3 要等 3000ms 收据。

### 3.4　同一份演示账本，两个入口

#### 执行边界

仅改欢迎页内存试用。继续用既有的 3 个 task、5 个 habit、25/50 分钟预设和试用统计。没有真实完成证据时，游戏生成的只是试用方案。所有奖额标注 `Demo XP`；Run 旁与 #demo 可访问说明明确 3 秒排演只验安排和计时结束。没有心流检测，没有把 Focus 10m 当作真的十分钟，也不将 Recall 当作真的学会。正式产品不采用这些奖额。

| 领域键 | 合法取得 | 一轮净上限 | 逆操作 |
|---|---|---:|---|
| task:t1、task:t2 | 原草拟学习路线、复核笔记，false→true 的真实试用切换 | 各 15 | 取消只按原键原金额扣回；t3 已完成，不具资格 |
| habit:run、habit:journal | 原晚跑、日志，false→true 的试用记录 | 各 15 | 精确还原 streak 与金额，原 stretch/read/hydrate 不得先取消再刷 |
| focus:slot | 同轮第一个合法到期的 3s、25m 或 50m。所有入口共享 | 35 | RESET_FOCUS 仅清钟。完成史不提供局部伪撤销，整轮 RESET 清除。正常后续长计时仍计分钟与场次 |
| plan:fit | Run 到期，冻结方案经 project 验证，form 非 none。把首份双边留白方案确实存入本轮，后续有效解只替换内容 | 40 | #demo 中 `Remove kept plan` 释放当前方案，按账本扣回 40，不取消曾经完成的计时。重新取得恢复原额，不再次发热 |
| 其它 | 自建任务、开启教练、换时窗、任何草稿、建议回看、点击储存偏好、三条历史习惯与 t3 | 0 | 能正常编辑，不能进入可奖键空间 |

#### 共享试用对账单 · 只读，无工作台写入

打开新一轮。样例总数是 6400，500 XP/级。下表前七笔沿同一轮连续计算。Hero 与 #demo 读取同一份内存，切区本身始终 0。任务行和习惯行只存在于 #demo，试排的四枚片全都不能手工加 15。

| 顺序与唯一来源 | 实际变化 | 总额 | 等级与级内分子 | 表现 |
|---|---:|---:|---|---|
| 0　空盘与原三模式初值 | 0 | 6400 | LV12 · 400/500 · 80% | 初始已完成项没有可领奖键 |
| 1　Hero 或 #demo 共用 Run，首次双边留白且计时槽未领 | +35 focus:slot 与 +40 plan:fit | 6475 | LV12 · 475/500 · 95% | 同一原子事务，首构一次 |
| 2　#demo → Planner → t1，Draft Q1 learning roadmap | +15 task:t1 | 6490 | LV12 · 490/500 · 98% | 正常 T1 |
| 3　#demo → Habits → run，确认本轮跑步习惯 | +15 habit:run | 6505 | LV13 · 5/500 · 1% | 首次升阶 PATHMAKER。此 run 与 Run 3s 无关 |
| 4　同一 run 取消 | −15 | 6490 | LV12 · 490/500 · 98% | 移除该净额键，回退等级 |
| 5　同一 run 重做 | +15 | 6505 | LV13 · 5/500 · 1% | 恢复原额，无新边、奖励声或庆祝 |
| 6　#demo → Planner → t2，Review architecture RFC notes | +15 task:t2 | 6520 | LV13 · 20/500 · 4% | 任务全清不加码 |
| 7　#demo → Habits → journal | +15 habit:journal | 6535 | LV13 · 35/500 · 7% | 六键净额上限，习惯全清不加码 |
| 8　从全额移除保留案，再用合法方案恢复 | −40 / +40 | 6495 / 6535 | LV12 · 495/500 / LV13 · 35/500 | 计时槽仍在，不重演 |
| 9　整轮 Reset | 清本轮 | 6400 | LV12 · 400/500 · 80% | 新 epoch，保留偏好与安全冷却 |

**边界。** 首构固定的是 plan:fit 的 40，而非每次 75。若先完成独立 3s、25/50m 或未解的手动 Practice，本轮先得 35 至 6435，再合格只得 40 至 6475。四个普通项中任意两项均可替代标准路径的 t1 和 run。先做两项再合格为 6430→6505，单个等级演出。若从步骤 3 单独移除方案是 6465，和步骤 8 不是同一起点。普通四项加计时槽封顶 6495。重新打开正式工作台不含试用的 XP、方法或完成记录。

**不变量。** 计分投影 `6400 + 15n + 35f + 40k`。n∈{0,1,2,3,4}，f、k∈{0,1}，k≤f。过线只看前后等级。没有保留方案时 6400+60+35=6495，满屏狂点也到不了 13。取得首构时 6400+75=6475，恰为 95%，不显示 LEVEL UP。需再有两个普通有效项到 6505，先完成普通项再取得方案也成立。全额 6535，余 35/500=7%。XP 始终等于基数加当前账本各项之和。连携没有倍数，不会因为重排改写已完成时长。

```ts
// 以下常量定义属于 W/demoSeed.ts，engine 只 import / re-export
export const XP_PER_LEVEL=500, BASE_TOTAL_XP=6400
// 以下逻辑全部属于懒包 D
export const getLevelFromXp=(x:number)=>Math.floor(x/XP_PER_LEVEL)
export const inLevel=(x:number)=>((x%XP_PER_LEVEL)+XP_PER_LEVEL)%XP_PER_LEVEL
export const getXpPctFromXp=(x:number)=>inLevel(x)*100/XP_PER_LEVEL
const awards={
  'task:t1':15,'task:t2':15,'habit:run':15,'habit:journal':15,
  'focus:slot':35,'plan:fit':40
} as const
type Key=keyof typeof awards
type Ledger=Pick<DemoState,'totalXp'|'awardedItemXp'> & {
  ever:Partial<Record<Key,true>>
  shown13:boolean
  seenEdges:number
}
type Mutation=readonly [Key,boolean]
function settle(s:Ledger,changes:readonly Mutation[],mask:LinkMask) {
  const next={...s.awardedItemXp}, ever={...s.ever}
  const first:Key[]=[]
  let delta=0
  for(const [key,on] of changes){
    if(!Object.hasOwn(awards,key)) continue
    const exists=Object.hasOwn(next,key)
    if(on===exists || (!on && key==='focus:slot')) continue
    if(on){
      if(key==='plan:fit' && !Object.hasOwn(next,'focus:slot')) throw Error('bad order')
      next[key]=awards[key]
      delta+=next[key]
      if(!ever[key]) first.push(key)
      ever[key]=true
    }else{
      delta-=next[key]
      delete next[key]
    }
  }
  const totalXp=Math.max(BASE_TOTAL_XP,s.totalXp+delta)
  const actual=totalXp-s.totalXp
  const crosses=getLevelFromXp(s.totalXp)<getLevelFromXp(totalXp)
  const ceremony=crosses && !s.shown13 && first.length>0
  const fresh=(mask & ~s.seenEdges) as LinkMask
  return {ledger:{totalXp,awardedItemXp:next,ever,
            shown13:s.shown13||crosses,seenEdges:s.seenEdges|mask},
          actual,ceremony,firstFit:first.includes('plan:fit'),
          qualified:first.length>0, fresh:first.length?fresh:0 as LinkMask}
}
```

- 只有内部 `reduceDemoWithEffect` 根据真实实体及状态生成 changes。不得暴露接收 award、mask、qualified、done 金额或任意 snapshot 的 UI action。先按 (epoch,seq,expectedState) 校验，再由原状态重算。任务及习惯每次 0 或 1 个合法键；新键来自 epoch+seq 并拒绝重复 id。合法历史项只更新数据。原 noFarm 人造 fixture 即使总额不一致也要拒绝重复奖，不可用 sum 直接修写测试数据。
- 计时到期在同一事务按序尝试 `[['focus:slot',true],['plan:fit',true]]`，第二项仅限真实绑定 Board 且合格。独立 3s/25m/50m 无快照只能尝试第一项。手动未解且含 F 的方案可完成一次 3 秒 Practice，最多 +35，保留旧 kept。活动形态来自这次投影，已有 kept 从独立标注的保留栏读取。普通交易给空 weave，不把旧形态重复绑到每个任务。
- `ever`、`seenEdges`、`shown13` 属于本轮已见历史；`awardedItemXp` 属于当前净额。每次落账先记录后出帧，撤销和复做保留三个已见标记。撤销后级别、读数与保留态按净额立即后退，旧 revision 正在播放的所有弹字、换级、追条取消。复做只恢复原金额，不生成新的动作或关联。若恢复时因其它独立净收入首次达到 13，必须如实显示新等级；下条专列首次跨级的发声与去重边界。
- `DemoXpEffect` 保持 source 联合类型。普通项保留 itemId，排演合并用 source='focus'，移除方案用 source='none'。actual=0 时 xpEffect=null；其余 delta=actual、forceCeremony=ceremony，仅首次跨级且该笔含首获键才为 true。保留既有颜色元数据，正向 #00E599、升级 #38BDF8、负向 #94A3B8，屏幕只读语义 tone。新增不可变的 `DemoTransition.result` 提供冻结标识、当前投影与结算拆分。若 xpEffect 为空也能得到对照工具；不得借此再发积分。
- `Receipt.milestone` 仅首次跨级且该事务有首获项才为 level，其余试用为 none。shown13 表示“首次到达已消费”。即使是复做首过线也置 true，只改等级与静态数字，禁止顿帧、音效、热量或事后追播。首构用 `weave.firstFit`，只演一次。首次新边使用经过校验的 fresh，预览不能置位。复做或换形已领时只静态比较，不能利用新形态 ID 或重排创建另一份 XP。一次真实未过线的手动 Practice 如果只有一条边或满格，即使有多条候选也至多 T2；没有证实边只 T1。重复相同计划没有新发奖或新物件，select 返回 null。若先以独立 3s 取得 focus:slot，再用单边方案排演，合格奖键数为 0，仅作静态教学，不发 T2。此后首次双边留白仍可单独获得 +40 与首构。
- `#demo` 的移除方案是明确的可逆操作，执行后 kept=null、结果工具回到中性、草稿仍可编辑。保留原 latest 记录时只能标为“已移除”，不能显示有效章。Undo 只操作未提交草稿，拒绝伪造跨 epoch 撤销。Reset 走 RESET，保留 activeMode、tabDir，清当前草稿、已见、奖励、待办命令与运行快照，epoch+1，恢复 6400。不能清设备级闪光和音频冷却。

#### 计时器与竞态

| 入口 | 唯一合法结果 |
|---|---|
| 初始化 | 保留 presetMin 的 25 或 50。新增 kind 为 timer 或 sprint，remainingMs、runId、sprintCount、snapshot 可空。初始 timer、25、1500000ms、1500 秒、focusEndAt=null、todayMin=110、sessions=3 |
| Hero 与 #demo 的排演按钮 | `RUN_DRAFT(now)` 只在 idle/done 且 runKind 为 run 或 practice 时启动，check 直接返回，校验 F、从 reducer 深复制并冻结 Board，runId 由 store 发，end=now+3000。两处都能暂停、继续或取消同一 run。禁止覆盖活动预设或旧时钟，需先显式结束 |
| #demo Focus 的独立 3s | `START_SPRINT(now)` 的 snapshot=null，不得从屏外草稿偷取计划奖。仅完成时间收据。25/50 保留原行为，明确当前试用任务 |
| 暂停 / 恢复 | now 为同一 Clock 毫秒。暂停存 max(0,end−now)，显示时才 ceil(ms/1000)，恢复 end=now+remainingMs。0ms 先走 settle。隐藏 sprint 自动暂停，用户明确继续。长计时维持原截止语义，不把 RAF 次数当时间 |
| TICK_FOCUS / FOCUS_DONE | running、有 end、当前 epoch、相同 runId 且 now≥end 才能结算。所有生产异步命令都强制带捕获的 epoch、runId、revision，旧式同步 TICK_FOCUS 可由同步包装器补当前标识，FOCUS_DONE 无时间或无匹配标识一律 no-op。倒退、NaN、旧回调、同刻第二个动作都不可重复结算 |
| 到期 | sprint 只增 sprintCount，读 00:00；长预设恢复 presetMin×60 秒并累加真实预设分钟与 sessions。全部走 settleFocusDone。deadline 与用户操作同刻先处理有效截止，再按 seq 处理后续输入；RESET 后拒绝一切旧回调 |
| 取消或移交 | RESET_FOCUS 取消并使旧 revision 失效，保留奖励槽；SET_FOCUS_PRESET 和 FOCUS_HANDOFF 必须先确认放弃当前活动时钟。只让 demoSession 订阅 deadline，useFocusClock 订阅展示。React 重挂、滚动、交界与切 tab 不得生成另一个计时器 |
| 降级 | 无音频、F/S 不可用、浮字目标消失，计分与暂停照常。页面退出清试用；任何情况都不连接真实账户、不上传、不申请 AI 权限 |

#### 3.4.1　源码和单测迁移矩阵

同一 W2-B1 提交迁移领域、两个 UI 入口和相关断言。行号按现役文件。expected 为独立数值，不能调用待测逻辑生成。不得改受保护门禁。旧 seed 的历史内容保留，不能当作本次进度。

| 来源 | 同步动作 |
|---|---|
| D/engine/demoEngine.ts L18–27、29–38 | FocusState 保留 presetMin:25 或 50，新增 kind、remainingMs、runId、sprintCount、snapshot。DemoState 增 draft、undo、kept、ever、seenEdges、shown13、epoch、revision。初始化与 RESET 一并补齐 |
| L40–64、66–70 | DemoXpEffect 仍只有原字段，itemId 可选；result 属于 DemoTransition。保留三个 tab、旧 action 名和 demoReducer。新增编辑命令、RUN_DRAFT、START_SPRINT、REMOVE_KEPT。旧裸 FOCUS_DONE 接受类型但无凭证不落账 |
| L72–90 | 原 t1/t2/t3、五组历史、HEAT_HEIGHTS、110 分与 3 场不动。L87 的 1268 迁为 6400，常量只由 W/demoSeed 导出，engine 重导出供原测试使用。级距 500 同源 |
| L93–103 | 逐项按下表 L25–30 更新等级与 fallback。102 改 floor(totalXp/500)，103 按 inLevel×100/500 算百分比。419/500 显示 83.8%，不可在 helper 取整 |
| L105–125、127–138 | 保持原初值，追加 snap([])、空净额与历史、剩余 1500000ms、null 截止、空快照。resetIdleFocus 必须清掉旧 run、deadline、justCompleted 和 snapshot，不重置已领槽。tabDir 原样 |
| L140–168 | 替换 applyToggleXp。删除 L145、153、158 的 allDone 依赖与 25 奖额。用 settle 先查键再扣增，L161–166 的 prev 实扣与删除语义保留。真实正负额决定颜色，跨级还须首次资格 |
| L170–189 | settleFocusDone 的无条件 +35、强制 true 和统一长时累计全部拆除。按 kind 分开时长副作用，以 runId 幂等，计时与方案按序同笔入账 |
| L191–215、217–232 | 原 SELECT_TAB、勾选与 streak 保留，L204–205、226–227 去 allDone，改同一 settle。ADD_TASK 先 trim、拒绝重复或保留 ID，新项目只改列表。异常 guarded fixture 无第二次 XP |
| L233–248、249–265 | handoff、重选时长须显式确认放弃运行中的钟。暂停从截止算毫秒，恢复用剩余毫秒，不拿显示的秒回填。切模式不重启 |
| L266–276 | TICK_FOCUS 与 FOCUS_DONE 都先验证 epoch、runId、revision、截止与当前运行状态。L273–274 不能再凭 running 提前结算。RESET_FOCUS 只复位计时 |
| L277–283 | 整轮 RESET 重建、epoch+1，保留 activeMode 和 tabDir。demoReducer 仍只返回 transition.state，任何展示层不能重复调用 reducer 发第二笔 |

| 试用界面与数据来源 | 同步动作 |
|---|---|
| M/demoData.ts L39–45、81–93 | 共享数据只读。保留原任务和真实 run/journal。欢迎页投影不显示“Journal 保证 +25/直升”或假 AI 文案，动态读本次试用结果 |
| D/DemoConsole.tsx L5–21、58–124、153–172、274 | 单订阅 store，去差值猜测、重复 emit 与直接播放。L101 消费 forceCeremony 与独立 weave，禁止用 delta 阈值决定。FocusMode/XpConduit 取消固定奖额和旧分母 |

| D/engine/demoEngine.test.ts 旧行 | 施工后必须成立 |
|---|---|
| 19–46 | L21 仍对 BASE，L22=6400，L23=12，L24=80，L25–30 为 WAYFINDER、PATHMAKER、ARCHITECT、STEWARD、MENTOR、LUMINARY。L31–45 原样含 3/5 与五组历史。新增 6499→12/99.8%、6500→13/0%、6535→13/7% |
| 48–55 | t3 取消不低于 BASE，无 effect。补重勾无奖，历史三习惯同理 |
| 57–101 | 改标题移除“两任务即升级”。L62=6415，63–66 原样。L70–77 依次 6430、12、86、WAYFINDER、15、15、#00E599、false。L82–84 为 6415、undefined、−15；L88、91 为 6430。L96、99–100 原 noFarm 保留。升级另测 |
| 103–133 | L109–112 原布尔、streak、BASE+15=6415、habit 保留。L116–118 改 BASE+30=6430、15、false。L122 保留，L123–124 撤 run 后 BASE+15=6415、−15，L128 与 L131–132 原 guarded 断言保留。streak 2→3→2，journal 5→6 |
| 135–150 | L137–149 的 3→4、时段、标题、位置、loadPct 断言全保留。补空白、重复 id、恶意同名、历史 t3 无奖 |
| 152–215 | preset、handoff、跳时、暂停、切 tab、重置和恢复时间原样。补 1275ms 暂停余 1725ms，不允许秒进位产生额外时间 |
| 217–244 | 原到期 +35、+25min、sessions+1 与二次完成 no-op 保留。L230 与 L240 仍 BASE+35=6435，L233 true 改 false，L234 改 #00E599。L231–236 精确 {delta:35,forceCeremony:false,color:'#00E599',source:'focus'}。额外查 focus:slot=35。第二次独立完成只增真实时间 |
| 246–263 | L254–262 保留，补核 5 习惯、tabDir、epoch+1，已见与方案清空、排演钟失效、Snap 和空板恢复 |
| 新矩阵 | 0/1/2999ms 不结算，3000ms 一笔。裸 FOCUS_DONE、伪标识、StrictMode、暂停卸载、并发两入口与重放全部覆盖。198 盘面和 4 个答案，空位 0 的 4 个双边对照必须单验 |
| 净额与高阶 | 无计划 4×15+35=95，6495；再合格 +40=6535，同笔只演首次升级。空局合格 +75=6475，再 t1→6490，run→6505，撤 run→6490，复做→6505 无第二次。移除 kept→6465，再排 +40→6505 仍无二次庆祝。另测 t1→撤 t1→合格→run 得 6490，再复做 t1 首到 6505。只改读数且 shown13=true，无声无级别演出。未领取的普通项不因草稿变化而自动完成 |
| 组合证明 | 对 4 个普通键的 16 个子集 × (f,k) 的 00/10/11 三态独立枚举 48 个有效账本，分别验当前总额、每项逆操作和 ID 去重。禁止出现 01。逐项验证任意顺序、先错后对、先对后错与换窗不会重置 focus:slot |

### 3.5　启动与初帧

0ms 的同步 HTML 已有标题、说明、两窗、四片、Undo、Check、Snap、Swap、真实读数、四特质、双 CTA、起步说明与八模块入口。SSR 断言只证明同步渲染，不能假设生产已有服务端水合。0–100ms 内缝显色，100–340ms 装饰背片平移 8px，340–560ms 对齐五齿。650ms 截止。首按、减动或加载失败直接展示静态终帧，不能阻塞按钮。无自动开局。

`LAUNCH VOSSAN` 复用原 LaunchCta。短按直接 click，按住 120–720ms 跟随 q，满蓄不自动进站。pointerup 只复位，click 唯一调用 `handleLaunch`，键盘 Enter/Space 原生等效。取消路径包括移出 >12px、拖滚、pointercancel、Esc、blur。正常释放产生的 lostpointercapture 不能吞下一次 click，取消只消费同一序号的合成点击。Hero、页头、Demo、价格、末区共用原同意链。`HeroHangar:31–52` 原挂载时自动 import fx 改为意图加载，attachHoldCharge 不第二次调用 onLaunch。

`WelcomePage:36–47` 和 `MarketingChrome:109` 的 `/welcome#launch` 是已有启动深链。保留 FinalCta 的 `id=launch` 供 SSR 与定位，但收到 launch hash 优先且只启动一次，不能改成无条件滚到底。StrictMode 重入按 location.key + hash 去重，主动点击另算。其它 hash 先定位同步 section，上下文 ready 后再量测对齐，不能以 50ms 定时器假定异步内容已完成。只有 Hero 传 focalSweep，避免页脚/价格重复 hero-focal-beam。

## 4　Deck 1–8 | 从一次命中到真正使用

以下按 1440 / 1280 / 1024 三档内宽 1344 / 1184 / 928 计算，表中双栏扣除 24px 再分配，右栏吸收零头。<768 一列，宽 358 / 328，间隔 16。768–1023 对文字稠密区提前单列，其余 `minmax(0,1fr)`。区高为 min-block-size，含上下内边距桌面各 48、移动各 28，末区底边例外取 64。邻区以一段 28px 回带和 1px 分割衔接。滚动锚点留出实际壳高 + 16px。

| Deck | 轨道 | 桌面净栏宽按三档 | 最小高 桌 / 移 | 暗面 / 亮面 | 手感 |
|---|---|---|---|---|---|
| 1 demo | 52:48 | 686+634 / 603+557 / 470+434 | 628 / 768 | plate-1 青绿切口 / 白面蓝底边 | 同一笔 XP 回传到本区 |
| 2 modules | 32:68 | 422+898 / 371+789 / 289+615 | 608 / 840 | 蓝靛底局部 mint / 浅蓝选中条与带 ink 边的黄刻 | 八种真实控件试用 |
| 3 privacy | 45:55 | 594+726 / 522+638 / 407+497 | 476 / 636 | 墨底青路 / 暖底深蓝实线 | 切模式，光点只沿允许的路径走 |
| 4 how | 3 等轨，gap 24×2 | 432 / 378.67 / 293.33 每列 | 412 / 548 | graphite 细底 / 奶黄底白标签 | 三个独立可选示例，零奖励 |
| 5 proof | 4 等轨，gap 16×3 | 324 / 284 / 220 每列 | 392 / 524 | ink 正文金色依据 / 白面蓝色链接 | 展开证据，不虚增计数 |
| 6 pricing | 40:60 | 528+792 / 464+696 / 362+542 | 452 / 612 | 金色 $0 配蓝边 / 黄底深墨 $0 | 自由切换费用说明 |
| 7 faq | 32:68 | 422+898 / 371+789 / 289+615 | 512 / 540 | 深底白字 / 浅蓝问句深色答案 | 单行展开，不发 XP |
| 8 launch | 1 条贯穿整宽 | 1344 / 1184 / 928 | 440 / 448，表单另加 | 留白折带 / 暖白与蓝黄折面 | 按住收束，释放走原入口 |

### 4.1　#demo · 一份存档，延续刚才的决定

- 标题 `Try Planner, Focus & Habits.` 左侧列表，右侧连续图形，Tablist 3×至少 88×44，方向键、Home/End、Enter 可用。移动最窄 328 减 16 后每项 104，XP 置顶 `top:var(--wx-header-h,59px);z-index:20`，变量来自页头实测 Hc。Reset 与计分另行，不能横挤。切页焦点留在 tab，滚到控件时 scroll-padding-top 覆盖条高。
- Planner 行高 ≥56，复选 44、末端 Focus 44，中间 `minmax(0,1fr)`，间距 8。Add、输入、提交均 ≥44。列表右侧 280px 高，按原三条与一个真实新增项安排至多 4 路短带，选中条前沿对齐相关行。新增仅练习，空标题不提交。冲刺入口选中对应任务，不得顺带完成任务。
- Focus 桌面 312px，移动 216px。居中读数保护窗 200×72 / 164×60。外围 64/32 根宽度受限的曲丝跟随实际剩余，运行中切换其它标签时不销毁时钟。`useFocusClock` 保留在 DemoConsole 做展示订阅，用同一个 controller 处理 deadline。暂停取消当前调度并保存剩余，恢复重挂新 revision；reset 作废整个 runId。预设与启动/暂停各 ≥44。完成状态取 receipt，不能写死奖励。
- Habits 220px 高，7 列 5 行，gap 4，最大格边 36，移动端 `min(36px,(W−24px)/7)`。35 格作为带语义描述的非交互图像，用点、斜纹、半填、实填、勾区分 0–4。签到只能点旁边 ≥44 的行。当天格按试用样例日标明日期和状态。聚焦一行时仅对应格扩展 120ms 色片。
- `XpConduit` 是本区逻辑目标。Hero 与 #demo 交界由可见面积较大者拿到唯一 `data-vfx-xp-target="true"`，并列时取交互来源，切换时先移后设。两处条读同一值，一处播放仪式。不能让屏外 Hero 接走 #demo 的弧。
- 删除三类 LegacyCanvas、legacyCanvasMath、4 处 emitMechaVfx 与局部 glow。`DemoConsole.tsx:101` 对应的判定必须在 B1 改为消费 `xpEffect.forceCeremony`；小额跨级也要能触发。保留所有 20 个固定 ID、7 个前缀、预设与真实 reset。P6 完成前不得允许新旧计分器同时上线。

**Deck 1 尺寸合同。** 从区顶内缩 48/28px。标题 48/36、缝 16、标签 44、缝 12、经验栏 60/56、缝 16，其后为内容区。桌面内容区顶 y=48+48+16+44+12+60+16=244，移动 y=28+36+16+44+12+56+16=208。标签横排占满，328 下 104×3+8×2。经验栏左为级别和数字，右端单独 76×44 Reset，条槽在数字后 6px；移动级别与百分比用 14/18 并排，键盘不能遮住复位。切换 tab 用同一标题、XP 栏与 3 个模式之一。底部 workspace CTA 高 52、上缝 16。最低高度不足时扩大整个 section，不能用内部滚动裁列表。

| 面板 | 局部坐标与图形 | 可执行检查 |
|---|---|---|
| Planner | 列表每行 `44px minmax(0,1fr) 44px`，列缝 8。画布 Wp×280，按 t1、t2、t3、最新一个新增项目（没有则空）固定槽 y=38+64i。笔带从 (16,y) 经 (.32Wp,y)、(.55Wp,y−14) 到 (Wp−16,y−14)，底宽 6，已完成填满，待办按 loadPct/100 显示计划量并标注，不能显示为完成率。 | 初态 1/3 已完成，t3 为历史。做 t1 变 2/3 且 +15，撤销还回。t3 与新增练习均仅按真实状态计入比例，不加 XP。若当前聚焦其它新增项则替换第 4 道。 |
| Focus | `3s / 25m / 50m` 三按钮宽度各 (所在栏宽−16)/3，高 44。状态、时间、真实统计分别占 20、72/60、24 高。读数居中，曲丝避开保护窗 8px，起停与复位同排各 (所在栏宽−12)/2，高 48。 | 新一轮首次独立 3s 显示 +35 和 00:00。若已在上方排演则不重奖。再做 25m 只增加 25 分钟和一场次，不能再次显示 +35。 |
| Habits | 令 `s=min(36,floor((W−24)/7))`，矩阵宽 7s+24、高 5s+16。以 (W/2,110) 为中心，列/行原点为左上+(s+4)×(col,row)，最后可见日用独立 2px 轮廓。强度来自 DEMO_HEATMAP，末格 0–4 取 `min(4,基准值+本轮两习惯净打卡数)`，另有文本显示准确净数。 | 每行 ≥52，五条习惯稳定 ID。点击 run 变 3 天，撤销回 2；重复切换不能累加。35 格无单格点击。 |

普通切换用 `cubic-bezier(.2,0,.15,1)`，重入从当前值继续。暗版装饰底 seam，亮版底 plate-2；有效段取 cobalt/emerald/ice 与 2px ink 末刻，文字一律 ink/ink-muted。每个非语义 canvas 必须提供可感知的曲线、色带或格纹，HTML 输出等价含义。

#### 4.1.1　构筑改变工具顺序

在模式内容下、工作区 CTA 上方共用一条可操作的试用方案栏，原三模式仍为 tab，不能加第四模式绕开合同。没有保留案时，显示当前草稿两窗与 `Edit above`、同源的 `Check / Run 3s / Practice 3s`。点击前者聚焦原时窗，不重置；后者只在 runKind 允许时共用 RUN_DRAFT，不能模拟选择。存在保留案时默认显示该案，草稿不同则另标 Draft，通过 `View draft` 观察或再排。切换显示不替换真实方案。<768 使用一列，按标题 24、间距 8、双窗缩略 56、间距 8、操作 44、间距 8、移除行 44 排，最少 192px。桌面左图右操作，图 `min(420px,42%)`×96，余宽减 24 分两行，行高 44、行缝 8。上下各 16。整节自然增高，空状态保留同一最小高。以 Focus 为例，桌面 244+312+128+16+52+48=800px；手机即使只计中央时间区也至少 208+216+224+16+52+28=744px，预设、操作与详细说明在外时再加各自实高，取实际需要与表中下限的较大者。缩略为真实 SVG，非额外 stage。G=16，s=(图宽−16)/5，条高 12，y=20。五格刻线宽 1px，F 两格共用一个连通轮廓。

| 当前保留案 | 原生控件与内容 | 结果和反证 |
|---|---|---|
| Echo | Recall first 展示 `Which task comes next?`。点 Reveal 显示当前相关任务名，默认 t2；Hide 可反复 | 先想再看。Reveal 不替用户记录掌握程度，不完成 t2，不发送收据 |
| Rhythm | FR 使用 After，RF 使用 Before。输出 `Leave a pause after focus.` 或 `Take a moment before focus.`。按钮 Continue / Skip，只在这一次试用时钟前或后出现 | 保持主动开始，不自动发起下一次专注。跳过只关闭提示，不减少 XP |
| Return | 单行 48 高可编辑下一步，以选中任务标题为默认，空输入不提交。Use cue 仅送已选任务标题到原 FOCUS_HANDOFF，短提示在本地试用注释中显示 | 长预设仍为 25/50，提交提示本身不开始、不授奖，不覆盖运行中的时钟 |
| 无保留 | `Try another arrangement` 定位上方，初始标题说明 3 秒只演示安排。下方始终可手动使用回想、暂停、提示三个入口 | 没有构筑不锁功能。撤出 kept 从账本减 40；看到撤销前后真实余额，不能删掉用户工作台内容 |

保留栏用 `details` 展开 `Why this worked`。依序列出活动边两端、未占用分钟、四轴分配、最近一次方案差值与 `Demo XP +35 focus / +40 plan` 中真实出现的项。一次只保留上一个有效方案与当前方案作比较，拒绝用切换手法反复领分。此处直接检验用户能否说出“把哪一块换掉、失去了什么”。跨视图只读同一 result。

### 4.2　#modules · 八个可操作的产品切面

H2 为 `Eight tools. One workspace.`，下方明示 `Samples only · Your demo stays unchanged.`。直达或从页首进入时初选 planner，用户改选后保留实际选择。桌面 8×52px 开放式索引，行首用原 `FEATURE_ICONS`，预览内高 ≥384，顶部读数 52、中段 244、底部动作 56，余 32 分给缝隙。移动索引 2×4，列间 10、行间 8、每项 ≥48。下方单一预览高 ≥500。8 个 panel 共用一套排版、键盘、数字、列表、进度和路径原语，按需只渲染当前面。切换时 90ms 吸附 + 120ms 原地替换，预留八种状态的最大内容高度，CLS ≤.01。移动首次点行选预览，单独 `Open details` 链接进入 `/features/:slug`，从不二次点行偷跳。每面印 `Sample`，数据不出本地、不改存档。

| slug | 画面与固定槽位，桌面 / 移动 | 操作与精确结果 | 状态与复位 |
|---|---|---|---|
| ai-coach | 桌面三选一提问和 3 行建议，移动用 44px 选择器与 3 行建议 | 选 `Break it down`，12 分钟拆成 2+7+3，120ms 展开 3 个可以逐项勾的建议 | 用固定回复，明确预览，不伪造 AI 正在推理，不请求密钥 |
| habits | 7×5 热图与 3 个 44px 习惯行，移动把矩阵放在行前 | 点样例第 2 行，今天 2/3→3/3，波从对应格向本列推进 180ms | 再点还原，不改本轮 streak |
| goals | 一条 8 段里程碑带 5 段实填，下方 2 个依赖项 | 勾两个子项后才开放第 6 段，分缝向两边各退 6px，再显示 6/8 | 取消任一项恢复前态，锁点有文字 |
| planner | 08:00–10:00 的 8 个 15min 槽，三条真实长度样例与 1 个空位 | 用左右按钮将 30min 任务移 1 槽。重叠返回 occupied，原位置不变 | 键盘与点按等价，移动只标整点 |
| focus | 96px 大计时与 12 段时间梳，移动读数 64px | 点按启动 6s 预览，500ms 收 1 段，暂停保留，归零回传一条蓝带 | 切走终止，独立于有 XP 的 3s 冲刺 |
| workouts | 3×44px 组行，重复次数 8/8/10，右侧组间隔 | 前两组已完成，确认末组使 16→26 次。回传 3 根等距短条 | 输入次数要先校验，不声称真实 PR |
| nutrition | 三条不同长度的目标分母与 2 个食物样例，移动三行 | 选样例 A，蛋白/碳水/脂肪各 +6/+9/+3g，数字与填充同步，220ms | 超目标标数不截断，不作饮食建议 |
| breathing | 220×112 开口双弧，移动宽自适应，下面 2 个 44px 按钮 | 主动开始 4s 展开、6s 收回的一轮示意，暂停或结束立即停 | 无奖励、无屏息强制、减少运动时只给阶段文字 |

**预览原语与像素模板。** 桌面预览左上为 (0,0)，标题 y=0..52，中段 y=68..312，Open details 在 y=328..384。中段用局部宽 P，左预览宽 G=⌊.54(P−16)⌋，右操作宽 P−G−16。最窄 P=615 得 323+16+276。手机 P=W，标题 44，缝 8，图域 G=P 高 164，缝 8，三行操作 44×3+8×2=148，缝 8，底链 52，实占 432，余 68 留给最长操作和底缝。DOM 操作层在图外，SVG 按 G×164 原生构点，桌面向下偏 40px，不能放大到变形。

| slug | G×164 内的图形和输入 | 精确响应 |
|---|---|---|
| ai-coach | 初始 12min 槽，x=12..G−12、y=62..86；三种 prompt 分别返回 [2,7,3]、[4,4,4]、[3,6,3]。三个可选建议在独立操作区，手机用单一选择器 + 3 行。 | 按前缀和/12 设分界，1px 空缝，120ms 内按 x 展开，切 prompt 清已勾状态。勾选只改样例。 |
| habits | 格边 s=20、gap=4、网宽164、高116，左上 ((G−164)/2,24)。今天位于 (6,4)，初值 2/3。 | 点第二行使其 3/3。对同列各格按 (4−row)×20ms 延迟、100ms 色片，结束为 180ms。 |
| goals | 起点 (12,72)，可用宽 G−24，8 段净宽 (G−24−7×4)/8，高20，缝4；第六段中心是锁点。 | 两个复选都真才解锁。双片 6×12，180ms 水平各移 6px，240ms 显示 6/8，取消时逆向。 |
| planner | 8 槽宽 u=(G−24)/8，原点(12,36)，高 72。初始块用半开区间 [0,2)、[2,4)、[5,8)，[4,5) 空。 | 第二块右移一格变 [3,5) 合法，再右移与 [5,8) 冲突。120ms 平移；冲突时不移，仅在状态栏解释。 |
| focus | x=12+i(G−24)/12，y=122，刻宽 (G−24)/12−3、高8。中央显示 00:06。 | 激活后取 floor(elapsed/500) 夹到 0..12，暂停冻结，6000ms 确认结束；无跨面板奖励。 |
| workouts | 三个水平槽 x=16，y=28+44i，高 12，宽 (G−32)×reps/10。已完成两条，第三条只描边。 | 完成第 3 组用 140ms 线性补满，16→26。修改次数后分母取 max(10,最大次数)，未确认不计。 |
| nutrition | 三条槽 x=16、y=28+44i、高 12，当前 [34,80,27]，样例分母 [60,150,50]，单位 g。 | A +[6,9,3] 得 [40,89,30]；B +[4,12,2]。选择替换不累计。按 220ms 插值并将长度上界限制在 G−32。 |
| breathing | 中心 (G/2,82)，两条二次曲线连接 (cx±110,cy) 和 (cx∓110,cy)，控制点 (cx,cy±(48+64q))。 | 吸气 q=(1−cos(πt/4))/2，呼气 q=(1+cos(π(t−4)/6))/2，t 为秒，一轮后静止。 |

手机以最复杂的 Coach 为占位上界，三行操作之外的选择器使用 44+8，八面板统一留 500px。全区最低 `28+36+16+216+16+500+28=840px`。所有小图形都不可点击；它们的原生选择器或操作行 ≥44。样例离开即中止并清理；减动保留计时、勾选和数字，端点直接切换。

#### 4.2.1　八个样例各自解释一项选择

操作后在 52/44px 标题的第二行以 13/18 输出原因。公开样例永远不写个人计划或排演账本。Coach 的三个选项依序为 `Break it down / Even blocks / Longer middle`；habits 样例使用 ◯ 与 ✓ 明示今天还有哪一项；goals 的依赖标题为 `Outline / Review`；planner 冲突仍保留原起止；focus 只计真实 6s；workouts 以下一次确认的 reps 为准；nutrition 两选一且可清空；breathing 结束只报 `One cycle`。标题限一行，原因超出则让预览自然长高并对所有选项预留最高版。所有模块有文字等价，切换后旧示例定时器必须为零。

| 选择 | 命中后的第二行 | 再做一次的预期 |
|---|---|---|
| Coach 选择短开头 | 2 + 7 + 3 = 12 min | 换第二项仍是 12 |
| Habits 勾第二项 | Today 3 of 3 | 撤回 2 of 3 |
| Goals 两项都勾选 | Step 6 available | 撤一个回到 5 |
| Planner 尝试占用冲突 | Occupied · kept 08:45 | 不移动原块，前一次右移后的起点 08:45 |
| Focus 暂停于 2.5s | 5 of 12 · paused | 再开始从 5 继续 |
| Workouts 确认最后 10 次 | 26 reps · 3 sets | 同一组编辑替换 |
| Nutrition 选 B | 38 / 92 / 29 g | 切 A 时看不到 B 残量 |
| Breathing 4s / 10s | Exhale / One cycle | 再开手动开始，后台不积压 |

### 4.3　#privacy · 选择数据路径

左文保留已有合规描述、范围和限制，右图占 560×280 基准，节点为设备、本地库、可选同步，中心 (76,138)、(274,138)、(484,138)。移动改用 328×228 基准，(52,68)、(164,68)、(268,160)。按容器重算曲线，图标 24px、节点 40px，模式切换是图外两个 ≥44px 的原生按钮，按下态和文字同步。

Local-only 仅设备 → 本地库 180ms 后停，远端断开并标明未启用。E2EE 示意先沿设备 → 本地库 → 加密边界 120ms，再沿密文段 180ms 到同步，开启前后不发生实际上传。状态区标明 `Mode preview`。原有 `0 bytes uploaded` 和 `AES-256-GCM active` 只能在已有文案约束内说明对应模式及范围，不能冒充本次网络测量或真实加密状态。保留 BYOK 请求可能发往所选服务商的说明。无配置证明不得扩写为全站不联网或零遥测。底部 3 个说明并排，≤767 纵排。读屏有一段等价文本。

**SVG 坐标和路径。** 桌面图宽 `P=min(560,可用宽)`，高 280，先把圆心 x 按 P/560 映射，圆与图标在新坐标原生重画。连接线按新圆心两端各减 20px，控制点用新线段的 54/170 与 116/170 处，标记取实际中点。以下为 P=560 的基准，Local 水平段 `M96 138 H254`，E2EE 加 `M294 138 C348 138 410 138 464 138`，加密标记在第二段弧长中点 (379,138)，文字 y=194。移动宽度 ≥328 取原坐标并整体居中，`M72 68 H144` 和 `M184 68 C220 68 268 104 268 140`，标记在第二段弧长 50% 处，标签位于各点下 36px。更窄重算 x，切换为图外列表，不能缩字或切圆。

设 pathLength=1，底线 1px，允许路径 2px，dasharray=1，dashoffset=1−p，p 按每段时长线性增长。Local-only 的第二段不渲染移动光点。E2EE 先在 0–80ms 走第一条，在 80–120ms 走第二条前半，再在 120–300ms 走后半。只在标记之后显示密文样式。明暗线均取 cobalt，完成取 emerald，断开用 ink-muted 2/5 虚线及文字。切换后清旧计时，减动一次显终态。静态说明不接受用户输入，不调用网络或加密逻辑。

### 4.4　#how · 可选三段的一天

07:00 选一件事（Plan one thing），14:00 留一段时间（Protect a gap），21:00 回顾完成项（Keep a useful cue）。点击后示例分别展示任务名称、预留 5m 的空段、可选的下次入口；无工作区写入。桌面每段左边一条 48px 时间戳，右边最多两行解释和一个 44px 入口；移动 x=16px 一条断续色边，正文 x=40。可直接选任一段。可见进度 `p=clamp((0.65vh−rect.top)/max(rect.height,1),0,1)`，高亮 `min(2,floor(3p))`。用户选择后锁住直到离开区块。只改 1px 小标与切片，不能滚动劫持、发声或把这三段变成 Hero 的门槛。

### 4.5　#proof · 可以追溯的四件事

展示 Free core、Local-first、BYOK、Open source。每行绑定当前定价、隐私、服务商说明或实际项目链接；缺来源则不用数字断言。桌面四列无框账页、移动两列，列缝 10，每列 (W−10)/2，360 时 159px，动作至少 44。点击同行的 `Details` 展开 2–4 行证据，一次 140ms。`TESTIMONIALS=[]` 原样保留，不生成用户数、名人引言、星级。历史 829+241 只在附录有据，缺当次版本和可访问报告就不显示成现行测试数。免责声明保留原 MarketingFooter 位置。

### 4.6　#pricing · 先解释免费边界

左侧 `$0` 112/96/80/72px，`Free Forever` 只修饰本地核心，附 `pricing-local-launch`。右侧两行各 ≥104px，`free-premium` 对应 BYOK，说明服务商可能收费，`paid-premium` 使用 pricingData 的云同步可用性与原定价。点击费用说明只展开范围，不更改实际计划。窄屏先看 $0 和按钮，再纵列两条费用。无未核实的月费、倒计时、假折扣或三列套餐卡。

### 4.7　#faq · 窄屏算清每个字

桌面索引 sticky top 为头高+16，右侧 `h3 > button[aria-expanded][aria-controls]`。答案使用对应 id、aria-labelledby，收起后 hidden，焦点留在标题。移动去 sticky。390 内宽 358−24 左右总内边距−24 图标−12 缝=298px 文本，360 为 268。行高 ≥56，正文 16/24，可换行 URL，按钮用 `minmax(0,1fr) 24px`，不靠 overflow-x:hidden 遮错。展开 180ms，关闭 140ms，反向操作从当前高度开始。减动瞬切。首次锚点定位后再测展开高度，避免粘栏遮挡。

### 4.8　FinalCta · 同一条留白折带收尾

`id="launch"` 指向末区，H2 `Put your day in motion.`，其下 16/22 文案 `Start fresh. Keep what works.`，主键高 ≥52，自身只有一个 LaunchCta。`final-cta-canvas` 48/24 条 0.75px 装饰束沿左右折面向本区按钮收拢，中心由本区 ref 测量，禁止误取屏外 welcome-launch。未完成试用也可进入。`MARKETING_FLAGS.waitlist` 默认关闭时不存在表单与邮件 id，禁止空占位。开启仅逐行迁移原 WaitlistForm，保留 useMarketingServices、Turnstile 容器、加载、过期、重试、提交状态、隐私链接与成功文案。输入和提交高 ≥48。表单区预留独立自然高度，禁将挑战层当装饰裁掉。

#### Deck 4–8 共同对位表

区内坐标以内容内边距后为零。H2 统一 48/36px 行盒，标题后 24/16px。普通开合走 `cubic-bezier(.2,0,.15,1)`，反向从当前进度起，单次图形不带环境回环。不同内容语言及 Waitlist 扩展只向下增高，严禁负 margin。

| 区块 | 定位、状态与可执行结果 | 暗 / 亮 |
|---|---|---|
| #how | 令 c 为表中每列宽，时间点 x=i(c+24)+24，y=96，连接用 y=96.5 的 1px 水平线，点半径 4。移动改 x=16.5、y=76+124i。点击任一点对应的 44px 行，120ms 内将前一标退为描边，选中标填实，文字立即可读。 | 选中 cobalt，移动端 3px 短边，正文 ink；无背景弹字。 |
| #proof | 内容行最小 96、标题 y=72、详情按钮 y=116..160；展开证据从 y=168 起，移动 2×2 按同行最高项排版。使用真实 GITHUB_URL、pricing、privacy 和 BYOK 说明链接。无来源显示范围说明，不渲染虚假计数器。 | 暗 gold-text，亮 cobalt，证据底 plate-1。 |
| #pricing | $0 与两行说明顶线一致，左 y=0；右两项 y=0..104、120..224。左侧大字下隔 16 放范围声明，再隔 16 放高 52 的 CTA。移动先左后右，区间 24。点费用说明 160ms 展开实际 PLAN_SUMMARY 字段。 | 暗色 $0 用 gold-text，亮版在 sun 片上用 on-warm 与 ink 轮廓。 |
| #faq | 问题标题文字从局部 x=12 起，图标中心 (W−24,28)，折叠为 16×1 水平和 1×16 竖线，展开仅撤竖线。每行底边 y=h−.5。打开先解除 hidden 再量 scrollHeight，闭合完成后设 hidden。 | 暗 plate-1 / 亮 plate-2，图标 cobalt，答案 ink。内容不被绝对定位。 |
| #launch | 标题 y=24，说明 y=78..100，CTA 中心 x=W/2，y=146，高52，宽 min(288,W)。束的起点左右各半，局部 x=0 或 W，y=(i+.5)×244/(N/2)，i 为该侧从零计的索引。末点在键侧边外 12px，经 (.25W 或 .75W,原 y)、(末点 x,146) 收敛。小屏两侧不足 20px 时改从上方避开标题的两条边沟接近。表单从 y=212 自然排版。 | 两侧用 volt，充满改为 gold，仅画装饰；不覆盖字、输入或挑战。 |

下层沿用相同一像素语言。#proof 移动列距 10px，触发按钮为整行且文本换行。#pricing 的 y=0 指标题后内容基线，移动两项共 224px，不包含展开值。#faq 图标处的 W 取问题按钮可用宽，不能取整个双栏宽。#launch 的下边 64px 全部留给壳渐变，切换 Waitlist 开关或失败状态后先测表单实际下缘再定位此渐变。营销正文中不出现游戏积分可转移、奖励可兑现或“所有数据永不离机”的承诺。

### 4.9　可见词替换

| 位置 | 旧词 | 定稿 |
|---|---|---|
| 标题、旧入口 | SORTIE、HANGAR DECK、VX CORE、CLEAVED、blade | Start、Today、Progress、Done、Section |
| Hero、开场 | Pilot、装甲提示、开发者眉标、heads-up display | Builder、Tap a piece to place it.、删除眉标、personal growth workspace |
| featuresData 36 / 54 / 75 和 76 / 90 | HUD / orbit / missions / flight plan | daily view / at a glance / milestones / daily plan |
| featuresData 106 / 122 / 152 | Focus Chronometer / telemetry / recalibrate | Focus Timer / pace / reset |
| demoData 32 / 39–43 / 64、73、82 / 81–83 | Pilot / xp:25 / Deploy / 写死 +25 | Builder / 种子表 / Apply / 实际 delta |
| demoEngine 与 FocusMode 114 | VANGUARD、SENTINEL、APEX、OVERDRIVE | 12 WAYFINDER、13 PATHMAKER、14 ARCHITECT、15 STEWARD、16 MENTOR，其他 LUMINARY。FOCUS IN PROGRESS / COMPLETE |
| Planner 229、245 与 Habits 153、163 | ORBITAL ASTROLABE / ARMED FOCUS BLOCK / 35-DAY CRYSTAL MATRIX | TODAY'S PLAN / NEXT FOCUS / FIVE WEEKS，图像名 Five-week habit history |
| WelcomeSections 926 | Put your life on the HUD. | Put your day in motion. |

清扫可见文本、aria-label、title 与本页 SEO。共享数据在 #49 用欢迎页只读投影，不原地改其它路由的链接、标题和 JSON-LD。Wave 5 对共享源更新后撤去投影，核对 /features/focus 和导航。冻结内部文件名、TestID 与用户指定的 VFX 档名 Overdrive 保留。档名不充当战斗文案。

### 4.10　共用状态与样例的边界

Deck 0 与 Deck 1 共用草稿、保留案、时钟、证据与结算。Deck 2 的八种功能是随切换可还原的独立样例。Deck 3 纯示意，Deck 4–7 只读或普通选择，Deck 8 离开试用。Deck 2–8 不消费试用 XP，不改变已证实的边。#demo 紧靠首屏时，只在实际使用区表现升级；其它区只更新静态值。

## 5　像素渲染核 | WebGL2、SVG 与实际回退

### 5.1　单上下文，六个可见锚点

- `ogl@1.0.11` 的唯一静态导入位置是 `src/presentation/marketing/welcome/stage/`，仅 Renderer、Geometry、Program、Mesh、RenderTarget、Triangle 六类。无 Camera、场景模型、网格资产和新增包。Renderer 取真实 WebGL2，禁深度、模板和 MSAA，用自算解析边缘。若只有 WebGL1，直接走静态方案。
- `obsidian-prism-backdrop` 是单一视口 GL canvas。六个局部 canvas 是真实可见的 2D 底片与测量源，常规模式画切口、纹样、侧边和完成标，降级时补画带状主体；不再各自索取 WebGL。单色 CSS 背板承载正文。所有可访问文字、计数、勾选、 hit target、清晰圆点、刻线由 HTML 或 SVG 呈现。GL 只负责色带、流场、轨迹和短暂能量。
- `ImpactOverlay.tsx` 作为冲击调度与受限浮字层。GL 冲击指令合入同一个场景 FBO，处在字层下面。z35 只允许已通过禁区检测的浮字，失败写回预留区。页面上另一个上下文的旧实现停用。无透明全屏 DOM 白帧。
- 对每个锚点缓存 `rect + scroll` 文档坐标。滚动只减当前 scroll，ResizeObserver、字体完成、折叠状态、视窗旋转和 visualViewport 变化才刷新尺寸。测量框扩 64 CSS px 作裁剪余量，真实可绘边界向内 24px smoothstep 至零。相邻区域以中缝为界裁切，不能重复叠色。不可见 view 的 draw=0。
- SVG 各自使用按 CSS 尺寸更新的 viewBox。线条 `vector-effect="non-scaling-stroke"`，DPR=1 时水平垂直直线放 `floor(p)+.5`；任意 DPR 对奇数物理像素宽线用 `(floor(p×dpr)+.5)/dpr`。圆、端点、12px 斜口、文本、图标保持等比。复杂路径可以重建控制点，不允许将含点、字或标尺的 SVG 按 x/y 不同比例拉伸。

| StageViewKind / u_view | 锚点 | 本地输入和可见底片 |
|---|---|---|
| heroTrack / 0 | monolith-canvas | 五齿码、来电位置、落点与已证明的边，保留旧 kind 仅为 ABI |
| demoPlanner / 1 | planner-prism-canvas | 原 3 项与 1 个活动新增项目位，未新增时第 4 道空 |
| demoFocus / 2 | focus-chamber-canvas | 本轮进度、读数排除区、两侧外弧 |
| demoHabits / 3 | habits-crystal-canvas | 实际 35 格位置、明度和今天格 |
| modulesField / 4 | modules-optical-canvas | slug 索引与样例变化值 |
| finalCta / 5 | id=final-cta-canvas | 本区按钮中心、48/24 根短束的起点 |

```ts
type StageViewKind = 'heroTrack'|'demoPlanner'|'demoFocus'|'demoHabits'|'modulesField'|'finalCta'
type UV = [number, number]
interface StageImpactEvent { tone?:Tone; srcUv:UV; dstUv:UV; durationMs?:number }
declare function useStageView(kind:StageViewKind, ref:React.RefObject<HTMLCanvasElement|null>):void
declare function emitEnergyConduit(p:{srcUv:UV;dstUv:UV;tone:Tone;durationMs?:number}):void
declare function measureAnchorUv(testId:string):UV|null
declare function registerVerifySeekable(fn:(tMs:number)=>void):()=>void
```

前桥仅暴露轻量注入及 type。各 mode 调 `useStageView(kind,ref)`，不用顶层导入 stage。`measureAnchorUv` 做 SSR 与零尺寸守卫。屏幕 CSS px 到 GL 左下 UV 只翻转一次 `(x/W,1−y/H)`。幕内计算统一用左上 CSS px。`sx=drawingBufferWidth/W, sy=drawingBufferHeight/H`，裁剪 `[floor(l×sx), floor((H−b)×sy), ceil(r×sx)−floor(l×sx), ceil((H−t)×sy)−floor((H−b)×sy)]`，先夹到当前 FBO。传输路径用稳定屏幕终点，换区被裁切时取消跨区弧并在可见端收束。

### 5.2　总量账，含所有同时可见区

| 同帧全局池 | 实例数上限 | 三角形 | draw 归属 |
|---|---:|---:|---|
| 场域，按 view 裁切的大三角 | 6 | 6 | 6 次以内 |
| 回传彗星 4 条 × 8 段 | 32 | 64 | 进对应 view 的实例批 |
| 专注曲丝 | 64 | 128 | 同上，移动减半 |
| 末区短束 | 48 | 96 | 同上，移动减半 |
| 接缝与切口扫色 | 12 | 24 | 同上 |
| 火花与薄片 | 72 | 144 | 共用一次冲击批 |
| 开口波与命中片 | 2 | 4 | 同冲击批 |
| 半分辨率/四分之一分辨率 down/up 共 4，合成 1 | 5 | 5 | 5 次 |

极端合计 `6+64+128+96+24+144+4+5=471` tris，`6+6+1+4+1=18` calls。该池为全屏总额，不能每视图再乘六。每个实例 2 个三角形，一个静态四边形的 EBO，按 view 批量 upload，零帧内 object 分配。先淘汰装饰束再淘汰最旧粒子，不能挤掉当前结算。移动全局限 32 丝、24 尾束、36 粒；低档无 Bloom。静止、隐藏、离屏和最后一个 effect 结束后 dirty=false，后续零绘制，max 且允许呼吸才以 24fps 更新背景。

### 5.3　Uniform 与实例 ABI

每个 shader 仅声明所用子集。标量时间为秒，输入时刻从同一 Clock 换算。下表是全量允许集，扩充时要同步更新 GPU fixture。所有布尔量走 int 0/1，不使用无符号 uniform、位图纹理或依赖上传器猜测类型。

| 标识 | GLSL 类型 | 语义、单位和来源 |
|---|---|---|
| u_resolution / u_css | vec2 / vec2 | 当前 FBO 物理宽高 / 视口 CSS 宽高，均 ≥1 |
| u_viewRect / u_habitsRect | vec4 / vec4 | 左上 xy 与宽高，CSS px，RO 同步 |
| u_view / u_quality | int / int | 0..5 / 0..2 |
| u_time / u_darkMix / u_highContrast | float / float / int | 时钟秒、暗主题 1 亮 0、强对比开关 |
| u_base / u_blue / u_hot / u_sun / u_mint | vec3 各一 | 精确解码的线性 canvas、volt、punch、sun、mint |
| u_heat / u_charge / u_xp / u_focusCoherence | float 各一 | idle/pulse/link/fit 取 0/.25/.60/1；蓄力 0..1；级内比例；有效专注进度 |
| u_phase / u_motion / u_win | float 各一 | 连续流相位、可动开关 0 或 1、首构或升级包络 0..1 |
| u_pointerUv / u_activeNodeUv / u_launchCenter | vec2 各一 | GL UV，悬停点、动作源、当前 CTA，缺失为 (−1,−1) |
| u_habitMask / u_actionMask | ivec2 / int | 35 格拆成 18+17；五齿按低位在左每格 3 bit，共 15 位 |
| u_layout / u_links | vec4 / ivec2 | cut、G、实际激活侧 0/1、排演 elapsed 秒（无排演 −1）。x 为当前可显示边掩码，y 为已经结算的形态掩码 0/3/5/6 |
| u_sweep | vec2 | 已扫过的逻辑齿数 0..5、是否运行渲染 0/1，暂停时固定两者，不读取真实日期 |
| u_burstOrigin / u_impactAge / u_impactOn | vec2 / float / int | GL UV、距落点秒、光敏调度许可 |
| u_contrastCount / u_contrastRects[8] | int / vec4[8] | 0..8，左上 xy 和右下 xy，CSS px，Float32Array(32) |
| tScene / tBloom | sampler2D 各一 | 预乘线性场景与模糊贡献，固定纹理单元 0/1 |
| u_threshold / u_knee / u_bloomStrength | float 各一 | 按格式与主题查 §5.5，禁硬编码旧 0.22 |
| u_visibleRects[6] | vec4[6] | 按 u_view 固定槽的 6 个实际绘制区 CSS xyxy；Float32Array(24)，空区为 0 |
| u_clip / u_feather | vec4 / float | 效果可见外框 xyxy，CSS px，不含首尾桥接；羽化宽 24px |
| u_hdr / u_pass / u_texel | int / int / vec2 | 1=浮点，0=8 位；提取/降/升/最终；源纹素倒数 |

实例属性 `position:vec2` 局部 [−1,1]，`a_p01,a_p23:vec4` 记录屏幕曲线四点，`a_life:vec4` 为 birth、duration、seed、kind，`a_shape:vec4` 为段起止、宽度、alpha，`a_color:vec3` 为线性色，`a_kick:vec4` 为初速、重力与旋转。kind=0 彗星，1 曲丝，2 火花，3 开口波，4 收拢束，5 受限命中片。CPU 取 `s=(0x564F5353 ^ Math.imul(seq+1,0x9E3779B1) ^ (i+1))>>>0`，每次 `s=(Math.imul(1664525,s)+1013904223)>>>0`，`r=s/4294967296`，逐帧不重新抽样。验证 reset 恢复序列起点。

```ts
function pack35(levels:readonly number[]):Int32Array {
  const a = new Int32Array(2)
  for (let i=0;i<35;i++) if (levels[i]>0) a[i<18?0:1] |= 1 << (i%18)
  return a
}
```

必须从格子直接拆分，禁止先把 35 个值压成一个 JS 位整数再拆。全亮应为 [262143,131071]。边界覆盖索引 0、17、18、30、31、32、33、34。OGL 以 `uniform2iv` 传两块。热图高亮只读二值，0..4 的真实层次交给 DOM。HMR 也不能让着色器默默收到旧的 32 位缓存。

### 5.4　GLSL ES 3.00 核心

以下为函数级实现片段。每个程序头为 `#version 300 es`，其后 highp float 与 highp int，按上表声明 uniform。p 表示左上 CSS 像素，q 为当前局部 0..1。场景不含 CSS 背景，透明清零。两个时窗为同一张纸的正反面。先按真实 G 挖去中断，再求 12° 斜折的面，折角与活动边改变几何。每个程序在屏幕像素单位做解析抗锯齿。以下 band/fwidth 只在片元阶段调用；顶点按 CSS 坐标转 clip space，FBO 尺寸只用于 texel 与 scissor。

```glsl
vec3 decodeSRGB(vec3 s) {
  return mix(s/12.92, pow((s+.055)/1.055,vec3(2.4)),
             greaterThan(s,vec3(.04045)));
}
vec3 encodeSRGB(vec3 c) {
  c=clamp(c,0.,1.);
  return mix(12.92*c,1.055*pow(c,vec3(1./2.4))-.055,
             greaterThan(c,vec3(.0031308)));
}
vec2 cssPoint(vec2 uv) { return vec2(uv.x,1.-uv.y)*u_css; }
float habit(int k) {
  int w=k<18?u_habitMask.x:u_habitMask.y;
  return float((w>>(k%18))&1);
}
float openSpace(vec2 p) {
  float m=1.;
  for(int i=0;i<8;i++) {
    if(i>=u_contrastCount) break;
    vec4 r=u_contrastRects[i];
    vec2 d=max(r.xy-p,p-r.zw);
    m=min(m,smoothstep(0.,8.,max(d.x,d.y)));
  }
  return m;
}
float band(float d,float halfWidth) {
  float aa=max(fwidth(d),.65);
  return 1.-smoothstep(halfWidth-aa,halfWidth+aa,abs(d));
}
float sat(float v){return clamp(v,0.,1.);}
vec3 capPeak(vec3 c,float lim) {
  float peak=max(max(c.r,c.g),max(c.b,1.e-6));
  return c*min(1.,lim/peak);
}
int cellAt(int i) {
  return (u_actionMask >> (3*clamp(i,0,4))) & 7;
}
vec4 relay(vec2 p) {
  vec2 xy=p-u_viewRect.xy;
  float W=u_viewRect.z,H=u_viewRect.w;
  float cut=u_layout.x,gap=u_layout.y;
  float pitch=(W-gap)/5.;
  float seam=cut*pitch;
  float side=step(seam+.5*gap,xy.x);
  float flat=xy.x-side*gap;
  float j=clamp(flat/pitch,0.,4.99999);
  int i=int(floor(j)),k=cellAt(i);
  float s=side<.5 ? j/cut : (j-cut)/(5.-cut);
  s=sat(s);
  float signY=mix(1.,-1.,side);
  float breathe=.018*sin(6.2831853*u_time/5.6)*u_motion;
  float crest=sin(3.14159265*s);
  float tip=(s-.5)*2.;
  float bend=u_links.y==3 ? .105 : (u_links.y==6 ? -.075 :
             (u_links.y==5 ? .088 : .048));
  float small=1.-step(768.,u_css.x);
  float baseline=mix(.565,.643,small);
  float amp=mix(1.,.36,small);
  float center=H*(baseline+amp*(signY*(.055-bend*crest)
                 -.078*tip+breathe*crest));
  float faceH=H*(.176+.062*crest+.035*u_charge)*mix(1.,.78,small);
  float dy=xy.y-center;
  float edgeX=abs(xy.x-seam-.5*gap)-.5*gap;
  float bevel=edgeX-.21255656*dy*signY;
  float wing=smoothstep(0.,1.25,edgeX)*smoothstep(0.,1.25,bevel);
  float active=1.-step(.5,abs(side-u_layout.z));
  float body=band(dy,faceH);
  float under=band(dy-signY*faceH*.79,.46*faceH);
  float hinge=band(dy+.61*faceH,.65);
  float hand=exp(-20.*abs(j-u_sweep.x))*u_sweep.y;
  float z=fract(1.75*j-u_phase);
  float glint=smoothstep(.65,.91,z)*(1.-smoothstep(.91,1.,z));
  float confirmed=step(.5,float(u_links.y));
  vec3 pigment=u_blue;
  if(k==3) pigment=mix(pigment,u_hot,.20+.52*confirmed);
  if(k==4) pigment=mix(pigment,u_mint,.62);
  if(k==1) pigment=mix(pigment,u_sun,.18+.16*confirmed);
  float emptyCell=1.-step(.5,float(k));
  float booked=step(.5,float(u_actionMask));
  float hole=emptyCell*booked*smoothstep(.08,.14,fract(j))*
             (1.-smoothstep(.86,.92,fract(j)))*band(dy,.55*faceH);
  float stripe=.62+.30*body+.06*active+.02*glint*u_heat;
  vec3 hue=mix(pigment*stripe,vec3(.72),.46*hinge);
  hue=mix(hue,u_sun,sat(.48*hand+.52*u_win*emptyCell));
  float a=wing*max(body,.84*under)*(1.-hole);
  return vec4(capPeak(hue,mix(.85,.70,u_darkMix))*a,a);
}
```

**无意图冷屏与第一笔输入。** 初始 SSR 用左右两枚无字内嵌 SVG 实心路径，或大档单一 AVIF 填充；只有两段面允许在预定容器内按排版尺寸改变轮廓。含精确线条、节点与字样的部分一律在十足 CSS 像素空间独立作图。小档和中档静态面按各自基准 h 的空盘公式、64 段采样离线压成路径，若形状字节超分配，改用同一解析轮廓的 8 段三次近似，任何基准尺寸轮廓误差 ≤1px。刻痕与几何字形保持等比。静态路径预算含在 B1 的 2208 B 中，不能另算“免费 SVG”。开场不导入求解器。

首个可绘制布局提交后，薄接线向真实 `monolith-canvas` 画五个固定刻痕，每齿中心 2×6px。SSR 下的语义标签、可见底面与 HTML 静态刻痕保留到第一张可用墨层提交。D 接手后直接读 project 的五个码，按 §5.4 切开空位、画预览边。S 就绪时只接管面与动效，刻痕仍归局部 2D。每次接管都先绘，再同步隐藏旧同层。禁把薄接线、新版 2D 和 GL 叠成三道边，禁画空透明 canvas 通过合同。静态预设中没有 F 时仍应能在 idle 截图辨出五个齿距。

**同源几何。** W、H 只取中层画布自身的 W、h，不含上下两行。上面的 s、center、faceH 各用相同解析公式镜像到矢量与 2D。先算 5 个整数码，空 0、Plan 1、Focus 2、Recall 3、Rest 4。每窗按片序展开，Focus 写两格，尾部填零。上传 `Σ(code[i] << (3*i))`；例如 PF / C 的码为 [1,2,2,3,0]，整数 1681。空盘在全幅实蓝面上印五个刻痕，有片后空位镂空。底色、斜口和手绘轮廓永远不放文字。不要把着色器当作业务求解器。u_links.x 由题解与播放到达时间共同选择，用于实例分派与端点开关；y 仅在该运行结果通过时非零，失败或重编即归 0。编译器优化掉的 uniform 不向空 location 上传。

**切面校准。** 坐标向下为正。左外沿、前窗末、后窗初、右外沿在大档空盘依次为 .698H、.542H、.588H、.432H。H 取 §3.2 的局部 h。两次上挑，缝处回落 .046H。移动以布局视口 <768 判定，CSS/GL 使用同一视口，不能用设备像素或场内宽判断。360 端 h=144，中心四点 y=99.49、91.40、93.78、85.70。颜色可延至标签面背后，文字仍有不透明 guard。

**像素层。** 设 `U=(W−G)/5`，`x(i,t)=(i+t)U+(i≥cut?G:0)`。每个窗体沿 s 均匀采 64 段，正反面交界沿屏幕 y 方向偏 −.61×faceH，SVG 只补一条 1px 硬边，不再画第二个填充面。每齿从 x(i,.08) 到 x(i,.92) 的上缘刻 2×6px 齿，中心 1px 缝，F 内缝只留 4px。所有实线水平/垂直段按 §5.1 对齐。空位上下各一段 12×3px 反折边，尖端 x 偏移 `height×tan(12°)`。中心落点在空格局部横坐标 .5 和 center，圆点半径 3，外露制动刻长 9。没有空位时不绘落印。移动相邻文字区域最紧时将路径下放在字层背后，命中盒和字不可动。

| 组件 | 精确构图与进度 | 诊断 |
|---|---|---|
| 片与时窗 | P 为左切口，F 为 2 齿通槽，C 为折返箭头，R 为相隔 4px 的 2×10 双短边。计划编辑时 120ms 用 (0.2,0,0.15,1) 变更遮罩，Swap 180ms，不旋转文字 | 360 端 x 从 16 开始，第一对齿落点间距 60。中缝 28px 内除听筒、1px 接力线和合法跨窗传导外均透明 |
| 桌面边 | 端点取源末齿和目标首齿中心，x 按物理先后排序。从 (x0,y0) 到 (x1,y1) 的控制点在 x 差的 .30 和 .70 处，y 各加 d。Prime 的 d=−min(32,.18H)，Retrieve 取 +min(40,.20H)，Pace 取 −min(18,.12H)。同窗短折用 1.5px，跨窗 2px。预览 4/4 虚线，扫过后实线 | 在禁区前 8px 截断，在后 8px 续接。只对实际边使用带头彗星。一笔最多两条关联弧与一条 XP 回传 |
| Echo | 回到空位的末段向上回折 −18px，再向后退 9px。刻印为两片同向箭羽，每片局部点 (−10,−5)、(−2,0)、(−10,5)，第二片平移 8px | 只在 bit 1+2 时出现 |
| Rhythm | 沿 F 与 R 接线的真实先后错开 72ms，两条各 2×14px，中心 x 偏 ±4px。第二条不得另触发冲击。短折在首还是尾由真实次序决定 | RF 与 FR 排列必须在静态图也能区分 |
| Return | 过缝时在缝左 6px 下穿，缝右 6px 上翻，交点切掉下层中心 6px。签名是 M−9,0 H7 V−7 M7,0 L1,6，描边 2px | 来电前移后签名跟到左窗，不能硬编码第五齿 |
| 时间 | q=clamp(elapsedMs/3000,0,1)。第 i 齿进度 `pᵢ=sat((3000q−240−480i−240·[i≥cut])/480)`，u_sweep.x=Σpᵢ，y 在排演时间轴可见时为 1。u_win 在真实 T3 的 250–370ms 由 0 到 1，370–850 归零 | 暂停固定 elapsed 与所有相位；无排演或到期后关闭 sweep。空格不加入已做事项 |
| 速度与色温 | `phase=∫0.12×speed×motion dt`，秒为单位。idle/pulse/link/fit 的 speed=1/1.12/1.60/2.35，排演单独用 1+.6q，峰后 240ms 线性回落。只在当前收据包络内允许提升。浅色不加暗角或噪点 | 对 stepTo 逐段积分，避免变速乘绝对时间造成跳相。u_heat 回零后滑动高光贡献为零 |

**移动分轨覆盖。** 窗内关系取 y=72，跨窗取 h−40。x 取与桌面相同的齿中心，前后按时间排序。在 x₀、x₁ 各画 r=3 的端点，路径 `M x₀ y C x₀+.3Δx y±3, x₀+.7Δx y±3, x₁ y`，上轨取负、下轨取正。候选线 dash 4/4，成形后实线，线芯取 ink，外缘加 1px canvas 隔离，描边按同一条 SVG path 画两遍。两端形状与键刻痕一致。两边同用 F 时各自只占一轨，无线在断口相交。仅有一边也不改 y。签名中心夹在局部 y=84..h−48，最高 14px；Echo 回折高 8px、退 5px，Return 只在空位内部画折返记号。移动头部单次脉冲半宽 ≤2px。场内区域不叠 Bloom，粒子与额外 XP 弧若无净空就以实边及数字结束。

**实例函数。** 顶点写屏幕 CSS 坐标，片元做解析边距，分别独立编译。

```glsl
vec2 bez(vec2 a,vec2 b,vec2 c,vec2 d,float t) {
  float v=1.-t;
  return v*v*v*a+3.*v*v*t*b+3.*v*t*t*c+t*t*t*d;
}
vec2 trailVertex(vec2 local,vec4 p01,vec4 p23,vec4 span,float age) {
  float tip=pow(clamp(age,0.,1.),.62);
  float t=clamp(tip-.26+mix(span.x,span.y,local.x*.5+.5)*.26,0.,1.);
  vec2 a=p01.xy,b=p01.zw,c=p23.xy,d=p23.zw;
  vec2 u=bez(a,b,c,d,t);
  vec2 v=3.*mix(mix(b-a,c-b,t),mix(c-b,d-c,t),t);
  vec2 n=vec2(-v.y,v.x)/max(.001,length(v));
  return u+n*span.z*local.y;
}
vec2 shardCenter(vec2 start,vec4 kick,float sec) {
  return start+kick.xy*(1.-exp(-5.*sec))/5.+vec2(0.,.5*kick.z*sec*sec);
}
vec4 wave(vec2 p,vec2 o,float t,vec3 rgb) {
  vec2 v=p-o;
  float radius=mix(12.,min(220.,.39*min(u_css.x,u_css.y)),1.-pow(1.-t,3.));
  float gate=smoothstep(-.35,.35,dot(v/max(length(v),.001),vec2(.8,-.6)));
  float a=.72*band(length(v)-radius,1.2)*gate*(1.-t);
  return vec4(rgb*a,a);
}
vec4 premul(vec3 c,float a) { return vec4(c*a,a); }
```

- `age=clamp((u_time−birth)/duration,0,1)`，生命外实例不提交，投影为 `vec4(2*x/W−1,1−2*y/H,0,1)`。彗星 8 段共享切线，头半宽 3.5px，尾 0.45px，尾 alpha 按段进度平方。亮面外加 1.5px cobalt 实色边，同一片元求距离，不额外 draw。
- 专注每根为一个包围带实例，片元以局部 x 求 `yᵢ(x)=y₀+A·sin(πx+φᵢ)` 的法向距离，不拿一个四边形假装弯曲网格。将 64 根分到上下各 32 条，分组间距受窗口约束。半宽 `mix(10.,2.5,coherence)`，中心 alpha `mix(.06,.14,coherence)`。CPU 以最密截面估最大重叠 k，把每根 alpha 限在 `min(a,1−pow(.28,1/max(1,k)))`。k=6 且 a=.14 合成约 .595，极限 .72。中心窗完全切出，亮面不漂白。
- 粒子方向取朝向 XP 的切线 ±34°，初速 260–820px/s，g 240–560px/s²，长 3–12px，宽 1–2.5px，寿命 180–540ms，尾部 `(1−age)²`。相机只动纸带表层。`gl.blendEquation(gl.FUNC_ADD)`、`blendFuncSeparate(ONE,ONE_MINUS_SRC_ALPHA,ONE,ONE_MINUS_SRC_ALPHA)`，shader 输出一次预乘，合成前不在 sRGB 中叠加。双面 ribbon 禁深度写入。
- ImpactOverlay 的 UV 距离 `length((uv−u_burstOrigin)*vec2(sqrt(W/H),inversesqrt(W/H)))`。距离 >.211 或 age 不在 [0,.016) 时丢弃命中片，面积 `π×.211²≈.13987`，1440×900 半径约 240.21px、390×844 约 121.06px。用 `min(1,.08/max(ΔY,.0001))` 限制亮度正增量，验证在最终线性合成中对启用和禁用冲击的同帧做差。光敏许可取自源头。删除旧 `now<lastImpact` 绕过；倒退只允许 verify reset 重新构造时间线。

**切换。** D 在编辑时负责 M2 的小型 path 和静态变化，不可 import stage。首片只请求 D。Run、Practice、持续按住启动等明确图形意图后才能请求 S。场内移动双轨由 SVG 负责，GL 不重复画连接及其 Bloom。两种后端均只读同一投影。

**六视图分支。** GLSL 中 `u_viewRect=vec4(left,top,width,height)`，因此 .w 是高度。`gl_FragCoord.xy/u_resolution` 进入 cssPoint，不能重复翻 y。每个 stage 只画自己的分支，不把首屏纸带画到每一页。DOM 按钮与精确 1px 标尺是硬边，shader 负责下层色片与回传。

| view | 场域与实例执行 |
|---|---|
| 0 | 调 relay。将指针偏移按最大 ±3px 送到最近切口的装饰层，不改实际按钮。脊线只在有位移的输入后发射。 |
| 1 | Planner 4 路由 §4.1 控制点生成，选中的行只占一条 8 段曲线，未激活行由锚点底片静态绘制。 |
| 2 | 两侧曲丝按上下等分，中心读数窗与 8px 扩张区 alpha=0。以 q 为实际进度，偏移 A=12(1−.65q)，静止时相位冻结。每组 yᵢ 在上方 [12,centerY−窗高/2−10] 或下方对称范围内等距，φᵢ=2πi/组数。 |
| 3 | 先用 u_habitsRect.xy 与 zw 还原单元边长 s=(width−24)/7。格心 (col,row) 与 §4.1 一致，间隙、越界、非激活位返回 0。高亮仅沿真实格内边 2px，禁止点亮空隙。 |
| 4 | 图形主体由 §4.2 绘制，GL 只给用户刚更改的样例数值带一条 120ms 追尾，breathing 与静态状态不画尾。 |
| 5 | 以末区 ref 推出的 u_launchCenter 和 §4.8 束线控制点为终点，charge=q 时从自身弧长比例 0..(.25+.75q) 采样，持续按住只改变长度，不重复发射。 |

```glsl
float habitEdge(vec2 p) {
  vec2 a=p-u_habitsRect.xy;
  float s=(u_habitsRect.z-24.)/7.;
  if(s<=0.||any(lessThan(a,vec2(0.)))||
     any(greaterThanEqual(a,u_habitsRect.zw))) return 0.;
  ivec2 c=ivec2(floor(a/(s+4.)));
  if(c.x>6||c.y>4) return 0.;
  vec2 b=a-vec2(c)*(s+4.);
  if(any(greaterThanEqual(b,vec2(s)))) return 0.;
  float d=min(min(b.x,b.y),min(s-b.x,s-b.y));
  return habit(7*c.y+c.x)*(1.-smoothstep(1.,2.,d));
}
float gateAt(vec2 p) {
  vec2 g=min(p-u_clip.xy,u_clip.zw-p);
  return smoothstep(0.,max(u_feather,.001),min(g.x,g.y));
}
vec3 extractLight(vec3 c) {
  float v=max(c.r,max(c.g,c.b));
  float k=max(u_knee,1.e-5);
  float s=clamp(v-u_threshold+k,0.,2.*k);
  return c*(max(v-u_threshold,s*s/(4.*k))/max(v,1.e-5));
}
vec3 impactLimited(vec2 uv,vec3 pre,float allow) {
  if(u_impactOn==0||u_impactAge<0.||u_impactAge>=.016) return pre;
  float a=u_css.x/u_css.y;
  float d=length((uv-u_burstOrigin)*vec2(sqrt(a),inversesqrt(a)));
  if(d>=.211) return pre;
  float pulse=(1.-smoothstep(.012,.211,d))*allow;
  vec3 add=min(vec3(1.)-pre,vec3(.105,.08,.042)*pulse);
  float dy=dot(add,vec3(.2126,.7152,.0722));
  return pre+add*min(1.,.08/max(dy,1.e-6));
}
```

`impactLimited` 在 Bloom 后、编码前调用一次，位置与亮度都受门控。它复用最终 pass；原 kind=5 只保留池上限，不绘第二张白片。每个实例提交 `a_shape.xy=(i/8,(i+1)/8)` 时 i=0..7；下一段首端与上一段末端必须相等。彗星头部纹素在预乘后满足 §5.5 的亮峰，尾部用 `pow((i+1)/8,2)` 权重。短弧入槽位置是 progressbar 前沿，飞行的实体不穿越按钮文字。种子取样次序为方向、速度、重力、长度、宽度、寿命，全部按 §5.4 的上下界线性插值。

### 5.5　FBO、亮度与无缝合成

1. 逐级尝试 `RGBA16F / HALF_FLOAT` → `RGBA32F / FLOAT + OES_texture_float_linear` → `RGBA8 / UNSIGNED_BYTE`。浮点需 EXT_color_buffer_float，32f 混合另验 EXT_float_blend，全部 CLAMP_TO_EDGE，无 mip，检查实际过滤与写回。每种配置在创建与 resize 时绑定实际 scene 和所有缩小目标，逐个 `checkFramebufferStatus(...)===FRAMEBUFFER_COMPLETE`，试绘一小块并查错。任何失败先释放整组并还原绑定，再试下一级。32f 超内存预算则直接跳到 8 位。最后失败保留 2D/AVIF。
2. Bloom 仅提取动作发光体。使用同一场景的受限亮峰，静态纸带及底片在场景提取前的 maxRGB 必须在阈值减 knee 以下。将纯装饰层的峰值统一限定在暗 .70、亮 .85；精确实色边、主 CTA、背景由 SVG/DOM 或最终合成提供。LDR 量化后仍低于 .74/.88。禁把乳白 canvas 当作待提取场景。阈值和强度随模式一起切，清空旧缓冲。
3. `b=max(r,g,b)`，`s=clamp(b−T+K,0,2K)`，`e=max(b−T,s*s/(4K))`，`bright=c×e/max(b,1e−5)`。用半分辨率与四分之一分辨率双 Kawase，降采中心权重 4、四角各 1、除 8；上采四轴各 1、四对角各 2、除 12。最终以 `brightBlur×u_bloomStrength` 一次回加。删 streak、色差和重复 FXAA。

| 格式 | T / K | 头部输入 | 提取 e | 标定强度 | 未模糊参考输出 |
|---|---|---:|---:|---:|---:|
| HDR 暗 | .92 / .08 | 2.20 | 1.28 | .09140625 | .1170 |
| LDR 暗 | .82 / .08 | 1.00 | .18 | .65 | .1170 |
| HDR 亮 | 1.12 / .08 | 2.00 | .88 | .10795455 | .0950 |
| LDR 亮 | .90 / .02 | 1.00 | .10 | .95 | .0950 |

参考值指预乘后满覆盖彗星头的线性分量，单点样本不是整屏亮度。旧 HDR .16/.12 会得到 .2048/.1056，不能宣称等强。实际屏幕用同轨同相位比较，背景四模式 Bloom 为 0，等尺寸高光积分偏差 ≤10%，超限先查预乘覆盖与过滤。亮版禁止 vignette、grain、色差。移动裁掉 Bloom 时用有色硬边保留轨迹。

```glsl
vec3 shoulder(vec3 v) {
  vec3 x=max(v-vec3(.92),vec3(0.));
  return min(v,vec3(.92))+.08*tanh(x/.08);
}
vec4 composite(vec2 uv,float feather) {
  vec4 s=texture(tScene,uv);
  float m=openSpace(cssPoint(uv))*feather;
  if(m<=0.) return vec4(0.);
  vec3 glow=texture(tBloom,uv).rgb*u_bloomStrength;
  vec4 box=u_visibleRects[0]; // 槽 0 始终属于 heroTrack
  vec2 pp=cssPoint(uv);
  if(u_css.x<768. && all(greaterThanEqual(pp,box.xy)) &&
     all(lessThan(pp,box.zw))) glow=vec3(0.);
  vec3 straight=s.rgb/max(s.a,1.e-5);
  vec3 fx=shoulder(straight)*s.a;
  vec3 scene=u_base*(1.-s.a)+fx;
  vec3 lit=mix(u_base,clamp(scene+glow,0.,1.),m);
  lit=impactLimited(uv,lit,m);
  return vec4(encodeSRGB(lit),1.);
}
```

合成组织。`tScene` 清为透明，场域/实例在各自物理 scissor 内积累。每个场域写入时用 `gateAt(p)` 乘预乘 RGB 和 alpha 一起衰减，保留 64px 扩张的空边；遮挡矩形在合成时再次生效。全屏最终仅一个三角形，feather 参数来自统一场域遮罩。遮罩可由下面的一组固定区域 uniform 在最终 pass 求并集，不能只绑定最后一个 view 的矩形。

```glsl
uniform vec4 u_visibleRects[6]; // CSS xyxy，不可见为 xy=zw
float screenMask(vec2 p) {
  float m=0.;
  for(int i=0;i<6;i++) {
    vec4 a=u_visibleRects[i];
    vec2 b=min(p-a.xy,a.zw-p);
    m=max(m,smoothstep(0.,24.,min(b.x,b.y)));
  }
  return m;
}
// final fragment: fragColor=composite(uv,screenMask(cssPoint(uv)));
```

- 缝边 `feather=0`，透明返回，显示真实 CSS 底色。内侧无特效像素用 `encodeSRGB(decodeSRGB(cssByte/255))`。C1 肩部只处理效果层，不能把亮版 R=255 送入肩部。默认 framebuffer 透出 CSS，context 要求 alpha:true、premultipliedAlpha:true，最终 pass 关闭固定功能混合并整屏覆写，输出 sRGB 编码一次，关闭 DITHER，禁止额外 CSS opacity、blend 或色域转换。用透明场景与最终实底屏幕分离，根底只取 canvas；其它色面由上层 DOM 自绘。六个可绘锚点统一使用 canvas 底色。plate 与按钮在其上独立承载文字，不能在同一全屏最终 pass 用一个 u_base 冒充六种不同底。
- 仅在平底场域四边各取连续 8px 无纹理样本，页头与页脚按 §1.3.1 另测，剔除被 SVG 覆盖点，暗应为 [7,10,33]，亮 [255,250,232]，在同一个 sRGB 软件栈要求 Δbyte=0。误差来自中间 8 位量化时，把底色挪回最终 uniform，不以加噪遮缝。色彩切换同时换 CSS、海报和 uniforms，下一次有效绘制再显 GL。
- 位于动态层内的文字采用 `data-wx-contrast="true"` 且必须是不透明同级子容器。只注册 Hero 的级别、XP、窗头文字、齿位字样和状态短文，Demo 的状态、XP 数字、demo-focus-readout，Modules 的活动标题和描述，Privacy 的模式状态，How 的活动文字，Proof 的数字解释，Pricing 的 $0 注释，FAQ 的活动答案，末区的 H2。Hero 顶部 H1 和副句由实底或 §1.3.1 渐变保护，CTA 本身由暖色或 ignite 实底与专用字色保护。它们参与几何避让，不套白色 guard。绝不挂整 section、grid、canvas、演示根或整张表单。
- `collectContrastElementsFromRoot` 将 section 只作搜索范围，不再直接进保护矩形。收集可见文字并膨胀 6px，优先级为焦点/读数、操作标识、标题、说明，同级按可见面积。第九个矩形出现时先钉住极小 Focus 读数，再合并同一文字行的邻框，不能跨画布做大包围。超额用本地实底保护并停对应跨越，CPU 禁区仍保留全部。固定 8 槽 uniform 不丢关键字。高对比下停 Bloom。
- 内存按 `Σ(width×height×bytesPerPixel)` 计，含 scene、两级 ping-pong 和屏幕缓冲，额外算 2D backing。桌面目标 ≤64MiB，移动 ≤32MiB。优先减 scale，再关 Bloom，再换 LDR；只给可见锚点分配全尺寸，隐去释放。连续 2s 平均 <50fps 退档，5s 稳定后只在空闲尝试恢复一次。contextlost preventDefault、停帧、回退；恢复只重建一次，失败保留静态至路由退出。

### 5.6　静帧与交付资产

t0p 无 GL 或省流量用 AVIF 和等比矢量，t0s 减动用冻结折带和即时输入，t1 低配 GL scale .5 无 Bloom，t2 常规，t3 完整。任何图形故障都不能阻断排演、取消、编辑、Reset 或启动。AVIF 由同 shader、固定种子、无字、空盘 3/2、无指针、静止相位导出。1440×900 页面中按 §3.2 取真实画布矩形，在 `stepTo(1.2)` 冻结后只导出该矩形的背景图层，资产为 1344×184，sRGB 8bit。无文字、按钮或刻度。只在精确 1344×184 的等比大档与对应主题使用同一张，左右 24px 渐隐。其余宽度由原生 SVG 按实宽重建底面，禁止切去一窗。挂载 GL 后同一次提交移去静态填充，保留 monolith-canvas 实际刻痕；回退先接上可见 2D 再隐藏 GL。两主题每张 ≤60KB，质量 52 降至 44，再按比例降至 1008×138，超限阻断。资产留在可打包路由目录，保留 AVIF MIME、非预缓存策略和字体条件预载。Saira Condensed 现有 17,808B，禁新字库与双图预载。

## 6　PR #49 的文件、选择器与依赖

### 6.1　边界与施工文件树

本轮只有两份 docs/design/welcome-v5-plan/ 蓝图文档。以下均为**未来**变更白名单。前缀 `P=src/presentation/pages/`，`M=src/presentation/marketing/`，`W=M/welcome/`，`S=W/stage/`，`D=W/demo/`，`F=W/fx/`，`B=W/blueprints/`，`Q=W/sections/`，`C=W/contracts/`。路径按旧稿模块归属，旧稿未唯一定位的既有文件以符号和原 import 所指单例为准，不得在推测目录建同名副本。括号数字是新增文件总行或旧文件净增行上限，每个花括号成员独立计。移植不借机格式化冻结区域。

**封存并集**　complianceReleaseGate.test.ts、accessibilityContrast.test.ts、legalPolicyAccess.test.ts、public/_headers、securityHeaders.ts、src/index.css、src/obsidian-mecha.css、src/main.tsx、src/App.tsx、WelcomeConsentDialog.tsx、LegalFooter.tsx、wrangler*.jsonc、MechaVfxLayer.tsx、graphify-out/*、docs/ARCHITECTURE_GRAPH.md、docs/screenshots/*、全部工作台业务页。按路径并集核验，不因“15 项”名义计数漏掉 glob。另保留 AppWelcomeLaunchFlow.tsx、MarketingChrome.tsx、index.html、src/aaa-mecha-redesign.css、ParticleBurst.ts、Sheet.tsx、featureIcons.ts、原设计系统、package.json、锁文件、所有 scripts 和 public。保护 focus-timer-dial、.obs-vfx-badge、data-vfx-xp-target="true"、FEATURE_ICONS 和含 Turnstile 的 WaitlistForm。仅允许 P8 等价移植表单。

| 关口 | 动作与文件 | 行上限与所有者 |
|---|---|---|
| W2-A | + W/clock.ts、W/juiceTypes.ts；~ W/stageBridge.ts | 96、108、90，Helium。M/CommandCore:6–12 已从根桥导入；该桥仅允许类型、轻量发布与 ref 注册 |
| W2-A | ~ P/WelcomePage.tsx、M/WelcomeSections.tsx、Q/HeroHangar.tsx；+ B/welcome-blueprints.tsx、Q/PreviewBoundary.tsx、e2e/welcome-v5-budget.mjs | 48/0/24、68/64/140；先移出下层重交互并按实际闭包压到 §6.3，不能等 W3 再腾首屏 |
| W2-A | ~ Q/OpeningSequence.tsx、S/welcome-stage.tsx、W/welcome.css、F/welcome-fx.ts；+ F/scrollProgress.ts | 36/64/0/24、56。先保留可用 SSR 与原键盘，延后非必要后端。 |
| W2-A | + S/{deterministicRng,impactTiming}.ts、S/shaders/{relayField,energyFlow}.glsl.ts、S/scenes/{relayField,energyFlow}.ts | 48/76、180/220、140/196 |
| W2-A | ~ S/gl/{hdrCaps,postChain}.ts、S/{scheduler,qualityGovernor,viewRegistry,verifyDriver}.ts | 96/170、160/64/136/140 |
| W2-A | ~ S/ImpactOverlay.tsx、S/StageCanvas.tsx、W/fallback/posterFrames.ts | 100/64/86，S/welcome-stage.tsx:35–40 旧第二张画布随合并一起撤，保留原公开入口，不在 S 下新建 stageBridge |
| W2-A | + W/fallback/hero-poster-{dark,light}.avif 或复用同目录既有资产 | 各 ≤60KB，现有 public 旧资源只停止引用，不编辑 |
| W2-A | − S/geometry/primitives.ts、对应 geometry.test.ts、S/scenes/{vxCore,shaftBackdrop}.ts、S/shaders/hardSurface.glsl.ts | 新场景、替代覆盖与旧入口适配同时切，不留无引用产物 |
| W2-A | +或~ S/{deterministicRng,impactTiming,verifyDriver,qualityGovernor,viewRegistry}.test.ts、S/gl/hdrCaps.test.ts、C/welcomeContracts.test.ts | 每个 ≤150，原断言等效保留 |
| W2-B1 | + W/heroTrackData.ts、W/heroSessionState.ts；~ Q/{HeroHangar,OpeningSequence}.tsx、M/CommandCore.tsx | 54/72，150/48/140，Neon；数据仅短元组，状态仅惰性句柄 |
| W2-B1 | ~ P/WelcomePage.tsx、M/WelcomeHeroParts.tsx、W/welcome.css、C/welcomeTestIds.ts、C/welcomeContrast.test.ts | 85/0/380/12/160，删 BootTerminal L69 起与废 endfield 分支，增量标识入合同 |
| W2-B1 | + W/demoSeed.ts、D/engine/demoSession.ts；~ D/engine/demoEngine.ts、D/DemoConsole.tsx、D/useFocusClock.ts、D/XpConduit.tsx | 68/164、190/120/56/42；在新盘面可点击的同一提交完成共用计分、原三模式及保留栏适配 |
| W2-B1 | + D/engine/{board,ledger,hints}.ts、D/KeptPlan.tsx、D/engine/{board,ledger,hints}.test.ts | 168/104/102、132、每测 ≤186。project、place、swap、收据、纠错、保留栏全在 D。S 接上层发来的纯数字，不 import 这些实现 |
| W2-B1 | + D/welcome-demo.tsx；~ M/WelcomeLiveDemo.tsx、D/modes/FocusMode.tsx、D/engine/demoEngine.test.ts | 52/18/64/220，原壳临时转委托，不能上线第二个 reducer |
| W2-B2 | + F/{comboEngine,microChoreography,audioLadder,feedbackLayout}.ts、W/audioPort.ts | 128/144/126/104、48 |
| W2-B2 | ~ F/{welcome-fx,opening,holdCharge}.ts；+ F/{comboEngine,microChoreography,audioLadder,feedbackLayout}.test.ts | 72/56/84，每测 ≤138 |
| W2-B2 | + e2e/welcome-v5-verify.mjs；~ e2e/welcome-v5-budget.mjs | 380/40，保留原场景与预算脚本，独立补充验收 |
| W3-P6 | + Q/DemoSection.tsx；~ D/{welcome-demo,DemoConsole,XpConduit}.tsx、D/useFocusClock.ts、D/modes/{Planner,Focus,Habits}Mode.tsx、W/welcome.css | 90、32/104/64/32、100/110/100、168 |
| W3-P6 | − D/legacyCanvasMath.ts、D/modes/*LegacyCanvas.ts、M/WelcomeLiveDemo.tsx | 切断所有 import 后同关口删除 |
| W3-P7 | ~ B/welcome-blueprints.tsx；+ B/plotPrimitives.ts、B/{Coach,Habits,Goals,Planner,Focus,Workouts,Nutrition,Breathing}Preview.tsx | 124、112，每种 ≤86 |
| W3-P7 | + Q/{Modules,Privacy}Section.tsx 及同名 .test.tsx、W/featureCopy.ts；~ W/welcome.css、Q/PreviewBoundary.tsx；− M/WelcomeMechaVisuals.tsx | 164/138、测试各 110、42、156/20 |
| W3-P8 | + Q/{How,Proof,PricingTeaser,Faq,FinalCta}Section.tsx、W/welcomeCopy.ts；~ F/scrollProgress.ts，+ 同名 .test.ts | 各 106、86、56/78 |
| W3-P8 | + Q/WaitlistForm.tsx 与 .test.tsx；~ P/WelcomePage.tsx、C/welcomeContracts.test.ts、W/welcome.css；− M/WelcomeSections.tsx | 原表单体逐行搬运+至多 12 行 import/export，测试 140，48/64/156 |
| W3-P9 | ~ W/welcome.css、e2e/welcome-v5-{verify,budget}.mjs | 净增 0/72/32，清孤儿选择器，禁止改 scripts 或放宽测试 |

每个新 section 在对应关口替换 M/WelcomeSections.tsx 的旧出口。Modules 与 Privacy 的互动主体只由 B/welcome-blueprints 导入，P/WelcomePage 静态放入 Q/PreviewBoundary 与语义摘要，每次只允许 ≤24 行接线，P8 确认所有引用归零后删旧文件。原 WelcomePage 在未单列变更额度的关口只允许增加 ≤12 行接线。保留文件长度上限外还要逐包守字节。除白名单外的跨路由、测试弱化、全局 Tailwind 类增长都阻断合入。

### 6.2　Legacy 对位表

真实合同数组计数为 5+9+20+9+6 = 49 个 baseline，Phase 2 另 3。补齐原已使用的 pricing-local-launch 与新增 hero-sound-cue 后 54 个固定 ID。另有 10 个动态前缀和 9 个 anchor。下表 73 行各有独立语义职责。id 为普通 HTML id，其它为 data-testid 或其前缀。共享受保护项按原挂载生命周期验收，不能要求所有 ID 同时出现在首屏。

| 分类 | 键 | 唯一真实 DOM 或组件 | 行为与出现条件 | 可观察验收 |
|---|---|---|---|---|
|基线|`marketing-header-launch`|MarketingHeader · 原 LaunchCta|进入既有同意流程|鼠标、Enter 各一次都只产生一次 vossan:launch|
|基线|`marketing-theme-toggle`|MarketingHeader · 主题按钮|原主题开关与可读状态|切换后实际根主题改变，按钮可访问名翻转|
|基线|`marketing-sound-toggle`|MarketingHeader · 桌面声音按钮|原声音偏好|验证 ≥640px 的 aria-pressed 与原偏好同步|
|基线|`hero-focal-beam`|LaunchCta · 主操作内实际显示的光带|按压时推进的装饰条，不接管 click|只允许 Hero 的 focalSweep 创建 1 条，按压时实际有像素变化|
|基线|`marketing-disclaimer-footnote`|MarketingFooter · 免责声明段|原页脚位置与链接|原页脚正文与链接可读，不能删成空段|
|Phase 2|`marketing-vfx-toggle`|MarketingHeader · 桌面 VFX 菜单按钮|选择实际三档|打开 wx-vfx-menu 可选择且恢复生效档|
|Phase 2|`marketing-sound-toggle-drawer`|Sheet · 声音按钮|打开移动抽屉后可操作|<640 打开 Sheet 后切换，关抽屉后偏好保留|
|Phase 2|`marketing-vfx-toggle-drawer`|Sheet · VFX 菜单按钮|打开移动抽屉后显示当前档|<640 打开抽屉，实际三档选择能改变 requested|
|基线|`welcome-launch`|HeroHangar · 主 LaunchCta|统一 click 入口，自动化场景 A|SSR 即有原生按钮，首次快点正常进入|
|基线|`hero-anchor-slab`|HeroHangar · 含 H1 和产品说明的 header|实际标题地标|包住且只包住一个 H1 与其副句|
|基线|`hero-try-live`|HeroHangar · a[href="#demo"]|进入同存档演示|导航到同一 demo 锚点，不能改变奖励|
|基线|`hero-outcomes-row`|HeroHangar · 四项 ul|本机、BYOK、可选加密同步、免费开源核心，各一条|四个 li 各自有可读文字和边界|
|基线|`welcome-command-core`|CommandCore · 真实 fieldset|组名为排一段学习时间，窗口和排程动作同一组|2 个可选窗、4 个片、Snap、Swap、Undo/Cancel 与 Check/Practice/Run/Pause/Resume 均可键盘访问|
|基线|`armor-vault-readout`|CommandCore · output|可见级内数值↔总额明细，aria-live=off，受等级按钮控制|仅真实计分后分子与进度改变，换窗不变|
|基线|`armor-vault-trigger`|CommandCore · 等级详情 button|aria-expanded 切换真实分数明细，原位可逆，绝不重置|点两次展开/收起，计分与 epoch 不变|
|基线|`monolith-canvas`|CommandCore · 双时窗 canvas|五个刻口、合并齿缝与真实预览边，图片上方仍有可见墨层|点 F 两格合为一片，Swap 后切口位置变化，不能全透明|
|基线|`obsidian-prism-backdrop`|StageCanvas · 可见区合成 canvas|真实 GL 效果。静态路径由真实显示的 picture 或 SVG 背景接管，交接同一提交只一个 ID|可用时捕获实际场域，失去上下文后正确交棒|
|基线|`live-demo-deck`|DemoConsole · section|可操作演示根，内部三种模式|三 tab 激活同一 store，不重建状态|
|基线|`demo-level-slab`|XpConduit · 等级 output|实际 LV 与称号|从 LV12 到 LV13 与 Hero 同步|
|基线|`demo-xp-trail`|XpConduit · 追赶条|尾条与静态余量底线|在 196–576ms 中至少一帧与主条位置不同|
|基线|`demo-xp-fill`|XpConduit · role=progressbar 的实际填充轨|aria-valuemin=0、max=500、now=真实余额；子填充 aria-hidden|0 余值时轨仍有物理宽度，填充为零|
|基线|`demo-xp-pct`|XpConduit · 百分比 output|显示 80% 等百分比，来自 getXpPctFromXp|单做 t1 从 80% 到 83%|
|基线|`demo-reset-btn`|DemoConsole · 本轮重置 button|与首屏独立 Reset 共用 RESET，保留当前 tab|净 XP 回 6400，保留 tab|
|基线|`demo-add-task-trigger`|PlannerMode · 新任务 button|打开编辑|可由键盘打开编辑并聚焦 input|
|基线|`demo-add-task-input`|PlannerMode · 任务 input|提交后回到任务行|输入非空提交新增一条，空白不增|
|基线|`demo-planner-ratio`|PlannerMode · 完成比例 output|完成项 / 真实总数|初始 1/3，做 t1 到 2/3|
|基线|`planner-prism-canvas`|PlannerMode · canvas|4 路任务底片|三道种子加一个真实新增项目位，新增后验第四道填入且选中项正确|
|基线|`focus-overdrive-chamber`|FocusMode · 计时 section|计时标题与操作|实际包含时间、预设、控制三者|
|基线|`focus-chamber-canvas`|FocusMode · canvas|进度周围的开口流带|暂停冻结相位，正常运行有曲丝|
|基线|`demo-focus-readout`|FocusMode · time|读秒值，保护矩形置顶|3s 倒计时截止前不发奖|
|基线|`demo-focus-status`|FocusMode · 状态 output|待机、运行、暂停、完成|idle/running/paused/done 有实字|
|基线|`demo-focus-stats`|FocusMode · dl|剩余与已完成场次|3s 不给长时累计增加 25 分|
|基线|`demo-focus-toggle`|FocusMode · 起停 button|开始、暂停、继续|起停状态与 clock 一致|
|基线|`demo-focus-reset`|FocusMode · 复位 button|只取消本次倒计时|复位不重置 XP 奖励槽|
|基线|`habits-crystal-canvas`|HabitsMode · canvas|35 格底图和点亮映射|激活高位格仍有对应像素|
|基线|`demo-heatmap-today`|HabitsMode · 今天真实格|明确日期，状态与整图等价文本|完成后读得更新过的具体日期与值|
|基线|`demo-enter-workspace`|DemoConsole · LaunchCta|独立的进入入口，共用原链路|实际调用原启动回调一次|
|基线|`modules-grid`|ModulesSection · 实际索引列表|含 8 个选项|8 个业务 slug 不重复，首点留在本页|
|基线|`modules-active-bay`|ModulesSection · tabpanel|当前可操作样例|可见 panel 的 aria-labelledby 与活动项绑定|
|基线|`modules-active-title`|当前预览 h3|真实模块名|切到 breathing 标题实际变化|
|基线|`modules-active-spec-link`|当前详情 a|对应 /features/:slug|href 与当前 slug 一致|
|基线|`modules-optical-canvas`|模块舞台 canvas|当前样例切片与进度底图|八种预览切换后有可观察图形变化|
|基线|`privacy-mode-local`|PrivacySection · Local-only button|选择本地示例|aria-pressed 与本地路径互证|
|基线|`privacy-mode-e2ee`|PrivacySection · E2EE button|选择密文示例|选择后只改变示意图，不真实上传|
|基线|`privacy-mode-status`|PrivacySection · 模式 output|可读路径说明|两个文案与所选模式一致|
|基线|`privacy-airgap-svg`|PrivacySection · svg|实际三节点与数据路径|DOM path 与终点、暗亮可见性匹配|
|基线|`mecha-vfx-layer`|MechaVfxLayer · 原 portal 根|保留原共享组件本体与真实消费路由。#49 停止欢迎页双绘，不能补空 portal|在真实旧消费页面确认原事件绘制一次|
|基线|`hex-momentum-reactor`|工作台 · 原动量读数|工作台原地核验，不在欢迎页复制|真实工作区反应器有读数或接收路径|
|基线|`sidebar-xp-card`|工作台 · 原侧栏 XP 入口|工作台原地核验|展开真实侧栏后 XP 卡有值|
|基线|`welcome-terms-checkbox`|WelcomeConsentDialog · 原条款 checkbox|进入后按真实状态出现|原用户流程能勾选与取消|
|基线|`welcome-start-calibration`|WelcomeConsentDialog · 原校准按钮|保留条件与实际行为|合规条件达成才执行原校准|
|基线|`welcome-skip-dashboard`|WelcomeConsentDialog · 原跳转按钮|保留条件与实际行为|原有跳过路径可达且不带试用存档|
|增补|`hero-sound-cue`|CommandCore · 可操作声音按钮|首笔静音提示与实际偏好开关|首笔只提示一次；切换与 Chrome 状态一致|
|增补|`pricing-local-launch`|PricingTeaser · 原本地启动 LaunchCta|从价格区正常进入|本地免费入口保持 CTA 回调，不重复 focalSweep|

| 分类 | 键 | 唯一 DOM | 后缀或触发 |
|---|---|---|---|
|前缀|`core-satellite-`|CommandCore · 时间片放置/移除 button|按 §3.3 后缀逐一实例化|
|前缀|`core-switch-led-`|CommandCore · 同一键内的进度标记 span|对应同后缀的占地、已放与待选标记，禁止加另一点击层|
|前缀|`demo-tab-`|DemoConsole · tab 按钮|原模式 key，planner/focus/habits|
|前缀|`demo-task-row-`|PlannerMode · li|原 task.id，含勾选和专注|
|前缀|`demo-task-`|PlannerMode · 勾选 button 或 checkbox|原 task.id，实际完成|
|前缀|`demo-task-focus-`|PlannerMode · 关联专注 button|原 task.id，选择关联任务|
|前缀|`demo-focus-preset-`|FocusMode · 时长 button|25 / 50 的原后缀保持，新增 sprint-3s|
|前缀|`demo-habit-`|HabitsMode · 签到 button|原 habit.id|
|前缀|`demo-habit-streak-`|HabitsMode · 天数 output|同一个 habit.id 的 streak|
|前缀|`module-card-`|ModulesSection · 预览选择 button|8 个 slug，按 §4.2 生成|
|id|`demo`|DemoSection · section|同一存档入口|
|id|`modules`|ModulesSection · section|模块索引|
|id|`privacy`|PrivacySection · section|隐私模式|
|id|`how`|HowSection · section|使用路径|
|id|`proof`|ProofSection · section|依据说明|
|id|`pricing`|PricingTeaserSection · section|价格范围|
|id|`faq`|FaqSection · section|问答入口|
|id|`launch`|FinalCtaSection · section|P8 开始 SSR 断言，hash 仍走原启动处理|
|id|`waitlist-email`|WaitlistForm · type=email input|仅真实开关为 true，标签 for 一致|

- 前缀用实体的原稳定 ID，禁止数组下标、当前语言或完成态作 key。契约校验按最长前缀优先，避免 demo-task- 吞掉 row/focus，demo-habit- 吞掉 streak。不能只断言 startsWith 存在。四个片的完整后缀集合固定为 {focus,level,rest,habits}，不得再额外生成不可操作的旧键。Run、Swap、Undo、Reset、前后窗、保留方案与撤回入口按 role+name 及分区定位，无新增固定 TestID。每个未卸载实例 id 唯一，点按后检查确切业务变化、可访问名与焦点。真实 hidden 折叠内容是合法生命周期，隐藏替身与零面积哨兵均失败。
- `welcomeContracts.test.ts:35–48,57–75` 当前 collectSourceFiles 递归包含合同自身，直接 corpus.includes 能让常量声明冒充真实 JSX。改为排除 contracts、测试、注释、文档与快照，再识别真实 JSX 的 data-testid、向 DOM 透传的 testId 以及模板前缀。共享 6 项按实际所有者的 JSX 及页面回归单独验证，不得因其在欢迎页语料外而删断言。原禁用文案与 CSP 规则 L77–113 保持并加 P/WelcomePage，SSR L115–126 保留，P8 加 launch，L128–178 作用域检查不退让。
- 49 个基线与 3 个 Phase 2 的数组不并写、不漏标，新增 `WELCOME_ADDITIONAL_TEST_IDS=['hero-sound-cue','pricing-local-launch'] as const`，W2-B1 将其纳入真实固定 ID 检查。运行期按集合做差，重复、缺失都失败；逐个验证 48 个营销 ID 和 6 个真实共享 ID。PC 与手机横跨场景取覆盖并集，不强求一个视口出现抽屉、桌面控件和对话框全部状态。
- 控件在激活场景可见、可点、可键盘操作。数据件应有可读值与真实状态转移。图形件应有非零绘制区域和像素证据，不能只用 getBoundingClientRect。不可用 display:none、visibility:hidden、opacity:0、离屏假体、零尺寸或空 div 凑数。合法的装饰 aria-hidden 必须真实可见；折叠、未启用和未加载状态必须验证触发后的职责。
- `M/CommandCore.tsx:216–232` 的旧 trigger 曾包住透明 canvas。拆为独立可展开按钮、可见 output 和独立 canvas，三者无嵌套按钮。L240–256 的三组旧后缀 habits/focus/level 原样保留，加 rest 后共四组。每个片精确配一个同后缀 LED。实际断言 owner、时长、所属窗、pending、勾、再次点按撤片与空间不足拒绝。LED 不单独获取焦点。活动时间线在降级下也有可读状态。
- 全部模式逐一展开再验。controller 的目标选择由可见区域与焦点决定，`data-vfx-xp-target="true"` 作为静态字面量只在实际赢家 JSX 呈现，切换不复制整根进度条。候补邮箱只在真实开关开启后验；关闭时断言 0 个。页脚原 L602/614 的 36px 档按 §1.3.1 本地覆盖。

### 6.3　依赖方向与防超支账本

**先处理真实基线。** `P/WelcomePage.tsx:10–19,77–84` 一次性引入原 WelcomeSections 的八个出口。`M/WelcomeSections.tsx:10–24,77–329` 仅把示意图内部设为 lazy，索引、数据、交互、状态和图例仍在静态闭包。`WelcomePage:21–22,53–60,70–73` 的 lazy 组件首帧即挂载，会请求舞台和原 Mecha 层。`Q/HeroHangar.tsx:31–52` 还在 mount effect 请求 fx。仅把 import 写成动态语法不会自动产生首屏净节省。

```mermaid
flowchart TD
  Root["已有入口与 WelcomePage"] --> Seo["MarketingLayout、SEO、FAQ JSON-LD、routeStyles"]
  Root --> Hero["HeroHangar、CommandCore、demoSeed"]
  Root --> Anchors["九区语义、导航、LaunchCta、价格与 FAQ"]
  Root --> Bridge["输入委托、arm 与 tap、惰性句柄"]
  Bridge -. "游戏意图" .-> Demo["welcome-demo"]
  Bridge -. "动作" .-> FX["welcome-fx"]
  Bridge -. "图形意图" .-> GL["welcome-stage"]
  Bridge -. "模块或隐私交互" .-> BP["welcome-blueprints"]
  Demo --> State["demoSession、engine、board 含 snap 和 project、ledger、hints、KeptPlan、三模式"]
  FX --> Feel["comboEngine、microChoreography、audioLadder、feedbackLayout"]
  GL --> GPU["scheduler、scenes、gl、ogl、粒子常量"]
  BP --> Samples["索引、八套交互、拓扑"]
```

实线是所在入口的静态边，虚线为按需 import。类型引用擦除。路由只握句柄，四个动态入口及其专有叶模块不得通过副作用或 barrel 回流。

**逐边改法**

1. W2-A 将旧 L77–329 中的索引选择状态、图例、详情、8 个样例、拓扑路径与交互回调迁入 B，原静态层只保留 Q/PreviewBoundary、section id、H2、真实简述、可达的基础链接和隐私边界。B 临时复用旧图形时把依赖一起计费，P7 再换为八套原语。不得把独立细节通过 `export *` 从入口带回；若 MarketingChrome 或其它路由已引用相同数据，算回收时记零。W2-A 即开始预算门禁。
2. SSR 每个锚点只一次。保留原 SEO、JSON-LD、免责声明、正文与 CTA，不能以客户端空块、改成图片、删合同、删关键字或延迟合法导航换体积。标题、段落和底部普通控件不因异步挂载重复；需要交互的重部件用各自原高度并在真实意图/可见时接管，启动前显示可操作的原生链接。滚动与深链都能触发加载。
3. W2-B1 删除原三通道资料、全局鼠标侦听、旧柱体状态、旧 BootTerminal、重复 icon/label 结构。同步层只保留语义和一个 delegated handler。`W/demoSeed.ts` 只出四个标签及稳定后缀、SSR 双窗与 XP 起点和级距，`demoEngine.ts` 从中取基础常量，奖励表、求解器、候选提示、占位变化、timer、账本及历史数据留 D。SSR 初值为只读投影，严禁第二个计分实现。`W/heroTrackData.ts` 只让动态消费者 import。press 动作先由 CSS 接住。
4. W2-B1 让 DemoConsole 与 Hero 所有奖项改走同一个 memoized Promise 和 store。删除 `P/WelcomePage:22,70–73` 对全局旧层的欢迎页专属实例、`D/DemoConsole:5,107,124,162,172` 的旧广播；保留工作台真实组件与共享 ID。W2-A 仍有旧广播时保留旧消费者，随对应意图加载，不能提前删掉造成无响应。`S/welcome-stage.tsx:35–40` 替换第二张全屏合成画布。动画失败仍有可用按钮和状态。
5. W2-B2 的同步层只保留 `audioPort.arm` 及 §2.3 的单个 740Hz 触音与门控。触音以外的配置全在动态层。Eager 端口读现有偏好，不静态引入 fx、demo、stage 时钟、场景配置、verify 或蓝图样例。按下时记录 intentId、key、epoch、at。首次选片优先请求 D，CSS 立即确认。Run 和需图形的实际操作可并行请求 F、S，绝不让 S 阻塞 D。未取得 D 不能把多个早期 click 合成为一次 Run。装饰输入不预取整套 demo。舞台在真实用户首个图形意图后挂载，未激活时 CSS/海报/可见矢量提供完整画面，验证构建可明确激活 S。
6. Hero 只由相应控件的 pointerdown、focusin 或原生 click 请求对应实现。25% 可见阈值及直接 hash 仅用于下层指定交互区，绝不观察本来就在视口的 Hero。D 观察 #demo 的模式控件，B 观察 #modules、#privacy 的预览交互，F、S 须等真实反馈或图形操作意图。即便下一节标题首屏露出，交互区仍未达线。纯标题露出、mount、timeout、空闲回调、pointermove、SSR preload 和 modulepreload 都不能触发四包。无意图且交互区尚未相交时查首屏网络。直接深链产生的对应请求单列，不藏进“首屏为零”。首次选片只准 D≤28KB，CSS 与轻端口立即响应，不借机预取 F/S。到明确排演意图才再放行 F≤6 和 S≤34，低配跳过 S。首次直接操作其它图形功能的最坏累计新增仍为 68KB，须另行披露。
7. 未就绪命令队列上限 8。每笔保存激活时可见的 verb、epoch、seq、盘面版本。按 (epoch,seq) 去重并保序，两个独立的选片与撤片不合并。只能在等待中确认物理按下，不能显示得分。D 未到时 Check 保持原标签，队列中的 Check 永远只检查。就绪后只接受用户在合格版本重新按下的 Run。过时 Run 只刷新预览，满队列回报繁忙且不吞已接收的输入。从真正启动开始计时，等待不算入 3 秒。F 晚到只接本笔未结束的剩余时间线。D 失败撤销所有未确认命令，保留重试入口。F/S 失败只丢效果。退出路由清 owner，Reset 丢弃旧 Promise 回调。
8. 检查 manifest 静态 imports 的完整传递闭包，按最终文件去重，对每个文件 gzip level 9 求字节总和。验入口、实际路由、公共依赖、预载和独有叶模块。再单独列无交互冷启动网络并集、各动态入口和共享叶。Rolldown 可将共享模块提升到页面，不能只检查四个文件名或要求 stage 输出永远不回指同一公共 chunk。源码 S 禁止反向导入页面、sections、CommandCore、fx 和业务层；P 的静态闭包禁止四个动态实现、OGL 和其专有叶。误提升需逐字节计入首屏。
9. 保留原 verify-dsm 与 check-bundle-budget，未来在 e2e/welcome-v5-budget.mjs 补真实闭包和内控检查。缺入口、空假包、预载绕过、资源归属不明、实际超内控均阻断。W2-A 对仍在过渡的 Demo/Visuals 入口按依赖并集核对，B1 完成 Demo 切换，P7 完成 Blueprints 切换，P9 四最终包齐全。每个动态包扣除已计首屏的资源后独立核算，新共享懒叶保守归入每个可达包，另报网络去重并集。

**首屏防爆合同。** 1 KB=1024 B，gzip level 9。静态传递闭包与无手势冷屏请求各自按产物文件去重后再取并集计费。预算值须同时覆盖两张图及其并集。主目标 161.80 KB=165683 B 向下取整，软线 166400 B，CI 184320 B。项目内控 160.50 KB=164352 B。为保证至少 1.50 KB，直接在更严的内控下扣 1536 B，得到 **162816 B 即 159.00 KB**。W2-A 起每关都要守这条净线，不得用预留额抵扣安全垫。
 
| 关口 | 此关相对于前关的任务，B | 未含准备 B | 加同一笔 768 B | 向上报 KB | 距内控 / 主目标 B |
|---|---|---:|---:|---:|---:|
| W2-A | −4160 +432 +144 = −3584 | 161419 | 162187 | 158.39 | 2165 / 3496 |
| W2-B1 | −3072 +2320 +208 +448 = −96 | 161323 | 162091 | 158.30 | 2261 / 3592 |
| W2-B2 | 同步 arm、门控与单触音 +384 | 161707 | 162475 | 158.67 | 1877 / 3208 |
| W3 终态 | P6/P7/P8/P9 各 +64/+64/+80/0 | 161915 | 162683 | 158.88 | 1669 / 3000 |

**条件预算，未实测。** 父版 161.13 KB 为两位显示，按上界保守取 165003 B。终态 162683 B 含准备，距 159.00 净线仅 133 B，距 160.50 内控 1669 B，距 161.80 目标 3000 B，距软线 3717 B。真实余量只认实际传输闭包。W2-A 若只减 1856 B，照本表后续增量会到 164411 B，突破内控 59 B，禁止继续。未产出同口径父版和候选版报告时状态恒为阻断，不能声称“已有真实安全垫”。

**回收清单。** 下表为需要通过真实产物取证的目标，不能用文件名或代码行数直接认领节省。未获证的项一律记零。若任一来源已经懒加载、与其它入口共享或不存在，记零并在同关找替代；找不到就停。

| 关口 | 独立归因 | 禁止重计 |
|---|---|---|
| A1 | 目标 2432 B。把 WelcomeSections 的 Modules、Privacy 选择器、图例、索引与路径交互真正移入 B | 保留真实原地 H2、正文、基础产品链接和隐私边界；已在动态视觉包内的图元记零 |
| A2 | 目标 1024 B。把 How、Proof、FAQ 非必要展开与滚动增强从初载移走。优先原生 details、复用同一段已存在的可见数据和问答，保留 JSON-LD。仅滚动增强按意图进 F | 不能动 FAQ 静态答案、法律文本、导航、API 或公共 SEO。不能把后续 P8 的同一删减再记一次 |
| A3 | 目标 704 B。淘汰欢迎页独占的重复动态宿主、挂载式舞台请求、重复展示观察器及旧全屏接线，统一使用轻量延迟句柄 | 不记已独立分包的 GL、Mecha 实现、共享 hook；不记下面的 Hero 私有逻辑。仍需旧消费时保留可用的单一桥 |
| A 正向 | 432 B 交互区静态边界与语义，144 B 加载包装及根桥 | 每一处 import helper、路径及共同叶的新增成本计回 |
| B1 | 原 Hero 独占净出目标 3072 B。新结构 2320 B=品牌、产品与入口 688 + 两窗读数及 Snap 632 + 底形和刻口 560 + CTA/接线 440。片与标识 208，委托/保序/释放 448 | 仅当旧 Hero 的闭包净差兑现才可记。历史单文件 3.41 KB 不能直接当 3072 B 可收回 |
| B2 | 384 B 中 224 给解锁、偏好与门控，160 给触音。可能超分配，须真实计费 | 优先复用已有静态音频端口。超额先回收重复接线与页面常量。不能借提前加载 F 达标、拖延首击、绕过静音。额度仍不够就停 |

**解算归属。** W/demoSeed 只有 SSR 只读短标签、初始空布局、BASE_TOTAL_XP 和 XP_PER_LEVEL。W/heroSessionState 只存有界命令和加载句柄。D/engine/board.ts 导出 snap、edit、toggleSnap、place、swap、project 和 runKind，D/engine/hints.ts 导出候选差、手动纠错、四解目标和提示词，D/engine/ledger.ts 只向同包 reducer 提供 settle。Hero 仅在对应的交互意图后动态请求 D，下层 #demo 按上文的交互区阈值和深链规则加载。**198 个盘面只在未来的测试文件中枚举**，生产既无枚举表，也没有启动时搜索。每次只投影本盘及最多 4 个候选。S/F 读已计算的数字摘要，不 import D；Hero 同步模块只 import type，禁止渲染时调用 project。核 manifest、首帧 network、source map 归属，若无 source map 则交打包器 module 清单。任一专有叶进同步闭包，即使总体小也阻断。

**硬闸。** 实收以同一工具链父子并集净差计。父版以真实基线替换推算后重新列账。A ≥3584、B1 再 ≥96。每关保守上界=实测并集+剩余风险准备，须 ≤本行加准备列且 ≤162816。初值 768 B，只能因已经入账且可归因的真实额外成本消耗一次，不能把未来回收或噪声预先当钱花。验收附裸并集和含准备值，分别算 164352−裸并集、164352−含准备。低于 1536 B 就停。W3 不预借 P9。旧预算报告不代替实际的 BUNDLE_BUDGET_VERBOSE=true 明细。

**可审计的归因。** 同工具链、minifier、gzip level 9，保存父子 manifest、无手势请求集与首个输入增量，按最终文件名去重。A1–A3 增量相互独立，以 A 整体净差裁决。S 的几何回收只记在 S。记录 wrapper、公共叶和每条反向静态边。缺少父版、实际工件或复现路径时结果为未证。

| 资源 | 基线 | 明细与保守预算 KB | 内控 / 其它顶 |
|---|---:|---|---|
| 全局 CSS | 50.09 | 不主动新增，工具类波动 .35 →50.44 | 52.50 / 55.00 |
| welcome.css | 6.17 | 旧重复路由样式 −.38，双窗 2.67，Demo 1.18，其余 1.18，无障碍 .48，接缝 .25，Snap/微反馈 .32 →11.87 | 12.00 / 14.00 |
| welcome-stage | 37.58 | 假定旧舞台私有几何、旧场景及后处理净回收 11.81 至 25.77，纸带与实例 3.74、后处理 1.54、调度 1.90、掩码 .62 →33.57 | 34.00 / 42.00 |
| welcome-fx | 1.46 | 调度 .96，手感 1.18，包络 .94，定位 .78，滚动 .52 →5.84，包含 A2 增强，不再重复分配 | 6.00 |
| welcome-demo | 13.04 | session 2.10，三模式 4.75，原手动投影与建议 2.20，Snap 与一层预影 .46，保留栏 1.55，读数/操作 1.56，账本 1.05，余量 1.10 →27.81 | 28.00 |
| welcome-blueprints | 8.11 旧入口 | 重做按总量计。原语 2.20，索引与状态 1.55，8×.94 交互，隐私路径与状态 1.75，桥与导出 .55 →13.57 | 14.00 |
| 海报和字体 | 暗 13.31 / 亮 9.63 / 字体 17.39 | 两图择一，字体原样 | 图各 60，已有字体 25 |

超出顺序固定。先清误提升的类型、barrel、旧入口与双份样例，再去掉重复图例，私有折线、手势参数与图案常量只留一份，归各自的动态包。最后去掉静态磁吸增强，保留 CSS 按压。A2 已领的滚动观测与展开增强不得再次记账。无闭包证据的削减记零。仍不够就停。禁止第五个规避包、删除语义/同意/表单、改 scripts、改压缩级别或调大门槛。原 wx-route-css meta、ensureWelcomeStylesheet、wx-fallback、直达与重定向的防闪兜底保持。

### 6.4　原子交付顺序

| 关口 | 可独立验收的结果 | 阻断条件与回退 |
|---|---|---|
| W2-A | 先收 §6.3 的 3584 B 净减并核 162187 B 上界，旧 UI 可运行，新背景与六类锚点协议、统一钟、HDR 回退及真实合同扫描可工作 | scheduler 154–174、188–194、259–265、525–532 不再引用 streak/vxCore。qualityGovernor 21/126 与原七断言同迁。缺包或旧壳空白则整体回退 A |
| W2-B1 | 双窗五齿、四片、可操作草稿与保留案、两个视图同 reducer、暗亮和五尺寸成立 | 标题、四特质、Reset、真实计时、净额扣回和跨级先工作，原 39+3 对比度断言与 XP 断言同步迁移。视觉尚未增强也不允许假键或两套 XP。移除欢迎 CSS L502、572–623、651、668、684、693、839–850 废光，核 L1122。失败恢复前一个完整 UI |
| W2-B2 | 加上四层反馈、首次手势、降级路径和确定性验证入口 | 双响、按下即奖、导航双提交、未守住该关 162475 B 上界 均阻断。可只回退 fx 到 B1 的即时读数 |
| W3-P6 | 三个模式的完整图形接入与旧 Canvas 清除 | 复核 B1 已改的 DemoConsole 101，再处理 221、230、247；Planner 127、139–156、172、210–213、229、245；XpConduit 60；Focus 114；Habits 98、153、163 逐项验。移除 CSS 167–168、227、245，不拖到 P9 |
| W3-P7 | 八套交互预览与隐私拓扑切换 | 八个 slug、手机首点、布局稳定、真实链接、表述边界，任一不符回退这两区 |
| W3-P8 | How 至 FinalCta 完整替换，开关双构建与 SSR 收紧 | 旧壳引用归零，Turnstile 生命周期无回归，false 不强求邮箱，true 不可缺标签 |
| W3-P9 | 清 CSS 58–413 中已废的纯路由规则，保留共享 .obs-*、CTA 字面和保护项。四真实懒包、九区和全矩阵验收 | 保留 FEATURE_ICONS、共享 footer、计时盘和 badge。真实 7/7 结果、帧证据、字节、保护差异缺一不可 |

## 7　验收与风险闭环

### 7.1　可重复执行的协议

未来验证由项目规定的获准环境执行 Playwright，保持 headless、原 --no-sandbox，macOS 脚本走项目指定的沙箱外授权流程。此次没有运行浏览器、构建、测试或 CI。

1. 使用生产构建以及单独的验证构建。仅验证编译开关加 `?wxverify=1` 双重成立时暴露 `window.__wxStage`。固定 SwiftShader、真实 WebGL2、DPR=1、sRGB、固定字体、en-US、时区、窗口、输入方案和可复现种子。要求检查实际 renderer、draw 计数与错误日志，不能以海报或模拟 DOM 当 GPU 通过。
2. 验证驱动专用 `reset()` 清命令、时钟、随机种子、引擎和可视树，把开场置于完成帧。专门的 opening 场景才恢复开场。`triggerVerifyEvent(name)` 注入与真实点按相同的命令序列，不能直接写 level、边、形态或模拟 GL 输出。业务时间、RAF、WAAPI、scrollProgress、数字追赶和 focus deadline 共用时基，禁止 Date.now、无种子随机和独立 interval。
3. 字体 ready → 所需懒包已就绪 → scrollIntoView({behavior:'instant'}) → 等 1 RAF 和观察实际锚点的 ResizeObserver 首轮布局回调 → remeasure → seek。对无尺寸变化的节点用新观察者获取初始通知，不能永远等一个不会发生的 resize。滚动 .vossan-cv-auto 后也执行这一顺序。
4. `await window.__wxStage.stepTo(t)` 接收秒。顺序执行到期业务事件、React 提交、测量、动画 pause 和 currentTime=clamp(t×1000−start,0,duration)、非 WAAPI 的 seek、GL draw 和最终呈现。倒退必须从干净 fixture 重放。禁 CSS 动画另跑。验证模式单独可以等待 GPU 完成，正常产品不得 gl.finish。相同引擎同环境重放两次 PNG 做 RGBA 逐字节差，期望 0；独立设备用几何和颜色容差，不混称字节一致。
5. 每张图旁保存主题、viewport、view、时刻、动作 key、epoch、XP、cut、A/B 实际片序、mask、left、runId、form、tx、FBO、draw、tri、保护框、实际标签盒、请求闭包及 CSP 违规数。图放 CI 临时产物，不写 docs/screenshots。生产构建验证无 verify API，禁污染测量。
6. 严格 CSP 在真实头下监听 securitypolicyviolation、console、pageerror、未处理拒绝，禁止 style 节点、createElement('style')、insertRule、eval、new Function。DOM 审计和源码扫描并行，含抽屉、按住、切主题、模块和 waitlist 开关。跨源挑战框按原实现黑盒验结果，不绕过安全策略。

### 7.2　镜头清单

主矩阵 `9 区 × 2 主题 × 5 视口 × 6 个存档状态 = 540` 个构图，每个同环境重放两次，共 1080 次抓取。S0 吸附空盘 1.20s。S1 手动反例 FP / C 在 10.184s（首笔 Practice，单边 T2）。S2 FR / C 在 4.50s（双边草稿）。S3 同案 8.80s（跨缝暂停）。S4 同案 10.258s（首构峰值）。S5 同案 13.258s（真实跨级峰值）。S0 独立；S1 在 .40s 先关 Snap，0.90、2.40、4.10 手动依次放 F、P、C，7.00 Practice；其余照 §3.3 的 15 秒脚本，进入 #demo 后 11.50 做 t1，12.20 切 Habits，13.00 确认 run 习惯，6505。`run` 习惯与 `Run 3s` 按钮为不同实体。

按实际时间先进入目标区或经对应可见控件产生收据，再在冻结钟下滚到目标位置。任何屏外演出都不得为了截图强制搬到无关区域。Deck 0 另取在 #demo 完成两项后返回上方再排的同级峰值，先完成两项 6430，再首次 +75=6505。Deck 1 必须从本区发起至少一遍排演。Deck 2–8 除状态投影不应变化，各区的实际交互另拍下表。生产冷屏、普通开场、验证时间线分别存证。

| 镜头 | 目标 / 时间（秒） | 检查点 |
|---|---|---|
| 01 | opening 0 / .10 / .34 / .56 / .65 | 标题、两窗、选片与入口可用，按下立即终止开场，零遮挡 |
| 02 | idle 1.20，五端 | 15+10、五齿、400/500、四特质、双 CTA，单开明细 6400 与 80%，坐标、稳定热区与实测字体 |
| 03 | F 按下 .000/.028，释放后 .052/.112；R 带出 M2 时 .040/.120/.176；另取 t1 后 .196/.38/.576 | 0 分编辑不走奖励，静音补偿、合齿、虚线及相邻文案不移。真实 t1 +15 后前后条分离 |
| 04a | 首构 10.249 / 10.258 / 10.267 | 同帧开关局部命中差，限定面积与亮度，检查真实冷却 |
| 04b | 升级 13.370 / 13.450 / 13.590 / 13.850 / 13.940 | 490→500→0→5，98%→100%→0%→1%，13 PATHMAKER，保留真实形态。10.370 首构仅到 475，不得过满条 |
| 04c | 从起跑算 1.50 / 2.999 / 3.000 | 内部余 1500ms 时展示 2 秒，提前不奖，独立首次 +35，合格首次 +75，只有计时没有分钟劫持 |
| 05 | 亮版 idle、强制 8bit 与浮点 | 画布边 [255,250,232]，壳边 [238,240,236]，底色 Bloom 为零，正文、主键和图形满足 §1 |
| 06a | FR / C 与 RF / C、PF / C、P / FR 各拍草稿、排演与结算 | 4 个盘面、3 种印记、4 种后续行为，静音与启声相位一致。相邻和跨窗路径按条件改变 |
| 06b | 手动 FP / C、两模式 PF / CR、空窗、缺 F、先选后窗、暂停 60s、关闭动画 | 过满不发方案奖、同一组片交换次序可翻转结果、停顿不损失，禁用声画仍能说出原因 |
| 07a | 移动两端 + 字号 200% + 竖横切换 | 无吞字、44px 热区、键盘与安全区；不要求放大后仍一屏 |
| 07b | 1280、1024 按住 .119 / .42 / .72、取消与释放 | 主键短点、长按、Esc、Space 和原 launch 流程一次 |
| 08 | demo 三种模式，3s 冲刺 2.50 | 最小读数保护窗、预乘合成、9 个保护候选中钉住时间 |
| 09 | 35 格边界、双处反复、Reset、最后一项 | 高位不丢；0 重奖；6535，Reset 后不串旧事件 |
| 10 | 8 种模块逐一操作，how 的 0 / 1⁄3 / 2⁄3 / 1 | 各有真实数据变更，首点不导航、链接真实，键盘同效 |
| 11 | privacy 两模式 0 / .12 / .30 | 路径与文字相符，无真实上传、无误导状态 |
| 12 | proof 展开、pricing 本地启动 | 无伪证言和虚假数值，免费范围与供应商费用可见 |
| 13 | FAQ .09 / .18、反向、最后一条长 URL | hidden 与 aria-expanded 一致，390/360 横向差为 0 |
| 14 | launch 默认与开启 waitlist 的两种构建 | false 有 launch 无邮箱，true 原标签、挑战、失败、过期与成功链路 |
| 15 | 禁 WebGL、FBO 失败、context lost、弱帧、减动、强对比 | 保留功能、无背景耗电、回退色正确，重建后不重演 |
| 16 | 198 盘面、65 条 Snap 历史、48 账本、重放、卸载、异步竞态 | 离线穷举检查 112 可跑、4 可成形、4 满格双边。浏览器至少覆盖四解、反例与所有可见后续工具。计分域与播放域各自留记录 |
| 17 | /、/welcome、/about、/pricing × 五端 × 双主题 | 40 个严格 CSP 路由烟测，原入口、页脚、同意框与非欢迎路由无回归 |
| 18 | 先后切未激活 / 激活 stage、冷启动、拒绝加载 | 真正冷屏无意图时只请求静态闭包；首次有效操作只记一次。不能用热缓存冒充冷启动 |
| 19 | 真实首帧与峰值的页头/页脚三点色采样、图层切换 | 壳边像素与渐变头一致，内侧亮场 #FFFAE8、桥接不占行；滚动中仍能看到原进度轨 |
| 20 | 净额边界、Undo、移除、两个 Reset | 首构 6475；t1 和 run 到 6505。撤销跌级，复做不重演。移除案为 6465。RESET_FOCUS 不清奖，整轮 Reset 回 6400 |
| 21 | /welcome#launch 与直达 #demo、#privacy、#faq | 第一个只发一次 vossan:launch，其余滚到真实地标、waitlist=false 时没有 email 输入；开合等级详情绝不清空奖励 |
| 22 | Snap F→P→R→C→撤 R→Run，与手动同序对照 | 首构 6475 对练习 6435。错按 Undo 撤 C 时 Check 不得发奖或等 3 秒 |
| 23 | 冷屏、D 延迟 800ms、AudioContext 拒绝、F/S 不到、3 次快速触摸 | 首个合成帧键面响应，未确认不加分，命令严格保序。时钟不能追补网络用时。声音可用至多一次，拒绝不补声 |
| 24 | 360、390 的左右窗与 1280 文本兜底 | 五端固定坐标，360 双轨和触点不重叠。另测回退字体、dpr 1/2、125% 字体及长译文。1280 默认实机余量必须 ≥32px |
| 25 | 首帧 2s 静帧、模块入口、Try demo、Launch 三条路径 | 能见个人成长 OS、本机、开源、八项能力，样例 0 写入，试用同存档，启动不带试用数据 |

#### 7.2.1　不能用快照绕开的验收

- 条件表由独立人工真值集 `[[3,"PF","C"],[3,"FR","C"],[3,"RF","C"],[2,"P","FR"]]` 对照每个排列和切分。明确写成元组集合，不把重复的 cut 当成对象键。生产 project 不参与生成 expected。先关闭 Snap，在手动模式分别用后窗先、前窗先两种路径达到每一解。另按 §3.3 的 65 条吸附历史与 96 条满盘撤片路径核对，x/y 与 XP 分独立断言。模式切换与撤销须恢复 picks 和原 cut。每种非空盘面逆序移除直到空，核实草稿从未写 XP。对同输入插入 30s 后应得完全相同的结果。
- Playwright 用 getByRole 配合 data-testid 独立查证，在真实 button 上 pointer、键盘和触摸各走一局；选片、Swap、Undo、Pause、Reset 前后以实际序列化板面与 output 复核。截帧前清理通知遮挡，不准注入 CSS 隐藏真实操作件、删除角色或硬写 attributes 伪造状态。热区实测 getBoundingClientRect 且核四角内缩 3px 与中心的 elementFromPoint；SVG 装饰不许截获输入。
- 额外在五端测顶部/中部/最底、正常与强制回退、reduce、Lite/Standard/Overdrive、键盘、强制颜色与 200% 字号。对同帧文字、焦点、CTA 和 8px 安全区作掩码差，动效导致的正文层位移为 0。帧时不稳直接跳过光敏冲击。验按秒滑动的任意 1s，比较局部亮度、红闪和整屏面积。所有角色、色对和控件边缘缺证即阻断。
- 在真实冷加载先禁缓存，检查首个 paint、1s、5s 无输入网络并集和静态闭包。另以正常网络及 D 延迟 800ms、F/S 失败、D 失败重试复现。第一笔交互不得吃掉，未加载阶段的静态按下反馈须在下一帧到达。无障碍与故障态均需能进入工作区。
- 真实用户门独立于自动化。未获生产构建和真人观察前，本节均为待验，不给出实访转化率。

#### 7.2.2　陌生人冷启动，禁止先讲规则

两个不重叠批次，受试者事先同意，均未见过页面。固定手机版与桌面版各半，主题均衡，普通设备和冷缓存。只说“看看这个产品，按自己的方式用”。不告知计分、动作次序或正确按钮。下列比例是制作人可否决的设计门，不是已取得的结果。

| 分组 | 任务与分母 | 放行门 |
|---|---|---|
| 识别，20 名 | 不同人看默认首屏 2s 后遮掉，先问这是什么、能做什么、数据在哪里。随后只给无操作教学的静帧 3s，遮掉两行提示，让人指认两扣与要保留的齿 | ≥16/20 说出个人成长工具、至少 3 类能力及本地/开源中一项。误认为只有排班游戏 ≤2/20。≥15/20 能指出两条关联和留空。不得把这一组再用于首次通关计时 |
| 自由使用，40 名 | 桌面与手机各 20，按完整冷页首个可见帧起计，另报导航到首帧。第 3s 记录已有第一次主动放片人数。第 15s 必须完成有效排演，再无提示问“刚刚改变了什么” | 首片 ≥34/40，首构 ≥32/40 且每端 ≥15/20。≥28/40 解释留白与换片，第二局主动换路径并能说出变化。未看完就走、网络等待、误点、未解、主动进产品均进总分母，同时单列启动意图，禁止为过门拦截真正启动 |
| 反滥用与可达性 | 键盘、触控、读屏与减动可不限时完成。对照关声画、只看动作与提示、反复按同一键、连扫四键、误撤消、后台恢复 | 各模式都能理解选择并到达三种形态。无有效盘面或真实到期记录时首构为 0。实测失利先改落点、反馈和视觉引导，禁预填、自动代跑和缩分母 |

记录只需每组匿名计数、首片/合格/完成时间、错误序列类别、加载耗时及一句因果解释。无需新增遥测或收集个人日程。样本门不能用来宣称总体成功率。性能门与设计门独立，CSS 首击从 pointerdown 或 keydown 到首个可见变化 p95 ≤50ms，D 到达后最后输入态 ≤1 RAF 反映。迟到的重放不算首击。

### 7.3　十条一票否决

| 编号 | 出现任一情形即退回 |
|---|---|
| V1 | 180px 缩图只剩宣传文案、孤件、发光圆或科研曲线；不能识别被切开的宽色带和两个不等长窗口。 |
| V2 | 出现军工物件、三维玩具、旧作战词或整页四边卡盒。抽屉档名和内部兼容属性按 §4.9 区分。 |
| V3 | 两秒只有试排题，看不到产品类别、开源和本地边界；首帧无目标、来电切缝、五齿、四种真实可选片或启动入口；过载看不出丢失的空位；浅色只剩灰面、黄色边界消失。 |
| V4 | 手动 PFC 与 FPC 结果相同，或 Snap 的 RFC 与 FRC 休息时机相同，或任意按满、重复敲键、静待、频繁编辑也能触发形态。三个结果只有颜色不同、没有真实工具差异。 |
| V5 | 命中时浮字、光弧、镜震碰到正文、按钮字、输入、焦点圈或条款。任一非动效正文或按钮标签位移超过 0.5px。 |
| V6 | 草稿、速度或重做发奖、计时跳过、无有效方案也能升阶、3s 记入正式分钟、两区结果分裂、重置污染工作台。 |
| V7 | 五尺寸任一越界、横向裁切、关键操作 <44×44、焦点被粘栏遮挡、按住成为唯一入口或键盘无法完成。 |
| V8 | 文字/非文字对比不达标、刺眼白幕、饱和红闪、频率或面积超标、静音偷偷响或减动仍飞行。 |
| V9 | 使用伪证言、未经证实的隐私与价格承诺、伪排行，或因休息、隐去游戏、未选推荐、错过一天而损害访问、清空保留项、展示警告红点。 |
| V10 | 只靠高档 GPU 才能认清动作，静态回退变空面，HDR/LDR 漂白、接缝、椭圆标记或同一时间线复现不同。 |

#### 设计验收索引

| 门 | 当前能给出的证据 | 施工后仍需取得 |
|---|---|---|
| A1–A2 | §1.1 来源逐行可追，§3.3 可区分的失败输入、替代解和理论时间 | §7.2.2 真人首局、解释原因、换策与无障碍完成 |
| A3–A4 | 四轴、三形态、四种工具路径；B §1.3 和 §3 的三层循环、19 个页面责任 | 跨端断点、撤回和多日复盘轨迹 |
| B1–B2 | 五档高度表及 98 正向、40 边缘诊断、4 个禁配和 3 个旧反例迁移 | 实机字体、像素、真实 computed style 与可点击区域 |
| B3–B4 | §2、§4、§5 的图形、音效、降级合同与 §7 的确定性清单 | 真实 WebGL2、WAAPI、CSP、冷屏、帧差、缺帧与听感 |
| C1–C2 | §6 的预算和 54+10+9 宿主表，§3.4 的 48 种合法净额与测试迁移 | 净减证据、最终包、DOM 行为及原 7 门 |
| C3 | A/B 共用同版 ABI、时序、色板、形态名与迁移切口；本轮只改两份文档 | W4 独立 PR 对同一输入回放，核对无旧路径双播 |

### 7.4　风险与修正后的验收条件

R3 直接修入对应章节。P0 阻断数据、可见性与工程门禁，P1 阻断视觉与迁移签收。下表描述设计修正及待验证条件。

| 级别 | 查到的缺口 | 关闭条件 |
|---|---|---|
| P0 | 产品身份、入口、四特质与壳的 3px 容易重复占高 | §3.2 五套坐标逐项量测，1280 保守余 41px，真实低于 32px 退回。焦点、44px 热区、安全区另验 |
| P0 | 旧测试三个反例变正例，首块解析会命中空变量表 | §1.3.2 逐行确认 39 个原正例、3 个迁移项及新禁配，保留真实 CSS 输入 |
| P0 | 奖励量纲、撤销、全清奖励、过早结束与固定阈值可相互打架 | §3.4 同步迁移 engine、两处渲染和测试，3s 绝不冒充长计时，旧回调不能结算 |
| P0 | 静态图漏算整个 sections 与 mount 请求，估算没有净回收前提 | §6.3 先回收后支出，首个关口达不到则停，同查静态图和无操作请求 |
| P0 | 合同文件能自证存在，外壳控件有条件出现，等级按钮与重置语义混用 | §6.2 以真实操作或像素作证，54 固定项加动态与锚点分开验，抽屉及 waitlist 分支另验 |
| P1 | 多块等重、黄贴浅黄、顶底壳断裂 | §1.3.1、§3.2 连续折带、深色 1px 外缘、8+56px 路由内过渡，逐点实色检验 |
| P1 | 下层样例、双端路径、GL 亮部和时序给执行者留了猜测空间 | §4–5 几何及数值复算，§2 与 B 同版 JUICE/5-R3，W4 迁移前后比收据和时钟 |

**跨项故障注入**

| 风险 | 已写入的决定 | 施工时必须取得的证据 |
|---|---|---|
| 满盘仍能首构或无声无响应 | 两条边、保留条件、实际排演、唯一领域键与跨级谓词 | 完整真值集、撤销、双击、跨视图、迟到收据 |
| 懒加载损失首个输入 / 浏览器拒绝声音 | 同步 arm 与延迟队列，确认后反馈，失败可重试 | 节流加载、无声偏好、挂起、重复 confirm 检查 |
| 错把 35 位塞进一个整数，光丝白化和暖白背景溢出 | 18+17、预乘、亮提取与底色隔离 | 高位格、FBO 强制三档、亮暗缝边、中心窗 |
| Rolldown 提升、误读反向输出、只在合同文本里找到 ID | 闭包去重、双向分层、真实 DOM 逐项激活 | 输出文件图、静态源边、73 项绑定与预算净差 |
| 窄屏和动态文字被飞行穿过 | 轨道实算、八槽优先级、全量文字后备、余量降级 | 360px、1024px、九框竞争、200% 放大与长标题 |
| 旧演出与共用壳冲突、CSP 或合规失守 | 独立端口、单目标、只读投影、原 Turnstile | 4 路由 40 组截图、对话框、条件构建和保护路径差异 |

未来提交的 7 个独立门禁为 `typecheck`、`test:architecture`、`build`、`npm test`、`test:worker`、`worker:bundle:check`、`worker:config:check:deploy`。追加真实预算、可访问性、动效安全和截图。任何跳过、缺证或使用旧提交跑分都不能放行。当前文档阶段没有 v5 的 7/7 结果。

---

## 附录 B：Phase 0 实测数据（已于 `feat/obsidian-cobalt-mecha` @ `06911f8` 实测写回）

> **[SUPERSEDED BY v5.0] 历史记录**　以下完整保留 v4.5 的实测数据、旧文件名和当时判断。旧视觉、旧布局、旧预算上限、安装建议和通过结论均不再约束 v5。历史节号不能用于定位新章节。

1. **全局 CSS gzip 基线**（gzip level 9，`check-bundle-budget.mjs`）：
   - 迁出纯 `/welcome` 块前：`52.46 KB gzip`（`assets/index-CSsfdCl1.css`，321.84 kB raw / Vite 默认级别 reporter 显示 54.68 kB；PR #49 历史上另行报告为 54.41 KB）。
   - 迁出纯 `/welcome` 块后实测值：**`50.00 KB gzip`（`-2.46 KB`）**（`assets/main-_oo8ZE-6.css`）；路由级 `assets/welcome-css-DqJ5yHxh.css`：**`3.22 KB gzip`**（目标 ≤ 12.0 KB，硬顶 14.0 KB）；Phase 1 `/welcome` 首屏 JS：**`160.13 KB gzip`**（`+0.31 KB`）。
2. **`/welcome` 首屏图逐 chunk gzip 明细**（Phase 0 起点，gzip level 9，总计 **`159.82 KB gzip`**，距目标 162.5 KB 余量 +2.68 KB，距硬顶 180 KB 余量 +20.18 KB）：
   - `assets/react-vendor-CGMDEm_C.js`: `76.55 KB`
   - `assets/motion-vendor-CJM8NvLs.js`: `41.20 KB`
   - `assets/WelcomePage-DUEiPWAj.js`: `14.21 KB`
   - `assets/MarketingChrome-C3PqNZ8D.js`: `6.74 KB`
   - `assets/interactionCraft-s6nf4CTg.js`: `6.51 KB`
   - `assets/index-DOT7Nbnr.js`: `4.21 KB`
   - `assets/Seo-CWUDjj8u.js`: `2.84 KB`
   - `assets/BrandMark-DtY3SpYJ.js`: `2.78 KB`
   - `assets/LegalFooter-BEunIPlK.js`: `1.91 KB`
   - `assets/pricingData-BV8pC-sL.js`: `1.02 KB`
   - `assets/featureIcons-HLRJeEIm.js`: `0.63 KB`
   - `assets/wind-CYFvYPmY.js`: `0.55 KB`
   - `assets/rolldown-runtime-DoHqwKmD.js`: `0.52 KB`
   - `assets/plus-CNYB5zTV.js`: `0.15 KB`
   - 懒加载分包基线：`WelcomeLiveDemo` `11.78 KB` / `WelcomeMechaVisuals` `8.11 KB` / `ObsidianCoreWebGL` `5.69 KB` / `ObsidianPrismBackdrop` `5.54 KB`。
3. **§5.4 testid 表与 `e2e/` 选择器复核**：
   - 全量 baseline testid（含 Demo 20 静态 + 7 动态前缀、Hero/核心、Sections、`data-vfx-xp-target="true"`）与 `06911f8` 完全一致，由 `welcomeContracts.test.ts` 固化。
   - `e2e/` 唯一命中的 `/welcome` 选择器：`e2e/scenario-a-ui.mjs:162` 使用 `[data-testid="welcome-launch"]`。
   - 移动视口无直接点击 `marketing-sound-toggle`；无未等待直接点击 `demo-*` 的用例。
4. **`.obs-*`、`--obs-*`、`ObsidianPrismBackdrop` 引用清单**：
   - `ObsidianPrismBackdrop` / `OBSIDIAN_PULSE_EVENT` / `emitObsidianPulse`：仅被 `ObsidianPrismBackdrop.tsx` 自身与 `WelcomePage.tsx:22,61`（懒加载）引用。
   - `MarketingChrome.tsx` 共享：`.obs-header`, `.obs-footer`, `.obs-page`, `.obs-route-backdrop`, `.obs-index-blade`, `.obs-index-code`, `.obs-datum-rule`, `.obs-datum-rule-rev`, `.obs-switch`, `.obs-cta`, `.obs-cta-header`, `.obs-cta-focal`, `.obs-focal-beam`, `.obs-cta-face`, `.obs-stack-micro`, `.obs-stack-tight`, `.obs-stack-group`。
   - `MechaVfxLayer.tsx:541` 共享：`.obs-vfx-badge`（含 reduced-motion 规则）。
   - `FocusPage.tsx:722` 工作台保护：`[data-testid='focus-timer-dial']`（`src/aaa-mecha-redesign.css` L1384–L1542 原地不动）。
   - `PublicPages.tsx` / `MarketingPages.tsx`：零直接 `.obs-*` / `--obs-*` 引用。
   - 其余 `.obs-*`（`.obs-section`, `.obs-strata-*`, `.obs-monolith*`, `.obs-blade-*`, `.obs-demo-deck*`, `.obs-xp-*`, `.obs-latch*`, `.obs-runway-*`, `.obs-focus-*`, `.obs-module-row*`, `.obs-mode-btn*`, `.obs-plinth*`, `.obs-faq-blade*`, `.obs-launch-horizon*`, `.obs-actuator*`, `.obs-chamfer-sm*`, `.obs-cta-sm*`, `.obs-well`, `.obs-console-pad`, `.obs-group-pad`, `.obs-stack-pad`, `.obs-stack-module`）均为纯 `/welcome` 专属。
5. **`preloadRouteForPath` 定义与重定向路径**：
   - 定义在 `src/App.tsx:79`（被 `src/main.tsx:26` 调用）与 `src/AppRuntime.tsx:213`。
   - `src/AppRuntime.tsx` 中 `/` → `/welcome` 重定向（`FirstLaunchRedirectHandler` L318–L323 及 `AppRoutes` L397）直接调用 `navigate('/welcome', { replace: true })` / `<Navigate to="/welcome" replace />`，**不经过** `preloadRouteForPath`。因此 Phase 1 必须同时部署：① `src/App.tsx:79` 等待 `ensureWelcomeStylesheet()`；② 全局 `@layer wx-fallback { .wx-root { opacity: 0; } }` 兜底；③ `WelcomePage.tsx` `useEffect` 调用 `ensureWelcomeStylesheet()` 保障。
6. **`@fontsource/saira-condensed@5.3.1` 实测与回退字体度量**：
   - 包名：`@fontsource/saira-condensed@5.3.1`，授权：`OFL-1.1`。
   - 文件：`files/saira-condensed-latin-700-normal.woff2`，实测体积：**`17,808 B` (`17.39 KB` raw ≤ 25 KB)**。
   - OpenType 原始度量（`upm=1000`）：`hhea/typo asc=1135 (1.135)`, `desc=-439 (-0.439)`, `lineGap=0`, `os2_avg=0.442`, `ascii_avg=0.4373`。
   - 相对 `Arial Narrow Bold`（首选本地回退）：`size-adjust: 89.05%; ascent-override: 127.45%; descent-override: 49.30%; line-gap-override: 0.00%;`
   - 相对 `Arial Bold`（无 Arial Narrow 环境备查）：`size-adjust: 73.02%; ascent-override: 155.43%; descent-override: 60.12%; line-gap-override: 0.00%;`
7. **`ogl` 核心子集**：按 Wave 1 范围暂缓至 Wave 2（P4a）安装与测量。
8. **`featuresData.ts` 8 个真实 slug**：`ai-coach`, `habits`, `goals`, `planner`, `focus`, `workouts`, `nutrition`, `breathing`（注意第 8 项实际 slug 为 `breathing`，§2.5 草案中暂写的 `analytics` 须在 P7 对应为 `breathing`）。
9. **§1.3.1 对比度矩阵实测**：已在 Phase 1 `welcomeContrast.test.ts` 中逐格断言通过。
10. **P2 实测提交 (`0bc752d`, 2026-12-24)**：`MarketingChrome` 44px 响应式页头、亮色陶瓷外壳、`prerender.mjs` 条件字体注入与自托管 `saira-condensed-latin-700-normal.woff2`（`17,808 B` / `17.39 KB` raw）。6 files changed (`+216 / -23`)。
11. **P3 实测提交 (`491363a`, 2026-12-24)**：`WelcomeLiveDemo` 拆分为纯状态机 reducer 与持久化 Focus 时钟（`DemoConsole.tsx`、`XpConduit.tsx`、`useFocusClock.ts`、`FocusMode.tsx`、`HabitsMode.tsx`、`PlannerMode.tsx`；待 Wave 3 P6 删除临时 `*LegacyCanvas.ts` 与 `legacyCanvasMath.ts`）。11 files changed (`+1,943 / -2,057`)。
12. **Wave 2 v3 纠偏最终实测（2026-12-25，基于 `e8b173d` 上游补充修复）**：
    - **5 个底层 Bug 全闭环**：
      - Bug 1：`viewRegistry.ts` 导出 `collectContrastElementsFromRoot()`（同时收集 `[data-wx-section]`、`[data-wx-contrast="true"]` 与未委托的直接 `SECTION` 子节点），`viewRegistry.test.ts` 补齐单测，实测 HDR 合成阶段 `contrastCount: 1` 生效。
      - Bug 2：`fallback/posterFrames.ts` 彻底铲除旧万向环与 6 片装甲瓣，重写为 4 瓣悬浮黑曜石棱柱 + 双层晶核 + 双开弧 + 6 微晶碎片静态帧。
      - Bug 3：`vxCore.ts` 与 `hardSurface.glsl.ts` 落实精确 v3 `u_channelColor`（HABITS `#48F0C8` / `#0B7A75`；FOCUS `#4D82FF` / `#1D4FE0`；LEVEL 冰蓝 `#85C7FF` + 加法过载橙边闪 `#FF6A1A`），消除互补色混合发灰。
      - Bug 4：`stageBridge.ts` 统一导出 `measureMonolithCenterUv()`，供 `CommandCore.tsx`、`holdCharge.ts`、`opening.ts` 实时读取 `monolith-canvas` 屏幕归一化坐标。
      - Bug 5：`CommandCore.tsx` 零派发 `vossan:mecha-vfx`（`MechaVfxLayer.tsx` 零改动）。
    - **包体与资产实测**（gzip level 9，`check-bundle-budget.mjs`）：
      - `/welcome` 首屏 JS：`161.13 KB`（目标 `<= 162.5 KB`，硬顶 `180 KB`）
      - 全局 CSS：`50.09 KB`（目标 `<= 52.5 KB`，硬顶 `55.0 KB`）
      - `welcome.css`：`6.17 KB`（目标 `<= 6.5 KB`，硬顶 `8.0 KB`）
      - `welcome-stage`：`37.58 KB`（硬顶 `<= 38.0 KB`）
      - `welcome-fx`：`1.46 KB`（硬顶 `<= 6.0 KB`）
      - AVIF 海报：`hero-poster-dark.avif` `13.31 KB` / `hero-poster-light.avif` `9.63 KB`（各 `<= 60 KB`）
      - 展示字体：`saira-condensed-latin-700-normal.woff2` `17.39 KB` raw（`<= 25.0 KB`）
      - `welcome-*` `eval`/`new Function` 扫描：`0 hit(s)`；预渲染 `22` 条路由 + `404.html`。
    - **确定性 WebGL2 与严格 CSP 实测**（`wave2-v3-verify.mjs --update-posters`）：
      - `failures: []`；`determinism.exactMatch: true`（`1,268,306` vs `1,268,306` bytes）。
      - 面数与 HDR：桌面 `3,408` tris / `4` Bloom passes / `rgba16f`；移动 `1,972` tris / `3` Bloom passes / `rgba16f`。
      - 阵型角度严格递增：`idle: 8° < habits: 22° < level: 34°`。
      - 橙色像素占比（03 爆发帧）：bright `0.114%` / broad `0.1658%`（远低于 `1.5%` 上限）。 **[SUPERSEDED BY v5.0]**
      - 字体尺度反差：桌面 `113.76px / 11px = 10.34x`；暗色 `.wx-hero-sub` `15.51:1`、`.wx-hero-outcome-detail` `11.33:1`、导航 `12.25:1`；亮色 `.wx-hero-os-tag` `12.91:1`、`.wx-hero-sub` `9.14:1`。
      - 16 项严格 CSP 多路由烟测（`/`、`/welcome`、`/about`、`/pricing` × `1440-dark` / `1440-light` / `390-dark` / `360-dark`）：`0` console/page/CSP 报错、`0` 内联 `<style>`、`0px` 水平溢出；全端触控热区 `>= 44px`（桌面 tab `180x85`，移动 tab `118x68`）。
    - **独立盲审美术总监 5 轮演进与终审得分**：
      - Round 1（基线修补后）：FAIL（Gaming `6.8` / Purity `9.2` / Depth `6.2` / Light `7.9` / Mobile `6.9`，命中 V2/V4）
      - Round 2（深黑曜石与无缝渐变衬底）：FAIL（Gaming `8.2` / Purity `9.3` / Depth `9.0` / Light `8.7` / Mobile `8.8`，0/7 否决）
      - Round 3（高饱和核心与彗星光粒）：FAIL（Gaming `7.8` / Purity `9.3` / Depth `9.1` / Light `8.6` / Mobile `8.7`，命中 V3）
      - Round 4（三态轮廓色彩彻底分离与外圈光粒）：FAIL（Gaming `7.7` / Purity `9.2` / Depth `8.8` / Light `8.6` / Mobile `9.0`，命中 V4 光弧偏心）
      - **Round 5（修正光弧中点精准穿心与耀斑锚点）**：**PASS（5/5 全过，0/7 否决）** — Gaming **`8.8/10`**、Purity **`9.6/10`**、Depth **`9.3/10`**、Light Couture **`8.9/10`**、Mobile **`9.2/10`**。
    - **7/7 CI 门禁全绿**：`typecheck`、`test:architecture`、`build`、`npm test` (`829/829`)、`test:worker` (`241/241`)、`worker:bundle:check`、`worker:config:check:deploy`。

---

## 19 项 EGM 工程闭环表 | v5.0 R3 生效版

旧表 ID 与工程义务逐条保留。旧视觉及阈值凡不再适用均明确标注。这里的“闭环”指问题、设计决策与验证入口一一对应，实际执行结果须另记在 Wave 2–3 对应提交上。

| ID | 执行约束与替代决定 | 定位 / 验收 |
|---|---|---|
| P0-1 | complianceReleaseGate.test.ts 零改动，独立扫可见旧词、SEO 和可访问名 | §4.9、§6.1、V2 |
| P0-2 | verify-dsm 既有边界不改，heroSessionState 在 welcome 根，静态闭包无四包、stage 源无反向页面 | §6.3 图与真实产物 |
| P0-3 | focus-timer-dial 与 .obs-vfx-badge 原样，XpConduit 当选时独占 XP 目标 | §4.1、§6.1 |
| P0-4 | 49+3+2 固定、10 前缀、9 锚点，分阶段查真实挂载，P8 收紧 SSR | §6.2、镜头 14 |
| P0-5 | 路由 manifest、wx-route-css、ensureWelcomeStylesheet、wx-fallback 维持原路径 | §1.4、§6.3、镜头 17 |
| P0-6 | [SUPERSEDED BY v5.0] 旧阶段放宽作废。JS 净线 159.00、内控 160.50，目标 161.80，CSS 52.50/12，stage 34，App 与 Sheet 不动 | §6.3 逐包账 |
| P0-7 | z1/10/35，RO 文档坐标、SSR 守卫、物理 scissor、64/24px 过渡 | §3.2、§5.1 |
| P0-8 | [SUPERSEDED BY v5.0] 保留统一钟、C1 与精确 sRGB，替换旧 HDR 强度，四路径静底提取 0 | §5.5、§7.1 |
| P0-9 | [SUPERSEDED BY v5.0] 六视图、GL 与矢量分工、预乘 64/32、48/24 束保留，日轨替换为双窗折带，35 格 18+17，总计 ≤471 tris | §5.1–5.4 |
| P0-10 | awardedItemXp、focusEndAt、forceCeremony、useFocusClock、FEATURE_ICONS、原表单开关和挑战 | §3.4、§4.1、§4.8 |
| P0-11 | <640 沿用抽屉，壳与各模式、设置、链接热区 ≥44，页脚历史 36 风险须闭合 | §6.2、V7 |
| P0-12 | [SUPERSEDED BY v5.0] 基准 39 正向原样保留，3 旧反例转为合法正向，98 正向色对、40 边缘诊断、4 负例，亮版无暗角与粒噪 | §1.3、§5.5、镜头 05 |
| P1-1 | [SUPERSEDED BY v5.0] 7 个原子关口保留，旧帧扩为 540 主构图加专项镜头，必等 RAF+RO | §6.4、§7.2 |
| P1-2 | OGL 六类历史 14.30 KB，四入口显式命名，缺任一产物失败 | §5.1、§6.3 |
| P1-3 | 本地 Saira Condensed 17,808B，条件预载、AVIF MIME、海报不预缓存 | §5.6、附录 B |
| P1-4 | [SUPERSEDED BY v5.0] 旧固定高度、三步轨道与面积色限退出；五尺寸重新算，保留 d_area ≤.211、16ms、1800ms | §2.4、§3.2 |
| P1-5 | [SUPERSEDED BY v5.0] 原 3+5 改八套均可玩，八个真实 slug，≤14KB、CLS ≤.01，移动先预览 | §4.2、镜头 10 |
| P1-6 | [SUPERSEDED BY v5.0] 历史测试数不作现行宣传，四依据、40/60 价格、32/68 FAQ、末区收束 | §4.5–4.8、镜头 12–14 |
| P1-7 | [SUPERSEDED BY v5.0] 共享壳按实际 Hc 与 z20 粘栏，冷白蓝分层、浅奶白底，双 CTA 同行与自然增高 | §1、§3、§4.1 |

P0 12 项，P1 7 项。批准后从 W2-A 开始。PR #49 不接受来自 Wave 4 的设计系统改动。
