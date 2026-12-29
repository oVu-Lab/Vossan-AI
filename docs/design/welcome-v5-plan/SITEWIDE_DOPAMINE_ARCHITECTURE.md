# Vossan AI · v5.0 R3 | 留一格 · 全站游戏系统与迁移

**施工图 B　Wave 4 公共系统 · Wave 5 公共页与工作台**　　v5.0 R3 · 设计候选 · 2026-12-28

| 适用范围 | 决策 |
|---|---|
| 先决条件 | #49 在指定基准 `feat/obsidian-cobalt-mecha @ 26bbc5d` 上只做 Wave 2、3。后续 PR 从已合入的结果另开。此文件不授权本轮写入任何仓库内容。 |
| 唯一视觉来源 | 同目录 `WELCOME_REFACTOR_PLAN.md` 的 §1 色板、§2 收据/音阶、§5 画布约定为唯一版本。所有像素为 CSS px，时间为 ms，动画值均为上限。 |
| 计分边界 | 仅试用使用 A §3.4 的六个奖额键。正式工作区的 XP 永远读原领域，协同不加 XP。三种构筑只调整真实后续工具与呈现，不改变访问权。 |
| 证据 | 继承 A 的现行源码与行级核对，公共系统接口依据 interactionCraft.ts、sound.ts、useHudIntensity.ts、MechaVfxLayer.tsx。未核对的页面按题定组件名定位，布局、事件、新文件是未来接入要求，需要对应域的真实确认点。 |
| 覆盖口径 | 17 组。01 分别写 MarketingPages 与 PublicPages，09 分别写 GamificationPages 与 LeaderboardPage。04–17 是 14 组工作台能力，15 个独立命名页面各有落点。/welcome 九区由 A 单独负责。 |
| 交付原则 | 壳提供位置、共用色、声音、动效准入。业务只能报告已发生的事实。页面保有原来的表单、导航、数据存储和同意流程。任何渲染故障均可无损回到纯文字与原控件。 |

**后续 PR 必读。** 本期只审 A 的 W2-A/B1/B2 与 W3。W4-A 读本篇 §1.2 与 A §1.3、§6.3。W4-B 读本篇 §2.1–2.4 与 A §2。W4-C/D 读 §2.5–2.6 与 §4。W5 按 §5 的页面编号取对应施工单，先读 §1.3 的确认条件。每次必须复核 §4 的重复提交、撤销、冷加载和回滚。保留试用边界与唯一 owner，不能把五格安排强套到日常业务。

## 1　从一局试用到每天三小时

### 1.1　有限的一天与可以重来的安排

用户面临的问题是“这么多事里，今天先保护哪一段时间”。产品给人的长期变化，应该是会为下一次工作留入口，知道何时停手，隔一段时间自己还能想起来。单一分数无法解释这些差别。每个结果必须回答本人做了什么，后来哪件事用上了它，下次可以保留或换掉什么。用户未要求帮助时不代做决定。

试用把冲突压缩为两窗五齿。真实工作台只借用有限窗口与因果关系。它不把一天切成五份，不要求用户每天学习、运动或打卡。参与方式可选，所有核心业务在关闭构筑、关闭声音、断网和无 AI 密钥时仍按原产品边界工作。AI 服务原本需要的条件不改变。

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

#### 从产品定位进入试用

前门必须使人在两秒内读出 `VOSSAN AI` 和 `Personal growth OS`。四项特质是 Local-first、Free & open source、Your AI key、Optional E2EE。八模块入口只到 #modules，#demo 只延续试排，Launch 始终可直达原流程。在公开营销与建卡页优先保留这条语义关系。不得把试用三秒钟显示为一次真正的学习成果。

**只属于营销页的简化。** 新一轮 Snap 开，初始零片。F 在前，C 在后，前窗剩下的一格由 P 与 R 竞争。P 放在 F 前，R 在 F 前后取本人选择次序。另一张会占后窗留白。错误时 Check 立即示意，不能发奖或挂假钟。Swap 转手动并整窗对调。关闭 Snap 后由用户选择时窗，含 F 的未解盘可 Practice，合格盘仍走 Run。手动 198 个局面中四个解，Snap 能接入其中三个。三片互异等权次序可直接成形的路径从 3/24 到 12/24。所有四片局面仍须主动腾位。等待期间按下的 Check 不能在实现到达时变成 Run。以上数字都不是实访成功率。真人门仅按 A §7.2.2 验证。

**进入工作区。** Snap、picks、手动投影、计分、提示、Undo 栈、试用方法与试用时钟留在 /welcome。只迁公共触感能力和只读结果类型。工作台的 P/F/C/R 需要本人指派与原业务的真实确认，题解和触摸先后都不是正式证据。日常不触发试排 M1/M2 或 740Hz 触音。正式协同额外 XP 恒为 0。

#### 共同几何

欢迎页两段折带在工作台分别表示事先计划与实际落点。带宽与用户预留时间成比例。断口为明确的停顿、待确认的接续点或受保护的空白；没有既定事实时不画。图形是用户能读懂的安排，不能用演示数值填充新账号。单项只在源旁落勾，跨页关联在实际接收面显示最多一条回接，用户打开详情才看全图。

| 部件 | ≥1280 | 1024–1279 | 390 / 360 | 使用规则 |
|---|---|---|---|---|
| 当前日摘要 | 80px 高，最多 4 个读数 | 72px，3 个读数 | 64px，2 个读数 | 阅读和输入优先，不能做永久浮层遮住内容 |
| 回传端点 | 侧栏或页内条 152×48 | 页头 144×44 | 页内 112×44 | 唯一 data-vfx-xp-target，可见才接收路径 |
| 数字预留区 | ≥120×32 | ≥104×32 | ≥96×28 | 极端长数字显示可展开的完整本地化文本，奖字不足则原地替换 |
| 进度条 | 高 8，缺口 2，目标末端 2 | 高 8 | 高 6 | 实色端刻与文字并列，禁用颜色作唯一信息 |
| 列表动作 | 行高 56，首尾 44 | 行高 56 | 行高 ≥60 | 行级主操作与删除、菜单是相邻原生控件，不嵌套 button |
| 内容标题 | 44/48 | 36/42 | 30/36 | Saira Condensed 仅短拉丁文。中文与长标题回落系统字体 |
| 正文与计数 | 16/24 与 14/20 | 同左 | 15/22 与 14/20 | 代码与时间用 JetBrains Mono，其余 Plus Jakarta Sans 与系统字体 |

**工作区几何字典，后文页面按轨道名取值。** 营销、法律、建卡使用公开壳净宽，不扣侧栏。工作台轨道以 AppShell 实测可用内宽为准，不能在业务页再扣一次。

| 视口 | 侧栏目标 / 页面左右 padding | 内宽 W | 十二列 gap / 单列宽 | 二栏净宽，扣 24 后 8:4 | 二栏净宽，扣 24 后 7:5 |
|---|---|---:|---|---|---|
| 1440×900 | 224 / 32 | 1152 | 16 / 81.33 | 752 + 376 | 658 + 470 |
| 1280×720 | 208 / 24 | 1024 | 16 / 70.67 | 667 + 333 | 583 + 417 |
| 1024×768 | 72 折叠 / 24 | 904 | 16 / 60.67 | 587 + 293 | 513 + 367 |
| 390×844 | 0 抽屉 / 16 | 358 | 2 列 gap 10 / 174 | 单栏 | 单栏 |
| 360×800 | 0 抽屉 / 16 | 328 | 2 列 gap 10 / 159 | 单栏 | 单栏 |

比例栏独立计算，不能把十二列自身的 gutter 重复加入。W<840 或任一栏小于页面指定最小宽即纵排。菜单抽屉打开时页面 inert，关闭后回原焦点。手机底部操作尊重 safe-area，正文 scroll-padding-bottom 至少为底栏实高 + 16。日期选择、表格和图例可采用局部可达滚动，页面根不允许横溢出。全部内容在 200% 文本与 320 CSS px 回流时保持可完成。

### 1.2　情境、动作和画质分别控制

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

showcase 属于可玩营销页与建卡确认，daily 属于日常业务，quiet 属于专注、呼吸与正在录音，read 属于法律和纯阅读区。局部 read 继承所在页的正文排版，禁用所有游戏反馈。默认能力 Standard。T3 粒子上限与 A 一致，Standard 展示 36、Overdrive 72、移动再限 36。T1/T2 对应 6/12 与 10/24。强度取能力与情境两者较低值。日常背片 .982 且位移不超过 1px，称号无新增业务事实时不能播放。

- Lite / Standard / Overdrive 对应 minimal / standard / max，遵守 A §2.4。取用户选择、设备上限、情境上限、可见性和可访问性中最严格的结果。Overdrive 不能放大 quiet 或 read。reduce、saveData、低电与 Low FPS 同原 resolver。减少运动最高优先，移除空间运动，语义进度与手动确认仍在。
- 设备降档只改变如何显示。不得把设置里的 requestedLevel 写成降档后的 effective。低电提示解释原因，用户恢复供电后按原偏好重新计算。reduce transparency 用实底，forced-colors 使用系统色、勾和焦点轮廓。声效与画质分别控制。
- 所有页共享光敏守门。全屏闪烁为 0，受限冲击帧仅展示页真实 T3 允许，16ms、间隔 ≥1800ms、面积 ≤13.987%、相对亮度增量 ≤.08、普通波 ≥358ms。daily 与 quiet 不打闪帧，最多动按钮或局部条，标题、输入和滚动容器不震。
- daily 全局 T2 表现至少相隔 850ms，实际关系仍按证据维护。T3 每 30s 至多 1 次，滚动 10min 最多 2 次。第三次及以后进入静态结果摘要。连续停留 45min 后取消环境运动，保留动作反馈，离开 10min 后恢复原偏好。不改积分，不要求用户中断任务。
- 页面隐藏、用户正在输入、IME 合成、拖放、滚动或有顶层对话框时仅静态更新。切回不追播。工作台跨页保持奖励去重记录，路由切换取消在飞效果但不删当日证据边；同一 Planner 日历与列表切换保留。批量导入、同步回放、排序、读报告、按钮连点、刷新和 undo/redo 均不生新边。
- 正式业务的合格完成可以无 XP。此时只显示 “Saved”“3 sets” 等确切信息，永远不从点击、网络成功或写入次数推测分值。重复撤销重做以原业务政策为准，表现层不创造或冲销 XP。跨级依据现有等级前后快照，不能套欢迎页的 500 XP/级。

#### 1.2.1　与 A 同源的主题映射

| 欢迎页 | 全站 | 暗 | 亮 |
|---|---|---|---|
| `--wx-canvas` | `--vs-canvas` | `#070A21` | `#FFFAE8` |
| `--wx-plate-1` | `--vs-plate-1` | `#0F1739` | `#FFFFFF` |
| `--wx-plate-2` | `--vs-plate-2` | `#14234D` | `#DEF5FF` |
| `--wx-graphite` | `--vs-graphite` | `#202E5A` | `#E1E9F8` |
| `--wx-seam` | `--vs-seam` | `#394579` | `#D6B862` |
| `--wx-ink` | `--vs-ink` | `#FFF9EB` | `#12143F` |
| `--wx-ink-muted` | `--vs-ink-muted` | `#C0CFFF` | `#394367` |
| `--wx-cobalt` | `--vs-cobalt` | `#8FAFFF` | `#2339C2` |
| `--wx-ice` | `--vs-ice` | `#58ECFF` | `#00587C` |
| `--wx-ignite-text` | `--vs-ignite-text` | `#FF965B` | `#A62B0A` |
| `--wx-emerald-text` | `--vs-emerald-text` | `#50F4B6` | `#006146` |
| `--wx-gold-text` | `--vs-gold-text` | `#FFDB4B` | `#784700` |
| `--wx-berry-text` | `--vs-berry-text` | `#FF99CC` | `#991056` |
| `--wx-ignite` | `--vs-ignite` | `#FF6A1A` | `#C84306` |
| `--wx-on-ignite` | `--vs-on-ignite` | `#05070B` | `#FFFFFF` |
| `--wx-sun` | `--vs-sun` | `#FFDB38` | `#FFDA15` |
| `--wx-punch` | `--vs-punch` | `#FF7246` | `#FF683D` |
| `--wx-mint` | `--vs-mint` | `#36EDB4` | `#12E7AE` |
| `--wx-volt` | `--vs-volt` | `#3045E5` | `#263BDD` |
| `--wx-on-warm` | `--vs-on-warm` | `#070A21` | `#12143F` |
| `--wx-on-volt` | `--vs-on-volt` | `#FFFFFF` | `#FFFFFF` |
| `--wx-emerald` | `--vs-emerald` | `#36EDB4` | `#006146` |
| `--wx-gold` | `--vs-gold` | `#FFDB38` | `#784700` |
| `--wx-focus` | `--vs-focus` | `#8FAFFF` | `#2339C2` |
| `--wx-guard` | `--vs-guard` | `#0F1739` | `#FFFFFF` |

- 25 对逐名对应。`--wx-edge` 仅属于公开壳，亮 #EEF0EC、暗 #030407，不属于组件色板。旧 cel-shadow 仅作过渡装饰。固定几何 hair / ring / ring-gap / hit / unit / cut / max 分别 1 / 2 / 3 / 44 / 8 / 12 / 1344px。z-field / content / sticky / impact 为 1 / 10 / 20 / 35。运行量 charge、xp、tail 与 seek-progress 为 0..1，dx、dy 为 px。
- W4-A 仅在已迁移工作台根静态提供 --vs-* 字面值，路由测试按 A §1.3.2 检查两份 CSS 的真实值。不能在 `.wx-root` 第一块写 var(--vs-*) 破坏当前 hex 解析。暗/亮正文最低 6.09 / 5.79，实底最差 4.93。亮 sun 在 canvas 上仅 1.31，必须有 1px ink 边和 on-warm。亮 punch 与 mint、暗 volt 各需独立可辨边界。强调色只支持局部正反馈，禁止每行同时铺三色。
- 在 #49，`MarketingChrome.tsx:693–705` 已把根类放在外壳。亮 header/footer 在原 `aaa-mecha-redesign.css:3105–3106` 是 .92 透明度，只有本页封实 `#EEF0EC`，从 8px 实色过渡到 64px 处的 `#FFFAE8`，末区反向。在 W5-A 让 MarketingPages 与 PublicPages 各自用 opt-in 根复用同一过渡；未迁页面保持原壳，不改全局 .obs-*。LegalPolicyPages 保持纯色阅读。/welcome 的 XP 表、3s 定时器、按钮 TestID 与演示 store 永不迁入其它路由。
- A 首屏含 59px 公开壳的 1440/1280/1024/390/360 五档正文 756/620/656/706/678，合计 815/679/715/765/737，余量 85/41/53/79/63px。1280 的实机净空 <32px 退回。360 两轨 y=72/104，最小可点边 44。双窗五格只属于 /welcome，工作台按实际内宽重排。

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

