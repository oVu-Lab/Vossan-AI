# Vossan AI · Welcome v9.0

## 首屏构图

首屏占据顶栏以下的 100svh。桌面将文字放在左侧，竖屏将标题与操作分置上下，保留中段光场。只保留四层信息。

1. Personal growth OS 与 LOCAL · FREE · OPEN 共用一行无框微标。
2. BREAK LIMITS. 采用两行斜体重字和一行说明，末端橙色句点对应主操作颜色。
3. Launch Vossan 直接派发既有启动事件，Try live console 通过原生锚点进入 #demo。
4. 同一张 WebGL2 画布渲染透视通道、斜切折射、刻度、准星和点击反馈。无独立中心模型、技能键、连携、首屏 XP 或版本信息。

## 绘制与输入

- HeroHangar 注册整个 section 的矩形。StageCanvas 使用 CSS 定位，scheduler 将可见矩形换算成裁剪范围。relayField 在片元着色器里按射线角度、对数深度和移动相位绘制光轨，按主题切换暗底加光与冷白底着色。
- 指针按帧间隔平滑追踪。按住、悬停或键盘聚焦主操作时，调度器读取按钮中心，调整消失点、色温与推进速度。链接和按钮从空白点击处理器中排除。
- 空白点击记录首屏归一化坐标及时间。首个可绘帧开始一次 760 ms 内衰减的斜切、定向粒子和阻尼位移，间隔小于 420 ms 的重复输入不重新触发。开启声音时使用本地合成扫频，lite 静音。无全屏白闪。
- 画布与控件间不写内联样式。lite 按需绘制，standard 与 overdrive 调整运动强度。减弱动态效果、vfx=off 或渲染失败时保留双主题海报。
- 每主题一张 1440×1624 AVIF。上方是 1440×836 桌面原帧，左下是 390×788 竖屏原帧。CSS 根据宽高比裁切，两个构图均来自同一着色器的零相位，不含标题和按钮。AVIF 有损压缩，构图一致不代表逐像素无损。
- 样式保留 @layer wx-fallback, wx 和 .wx-root。主题键为 vossan_wx_theme。可选资源加载失败在 /、/welcome、/welcome/ 内局部处理。

## 演示账本与下半页

初始 6400 XP，LV 13 门槛 6500。两项示例任务各 20，两项可打卡习惯各 15，专注首次结算共用 35 分槽。五项共 105，最终 6505 XP。3 秒冲刺不增加真实专注分钟或次数。历史记录和新增任务不授分，撤回按原值扣减，重复完成不叠加。首次升级先冲至 100%，再切至 LV 13 的 1%。

#demo、#modules、#privacy、#how、#proof、#pricing、#faq、#launch 保留锚点与原业务结构。取消区块网格底纹和大号水印。页尾通过只读总分订阅展示演示进度，空白工作台说明保留在演示底部与最终启动区。四个可选包各自延迟加载，保留 PreviewBoundary 与 LocalBoundary。

## v12 #demo 研究落地矩阵

时长为本项目的设计取值。只借鉴交互规律，不复用游戏图像或声音。

| 来源与规律 | 组件 | 视觉、物理和声音契约 |
| --- | --- | --- |
| [Swink · Game Feel §1](https://mycours.es/gamedesign2014/files/2014/10/Game-Feel-Steve-Swink-chapter-1.pdf) 输入与感知闭环 | DemoConsole、PlannerMode | 按下先压缩，提交即改真实状态；局部锁止约 45ms 后回稳，不冻结输入。撤回反向短音，取消在途奖励。 |
| [Candland · GDC](https://media.gdcvault.com/gdc2016/Presentations/Candland_David_Tenacious_Design_and.pdf) 一眼识别与空间导航 | DemoConsole、welcome.css | XP 固定，操作和仪表分占非对称视区；冷光标示可用与选中，导航只给轻触音，静止不循环。 |
| [Motion 布局](https://motion.dev/docs/react-layout-animations)与[退出](https://motion.dev/docs/react-animate-presence) 缩放会扭曲子层 | LockRail、DemoConsole | 仅定宽纯色线位移；同格同步进退，旧层 inert，禁用注入样式的 popLayout。切换不重播得分音。 |
| [任务追踪样本](https://interfaceingame.com/games/assassins-creed-unity/)与[Juice It or Lose It](https://gdcvault.com/play/1016487/Juice-It-or-Lose) 多通道确认 | PlannerMode、plannerLegacyCanvas、demoImpact | 每项映射一段轨道，亮起后持久勾选；短双音与弧线向 XP 传递，反选可打断，0 分不发射。 |
| [Lyndon · GDC](https://media.gdcvault.com/gdc2018/presentations/Lyndon_Michael_ZipThwackPing.pdf) 预备、对比和余势 | FocusMode、focusLegacyCanvas | 沿真实时限收束光环，末 20% 转热，收束脉冲与短促低频同步，完成才释放。暂停不走时，不按帧发声。 |
| [Xbox XAG 102](https://docs.xbox.com/build/game-principles/accessibility/xag-deep-dives/xag-102-contrast) 状态必须清晰可辨 | HabitsMode、habitsLegacyCanvas | 7×5 日阵用尺寸与色阶双编码，今日外环响应行尾打卡与双音，数量另排，不在格内挤字。 |
| [进度与晋级样本](https://interfaceingame.com/screenshots/page/2/?elements=progress)与[Lawlor / Neumann · GDC](https://media.gdcvault.com/gdc2016/Presentations/Lawlor_Neumann_Overwatch_Play_by_Sound.pdf) 高优先级奖励留出声场 | XpConduit、demoImpact、audioLadder | 410ms 抵达 100%，580ms 换级，光波沿仪表释放并衰减；最高档分层和声对齐两节点，不遮操作，不反复闪烁。 |

静态档直接落到终态。声音遵守已有用户开关与音频上下文生命周期。