### 1.3　三层循环的真正奖励

| 层与节奏 | 用户选择什么 | 条件与成本 | 看得见、用得上的回报 | 主动退出 |
|---|---|---|---|---|
| 微观，单次真实操作 | 这一件事下一步怎么做 | 每次只提交一个原有动作。分清草稿、等待、确认与失败 | 按下先回弹，保存成功再给 140ms 短带。结果落在真实对象上，失败不掉分 | Esc、取消、撤销。无障碍静态结果完全等价 |
| 日级，跨页面延续 | 选择一个已有对象、一种想试的方法和想保留的空间，或什么都不选 | 每天最多钉住一个要观察的案例。它可以横跨工作台多个页面，只接有关事实。换目标不转移旧证据 | 计划和实际叠在同一纸带。因果边接通就留下入口，日终只保留一种下次可用的做法 | 可以跳过结算、把空档用掉、改期或休息，不清历史，不追责 |
| 长线，7 个自然日观察、4 个周期回看 | 留下、替换或删除一个本人确认有用的方法 | 按可比情境看证据，空日不填零。复盘只让用户试改一个变量 | 一套自建可编辑方法库、一句本人写的接续提示、上次与本次的可见差异。可直接复用入口 | 关闭个性化、忽略、暂停、清理本地记录。不强制参加下一周期 |

#### 1.3.1　工作区如何继承五格游戏

先有真实目标，再给工具。首页提供可跳过的 `Make room` 行，用户从已有任务、目标、训练或练习选一个 root。在原有计划中标记一段预备时间，一段要真正投入的工作，再明确留下一段可用空间。时间取自本人选定的日程，可用窗口可以长短不一，不要求创建日程。没有日历关联时仍有普通记录和工具，但不推测留下了空档。预留不锁业务；临时占用只会改变说明。不开启构筑始终可用原工作台。

- **两处工具位**是本次想观察的两个关系。选择 Prime+Retrieve、Retrieve+Pace 或 Prime+Pace，分别代表 Echo、Rhythm、Return。三种都能手动打开所有工具。选择只改变首页最近入口、专注前后出现的那一行与回顾问题，不自动创建任务或发通知。若未选择，不创建 Episode，不主动推选一种人格，不判断失败。
- **机会成本**来自真实可用时段与一次只在两个时机提示。用户想优先回想时，系统保留“先答再看”；留给节奏时，不在专注开始前塞规划表。若三个关系全有证据，按本人事先选的两条路呈现，第三项保留在普通记录中。没有“第三条全收更强”或后台改选得分。
- **约定时间**以工作区既有 dayKey + 时区快照记录。A/B 对应本人明确安排的中断前后或下一次明确的进入。可跨午夜，事实用原域时间；日账归最初 root 的 dayKey，日历和实际分钟留在真实发生日。运行中的长期任务跨日不掐断，计划外输入不触发推断。一条事实只能关联同一个案例中的一个节点。新案例不会吞掉历史。没有候选时不用虚构路径。
- **保护留白**来自用户明确划出的正时长区间 [l,r)，创建案例后、开始 F 前确定。预留能在预先声明的 A 或 B 窗口内，不能与工作块、来电等既定不可用区间重叠。结算前读原日历或本人明确确认的完成记录，窗口结束后用户确认这段留白仍在才使 reserved=true。忙碌区间满足 `start<r && end>l` 即相交，端点相贴合法。数据未知、取消、冲突、被占用或仍在未来均不画已守住的切口。没有日历数据时用明确记录的区间、手动确认及来源标签，不虚构“检测到休息”。R 是主动照顾，不能用空白自动代替。用户仅选 1 分钟亦按真实长度展示，没有官方推荐的医学时长。
- **日级能力**为方向、深入、回想、照顾四个证据位。每个案例每种最多一位，按真实 P、F、C、R 事实置 1，归零需真实撤销或删除。营销向量按试排格数，正式按可追溯的位，禁止比较两者大小。四个分量不相加、不转成公开分数，也不根据饮食量、训练重量、消费或登录时长给人格评级。

| 节点 | 最小事实 | 必须相关 | 显示与无数据退路 |
|---|---|---|---|
| P | 用户保存了具体下一步，带 root 引用且未被撤销 | 发生在所选 F 开始之前，F 启动时明确携带其 id | Aim。只在纸带开头显示一片，草稿和纯分类没有 P |
| F | 一次完成的有边界的投入，真实专注、原有演练回合或整场训练 | 本人选给该 root。有真实开始和完成记录，不能将录入一组或点击开始写成完成整场 | Depth。结束后才入位，运行中只显示真实 q |
| C | 另一次明确回到该对象，不看原结果先写一句或选一项回想后确认 | 引用已完成 F，发生在本人明确登记的中断之后，并是接续界面的首个实质操作。先点看答案的这次只作阅读 | Recall。只需完成标志，答案留原域，不断言正确率或记忆提升 |
| R | 已有的主动休息、呼吸完成、本人确认的一次恢复活动 | 与 F 同一计划窗显式关联，紧邻其前或后，不夹另一个已安排的工作段。无运动或医疗评价 | Care。允许选择手动声明并可撤回，不能凭没有操作就推定 |

**三种关系。** Prime 要求 P 的下一项工作是这次 F，绑定发生在开始前；Retrieve 要求 F 在 A、回想事实在 B 且本人先回想；Pace 要求已选的 R 和 F 属于同一个窗并相邻。三者都要求同一个 workspace、case、root 与可信实体版本，绝不按“前后几秒”连线。情境等级与四个轴是不同维度。若应用确无确认点，本模块在 W5 只展示静态工具，不能合成完成事件。

#### 1.3.2　证据投影与事务边界

纯投影建议由应用层单独持有。下列输入是适配器校验过的最小投影，不能由页面直接提交 boolean 领章。以真实现有命令为权威，不改原奖励器。W4 只给形状和可注入端口，W5-C 才允许真实数据绑定。

```ts
type Role='P'|'F'|'C'|'R'
type Pair=3|5|6
type Fact=Readonly<{
  id:string; tx:string; revision:number; scope:string; episode:string; root:string
  role:Role; window:'a'|'b'; start:number; end:number
  binds:string|undefined; active:boolean
}>
type Episode=Readonly<{
  scope:string; id:string; root:string; dayKey:string; pair:Pair
  chosenAt:number; focusId:string; gap:readonly [number,number]|null
  picked:Partial<Record<Role,string>>
}>
type Checks=Readonly<{
  nextWork:boolean; resumedFirst:boolean; contiguous:boolean
  gapHeld:boolean; userClosed:boolean
}>
function derive(e:Episode, facts:readonly Fact[], check:Checks) {
  const at=(role:Role)=>facts.find(x=>x.active && x.scope===e.scope &&
    x.episode===e.id && x.root===e.root && x.role===role &&
    x.id===e.picked[role] && x.end>=x.start)
  const p=at('P'), w=at('F'), c=at('C'), r=at('R')
  const valid=!!w && w.id===e.focusId && w.start>=e.chosenAt && w.end>w.start
  const a=valid && !!w && !!p && p.end<=w.start &&
    w.binds===p.id && check.nextWork
  const b=valid && !!w && !!c && c.binds===w.id && w.window==='a' &&
    c.window==='b' && w.end<=c.start && check.resumedFirst
  const d=valid && !!w && !!r && r.end>r.start && r.start>=e.chosenAt &&
    r.binds===w.id && r.window===w.window &&
    (r.end<=w.start || w.end<=r.start) && check.contiguous
  const edges=((+a + 2*(+b) + 4*(+d)) & e.pair) as LinkMask
  const reserved=!!e.gap && e.gap[1]>e.gap[0] && check.gapHeld
  const fit=valid && edges===e.pair && reserved && check.userClosed
  const form:Form=!fit?'none':edges===3?'echo':edges===6?'rhythm':'return'
  const axes:Axes=[Number(!!p),Number(valid),Number(b),Number(d)]
  return {edges,reserved,form,axes}
}
```

四轴分别计已绑定的 P、已证实的 F、已证实的 C、已证实的 R。C/R 的资格在 pair 遮罩之前算，未选的有效事实仍在本次来源明细，但不点亮第三条边。P 在本人选择生效时可单独展示。F 若被冲销，依赖它的 C/R 从本案例撤下，普通记录原样保留。已选轴与实际日历不互相改写。

输入约束与故障处理如下。

1. 以原身份、权限、版本和活动状态为准，每个事实保留唯一最高有效 revision，缺少可比较版本、索引歧义或同 tx 被分成两个角色时拒绝重复。ID 不依赖页面元素。事件发生的 UTC 毫秒用于区间，页面单调时间用于播放，两者绝不相减。用户选择计划时先创建 focusId 引用，即使 R 先完成也能引用它。P 可以来自此前已保存的真实动作，但必须在启动前主动绑定。R 可早于 F，须在 chosenAt 之后且自身时长为正，不能回填已经结束的时段。C 必须为完成后另一次本人发起的动作。所有时段以工作区的原始 UTC 端点判定，来源存储精度不足而顺序不明确时不猜。未激活、已冲销、没有开始记录的 C/R 仅显示本模块原文，不能进入投影。
2. 事实必须完整落入指定可用窗，或是用户明确保留的非计时 P；跨不可用段的 F 只能展示原域分钟，不能作为本次时窗证据。`nextWork` 由同 root 的已选节点次序与启动时记录的 P 引用共同判定，剔除未使用时隙、日历中断和无关事项；若 P 后先排入 R 再 F，不能视为 Prime。`resumedFirst` 取自明确 leave/resume 两次命令以及 revealAt、attemptAt 的顺序。`contiguous` 取自原计划的排序与相邻索引，重叠、顺序不明或前后插入另一已选动作均不成立。`gapHeld` 依 §1.3.1 检查真实时段和主动确认。R 与留白必须是两个不重叠的区间，F、P、C、R 均不能被同一时段重复抵付。`userClosed` 来自本人当次的“收好今天”，不得后台触发或用本地午夜模拟。提交前重读最新版本。
3. 先写原域，失败不送事实。投影层以 (scope,sourceId,revision) 去重，按 (scope,episode,root,role) 只保留本人明确选中一条。同一笔在 Planner、Dashboard 与 Goals 出现只计一次。跨标签实现依托原持久层的串行事务或对单记录 revision 的比较交换。原域与摘要不能同一事务时，用可重建只读投影和稳定事件键恢复。崩溃后从原域重建，未知状态不发奖励。没有可用的跨标签仲裁时，只在来源页确认，跨页庆祝关闭。
4. 已消费键中 `edgeKey=(scope,episode,bit)`，`fitKey=(scope,root,dayKey)`。边首次出现且由本次主动确认产生时 fresh=edges & ~ever，持久去重后才可交 T2；第一次真实收好且 form 非 none 才可能 firstFit。被静音、冷却、减动、隐藏抑制也要标已见。改期、重载、恢复、同步、查看或撤销重做只修正静态投影。新增案例与新 root 不得绕开每日最多一次构筑大演出。源交易的 XP 只取原快照；仅收好、绑定、选择工具、恢复留白的 before=after，无额外域奖励。
5. 一个案例一旦开始 F 就冻结 pair、root 与已约定的空档版本。反悔可停用案例或改成普通记录，不影响工作进度。新计划明确由用户另起，不能把先前 F 重挂到新 pair。若撤销已存 P/F/C/R，按有效集重算相连边、有效形态与工具建议。本人另存的文字可保留但标“源记录已变更”；再确认前不写成有效。用户删除源数据时同事务移除引用与派生摘要，口令、会话内容、餐食和健康正文绝不复制。
6. 形式化隔离：每个工作区、每个时区日最多一个当前观察案例，可有已归档案例；档案不相加。入站路由不能把 demo:epoch 映成正式 scope。关闭构筑或只读则完全绕过证据订阅、历史写入与追踪。只选本次试用时仅在内存接本人显式指派的记录，不订阅历史，不持久化，不跨重启恢复。无条件保留原有功能。不存在靠点满一排控件就“建成一个我”的路径。

**可复用的接续入口，W5-E。** 由原页面组合层承载，不能在设计系统组装业务决定。本人明确结束第一窗且完成 F 后显示一条 `Leave a cue`，按下只记录 leave 和所选对象。再次从该对象点 `Resume` 建立新的 resumeId。可跳过的回想区先于历史结果，单个 44px 按钮 `I tried to recall` 或用户主动输入的本地答案经确认才记录 attempt。第二个 44px 控件 `Show previous` 随时可看，优先于 attempt 则这一轮不产生 C。每个 resumeId 只取首次操作，刷新、跳过、切标签、返回揭示、网络重试都不能改写顺序。若没有真正离开第一窗或尚未进入第二窗，手动工具仍可用，不能产生 Retrieve。默认不储存答案、录音或反馈正文。若 UI 无法保证先答后看，降为只读历史。

`resumeId` 由 episode 内单调序号生成，首次命令保留不可变动作标志，使用同一事务内 seq 处理同一毫秒，先看后答不能通过新建 resumeId 重新争取同一 F 的首次资格。Daily 回顾再确认时只能从该事实投影。明确回想只表示本人声明已尝试，不推断知识掌握。

#### 1.3.3　日终收束与跨日修复

| 状态 | 进入与离开 | 反馈与权限 |
|---|---|---|
| 未选 | 原工作区首次或用户跳过 | 保持真实空态。仅可主动选一个对象，不出现空奖杯、红点或过期提示 |
| 已计划 | 路线、预留和来源确认 | 可改工具对，空档仅虚线。明确提供“不安排”。安排不发奖 |
| 进行中 | 用户开始 F | 立即进入 quiet；离开页面不弹出任务提示，外页完成静态入账，不追播 |
| 可接续 | F 到期或完成，返回原页 | 只推荐一个下一步，间隔一晚也可从所存提示恢复。若启动已错过，无失败文案 |
| 待回顾 | 用户主动点 Review，不定时推送 | 逐条核对事实、真实预留与“下次留下什么”。拒答可保存普通记录 |
| 已收好 | 对当前版本提交一次，按钮变 View，不再可重复提交 | 只保留一枚实际形态或一条普通摘要。没有预留也能收好。T3 受每日与全局两重上限 |
| 休息 / 稍后 | 主动暂停或没来 | 休息日不进入分母，不损失权益，不自动补签到。回来时可继续、换短版本或不恢复。真实历史按原记录显示 |

日终面板桌面宽 min(584,W)、内边 24。手机为流内展开，宽 W，内边 12。标题 32，间距 12，计划/实际两行各 28、间距 8，依据项最多两行各 ≥44，预留确认 ≥44、下次入口 ≥48、收好与跳过各 ≥48，行缝 8。移动主按钮独占一行，禁止按错。默认折叠，不挡其它工作。活动中不自动弹。休息是一种排程选择，不伪造额外证据。若旧业务有 streak 或保护道具，保留实际计数及原确认。R3 另给可选“下一次从这里继续”书签，只改变提示，不改连续天数或扣道具。

#### 1.3.4　长线构筑不用堆分

- 周期按用户选择的当地周起点分七个自然日。统计每轴的有效天集合 `Dᵢ`，每个真实 dayKey 每轴最多一次。展示“最近 7 天中有 2 天留下接续提示”与对应来源，不给不可比的百分比。不参与的日子不显示为失败。用户主动设定的可用日才可作为分母，存在明确休息或未启用的日子排除。分母为 0 直接显示 `No schedule chosen`。纸带只用有证据的格，不画虚构曲线。
- 输出由本人选择的一项变化驱动。Echo 把自问卡移到下一次先打开的位置；Rhythm 保存本人偏好的休息在前或在后；Return 保存本人同意的下一步提示。三种方法可直接选、编辑、互换或删除，不要求先集齐徽章。每个 root 默认最多一条活动入口。旧方法可在历史中主动复制，复制不自动写入新任务、日历、训练或提醒。
- 周回顾仅在主动打开时展示。上方 52px 为“我想再用一次的安排”，其后同一 root 的两次记录各 72px，中间留 12px 给差异，底部三项 Keep / Change one thing / Skip。手机纵排每项 ≥48。只改选择的一个字段（工具对、预留位置、提问或提示文字），其它值保留，可撤销。没有上次就显示一个样本。单周两次记录只作来源回看。汇总对照另用本地滚动四段，每段 7 个自然日。设今天为 d，前两段 [d−27,d−14] 对后两段 [d−13,d]，首尾都含。只有启用覆盖满四段、同一 root、相同口径、每半至少 2 条有效记录才显示。当天尚未收好的案例不入本次，标明截至时刻；跨日窗口平移一天，删除过期明细，不额外留历史原文。只作描述，不把成长归因于某次动画。
- 连续两次相同 (root,form) 后，从第三次起同形态只表现为 1px 刻口和完成文案，直到用户主动更换方案且有新的事实。两次以主动收好的有效案例计算，不按日历连续，休息不重置。变化来自工具顺序、下一步和反馈内容。绝不随机掉落、不拉高亮度、音量、门槛或奖励频率。T2 同一 episode 同一 bit 一次，T3 任意两次间隔 ≥30s，滚动 10min ≤2，构筑 T3 每个当地日 ≤1。压掉的演出不排队。
- 设置提供 `Show progress only`（隐藏 XP、称号、粒子，保留正常成果）、`Keep cues on this device`（默认关闭，明确同意才保存）和 `Clear saved methods`（确认范围后只删派生内容）。不得用不断弹出的启用提示衡量参与。用户自行输入的下一步可单独删除。周回顾离线可用，不依赖向远端发送记录。

#### 1.3.5　三条同样成功的长期路径

| 例子 | 可追踪过程 | 结果与反事实 |
|---|---|---|
| 学习 · Echo | 周二给本人已有的课程任务明确下一步 P → 选它完成 F → 离开后回到该任务，在看笔记前主动写一句 C → 确认保留的 5 分钟 | 1+2，轴 [1,1,1,0]。下次先问再看。先看答案则仍保留实际专注，不画提取边 |
| 训练 · Rhythm | 完成原训练 F → 结束后本人确认同窗 R → 第二窗先记一条技术回想 C → 确认空档与收好 | 2+4，轴 [0,1,1,1]。可保存休息提示。营养记录只是自选背景，不能替代 R，体重和热量无奖励 |
| 忙碌日 · Return | 先写下一步 P → 被打断 → 本人回到同一对象完成 F → 同窗主动休息 R → 确认预留 | 1+4，轴 [1,1,0,1]。下一次打开这个对象显示接续提示。改期只改状态，不让用户偿还漏掉的天数 |

反例：同一天另一个 root 的一次练习、一次签到与一次看报告，即使接连在同一秒内发生，也没有任意一条关联。原领域若确有 XP 必须照常入账。

#### 1.3.6　同一天的可重现实例

本地固定样本只供施工，不出现在新用户工作区。设两窗为 [09:00,09:30)、[10:00,10:15)，中间是不可用区间。08:55 选一个既有课题、Echo、预留 [10:10,10:15)。09:00–09:05 在 Planner 确认 P，09:05–09:30 在同一 root 完成有边界的 F。示例取 25 分钟，实际预设不同则依原时长相应移动窗口与端点，绝不加时或改钟。10:00 明确返回并先完成一次回想，10:02 才打开旧笔记。10:15 后本人确认保留，再收好。

| 时刻与来源 | 轴 / 边 | 画面与资格 |
|---|---|---|
| 保存 P | 1000 / 0 | 一段 12px 的入口，只有原业务确认。四位按 Aim、Depth、Recall、Care |
| 完成 F | 1100 / 1 | Focus 本次只走 quiet 的结算节奏。Prime 与结果在同一行，回 Dashboard 不追播 |
| 确认 C | 1110 / 3 | 当前有效 fresh=2，若 daily 可见才播放 420ms 的回接。用户若先看笔记则留 1100 / 1 |
| 确认空档 | 1110 / 3 | 仅将切口内 5m 改实线，仍无形态，未收好不发 T3 |
| 主动收好 | 1110 / 3 | 首次且符合预算才呈现 Echo。下次本人选这条方法时，先出现 44px 回想入口。未选择保存则说明仅本次有效 |
| 占用最后五分钟 | 1110 / 3 | 若本人更正预留被用掉，撤下有效形态，仍可手动使用回想工具。更正回来只修状态，不补播 |
| 第三次同法 | 按当次事实重算 | 即使是三周后也只留静态印记。更换工具在下一次投入前生效，不能更改已经发生的事实 |

**日级图形落点。** 回顾的两行时间带分别是约定和实际。每个时窗内以真实时间比例定位，去掉不可用段长度，仍标明真实起止和中断时长。以可用宽 W₀、间距 16、可用总时长 M 定义 s=(W₀−16)/M，每窗内坐标为本窗起点加距窗首的分钟数乘 s。各时窗独立裁切，跨窗投入在第二窗显示续接标且累计分钟按原域单笔统计。实际 F 若跨过声明不可用区间，保留原域进度，但不再认定为窗内 F。最小段若窄于 2px，映射到 1px 短刻和文字列表，不夸大持续时间。每条带外保留 44px 的详情按钮，不在时间线上塞小型触点。没有时段时只用来源与下一步文字行。

## 2　Wave 4 | 公共系统的增量迁移

### 2.1　文件与依赖

下文 D=`src/presentation/design-system/`，W=`src/presentation/marketing/welcome/`。AppShell、业务页及现有原语按原定义文件定位，不创建第二个同名入口。所有 + 为计划新增，~ 为后续增量适配。测试与模块同目录。先引入兼容接口，再换调用者，最后移除可证实未使用的分支。

| 文件 | 本次迁移动作 | 对外保持 | 验证与失败回退 |
|---|---|---|---|
| + D/juice/tokens.css | 实现 A §1 的 25 对 --vs-*，只在已启用系统根按亮暗声明，标明 focus、guard、on-warm、on-volt | 原 --wx-* 两主题首块保留字面值，与 --vs-* 一一等值，旧 --obs-* 不全局覆盖 | 98 正向、40 外缘、4 禁止组合及 25 键一致性、强制颜色、无色彩闪跳。关 tokens 开关即恢复旧表 |
| + D/juice/types.ts | 迁 W/juiceTypes.ts，导出 Tier、Context、Tone、Level、Phase、Heat、Form、Axes、LinkMask、Weave、Pt、Proof、Receipt、Policy、Frame、Clock、CueSink、Juice、Ports，工厂函数及其类型从实现叶提供 | W 原路径 type re-export，不引入运行时代码 | 对现有 fixture 做类型与形状核验 |
| + D/juice/engine.ts | 迁 W/fx/comboEngine 纯核心，接收不可变 Weave，应用情境时间上限 | 同一个 createJuice；不认识路由、组件、账户或 XP 写入 | 同收据序列逐帧比较 before/after/heat，失败切换旧 sink |
| + D/juice/timing.ts | 从 W/fx/microChoreography 迁命中、尾条、冷却与闭式阻尼函数 | A 的时钟语义、stepTo 秒边界、内部 ms | 0、16、24、32、184、196、250、370、850ms 前后取样 |
| + D/juice/placement.ts | 从 W/fx/feedbackLayout 迁浮字避让，输入 CSS px 与排除矩形 | 非 DOM 纯函数，页面无需知道后端 | 键盘目标、弹窗、RTL、窄屏、滚动与 9 框竞争 |
| + D/juice/clock.ts | 迁可寻址调度器，页面可注入业务时钟，verify 驱动仍归原路由 | 不加生产 window 全局 | 丢帧跳时、页签休眠、effect 清理与重挂 |
| ~ D/interactionCraft.ts | 保持原公开函数；把新控件需要的预设作为叶级导出，降低 barrel 提升 | 旧触摸、悬停、roving、session 草稿、恢复滚动与方向语义 | 真实 pointercancel、竖向逃离、键盘/触摸去重、原页回滚位置 |
| + D/juice/useJuiceAction.ts | 组合按下/松开/取消和锁定，传递 source、origin、手势序号 | 只提供 input，不能在 hook 内结算业务 | 两次 render 仍一次操作，离开/失焦清 capture |
| ~ D/sound.ts | 单例音频端口、同步解锁、统一偏好，旧 cue 走兼容路径 | 11 个 cue、两个偏好事件来源、hook 形状和调用签名不变 | 无授权、后台恢复、存储失败、旧新路由交接无双声 |
| + D/juice/audioLadder.ts | 迁 W/fx/audioLadder 的奖励频率和 ADSR，统一 120/180ms 节流。740Hz 单触音归 D/sound.ts 轻端口，主增益也只归该端口 | 仅通过 CueSink 接 context，拒绝后台补播 | 双声道叠峰、mute、dispose 和第一手势 |
| ~ D/useHudIntensity.ts | 复用 resolveHudIntensity 与现有信号；把写 dataset 的副作用收敛到一个 owner | 维持 level、requestedLevel、cappedReason、paused、effects；旧独立使用有回退 | 设备上限、媒体变化、visibility 与同时挂载测试 |
| + D/juice/provider.tsx | AppShell 路由范围的 policy、单目标、单 renderer、单事件事务去重 | 低频 Context，只发布能力变更；实时读数用外部快照选择器 | 路由 100 次切换的监听器、计时器、画布数量 |
| + D/juice/targets.ts | 注册、测量、可见性排序，唯一 XP 属性与回退候选 | 保留 data-vfx-xp-target、hex-momentum-reactor、sidebar-xp-card | 移动侧栏收起、双栏与无目标 |
| ~ D/MechaVfxLayer.tsx | 切出兼容入口，保留原 portal 和事件，按策略启用旧版或新后端 | mecha-vfx-layer、.obs-vfx-badge、MECHA_VFX_EVENT、MECHA_REACTOR_SURGE_EVENT 原样 | 未迁页面仍有原反应，已迁页面单次绘制 |
| + D/juice/canvas2d.ts | 池化二维轨迹、缺口和收据弧，采用新主题与预乘等效 source-over | 只依赖画布、时钟和 Frame，回退到静态读数 | 前后台、低配、不支持 WebGL、离屏销毁 |
| + D/juice/renderPort.ts | 规定渲染适配协议与尺寸，在壳中接入可选 GL 端口 | 设计系统不静态导入 OGL 或营销模块 | manifest 反向依赖为 0，工作台首屏无欢迎页包 |
| ~ D/HudPanel.tsx | 增 open、rail、quiet 外观选项，原 props 全保留，去掉默认装甲依赖 | 旧 variant 仍保留原 DOM 与 ref | 旧 UI 开关关时不变，新 UI 不出现嵌套盒 |
| ~ D/hud.tsx | 组合进度、读数、状态说明和折带。确保 progressbar 有名称、值与文本 | 原命名导出与测试属性不变 | 屏幕阅读器只读到一个进度和一次结算 |
| ~ D/primitives.tsx | Button、IconButton、Tabs、Field、Sheet 只增加可选 input 连接与 44px 密度规则 | 原 ref、asChild、disabled、loading、type、原生 form 行为照旧 | submit 一次、禁止嵌套控件、边界和焦点清楚 |
| + D/juice/FeedbackSlot.tsx | 固定接收区，数字等宽，状态合并播报，渲染失败时保留读数 | 页面仅声明一次宿主；读屏文本不在 aria-hidden portal | 600ms 批量、优先播报升级、切页停止 |
| ~ 现有 AppShell | 放置策略 owner、目标、单 sink 与异常隔离，静默/阅读路由显式收束 | 保留原路由、Provider 顺序、导航、工作区、登录与同意链路 | 局部关闭新反馈不会卸载业务页或重置表单 |
| ~ 现有 MechaArmorClamps 定义与消费点 | 降为装饰性兼容 adapter，逐页迁入开放行和 1px 切口 | 初期保留尺寸占位、旧 props 和导出 | 无调用再移除实现，删前回归焦点、测量和锚点 |
| ~ W/fx 与 W/clock 等兼容入口 | W4 通过薄适配接回同一套内核，demoSession、视图与 stage 保留在欢迎页 | /welcome 不 import 整个系统 barrel，不新建第二个 store | A 的全矩阵、首屏内控 ≤160.50 KB、声画时间线同值 |

文件迁移采用先搬纯函数及 fixture、再由旧路径重导出、最后替换调用者的顺序。同一提交不能同时运行两份时间线。Wave 4 不把 data、文案、试用奖励或演示计时带进工作台。

### 2.2　交互原语的实际接线

| 当前接口与数值 | v5 使用方式 | 禁止事项 |
|---|---|---|
| MECHA_SPRING_SNAPPY 420/32/.8 | 普通按钮、行级确认 | 不给表单或页面整体套弹簧 |
| MECHA_SPRING_DETENT 520/28/.65 | 预设、日期、选中缺口 | 不把滑过的每个刻度都视为提交 |
| MECHA_SPRING_DRAWER 380/34/.85 | 非减动的设置抽屉 | 不改变原 Esc、返回焦点和背景隔离 |
| createPointerClickDeduper() | 仅当 pointer 路径已提交才 markPointerHandled()，consumeClick() 为 false 即拦截随后合成 click，无合成 click 时在新输入前 reset | 普通按钮以 click 唯一提交，禁止 pointerdown 再加 click 双写 |
| usePointerScrub / resolveScrubIndex | 捕获后预览，竖向离开 72px 或 cancel 恢复初始值，松手确认 | 原 onSelect 在移动中可多次调用，先写临时 draft，禁直连存储、音阶或 XP |
| useHoverIntent / isPointInHoverTriangle | 90ms 进入、120ms 退出、邻项 45ms，安全三角 padding 8 | 触屏首点直接预览或执行明确按钮，不模拟 hover |
| useRovingTabindex / resolveNextRovingIndex | 标签页方向键、Home/End；昂贵预览 activateOnFocus=false，Enter/Space 激活 | 完成任务的独立按钮不能因箭头移动直接完成 |
| useHorizontalSwipeGesture / triggerMicroHaptic | 保留原阈值与取消语义，detent 只播一次 | 已由 scrub 发出反馈时宿主不再振，禁止自建无限振动 |
| useSessionDraft / useScrollRestoration | 现有路由继续独立保存。滚动恢复期间暂缓量测，结束或用户滚动中断后重测 | 新奖励不能重置滚动或覆盖滚动旧值；不把用户密钥写入草稿 |
| resolveRouteDirection / useDelegatedHardwareSurface | 保留未迁页；新根用 opt-in data 属性和受限委托，一帧一次读写 | 老选择器命中的表面和新反馈不能同时控 transform 或压下态 |

```ts
import type {Frame,Policy,Juice} from './types'
type RoutePolicy=Pick<Policy,'ctx'|'phase'|'allowCompletionSound'|'allowHaptic'>
interface Surface {
  key:string
  el:HTMLElement
  role:'summary'|'reactor'|'sidebar'|'inline'
  visibleArea:number
}
interface FeedbackRenderer {
  mount(host:HTMLElement):void
  resize(cssWidth:number,cssHeight:number,dpr:number):void
  present(frame:Readonly<Frame>,avoid:readonly DOMRectReadOnly[]):void
  pause():void
  dispose():void
}
interface FeedbackOwner {
  register(s:Surface):()=>void
  setPolicy(p:Readonly<Policy>):void
  commit:Juice['commit']
  input:Juice['input']
  charge:Juice['charge']
  reset:Juice['reset']
  dispose:Juice['dispose']
  bindRenderer(make:()=>Promise<FeedbackRenderer>):()=>void
}
```

`Receipt`、`Frame`、`Tier`、`Tone`、`Policy`、`Ports`、`Clock`、`CueSink` 与 `Juice` 由 A §2.1 唯一定义。业务示例 event 名是本地适配标签，不增加远程协议。一次操作按下只调用 input，滑动进度交给 charge。已确认的本地命令或服务端回执进入业务状态后，在**唯一写入边界**构造 commit。无权改 reducer 的页面只订阅现有 action 的确认结果。不能通过比较 React 两次渲染的 totalXP 猜测是谁完成了什么。

#### 2.2.1　唯一的 ABI 与迁移切口

下方为 A §2.1 的同版合同，Wave 4 迁移到单一实现后两处只做编译期引用。保留 `comboEngine.ts` 路径仅为兼容。任何适配器若重新引入按点击速度计数的状态字段，直接退回。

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

实际选择顺序与 A §2.1 的 select 一致。对校验后的收据，负差一律无奖励；真实 milestone 或 qualified 且 firstFit 选 3/fit；其余 qualified 且 fresh 非零选 2/link；其余 qualified 选 1/pulse。余下为静态读数。T4 只映射持续操作。read 不挂 owner。热度只表示这次反馈的能量，结束即归 idle。

| 原文件 | Wave 4 真实目标 | 迁移验收 |
|---|---|---|
| W/juiceTypes.ts | D/juice/types.ts | 单一类型身份。旧路径仅 export type，避免通过根 barrel 引入运行时 |
| W/clock.ts | D/juice/clock.ts | now/schedule/registerVerifySeekable 保持毫秒，stepTo 的秒只在路由边界转一次 |
| W/fx/comboEngine.ts | D/juice/engine.ts | createJuice(ports,initial)，更换注入，不改变一笔收据的时序与资格 |
| W/fx/microChoreography.ts | D/juice/timing.ts | 迁纯时间线。双窗专有控制点、开场、holdCharge 的 DOM 绑定留路由 |
| W/fx/feedbackLayout.ts | D/juice/placement.ts | 迁扫掠避碰；视图测量与 stageBridge 原位 |
| W/fx/audioLadder.ts、W/audioPort.ts | D/juice/audioLadder.ts、D/sound.ts | 一次迁走包络与上下文所有权。旧入口转发，删除旧私有 context 的创建，不同时启两条链 |
| W/stage/*、W/demo/*、W/blueprints/* | 留在营销目录 | 不从设计系统静态导入，唯一场域背景由实际 stage 工厂建立。表单、会话、奖励与样例不进 AppShell |

Owner 是组合器。路由输入只提供 RoutePolicy；owner 将其与真实强度 hook 结果、已知的用户声音偏好和生命周期组合为完整 Policy。调用 `juice.setPolicy(merged)`，不能拿只含四个字段的子集当完整策略。`requested/effective` 对应原 requestedLevel/level。`alive=false` 或 paused 时不提交动效，仍允许原业务落账。`qualified=false` 时只处理净额校正或首次真实里程碑，不能给新边。Frame 的 delta 永远用非乘算差值，aria 输出与动画分离。`vossan:juice-v1` 如启用只是单向调试/显示出口，不能既由 commit 绘制又监听出口再绘一次。跨组件只传不可变 Frame，禁止任何 sink 向 store 写分。

若要复核日常覆盖层，比较同一条 `Receipt(scope,tx,item,source,at,proof,before,after,qualified,weave,milestone,tone,origin)` 产生的 frame.at、heat、weave、tier、delta、milestone、origin、target、tone、charge、label；时钟同源。只允许情境上限改变是否绘制与如何收束，业务值不变。引擎只读取业务已有的里程碑枚举。新 profile 与 rank 也必须有实际确认。

### 2.3　事务、唯一目标和静默切换

```mermaid
flowchart TD
  Input["触摸、键盘或辅助技术"] --> Cmd["原业务命令与权限验证"]
  Cmd --> OK{"已完成权威写入？"}
  OK -->|否| Pending["等待或原位解释失败"]
  OK -->|是| Values["原状态与语义读数立即更新"]
  OK -->|是| Facts["按确认点汇总 Receipt"]
  Facts --> Guard{"新收据且情境允许？"}
  Guard -->|否| End["静态结果，消费去重键"]
  Guard -->|是| Plan["一个可见端点，一个 Frame"]
  Plan --> Draw["一条画面路径"]
  Plan --> Sound["声音与触觉分别获准"]
```

- 投影使用稳定的 workspace 标识，已消费键中的 scope 不随登录、窗口与路由变化。展示用 Receipt.scope 在工作区短 ID 外再包当前登录生命期，匿名临时会话用内存命名空间。`tx` 用原写入的稳定记录键或幂等事件键。`item` 由业务标识、动作种类和真实计分周期构成。禁止 Date.now() 当重试去重键。界面缓存只存已展示交易的短键，最多 512，工作区切换清除。持久防刷仍归业务，不能依赖 UI 缓存保证幂等。
- 同一事务若包含 XP、升级、任务完成、徽章与连续天数，域层归并后一次提交，优先级为升级、个人纪录与明确里程碑、首次构筑、新关系、单项确认。保留实际数值，多个说明进入静态摘要。流式、增量或乐观 UI 期间只显示 pending。失败显示可重试信息，无失分动画。离线先落库的完成用 proof=local，网络回放同一 tx 不再表现；服务器才权威的排名等待 proof=confirmed。
- 按 §1.3 的 workspace、episode、root、绑定、顺序和用户选择判定协同。时间接近不构成边。跨时区和午夜按原业务日历与日界快照。真实发生和网络确认分开，迟到只修正事实，禁止把数小时的同步重放成一波声效。
- 目标注册顺序为当前路由可见 summary、原 hex-momentum-reactor、原 sidebar-xp-card、局部 inline。候选需 isConnected、非 inert、非隐藏、尺寸正、与视口交叠至少 60%、非弹层后方。优先当前活动内容，平局取可见面积大者。Observer 只缓存，发送前复查一次。所有候选先撤旧标再给赢家写 `data-vfx-xp-target="true"`。没有可见目标时不画跨屏弧，源旁落字。
- 全局注册表只允许一个属性赢家。侧栏收起时不可飞向抽屉背后；移动键盘、缩放、横屏发生时取消危险路径。普通对话框与同意框出现时冻结画面，J/K 等快捷键不接管输入。在 presentation frame 中只保留位置和安全标签，永不广播文本草稿、密钥、个人健康或社区内容。
- quiet→running 立即 pause，清除在飞实例与待播提示，本页之前的任务奖励进入摘要。只有同一个 sessionId 的 committed 结果才能 running→settled。先切换结果页的范围再决定是否允许结算。历史 `/breathing` 继续受老全局层抑制，结果使用局部结果槽，不能粗暴删路径守卫。read→daily 不补播阅读时积压的效果。

#### 2.3.1　分层与最小落盘

| 层 | 新增建议位置与时机 | 承担的工作 | 明确禁止 |
|---|---|---|---|
| W4-B 纯反馈 | D/juice/engine.ts、types.ts、timing.ts | 输入归一、同 tx 去重、限额、目标与时钟 | 引入工作区表、查询活动、推测任务是否完成 |
| W5-C 纯投影 | 应用层现有工作区用例旁新增 weave/derive.ts、weave/derive.test.ts | 只接适配后的 Fact、Episode、Checks。关闭时不订阅。单测放该层 | 从 D 导入运行时、读营销包或改原结算器 |
| W5-C 读写适配 | 原本地存储适配器同层 weaveRepository.ts | 沿用 workspace 隔离、原迁移机制及导出/清除。可回滚的 sidecar，schemaVersion=1 | 将新表暗塞进通用 UI 偏好、向分析或 AI 发送事实、强制云同步 |
| W5-C 视图 | Dashboard/Planner 原组合层旁 WeaveSummary.tsx、WeaveReview.tsx | 注入真实数据，负责点击、可用原因与无障碍文本，惰性加载 | 接管原命令，双写，跨路由轮询 |
| W5-D 到 H | 各页原动作边界旁的小型适配器，W5-E 在案例组合层加 ResumeCue.tsx 与测试 | 订阅本地成功或权威回执，角色白名单，提供源对象的可访问链接 | 猜后端支持、比较 DOM 数字、读聊天明文或将外部人员加入流程 |

路径描述的是拟建模块职责，落地时按宿主已有依赖方向确定父目录。纯投影不要依赖 presentation 类型。应用层输出数字、枚举和值对象，由组合层显式构造 Weave 并经类型 fixture 比较；没有足够事实就返回空投影。新建文件本身不代表获得读权限或数据可用。

```ts
type EventIdentity=Readonly<{workspace:string; source:string; id:string; rev:number}>
interface MethodStore {
  read(workspace:string, episode:string):Promise<Readonly<Episode>|null>
  commit(expectedRev:number, fact:Fact, key:EventIdentity):
    Promise<'committed'|'duplicate'|'stale'|'disabled'>
  forget(workspace:string, episode:string):Promise<void>
}
```

此最小端口用于事实投影，另由宿主原用例负责计划建立与关闭。写入事务携带 expectedRev，更新元数据、来源引用和已消费标记。只有 committed 才向当前可见 owner 发布一次。stale 重读原源后只重算，不重试域命令。跨标签冲突由同一原子事务处理，失败即回到静态报告。重启、数据导入或迁移旧资料都不重播。

本机保存是显式选择。关闭时可只在内存做当次临时方法，退出工作区清除，明示“本次有效”。开启后仅保留 workspace 内部引用、用户同意的接续词、角色、时窗、版本、真实生效与撤回标记。默认滑动保留 28 个自然日明细，用户主动另存的方法只存其本体，不因周期轮换自动丢失。源已清除则联动移除来源，过期历史不能被重放为新事件。设置可分开关闭建议、隐藏成就、清记录，用户未确认绝不删业务数据。旧数据遇到不兼容 schema 只读，禁静默重写。

### 2.4　声音迁移与真实限制

- 现有 `SoundCue` 的 confirm、toggle、complete、xp、levelUp、focusStart、focusComplete、panelBoot、navigate、alert、burst 共 11 值，`SOUND_CUES`、`playInterfaceSound(cue,force=false)`、`isSoundEnabled()`、`setSoundEnabled(enabled)`、`useSoundSettings()` 接口保留。键 `meridian_ui_sound_enabled` 与自定义事件 `meridian:sound-pref-change` 以及 storage 监听均不能另起一套。
- 新增 `getCueSink():CueSink` 与 `armInterfaceAudio(e:Event):void`，保留同步 `tap(atMs)` 与动态 `hit(frame,policy)` 的明确区分，复用原文件内部 sharedCtx，返回受控端口，不把裸 context 暴露给页面。已允许声音时在可信手势栈同步 new/resume，主增益初始 0。关闭时不创建设备，在开启声音的同一次手势中解锁。原 hook 启声确认和新音阶共享时间戳，首个 120ms 内不能有两次确认。用户关闭、切工作区、系统挂起立即淡出并清队列。
- 旧代码的 maxDurationMs=120、maxGain=.08 与某些多声部实际尾长不一致。新 cue 每个 ≤120ms，整笔合成 ≤.06，不再以旧的完整 levelUp 叠加 v5。未迁移路由保留旧音色，按兼容 fixture 验证，所有调用共用总线，不能用 force 绕过未授权的业务提示。
- A §2.3 统一按行为选提示。仅营销试排片可走单一 tap。单项 392，接题、提取、调息分别 493.88、587.33、659.25。首构 Echo/Rhythm/Return 取 783.99/880/987.77 中一枚与 392 同时起。等级与 PR 使用 1046.50 和 1318.51。quiet 结束单独授权后至多一笔 523.25 Hz。ADSR 和音量按下表。关闭、拒绝、切页、编辑、网络重试没有升调。showcase 标准与高档普通业务键静音时背片压至 .963，回弹多 .008，追尾在原 260ms 内停 28 再走 232。试排片单独按 M1 执行，不叠加普通键补偿。日常与静默不增加刺激强度。
- 如浏览器没有可用 AudioContext、resume 拒绝、localStorage 不可写、蓝牙断开或标签隐藏，退回静默 UI。恢复后下一真实手势再试，永远不补历史音。阅读壳不启动 context，用户从设置明确试听只在设置的预览范围内发生。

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

### 2.5　VFX 与现有 MechaVfxLayer 的交接

| 既有事实 | 兼容层处理 |
|---|---|
| `MECHA_VFX_EVENT='vossan:mecha-vfx'`，MechaVfxTrigger 含 x、y、color?、xpLabel?、sparkCount?、tier? | 保留 emitMechaVfx 及旧结构。仅接入旧页面的视觉事件，routine→局部 T1，ceremony→受限庆祝。无收据不得推断升级或增加 XP |
| 旧 tier 仅 routine / ceremony，旧函数不按 sparkCount 自由扩容 | 不能把 T2/T4 强塞回旧枚举。新路径直接传 Frame，旧视觉保留原数量或更低上限 |
| 旧层保留至多 6 个 effect、5 个 badge，320/620ms，xpLabel 在 180ms 发 reactor-surge，680ms 清 | 老页面保留原事件时序；新页面只触发一次摘要。兼容消费者仍需事件时，从同一交易桥发一次 `vossan:reactor-surge`，不反向触发奖励 |
| 旧 ceremony 会派发 `vossan:obsidian-pulse` | 只有尚未迁移的接收端才保留。不允许同时走新冲击波与旧 pulse。无监听后移除该分支 |
| 现有隐藏、/breathing、minimal、reduced 抑制，portal z95，随机分叉与 fixed badge | 保留原抑制并增加 read、对话框、输入和不可见目标判断。新路径用确定性种子、受限落点、壳内独立层。浮字不能压过 dialog |
| `MechaVfxLayerProps.suppressAmbient?` 已声明，但当前组件未消费 | 不把该参数视作已经生效的总开关。W4 明确接线，只影响环境层，quiet/read 还需策略拦截 |
| 原 layer 使用 Math.random、Date.now、内联定位 | 旧路径在未迁路由原样封装。新验收使用可注入 Clock、局部预留槽和经校验 CSS 变量，禁为确定性覆盖全局 Math.random |

三种后端只选一种。DOM 读数常在，其他表现互斥。

| 能力 / 页面 | 选择 | 上限 |
|---|---|---|
| minimal、减动、无图形、read | 静态 HTML/SVG，read 连 sink 都不挂 | 0 专用 RAF，0 声道占用，0 粒子 |
| 任意 daily 的普通操作 | 原生按钮压片 + SVG 短入射，必要时 Canvas2D | DPR ≤1.25，结算后 2 帧无活跃对象即停，背景不重绘 |
| daily 确认突破 / quiet 结果 | 复用池化 Canvas2D，若当前已授权活动后端则复用其局部槽 | 24 粒 / 12 粒，半径 96 / 72px，最长 680 / 620ms |
| showcase 或特定显式成就预览且用户 max | 通过惰性适配请求 A 的 stage，失败回退 2D | OGL 静态导入仍只在 W/stage，至多一个 GL 上下文、471 tris、18 draws |

应用路由组合层提供动态 stage 工厂，不由 D 静态 import 欢迎页，不从 design-system 反向依赖任何 page。工作台普通浏览永不加载欢迎页舞台或 demo。允许 GL 的 max 成就详情仅在用户主动打开、能力满足且目标可见时请求，若系统依赖规则不允许跨营销边界，则保持 Canvas2D，整个站点继续共用同一个时间、路径和颜色约定。以后单独评估中立渲染包，当前方案不移动 OGL 合法导入区。

| 依赖方向 | 允许加载 | 绝对隔离 |
|---|---|---|
| AppShell 静态 | 已有偏好与路由能力、语义 CSS、读数槽、轻量 provider | 不能引入 demo、渲染器或业务数据 |
| 业务页静态 | 原业务接口与注入的 commit、input 或 charge。原语只用 interactionCraft 叶与 type-only 声明 | 禁新全局 RAF、另开音频上下文、自建 XP 规则 |
| 交互明确 | import(engine + timing + placement)。已主动选用案例时由应用适配器读取 derive，交只读 Weave | D 不能反向 import MarketingPages、WorkspacePages 或 DemoConsole |
| 已开声的首个手势 | 同步 arm，再 import(audioLadder) | 禁先 await 后解锁，阅读页不 arm |
| 可信完成且可见 | import(canvas2d) 或注册的本页端口。获准展示入口可动态接 W/stage，再到 ogl | LegalPolicyPages 的反馈依赖边为零。GL 失败不得要求业务重新提交 |

### 2.6　壳、主题与旧装饰退场

1. AppShell 在原路由出口外布置一个 FeedbackOwner，设置声明式 route policy。新根按已批准的路由名单启用；未知路由保守静态，不按 URL 字符串碰运气分级。法律页只挂 token 和导航基础设施。公开营销壳与工作区壳切换前释放上一个 owner。
2. AppShell 顶部摘要、侧栏与折叠抽屉共用目标注册表。桌面导航状态用 3px 实色折带与文字，图标 18，行高 48，间距 4。手机保持 44×44 控件，收起后恢复焦点。路由移动只让标题下方 1px 线移动 12px / 120ms，不位移正文。切换后恢复原滚动。
3. HudPanel 仅留一个可见主轮廓，内部列表用 1px seam 和间距。hud.tsx 的等级标保留 LV、余值、目标、来源，零值也可读。primitives.tsx 将反馈附着在非交互背片，保证 hover、pressed、busy、focus 和错误可组合。表单有原生错误文字和 aria-describedby，拒绝只靠颜色或声音定位。
4. 应用主题变更按一个提交同步 root dataset、CSS、SVG currentColor 与后端 uniform。亮版 canvas #FFFAE8、plate-1 #FFFFFF、plate-2 #DEF5FF、graphite #E1E9F8、ink #12143F、volt #263BDD、sun #FFDA15。暗版 canvas #070A21、plate-1 #0F1739、ink #FFF9EB。所有细节按 A 表取，不在业务页面写十六进制。
5. 退役 MechaArmorClamps 先列已有消费者、装饰占位与测量依赖。阶段一保留导出和 props，旧路由照常；阶段二新根只渲染等尺寸 aria-hidden 的 1px 实际分隔，去装甲视觉；阶段三迁完调用者后移除无功能占位与相关位置依赖；最后确认静态引用、懒入口和视觉基线均无依赖再删实现。不能用全局 .obs-* 隐藏、整段删 CSS 或空壳 TestID 伪装兼容。
6. 容错回退只切 renderer 或单路由呈现开关，不卸载数据 Provider、不中断计时、不改偏好、不清存储。快速降档时旧队列销毁，位置让给文字。资源恢复不会自动补播。

## 3　Wave 5 | 逐页施工单

以下每个事件名是拟建的局部适配名称，真实动作以页面已有能力为准。若某域没有对应能力或精确确认信号，该格保持关闭并记录缺口，不能为做反馈添加虚假统计。按 01–17 编号追踪，a、b 共享交付组却独立验收。各页每次确认至多一笔音、一个目标、一条合并播报。A §1 的主题、净空、44px 最小命中和光敏规则始终适用。

**时间归属。** 下表各页的 90/100/120ms 等局部值仅指控件本身的切换时长，日常 T1 主回传按上表 140ms；数据进度条可在 T1 结束后自然落定。页面不得再次加一套 hit-stop、浮字或声音。T3 只在该情境允许的固定窗口中启用对应轨道，缺少升级条时只用结果标与静态文案。T4 的拖动识别和阶段计时不触发升级。按钮、输入与数据确认的响应永远不等待特效。

### 01a　MarketingPages | 让一个卖点能够操作

**机制角色 · 试用选择的入口**　showcase → read

| 施工项 | 本页决定 |
|---|---|
| 属性与资格 | 无正式轴。仅样例 P/F/C/R |
| 协同输入和输出 | 功能页选择一个真实功能，出现“先做 / 中断后”预览，带选中 slug 跳到现有功能详情；进入 /welcome 永远加载独立试用。 |
| 视觉锚点 | 在 H1 后 16px 放 2 段 12px 带，G=24。让用户任选前后，右侧只出现一项已说明的变化。选择另一个功能即清局部预览。 |
| 反证与疲劳边界 | 无自动播放或访客画像。对照手动进站与普通阅读，个人工作区不得产生记录。 |

**showcase，默认 Standard。** 公开壳 1344 / 1184 / 928，手机 358 / 328。首段最小高 380 / 316，H1 64/40，两段切口中心为 (.50W−12,148) 与 (.50W+12,148)，折带从 (.06W,172) 走到 (.94W,124)。只让当前功能的一件事进入中心负形。公开功能索引延用八个 slug 和 FEATURE_ICONS，详情链接与试用分开。

| 层 | 放置 |
|---|---|
| T1 | 选一项预览，背片下压 1px，140ms 改变样例状态。普通链接只保留导航 |
| T2 | 关闭。选前后只在同一演示里切换关系示意，标签写 Sample，不能造出个人收据 |
| T3 | 关闭。要完整排演，普通链接进入 /welcome，当前预览不触发突破 |
| T4 | 复用 LAUNCH 的 120–720ms 可选蓄力，短按与键盘路径不增加等待 |

营销 Pricing 等以阅读为主的区域降到 read，FAQ 与表单无喷溅。离开切换样例清本页内存，不访问个人数据。验收从手机第一点预览到真实详情的路径、原 SEO 和原 Launch；未触发意图时无舞台借载。

### 01b　PublicPages | 公开说明与联系

**机制角色 · 解释数据与服务边界**　showcase 壳 / read 正文

| 施工项 | 本页决定 |
|---|---|
| 属性与资格 | 无 |
| 协同输入和输出 | About 的本机、可选同步、外部服务说明各连到真实现有入口；Contact 只输出原有发送结果。 |
| 视觉锚点 | 每行左留 16px 状态，行高 ≥48，链接在正文末端独占可点区。表单聚焦后折带冻结，错误原位出现。 |
| 反证与疲劳边界 | 阅读、联系、下载和查看代码不激活游戏。服务失败不造成功或重发，离开未提交表单不奖励。 |

**外壳 showcase，内容 read。** About 与 Contact 用 8:4 说明/入口，主文最大 68ch，右侧最多一条 72px 高的功能示意；手机单栏、表单输入 ≥48px。标题底部沿用 单侧切口 96×8px 和蓝黄实色分隔。信息、错误、提交结果都落在对应字段下方。

- T1 仅指表单操作区对实际 tab 切换与受理完成的 90ms 原生状态回显，不启动 Juice。read 正文无动效。发送先进入 busy，成功显示可读确认，失败保留原输入和重试，避免自动重复提交。
- T2 禁用；T3 禁用；T4 只在页面已有独立启动入口使用，提交或邮箱输入永不蓄力。
- 不把浏览、停留、提交联系方式当奖励。输入焦点期间休眠。检查键盘提交一次、无重复请求、图形失败仍可访问正文和原联系方式。

### 02　LegalPolicyPages | 保持读者位置

**机制角色 · 贯穿全站的绝对停用区**　read

| 施工项 | 本页决定 |
|---|---|
| 属性与资格 | 无，输入和输出均为空 |
| 协同输入和输出 | 从任何结果页进入立即释放动画 owner，只保留原目录、标题、日期、锚点和返回路径。 |
| 视觉锚点 | 段落不超过 68ch，首个正文前 24px 留白，目录链接最少 44px。系统强制色保留焦点。 |
| 反证与疲劳边界 | 验证进入前一刻仍有 T3 时，路由切换后的第一帧无画布、无延迟音、无奖励文字。 |

**read，四层全部关闭。** 仅双主题语义色、基础页头、LegalFooter 与可读焦点。正文 68ch，桌面 18/30，移动 16/27，段距 16。目录宽 216、间距 40，W<900 改文首原生目录，深链接 scroll-margin-top 为实际头高+16。版本、生效日期、原文标题、外部链接和法律路由均保持。

- T1 仅浏览器原生交互，不注册 input。T2、T3、T4 的策略恒 false，零音、零触觉、零画布、零 XP 浮字。先卸载前一页的延时 badge 和 portal 再呈现法律页。
- 链接下划线与键盘焦点常在，长地址可断行。200% 文本与打印不丢条款。验收直接打开和从升级瞬间进入，两条路径都无音画残留，回到工作台不重播。原 legalPolicyAccess 与合规门禁保留。

### 03　OnboardingPages | 建立本地角色

**机制角色 · 选择下次想怎么开始**　showcase / read 输入区

| 施工项 | 本页决定 |
|---|---|
| 属性与资格 | 只选 pair 偏好，四轴为 0 |
| 协同输入和输出 | 本人可选“想记住 / 留好节奏 / 方便回来 / 跳过”。分别设置默认 3、6、5 或 null。不给 XP，不预占任何任务。 |
| 视觉锚点 | 预览姓名下三组可选入口，各高 52，选中改变名牌下的一个连接口与下一步文本。Skip 同级且面宽 ≥96。 |
| 反证与疲劳边界 | 建卡确认只演一次，恢复账号不演。不能把条款、BYOK、权限或通知授权变成有奖励的选项。 |

**showcase，限定在已同意后的建卡区。** 桌面主体宽 880，左 472、间 32、右 376；移动单栏，姓名/偏好编辑区在真实预览之前。头部 3 个分段只映射既有必填或可选项，不强制额外步骤。角色标用用户选择的两种色与首字母，缺名用中性图形。展示明确的本机空白起点与可跳过项。

- T1 选偏好和外观时，预览在 120ms 调整切口，只有 validation 通过才显示勾。普通键入不发音。
- T2 关闭。可选设置的完成度是独立三段静态进度，不计工具跳过、条款、权限或密钥，不限时。
- T3 `profile.created` 必须在首次本地持久化成功后一次，双带在 32–250ms 从两侧各走 64px，250–370ms 名牌合拢，370–450ms 换标，450–590ms 显示 “Ready”，940ms 静止。无虚构等级或样例 XP。恢复已有用户和跳过不演。
- T4 仅原有最终确认键可选，释放沿用原流程。校准、跳过、错误修正可短点。原 welcome-terms-checkbox、welcome-start-calibration、welcome-skip-dashboard 均原位，绝不自动勾选。
- 验收存储拒绝后可重试、刷新不二次建卡、条款仍可打开、BYOK 可留空且不会进入音画日志。离开确认页前若已跳转，取消余下动作。

### 04　DashboardPage | 今天还差哪一步

**机制角色 · 今天的一条主线与日终确认**　daily

| 施工项 | 本页决定 |
|---|---|
| 属性与资格 | 聚合，不凭查看新增轴 |
| 协同输入和输出 | 接收工作区唯一活动案例和最近已证实的边，显式选择一件已有对象，转交 Planner。日终确认生成唯一摘要。 |
| 视觉锚点 | 计划条 y=52、实际条 y=80，高 12，右端永远留出实际空档。下方按钮 Open next step 或 Review，不并列三条提醒。 |
| 反证与疲劳边界 | 同一任务从首页完成后详情只改投影。用户未选或处于休息日，只有原清单，无缺口警告。 |

**daily。** 顶部 168px 连续摘要，左 8 栏为当日任务、习惯和专注实际数，右 4 栏为 XP、距离下一等级与最近一次有效动作。下一行优先给可直接完成的下一件事。手机 136px 摘要分两行，若分母为空显示 “Add your first task”，不显示假 100%。全页只一个与真实等级相连的端点。

- T1 `today.itemCommitted` 由本地写入成功触发，列表图标与摘要立即更新，0–16ms 压住图标，16–140ms 短弧指到本栏条头。数据状态先于表现生效。
- T2 只有主动确认让当前案例出现新边时，沿计划与实际的 16px 缝发送一笔，180–420ms 留下实心端刻。连续完成无关任务只更新摘要。路由切回按当前事实静态重绘。
- T3 首次收好满足条件的日案例、首次达成真实日目标或等级跨越时合成唯一结果，0–240ms 汇合、240–440ms 换标、440–680ms 留下实际余量。无跨级不满条。已结算只回显，新的事实走新交易。
- T4 仅沿用已有的开始专注动作，按钮可短点，开始后立即切 quiet。没有该入口则不加。
- 回归时从 Dashboard 和详情分别处理同一个 item，确认同一 tx 只有一个反馈和一个 XP 目标。空日、全部已完成、跨午夜以及滚动到底都能找到下一步。

### 05　PlannerCalendarPages | 从任务送入时间块

**机制角色 · 安排与机会成本**　daily

| 施工项 | 本页决定 |
|---|---|
| 属性与资格 | P→Aim，输出 Prime 的前提 |
| 协同输入和输出 | 选中一项，写明“下次先做什么”，留出或取消一段时间。开始专注时传 root、P 与 focusId，绝不在点击开始时勾完任务。 |
| 视觉锚点 | 日历格按真实分钟求宽，预留段用两个相离 6px 的边标。短于 44 的块只作图，邻行 ≥44 给同动作。冲突显示被挤掉的分钟和撤销。 |
| 反证与疲劳边界 | 新增同名任务、批量导入、排序、删掉冲突或滚动时间轴都不计完成。改期保留原日数据且需重新确认空档。 |

**daily。** 桌面 7:5 日程和待办。时间轴用 48px 时间列、每 30 分钟 40px 的非交互背景，短任务另设 44px 列表按钮以免重叠。移动先日程清单，日/周切换高 48，冲突区用斜纹及文字。当前时间稀疏更新，每分钟一次，不启永久 RAF。

- T1 `task.completed` 确认后 100ms 走一条从勾到任务名末端的细线，保留可读文字。关联时间块只填实际完成比例。拖动、改名、安排时间为普通状态变化，不发 XP。
- T2 沿日程与列表间的 24px 缝传递一条新证据边。单独保存 P、移动或快速清单都不满足条件。若 F 完成时由 Focus 持有反馈，Planner 只读新端刻。滚动中仅更新文本。
- T3 `sprint.cleared` 需预先存在、非空、未结算的真实冲刺集合，由最后一次确认完成触发。过滤到空、删除、改截止日、导入或重新勾选均不能制造清空奖励。无冲刺实体时仅给普通的今日清单完成摘要。
- T4 拖动时间块可用 180ms 长按进入，指示吸附到原时间粒度，不改变原业务。另提供 “Move to…” 原生菜单与键盘入口。滚出 72px 或 Esc 还原草稿。
- 回归覆盖时区和 DST、同一任务多视图、重叠块、撤销重做、离线同步和筛选空结果。原 task ID 与日期键分开，视觉排序不能换掉计分实体。

### 06　FocusPage | 专注过程中只剩时间

**机制角色 · 保住一段连续工作**　quiet

| 施工项 | 本页决定 |
|---|---|
| 属性与资格 | F→Depth，可证实 Prime 或与 R 的 Pace |
| 协同输入和输出 | 仅从明确 handoff 读取前置提示。归零并完成原写入后，向源任务送去完成引用，用户主动选择回想或暂停。 |
| 视觉锚点 | 准备时在原表盘上方 12px 给一行可隐藏提示。开始后收起，不覆盖 focus-timer-dial，完成后下方 52px 结果行才出现。 |
| 反证与疲劳边界 | 中途退出、仅恢复、伪造截止不记完成。结算回传与本页真实等级变化合并成一次 quiet 结果，切页不再补。 |

**quiet。** 保留原 focus-timer-dial 和样式保护。中央读数 112/72px，安全窗 320×144 / 224×104，左右各一条收束曲面，最小间隙 20。桌面主要区域 480 高，手机 352。时间可见时用剩余秒，边缘相位随真实进度，不显示消息流。

| 状态 | 动作与上限 |
|---|---|
| idle | T1 调整预设用原 detent，90ms。Start 单击生效，界面无新强制仪式 |
| running | T4 按实际 q=elapsed/plan，边缘每 8s 一个 ≤.012 亮度波。Standard 若不允 ambient，仅随每秒进度小步变化。T1 关闭，控制只回显原生状态，T2 禁用，T3 待结果 |
| paused | 锁住进度与曲面，停止专用帧。恢复读真实时钟，不重播启动 |
| cancelled | 复位并按原规则展示有效时间。无虚假归零、无完成结算 |
| settled | `focus.sessionCommitted` 且确实归零，一次 T3。0–160 内收，160–380 两束送到分钟数，380–620 留下时长与真实 XP。声音单独按设置 |

隐藏、锁屏和刷新后由原专注状态决定走到哪里，不能新造一个倒计时。若后台已完成，恢复时提供静态总结，用户无需承受延迟爆发。切到别的页面仍执行原业务通知，其它任务不继承专注凭证。验收跨页、暂停、提前结束、离线恢复、减动和双标签同一 sessionId。

### 07　HabitsPages | 热力矩阵按天充能

**机制角色 · 把中断变成可以重新开始的提示**　daily

| 施工项 | 本页决定 |
|---|---|
| 属性与资格 | C→Recall 或 R→Care，取决于用户选定的唯一用途 |
| 协同输入和输出 | 普通打卡只保留原业务。若用户将本次日志明确设为回想，先提交一条独立尝试再翻答案；恢复型活动只能选 R，不能同笔兼得。 |
| 视觉锚点 | 矩阵下方留 48px 接续行，左通向原习惯，右为“下次从这里继续”。休息日用中性短横与文字，禁用失败色。 |
| 反证与疲劳边界 | 补录昨天按原日期写，抑制历史动效。实际连续天数和续接书签分开展示，撤回时只重算关联事实。 |

**daily。** 左 7 栏为 56px 习惯行，右 5 栏是日期矩阵。按周收拢到 7×5 或 7×12，格 14–28，gap 4。小格为非交互图像；要查看单日用旁边 44px 日期按钮或整行进入，不能把 14px 格子伪作可点热区。移动每行右端保持当日签到。

- T1 `habit.checked` 首次写入当天记录后，勾从切口进入当日格，16–140ms。颜色之外以 0–4 级纹样和状态文本区分。补录按实际日期落格。
- T2 只在本人确认的 C 或 R 首次与已绑定 F 构成所选边时，180–420ms 沿当天一列传一次波。普通打卡、补记和重复勾选不连线。
- T3 达到领域已定义的连续天数里程碑时，240–440ms 数字换位一次，保留真实连续天数。没有阈值配置则不自创徽章。跨午夜依据用户日界。
- T4 默认关闭。仅有真实连胜保护额度时，用户主动查看可用一条 360ms 的解释性进度，不自动消耗。使用保护要走原确认且可短按。未提供保护功能时只显示下一次签到日期，禁止暗示已有豁免。
- 回归同日双设备、补签、离线撤回、冻结日、时区和空习惯。错过一天不做红屏震动、损失催促或惩罚性倒数。

### 08　GoalsPages | 里程碑打开下一段

**机制角色 · 阶段目标与方法选择**　daily

| 施工项 | 本页决定 |
|---|---|
| 属性与资格 | 可提供 P→Aim；复用同一任务不得第二次计轴 |
| 协同输入和输出 | 打开里程碑只看条件。主动绑定一条明确下一步，写入 Planner 后返回同一 P。完成真实阶段才换目标状态。 |
| 视觉锚点 | 有序阶段带每项最小宽 60，窄屏只留上一个、当前、下一个三段。下方 44px Why 行可展开依赖和来源。 |
| 反证与疲劳边界 | 完成度合法回退照实显示，不做破碎惩罚。百分比改动、批量更新和手改名称不重复突破。 |

**daily。** 桌面 8:4。将一个目标画成有清晰分母的开放进度带，高 24，里程碑节点 12，配下方 ≥48px 列表入口。已锁阶段用两片相距 2px 的菱形印记，解锁后向两侧各退 8px。移动节点过密时只显示当前、下一个和最终位置，完整清单在下方。

- T1 `goal.progressSaved` 只让增量段在 180ms 内推进，允许目标合法回退时平静更新。百分比按原单位和精度，禁止填补空分母。
- T2 仅当本页是新边据实确认的发起页。子任务数量不产生关联。由 Planner 等页发起时，目标只重绘进度，不再发反馈。
- T3 `milestone.unlocked` 或 `goal.completed` 由未达→已达触发。0–240 进度填至已达的节点、240–440 双片打开、440–680 显示新阶段或真实完成时间。一次跨多段合并显示数量。
- T4 仅原有长过程用真实 q，单次数字编辑不用长按。删除、归档和降低目标不能赚到进度奖励。
- 回归 0 目标、超额、单位切换、修改分母、多个依赖和重新打开。新阈值无历史数据时只显示实际状态，不能倒发升级。

### 09a　GamificationPages | 等级与成就

**机制角色 · 把等级证据和方法记录分开**　daily

| 施工项 | 本页决定 |
|---|---|
| 属性与资格 | 只读四轴与原 XP，不自产事实 |
| 协同输入和输出 | 原等级页单独显示原域来源；方法页可从一次 Echo 等结果打开其因果边与对应工具。用户选择复制到下次，复制不等于完成。 |
| 视觉锚点 | 主等级条 12px。下方四轴按 2×2 文本行排列，每行 48px，标最近有证据的天数和来源链接，不合并为战力。 |
| 反证与疲劳边界 | 同一回执含多个成就只播放最高优先级一个。回放须用户点选，明确 Replay，安静且不再写账。 |

**daily，详情可主动查看。** 头部 176px，等级与下一级差值并排。里程碑带占 7 栏，右 5 栏放已解锁和未达条件，列表每项 60px。手机合为一根 12px XP 条，下面横排 “Current / Next”，成就改为纵向列表，不能堆满奖杯卡。

- T1 查看成就只切换详情和条件，100ms，不标记为完成。实际已确认的申领才回传该奖励。
- T2 关闭。多项成就来自同笔时显示一行实际解锁数，查看已收好的方法只读取关联，绝不重发。
- T3 `level.changed` 按正式等级映射从旧进度填满，240ms 后换级，440ms 开始填最终余数，680ms 结束。一次跳多级显示最终级与差额。称号没有配置则只展示等级。
- T4 如已有详情预览，可按住展开里程碑条件，短点和键盘打开同一面板。可主动回看成就，明确标记 “Replay”，无收据、无新 XP、无公共播报，遵守冷却。
- 回归：从 Dashboard 已看到同一 tx，进入成就页不再演出；全量同步不发一串解锁；无数据、满级与非线性升级均有正确文案。

### 09b　LeaderboardPage | 只表现已确认的段位变化

**机制角色 · 自愿比较已有榜单**　daily / read 浏览

| 施工项 | 本页决定 |
|---|---|
| 属性与资格 | 无；原有排名数据不读取个人四轴 |
| 协同输入和输出 | 只读已授权、同口径、同时段的服务端段位记录。本人可回到自己的历史报告。没有此能力时只保留原榜单。 |
| 视觉锚点 | 个人行高 ≥60，昵称 minmax(0,1fr)，右侧 84px 留给真实名次或缺失符号。变化使用形状+文字，不能用羞辱性红色。 |
| 反证与疲劳边界 | 不自动参与，不把私人日程、休息、习惯或健康内容暴露给他人。网络回放、他人变化、刷新不触发个人庆祝。 |

**daily，查看名单时 read。** 三列为排名 64、名称 minmax(0,1fr)、实际积分 112，手机 48 / 自适应 / 84。自己的记录只用一处实色边标出，变化量在 56px 独立槽，不在用户阅读时重排整张表。

- T1 筛选、周期或翻页只有 90ms 选中反馈。用户明确刷新后可就地显示新数据时间。
- T2 关闭。刷新、查看他人与名次变动只可展示已确认的差异，不能推断 XP。
- T3 `rank.promoted` 仅当相同榜单、同周期、同规则且服务确认的个人段位上升。名次变化不等于段位变化。没有段位字段时只展示名次差，无晋级礼。
- T4 禁用。跨季、换榜、缓存过期、离线与无授权都不演。榜单不存在时展示原有不可用状态，禁填虚假用户。回归并列、同分、首条快照、分页回流和退出登录。

### 10　AICoachPage | 消息、建议、落实

**机制角色 · 把想法转成自己认可的一步**　daily / read 流式区

| 施工项 | 本页决定 |
|---|---|
| 属性与资格 | 只有用户确认并由 Planner 实际保存才有 P→Aim |
| 协同输入和输出 | 请求、生成、重试均无事实。用户从建议中选一项，预览时段冲突和所需服务范围，确认成功才沿用 Planner 的单一 id。 |
| 视觉锚点 | 消息末端 48px 预览行，左显示拟放在哪个窗口，右 104px Add to plan。窄屏操作移至下一行，禁止浮字盖住正在读的答复。 |
| 反证与疲劳边界 | 无密钥可手写下一步，绝不虚构 AI。不给 token 消耗、提问时长或多次采纳同项发奖。 |

**daily，阅读与生成中切 read。** 中央会话宽 ≤760，右侧建议清单宽 ≥280，W<1064 改抽屉。输入区底部留 12px 与安全区，正文行距 1.6，代码可以局部横滚。流式输出只保留稳定光标与停止按钮，不能每个 token 触发声音或滚屏。

- T1 发送只显示 pending；成功接收时更新状态。用户点建议中的 “Add to plan” 且对应任务真实写入后，出现 140ms 的已添加切口，链接到目标。
- T2 关闭。教练提供的 P 在 Planner 落库后仍须实际使用；未来的边归事实确认页。生成、重试、复制、添加、调用工具与 token 数均不加成。
- T3 教练提出建议不算里程碑。只有原领域确认的目标或等级事件可进入摘要，用户在阅读时留待静态查看。
- T4 正在生成无确定总量时只显示文字和已用时间，停止立即有效。真实可度量的导入进度可直接映射 q，绝不编造百分比。
- 保护 BYOK 密钥、提示词、输出和服务商错误正文，不进事件或日志。回归用户上滚、流式错误、取消、重试、无 key、离线与输入法。生成期间所有反馈不得抢走输入焦点。

### 11　SocialPracticePage | 演练结束再给反馈

**机制角色 · 练习与一次主动回想**　daily / quiet 录音

| 施工项 | 本页决定 |
|---|---|
| 属性与资格 | 完成整轮可得 F→Depth；另一独立的回想事实才可 C→Recall |
| 协同输入和输出 | 先给场景，完整演练保存后才有 F。回来先选一个本人想改进的点，确认后揭示原反馈。新回想与前一次必须有真实关联。 |
| 视觉锚点 | 原对话下 56px 先答区，答案默认收起，Reveal ≥44，标签明确“查看后本次只阅读”。无录音权限保留文字。 |
| 反证与疲劳边界 | 划分句子、重听、语速、评估星数均不计。不给录音过程发音。撤销某轮连带撤回引用，绝不复制对话。 |

**daily，录入与对话中 quiet。** 桌面 7:5 分配会话和复盘，右栏按已有维度排 3–5 条可读反馈。移动先显示场景与回复，复盘在提交后自然展开。录音和键入状态需要文字，不以闪动红点作为唯一依据。

- T1 退出录音回到 daily 并保存一轮后在该轮行末显示 120ms 的完成标，无麦克风时保留原文字输入方式。
- T2 在退出录音并返回 daily 后，仅明确回想产生全新 Retrieve 才能点亮。逐句、重录、评分维度都不能拆成新边。录音时静默。
- T3 `practice.finished` 若首次满足已有练习目标，结果栏在 0–240ms 聚合已确认结果、240–440ms 标出两条实有反馈、440–680ms 留下一项下一步。缺项直接省略。没有分数就不绘制假分数仪表。
- T4 有限时演练按真实剩余收束，开始和停止均可直接点击，禁止通过长按意外打开麦克风。权限拒绝、取消、保存失败与网络失败只显示恢复路径。相同 attemptId 只结算一次。

### 12　CommunityPage | 奖励有用的贡献

**机制角色 · 可选的互助入口**　daily / read 信息流

| 施工项 | 本页决定 |
|---|---|
| 属性与资格 | 无直接轴。明确采纳后的 P 仍由 Planner 负责 |
| 协同输入和输出 | 只在用户主动选“保存给自己”并确认目标后转交原计划入口；脱离对方身份，不复制隐私信息。普通发布只读原确认。 |
| 视觉锚点 | 正文下方一行收起式 44px 操作，不显示未经确认的奖励。原社交计数保留可读文本。 |
| 反证与疲劳边界 | 点赞、发帖、阅读时长、关注和收到关注一律不给构筑，不自动发布或推送。信息流隐藏所有私人形态。 |

**daily，信息流 read。** 主列最大 760，旁栏 288 起，移动单列。每条内容只保留时间、作者、正文与操作行，已回应状态通过图标和文字呈现。使用现有列表虚拟化或分页边界，禁止漂浮表情遮住他人文本。

- T1 已确认的收藏或回应只让当前图标压弹 100ms。点赞乐观更新可撤销，仅在确认后显示结果。失败原位说明。
- T2 关闭。协作任务只读工作台状态，个人计划的实际确认页负责反馈。点赞、刷帖、关注、发言或被关注不参与。
- T3 只有已有正式贡献里程碑的可信确认才给个人摘要。没有该事实时永久关闭。内容发布成功、通知数增加和热度变化不发 XP。
- T4 上传仅在已有确定总字节时显示进度，取消立即可用；未知长度用状态文字。举报、拉黑、删除与审核不附娱乐反馈。验收离线、权限、反复提交、被撤销内容、焦点不丢和时间线不跳动。

### 13　WorkoutsPages | 完成一组与打破纪录

**机制角色 · 按实际训练记录保存投入**　daily / quiet 训练中

| 施工项 | 本页决定 |
|---|---|
| 属性与资格 | 整场完成可 F→Depth；独立确认恢复可 R→Care |
| 协同输入和输出 | 每组保存只反馈动作本身。整场结束才允许提交案例 F。若确实记录了独立的恢复活动，才可关联 Pace。 |
| 视觉锚点 | 组数用宽 56px 的整位计数。确认面高度 ≥56，休息段不画倒计时倍率；结果页保留一次同动作、同单位、确证的 PR 对照。 |
| 反证与疲劳边界 | 录入更多组不等于更多轴位。重录基线不演；缩短休息、超负荷和连续训练不触发额外激励。 |

**daily，运动进行中局部 quiet。** 占据主位的是当前动作、重量、次数和完成键。桌面 8:4，手机行高 72、完成键 ≥56×56，单位与数字同一行。组间休息只显明确剩余时间，禁止以热度诱导缩短休息。

- T1 `set.saved` 只在已回到 daily 录入区、校验通过且保存后触发一次局部压片，0–16 停、16–140 回弹，打勾和当前组计数同时更新。
- T2 单组、回顾、补录均禁用。仅主动确认完整 F 与独立 R 的相邻关系且退出 quiet 时可触发新 Pace。休息进度绝不设续接期限。
- T3 `record.confirmed` 必须同动作、同指标、统一单位、原领域有效且存在可比较历史。个人第一次仅显示基线。纪录被确认后 0–240ms 两片色带各退 12px，240–440ms 换上新值，440–680ms 收束。修改、导入或回撤不重复发奖。仍在 quiet 时只留静态事实，不延迟重播。
- T4 计时组与休息按真实 q，暂停保持，结束可立即操作。不得设置长按才能停。回归 kg/lb 转换、空重量、撤销、重复保存、历史修订以及同时触发升级，最多一个仪式。

### 14　NutritionPages | 宏量数据逐条入账

**机制角色 · 为个人复盘提供自选背景**　daily / read 记录详情

| 施工项 | 本页决定 |
|---|---|
| 属性与资格 | 无直接轴，不向构筑复制营养数值 |
| 协同输入和输出 | 用户可关联当天的一项记录，个人回顾只显示“有自选背景”及原页面入口。记录不参与 P/F/C/R，也不改变留白。 |
| 视觉锚点 | 三条列值保持同一 76px 单位栏，色块按实际分母补间。餐名长时换行，不遮数量。条上限只裁装饰。 |
| 反证与疲劳边界 | 不奖励少吃、多吃、低于目标、体重或摄入比例。不存摄入量副本，不自动分享。删除后链接消失。 |

**daily，录入时 read。** 先呈现已选日期，三条独立进度为蛋白、碳水、脂肪，每条 12px 高，名称和真实克数在同一行。能量单位与质量单位分开。桌面 7:5 给记录和汇总，手机汇总在顶，输入和删除留足操作距离。

- T1 `meal.saved` 一次真实保存，三条按各自变化量在 0、40、80ms 开始、各 180ms 结束。超过目标仍显示真实数字与单位，不用爆红或截断数字。
- T2 关闭。一次录入多项食物仅一笔静态小计。多条记录可标实际保存条数，摄入量、缺额和比例不作为奖励。
- T3 默认关闭。只有用户主动设置且领域已有的记录习惯里程碑可以给温和的摘要确认。体重、少吃、超量或摄入比例不作为突破演出。
- T4 扫描、查询或上传只映射真实进度，无总量显示状态文案。没有目标时显示合计及编辑入口，不做除零。验收份量更改、日期切换、重复项、删除、未设单位、离线重试，日志不含食物与个人数值。

### 15　WellbeingPages | 跟随呼吸，不抢节奏

**机制角色 · 本人选择的暂停**　quiet / read 文章

| 施工项 | 本页决定 |
|---|---|
| 属性与资格 | R→Care，只能来自一次本人确认完成的会话 |
| 协同输入和输出 | 用户开始前可选择对应投入。完整结束后才生成独立 R，若在同一窗口紧邻该 F 则可确认 Pace。普通浏览或仅手机静止不算。 |
| 视觉锚点 | 读数保护框 180×72。呼吸相位按原节奏，不追游戏节拍。结果区只有时长、继续休息、回到原任务三个语义。 |
| 反证与疲劳边界 | 不奖励屏息、过快呼吸或延长时长。随时可停，不惩罚退出。原路径抑制保持，结果一次性本地显示。 |

**quiet。** 主动作是两条开口曲面，以中心读数为净空，桌面 360×240、移动 288×196。保护窗 180×72。幅度最大 18 / 12px，颜色亮度变化 ≤.012；静止时是两段留出 24px 的折面，没有雷达圈。选择结束或暂停始终可见 ≥48px。

- T1 准备区可选预设，开始后只有语义状态。T2 全程禁用，呼吸次数、速度与持续时间不改变协同。
- T4 严格读取现有 phase 与 duration。局部进度 p=clamp(elapsed/duration,0,1)，吸气位移用 `A×(1−cos(πp))/2`，呼气用 `A×(1+cos(πp))/2`，停留段保持前值。无停留段绝不插入新屏息。减动只显示文字和剩余时间。
- T3 `breathing.settled` 在有效完成后以局部光面 0–160ms 合拢、160–380ms 抵达结果区、380–620ms 留下确认文字，不震、不闪。可选结束音必须明确开启，默认静音。取消只说明已结束。旧 /breathing 抑制继续有效，新结算不派发 mecha-vfx。
- 回归改预设、阶段变长、前后台、静音、减动、主动停止与换页。非训练的健康文章一律 read，不因记录内容制造奖励，禁止给出未经支持的效果承诺。

### 16　AnalyticsReportPages | 只复盘有证据的变化

**机制角色 · 形成自己的方法库**　daily / read 查看报告

| 施工项 | 本页决定 |
|---|---|
| 属性与资格 | 聚合已证实的日期集合，不新增四轴 |
| 协同输入和输出 | 每周最多给一个可比较差异，查看来源后可复制一条方法。只在本人确认后把偏好发给下一次排程。 |
| 视觉锚点 | 两条 72px 记录行之间保留 12px 对照线。7 日条按真实日界，缺日标未观察。图表下提供等价表格和原链接。 |
| 反证与疲劳边界 | 报告生成、导出、回放、换周期不重放旧奖。样本不足只给单条证据，禁止推断治疗、注意力或长期效果。 |

**daily，图表阅读 read。** 顶部 112px 摘要给起止日期、比较周期、真实变化和数据来源。主图 8 栏，右侧 4 栏给最多 3 条可跳回实际记录的变化说明。手机先摘要，再 240px 高图，再同源表格。图例可点击 ≥44，线条使用不同形状与标签。

- T1 切周期和图例仅 100ms 选中。无数据返回文本与时间范围。屏幕阅读器可以直接读表，不要求理解画布。
- T2 默认关闭。若用户点 “Replay highlights”，按已核实记录顺序每 600ms 最多显示一个高光，最多 3 个，可立即暂停。仅回放已有数据，不产生 receipt 或新边。
- T3 生成新报告不算升级。历史纪录用静态时间戳标明，重新进入不重播。真实新增奖项由源页面处理。
- T4 导出有实际行数才显示 q。取消不中断普通阅读，不以动画模拟导出成功。验收比较周期不等长、分母 0、缺日、时区、过滤、减动和打印；无真实变化时明确 “No comparison available”。

### 17　WorkspacePages | 控制中心与安全回退

**机制角色 · 把掌控权留给用户**　daily / read 设置

| 施工项 | 本页决定 |
|---|---|
| 属性与资格 | 无。控制偏好、数据留存与重建，不写入角色成绩 |
| 协同输入和输出 | 在原设置中管理画质、安静模式、是否显示 XP、是否保存提示、个人方法导出与删除。清摘要与清正式记录是两个不同动作。 |
| 视觉锚点 | 每行 ≥52px，三档布局 104px 起。开关旁说明 requested 与 effective。试听仅限 280×128 局部，计时与样例同一开始键。 |
| 反证与疲劳边界 | 试听不用真实收据。拒绝持久化、设备降档、撤回同意立即停相关拥有者，绝不静默恢复旧选择。 |

**daily，设置与数据操作按 read，只有显式试播区可短暂进入 showcase。** 桌面左 240px 分类、gap 32、右栏最大 720。手机全宽。第一行是主题，第二行是 Lite / Standard / Overdrive，第三行是声音与结束音，第四行是触觉及情境说明。最窄 328−16=312，三档各 104。第二行下方同时写出请求值、生效值和降级原因。

- T1 保存设置后在该行显示确定性勾，失败恢复旧值并提示。开声的原有 confirm 只响一次，关闭立刻静音。
- T2 默认关闭。试播按钮在 280×128 局部 sandbox 显示一条合成路径，注明 “Preview · no XP”，只构造 Frame，不产生业务收据、不改等级、不写活动历史。
- T3 不用于迁移、清空、删除、密钥、导入导出或付款。导入的历史成绩进静态摘要，不触发全站庆祝。
- T4 原有数据任务按真实进度，取消按业务允许执行。危险操作仍走原有确认与恢复，不用蓄力代替确认。情境设置只允许进一步收束，不能解除系统减动、法律页与呼吸态的保护。
- 回归跨标签页 storage、私密浏览、本地存储不可写、低电、断网、切换工作区与系统偏好实时变化。保留当前持久化来源，VFX 存储键须在实际消费处核对，禁止猜测并建立第二份偏好。

## 4　跨页冲突表与验收样例

### 4.1　同一笔事实由谁演

| 场景 | 事实所有者 | 允许接收者 | 禁止结果 |
|---|---|---|---|
| Dashboard 点完关联 Goal 的 Planner 任务 | 原任务提交事务 | Dashboard 当前目标与一条合并摘要 | Planner、Goal 与 XP 条各自演一次 |
| 同一习惯在首页和详情同时可见 | 现有签到持久化记录 | 起始视图 | 双手势或同步回显重复确认关联 |
| 专注完成并刚好升级 | 专注事务与等级快照合并 | 完成页，标题优先显示真实等级 | 同时播放 focusComplete、levelUp 与延迟 portal |
| 训练破 PR 又解锁成就 | 同一次训练写入 | 优先等级，再 PR，再其它静态说明 | 两次镜震或两份 XP |
| AICoach 采纳建议后真正完成任务 | 建任务与完成任务为两个不同事实 | 第一次显示已添加，第二次由任务页结算 | 对阅读或创建建议发完成奖励 |
| 等级、排行榜、分析显示相同历史 | 初次已确认事件 | 后两者只读同一快照 | 翻页、加载或回看重发 |
| 多标签、离线同步、本地恢复 | 原持久化与同步幂等规则 | 原活动标签，仅确认时可播放 | 所有标签一起发音，重连刷分 |
| 读法律、输入、录音或呼吸时后台完成 | 业务照常 | 仅语义计数或静态摘要 | 强制打断、强制导航或结束后追播 |
| 工作区切换 | 原 workspace 生命周期 | 新 scope 的当前视图 | 旧账户收据、计时或音轨渗入 |
| 页面后端崩溃 | 业务状态仍权威 | 同页语义读数和原操作 | 用户必须重做或系统重复提交 |

### 4.2　防疲劳与输入的回归脚本

| 脚本 | 输入 | 验收 |
|---|---|---|
| 3 小时日常 | 0–45min Dashboard/Planner，45–95min Focus，95–120min Habits/Goals，120–150min 训练和营养，150–170min 教练与社区，170–180min 阅读与设置 | 无输入时专用帧为 0，quiet 中零弹字，read 零音画，时钟不漂移，历史奖励不积压。加速时钟做逻辑回归另加真实前台长测 |
| 因果 | 1s 内完成四条无关任务。隔 45min 在同一已约定的案例完成 F 并在 B 先回想，另测先 reveal | 快速无边；有引用并先回想时可生成 Retrieve，先看答案则仅阅读。三组都只取原域 XP |
| 高频 | 10 秒 50 次点击、连续重试、重入、两标签同步 | 重复键不加热、无音效堆叠、T3 滚动冷却、无负延迟 |
| 输入与捕获 | 鼠标、手指、键盘、Space、Enter、Esc、触控笔、IME、失焦 | 点击仅一次，拖出取消不残留 pressed，键盘路径不依赖 hover |
| 视觉与听觉 | 两主题、三个偏好、reduced、强制颜色、saveData、低电、低配与音频拒绝 | 用户设置不被降档覆盖，提示真实；文字 ≥4.5，控件 ≥3，静音无声音 |
| 无目标 | 折叠侧栏、打开抽屉、滚动、手机软键盘、对话框 | 目标属性至多一个；不可见时原地回执，任何路径不穿阅读区 |
| 读页隔离 | T3 开始 50ms 后切到 LegalPolicyPages 或输入区 | 下一帧无遗留画布，停止声音与计时器，返回不补播 |
| 可靠性 | context lost、FBO 不完整、资源加载失败、服务端拒绝、存储写入失败 | 呈现回退与业务失败分别处理，不误报成功、不重复写入 |

#### 4.2.1　跨日与长期反例

| 样本 | 操作 | 必须成立 |
|---|---|---|
| 组合全表 | P/F/C/R 有无 16 组 × pair 三种 × gapHeld 真/假 × userClosed 真/假 = 192 组。所有在场事实预先满足相应的顺序、引用、时段与有效性 | 对每个 pair 仅包含必需三事实或四事实且两旗为真时有形态，共 6 组。其余 186 无。四事实时也只画本人所选两边。额外 XP 总计 0 |
| 无效边 | 对存在的边分别改变 workspace、episode、root、版本、引用、相邻顺序、先看原反馈、未确认恢复 | 不合格边清零，缺证据不补全。一次源事实不能填两个轴 |
| 时间 | A 在 23:58 开始，B 在 00:08 接续，另跑夏令时缺失和重复的本地时间、出行改区、结束恰接预留与侵入 1ms | 用原日界与带偏移的时刻。歧义需确认，不拿午夜发奖。端点相贴合法，交叠则取消 reserved |
| 竞争与恢复 | 双标签同时收好、撤销一条事实、修复、重挂别的 root、同批同步、清摘要后重入 | 最多一笔首构反馈。撤销去掉失效形态，恢复只修净值。旧凭据不能换案例，已清历史不得从源表自动重建成活动 |
| 休息与停用 | 第一天有案例，第 2–6 天暂停，第 7 天无记录，第 8 天主动继续。另设完全空白 28 天 | 不扣分、不排班、不写 0 天成绩。无可比样本不显示趋势；本人保存的接续词可在有授权时重用 |
| 熟悉与变化 | 同 root 同形态收好三次，再用新事实切换一次。第 28/29 天检查原日界清理 | 第三次只留刻口；换法不追播。滚动只保留最近 28 个自然日，原域不删、主动保存方法不丢、不再保留过期来源 |
| 隐私与退出 | 临时使用关窗、导出、删除、无存储、无跨标签仲裁、损坏版本、关闭反馈 | 不落私密正文，不写新表填补缺失证据。静态结果不阻塞原功能。七门及原业务断言全部保留 |

**在设备上区分功能与刺激。** 同一份本地匿名 fixture，路径一关闭 XP、声音和动画，路径二启用 Standard，路径三全程离线并禁用保存方法。三条路径的原业务数据及权限必须相同；前两条的四轴、预留、提示顺序与来源可解释性也相同。第三条仅对本次选中的数据做内存投影，关闭后不得出现历史方法。另设拒绝构筑对照，既不写投影也不劫持主任务。匿名 fixture 不发网络统计。

**W4 迁移不变量。** 真首击用 A 的第 22–25 组复核。静态 SVG/CSS、已授权单触音、未授权静音与 M1 先后不依赖大包下载。候选提示只由营销试用的 D 入口算。切到工作台不保留试用 XP、快照、picks、计时或去重键。AppShell 类别与页面编号映射由本篇 §3 维护。A 的 D 指 welcome/demo，B 的 D 指 design-system，禁止通过同名缩写或 re-export 打穿边界。

### 4.3　验收指标

- 所有 19 个命名页面分别跑 5 尺寸×2 主题基础构图，共 190 组；列表页再取首屏、最后一项和空态。每种机制额外走 pending / success / duplicate / undo / rejected / restored。无对应能力的状态写明不适用。营销另回归 A 的 540 个主状态，每个状态独立重建两次，不把同一截图当两条证据。
- 性能目标为新增交互主线程 p95 ≤4ms/帧，移动 ≤6ms/帧；Canvas2D 单次热点 p95 ≤3ms；输入到首次本地视觉回执 p95 ≤50ms，网络确认另计；同一页面布局额外 CLS ≤.01。记录设备、浏览器、同档旧版对照、100 个有代表性的动作，每组预热后采 3 轮。软件绘图用于一致性，设备性能须在实际目标设备测。
- 画布内存单独记 backing store 与 FBO 估算。工作台 2D 峰值桌面 ≤20MiB、移动 ≤10MiB，应用最多一个全屏渲染器；桌面 DPR ≤1.25、移动 ≤1。只用局部画布时按可见矩形分配。连续 100 次路由进出后没有多出的 renderer、计时器、事件订阅、音频节点或 detached DOM。长测 30min 热身后检查每半小时的稳定点而非一次 GC 峰值。
- 资源按 gzip level 9 逐文件静态闭包核算。#49 原硬账本一直有效，不能以新增工作台功能抵消 /welcome 超限。Wave 4 以新 PR 父提交为增量基准，已存在的 CI 更严时从严。目标新增 AppShell 静态 JS ≤1.80KB、公共 CSS ≤1.00KB 且全局 ≤52.50KB，惰性核心含时序与位置 ≤5.50KB，音阶 ≤1.50KB，Canvas2D ≤4.00KB，页面适配通常 ≤1.20KB/页。共享叶按静态归属和实际引用核算。
- 若 /welcome 因公共 barrel 回升，第一刀拆 type-only 和系统叶，第二刀把非欢迎适配挂到 AppShell 的动态边，第三刀保留原路由轻桥；不能加白名单隐藏真实初载。低端性能超标先停环境运动，再减粒子与 backing，再用 SVG 静态。营销初始 JS 净线 159.00、内控 160.50、目标 161.80、软线 162.50、CI 180；route CSS 12/14；stage 34/42；fx 6；demo 28；blueprints 14。法律页新增动效字节目标 0。
- 保护业务测试、无障碍、合规、headers 与架构约束。严禁向日志、持久化偏好或视觉遥测发送 key、prompt、任务标题、练习文本、健康数据或录音。验收用本地固定样例和匿名短键，不创建真实社区互动或付费行为。

#### 4.3.1　跨路由成本和回退

W4-B 迁移前后同时保留静态依赖图与无操作冷屏请求并集。不能因 Hero 可见而加载 D/F/S 或把 25% 交叉阈值套给 Hero。首个选片仅加载 A 中的 welcome-demo，Case、候选预演、Snap 和手动求解入口绝不出现在 AppShell 或同步公共叶。198 态枚举只归测试。下表复用 A §6.3，W4 只继承终态净线与安全垫，不重复认领已经做过的删减。新增 AppShell 额度不可加到 /welcome。下表的 A、B1、B2 是 #49 的 W2 关口。

**首屏防爆合同。** 1 KB=1024 B，gzip level 9。静态传递闭包与无手势冷屏请求各自按产物文件去重后再取并集计费。预算值须同时覆盖两张图及其并集。主目标 161.80 KB=165683 B 向下取整，软线 166400 B，CI 184320 B。项目内控 160.50 KB=164352 B。为保证至少 1.50 KB，直接在更严的内控下扣 1536 B，得到 **162816 B 即 159.00 KB**。W2-A 起每关都要守这条净线，不得用预留额抵扣安全垫。
 
| 关口 | 此关相对于前关的任务，B | 未含准备 B | 加同一笔 768 B | 向上报 KB | 距内控 / 主目标 B |
|---|---|---:|---:|---:|---:|
| W2-A | −4160 +432 +144 = −3584 | 161419 | 162187 | 158.39 | 2165 / 3496 |
| W2-B1 | −3072 +2320 +208 +448 = −96 | 161323 | 162091 | 158.30 | 2261 / 3592 |
| W2-B2 | 同步 arm、门控与单触音 +384 | 161707 | 162475 | 158.67 | 1877 / 3208 |
| W3 终态 | P6/P7/P8/P9 各 +64/+64/+80/0 | 161915 | 162683 | 158.88 | 1669 / 3000 |

**条件预算，未实测。** 父版 161.13 KB 为两位显示，按上界保守取 165003 B。终态 162683 B 含准备，距 159.00 净线仅 133 B，距 160.50 内控 1669 B，距 161.80 目标 3000 B，距软线 3717 B。真实余量只认实际传输闭包。W2-A 若只减 1856 B，照本表后续增量会到 164411 B，突破内控 59 B，禁止继续。未产出同口径父版和候选版报告时状态恒为阻断，不能声称“已有真实安全垫”。

- W4 的 D/sound.ts 只提供同步可信手势端口与限流单触音。其它音色、布局、粒子常量、非必要计时引擎均用动态所有者，禁止 D/index 重导出拉回首包。若迁移后将 welcome-fx / demo / blueprints 或 OGL 提升，优先拆运行时导出并恢复原惰性入口。
- 旧 mecha 仅供原有消费者，#49 的游戏动作走 A 单一端口，不能依赖旧事件。原 6 个共享 ID 在真实工作台和同意场景验收，48 个营销固定 ID 跨桌面、手机、抽屉、三种 Demo 与详情验收。不得为了截图挂两个 portal 或把缩小到 0 的 canvas 当绘制证据。
- /welcome#launch 保留原深链启动含义。正常导航和进入流程都不得被延迟加载、演示进度、画质偏好或持久化失败阻断。在关口出现评级冲突先停渲染端口，原命令、确认事务与计时独立继续。

## 5　独立 PR 队列与撤回路线

每一行独立可评审。未通过的入口保持旧行为，其它已通过入口可单独运行。局部能力开关使用项目已有方式，避免新增公开环境变量与部署配置。每个开关有清理关口和默认关闭行为。

| PR | 范围 | 前置与放行证明 | 故障时只撤什么 |
|---|---|---|---|
| W4-A | 语义色、Token、对比 fixture、纯类型、四情境策略 | #49 合入并保存预算与截图对照；双主题完整色表、旧路由无差 | 撤新主题作用域，保留旧变量 |
| W4-B | 迁 A 的引擎、钟、定位、音阶与 interactionCraft 叶 | A 过；同一收据时间线逐项一致，私有 context 合并，首次手势不丢 | 切回原路由端口，不回滚数据 |
| W4-C | useHudIntensity owner、renderer、Mecha 兼容桥和目标注册 | B 过；旧事件只消费一次、quiet/read 绝对抑制、无首屏反向依赖 | 将输出切回原渲染器或静态 |
| W4-D | HudPanel、hud、primitives、AppShell，旧装饰兼容 | C 过；所有业务页开关关时原布局稳定，单用户可启用新壳 | 关闭新壳，保留 API |
| W5-A | 01a/b 与 02，产品身份、八工具入口、公开营销与法律边界 | D 过；原 SEO、/features 八链接、表单与法律深链接，read 零后端 | 撤公开壳映射，不碰 /welcome |
| W5-B | 03 建卡、17 Workspace、独立本机同意与能力探测，未接线的入口关闭 | A 过；首次与已有账户、偏好持久、禁用与故障回退 | 关建卡与设置新呈现，保留原同意流程 |
| W5-C | 04–05 Dashboard 与 Planner、derive、weaveRepository、WeaveSummary/Review 和来源标签 | B 过；跨视图、版本、撤销与冷恢复、单 XP 目标、双主题五端。尚无 F 来源时不开放闭合 | 撤任务和首页消费者，保留核心与原计时 |
| W5-D | 07–08 Habits 与 Goals | C 过；里程碑去重、日界、离线回放与真实奖励 | 撤两页视觉适配 |
| W5-E | 06 与 15 Focus、Wellbeing、确认接续及留白。按已上线的事实源开放组合 | C 过；真实长时运行、暂停和恢复、/breathing 零旧广播 | 撤安静结算，原静默守卫始终保留 |
| W5-F | 09a/b 与 16 等级、排名、分析和本人方法库，7 日与 28 日复盘 | D、E 过；等级/排名/回放分离，空数据无伪证 | 退回静态统计与原等级页 |
| W5-G | 10–12 AI、演练、社区 | B、C 过；流式中断、权限、无密钥、无双提交与反刷 | 撤交互适配，不改服务接口 |
| W5-H | 13–14 训练与营养 | D、E 过；单位、PR 比较、存储回退、三小时防疲劳 | 关结果演出，保留记录事实 |
| W5-I | 全部命名模块联验，清无引用旧装饰与阶段开关 | A–H 各自有通过证据；全站五端、原路由、长测、7/7 与真实字节完备 | 只回退清理提交，禁止删除用户状态 |

### 5.1　每个关口的合入清单

1. 展示修改路径、旧组件 props 对照、动效所有者、请求和生效画质、真实奖励来源、失败路径和可访问说明。若原域没有相应里程碑，明确记“未启用”，不能用占位事件强行过图。
2. 保存父提交与候选提交同环境预算、实际首屏网络图、动态入口、CSS 与帧时。e2e 使用获准的真实浏览器与既有 macOS 项目执行规则，不能用模拟 DOM 作为图形或授权验证。真实设备补测触觉，缺失 API 不应失败。
3. 原七门逐一留证。typecheck、test:architecture、build、npm test、test:worker、worker:bundle:check、worker:config:check:deploy。另交严格 CSP、键盘、读屏、两主题、五尺寸、静音、减动、失败和已关闭特效的对照。任何历史通过数均不可替代当前结果。
4. 只有视图可以回滚。回滚一次后对同一笔历史交易重新进入，不能重演或重复记账。设置开关变化无需刷新，运行中的专注与本地数据不受影响。未迁路由继续由旧入口负责，绝不双挂。
5. 终局抽查三条链。新用户从双窗试排、排演与改排到空白本机建档；老用户从计划、习惯、专注到升级与报表；纯阅读用户从营销进入法律再返回。三条均应能在没有 WebGL、没有音频和 reduced-motion 下完成。

**执行次序**　制作人确认后，新会话只从 A 的 W2-A 开始。此文档是后续独立 PR 的设计与回归契约，未声称任何 Wave 4–5 代码或测试已落地。
