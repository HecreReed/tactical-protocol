Original prompt: 完成当前目录的 VALORANT 复刻游戏，修正所有不完整的角色技能，补齐当前正式服全部特工，使用官方名称与官方视觉素材，验证后提交并发布到 https://hecrereed.github.io/tactical-protocol/

## 2026-07-18

- Confirmed Riot's official agent page currently lists 29 agents.
- Design committed as `ddb718f`; implementation plan committed as `81bf3bf`.
- Isolated worktree: `/Users/hecrereed/.config/superpowers/worktrees/csgo/official-agent-fidelity` on `codex/official-agent-fidelity`.
- Baseline `npm run validate` passes for all 11 maps with zero unreachable cells.
- Current batch: official catalog/assets, deterministic ability core, utility runtime primitives.
- Task 1 complete in `afa134a`: 29 official agents, 29 WebP portraits, and 116 PNG ability icons; catalog tests pass.
- Task 2 complete: added pure charge/resource/status/recast rules and deterministic game-clock ability events; 9 tests pass and map validation remains green.
- Task 3 complete: unified destructible utility registry, owner-only recalls, projectile interception, control handoff, and teleport validation; 16 tests pass and all 11 maps validate.
- Task 4 complete: core eleven official kits now have agent state hooks, including Jett dash/knives, Phoenix return anchor, Raze recharge/satchel, Sova controlled drone, Viper fuel toggles, and KAY/O downed state; 23 tests pass.
- Task 5 complete: rebuilt Cypher, Reyna, Skye, Neon, Harbor, Fade, Deadlock, and Chamber with unique runtime types and agent-specific state; 29 tests pass.
- Task 6 complete: added Astra, Clove, Gekko, Iso, Miks, Tejo, Veto, Vyse, Waylay, and Yoru with 40 handled runtime types; 38 tests pass.
- Task 7 complete: official portrait/icon UI, compact 29-card roster, data-driven bot intents, generic official ability casting, and removal of legacy agent configuration; 42 tests pass.
- Task 8 complete: v29 cache marker, deterministic text/time hooks, desktop/mobile roster checks, Jett cast/recast/cancel, Sova Owl Drone control return, Phoenix fatality return, console error capture, and nonblank canvas pixel validation.
- Browser debugging fixed the missing `AGENTS` bot import, ambiguous canvas screenshot selector, and mobile agent-select scroll carry-over. Smoke screenshots were visually inspected at 1280x800 and 390x844.
- Final local verification: 44/44 tests pass, all 11 maps report zero unreachable cells, browser smoke passes, and the source audit contains no legacy fictional agent names or v28 module references.
- Online verification found and fixed the only page-owned console error by declaring a local official icon as the favicon.

## TODO

- Merge into `main`, push, and verify the GitHub Pages deployment.

## 2026-07-19 Humanlike AI And Vertical Maps

- Follow-up prompt: strengthen all AI behavior, not only pathfinding; make bots play more like people; clear red ground rings between rounds; add five complex maps with meaningful elevation.
- Replaced incomplete randomized A* with deterministic closed-set search; all tactical routes are reachable and navigation goals are floor-aware.
- Added stable attack/defense roles, uncertain sight/sound memory, tactical target scoring, safe reloads, cover fallback, trade spacing, lane reservations, grouped retakes, and context-aware utility intent.
- Moved target rings to game-clock transient effects; 900 ms rings now expire correctly and round cleanup removes every remaining ring and pending event.
- Added `云阙`, `潮门`, `赤炼`, `镜城`, and `龙脊`; all have three height bands, stairs, bridges, elevated tactical positions, and low-route counters.
- Current verification: 70/70 tests pass; 16 maps and 2,900 spawn-to-objective routes validate with zero unreachable routes.
- Browser simulation found and fixed deferred A* requests being silently dropped after the two-path frame budget.
- Browser simulation found and fixed elevated cover crates occupying tactical posts on `赤炼` and `龙脊`.
- Third-person observer placement now uses the actual behind direction and clips against walls; mobile HUD elements no longer overlap at 390x844.
- Five-map deterministic simulation passes with 27.5-50 seconds of sampled live play per map, no 3.5-second navigation stalls, no wrong-floor goals, clean console output, nonblank pixels, and verified round-ring cleanup.
- Final AI/map screenshots and the existing official-agent browser smoke were visually inspected.
- Static module cache marker is now `v30`. Fresh final verification passed 70/70 tests, all 2,900 critical routes, the complete five-map AI simulation, and the official-agent browser smoke.

## TODO 2026-07-19

- Merge to `main`, push, and verify GitHub Pages.

## 2026-12-19

- 任务：完善网页版、修复 Bug 并更新 GitHub。起点为 main 的 f01cae1。
- Node 24 通过原有 70 项测试。Chromium 复现选图时 Tab 报错、购买界面按 W 移动、隔层拾取 Spike 和两人拆包进度叠加。
- 修复 Spike 操作互斥、半程检查点、死亡中断及高台掉落。4 项专项测试通过。浏览器复测同时拆除 1 秒只累计 1 秒。
- 加入 P 暂停、失焦暂停、Enter 提前开局和携带者提示。修正商店输入、退差价、第三人称模型和回合结束后的伤害。
- 16 张地图新增平面预览，选人支持按职责筛选。Three.js r160 改为本地加载，缓存标记更新至 v31。
- 修复 5 张多层地图的购买区越界、云阙观星台通路、赤炼桥下碰撞和 AI 靠墙避险。
- Node 24 下 78 项测试、16 张地图的购买区检查与 2,800 条关键路线均通过。5 张多层地图各完成 50 秒 AI 对局模拟。
- Chromium 复测发现关闭商店后 Enter 仍会触发隐藏按钮，已修正焦点。两组浏览器测试通过，覆盖选人、交易、暂停、战斗、换轮、结算、重开和观战。

- 本轮根据附件复查鼠标、枪械、技能和 AI，重做地图建模。旧输入把 +40、-320 当成 +40、+40。现按原始位移转向，开镜按视场缩放，另设灵敏度倍率。
- 同机位连射 9 发，Vandal 扩散值由 0 改为 2.496，停火 0.12 秒后恢复。新增 Classic 右键散射、Bulldog 开镜三连发和狙击枪退镜。
- 16 张地图按碰撞边界生成连续立面，加入庭院、港区、城区和山地建筑，批量绘制窗格、灯具、台阶和掩体。
- 修复静步泄露位置、跨层交互、烟雾残留、冷却与二段施法冲突、触发后仍能回收陷阱等问题。未锁定时收到延迟解锁事件不再暂停。
- 新增原创决斗角色 Vector 和 Shorty、Bandit、Outlaw、Warden，商店显示伤害与射速。5 胜制第 5 回合换边。
- Node 24 下 216 项测试通过。Chromium 验证 30 名角色的 120 个技能按键、4 把新枪的购买与换弹、重开、换角和复活。16 张地图共 2,800 条关键路线可达。
- esbuild 生成带哈希的发布文件。运行 npm run build 后提交 index.html 和 dist/game-*.js。

- 保留重庆，改为夜景山城，加入穿楼单轨和霓虹街景。替换其余旧图，新增子午环、兰庭、浮冰站、沉箱港、日晷城。子午环支持四包点。
- Z 后按数字键指挥队友。修正 A* 堆顶重排，日晷城转点路线从 257 个节点缩短到 70 个。AI 会绕开危险区、分路进点、掩护拆包。
- 重建角色关节、持枪动作、第一人称武器、烟幕与区域技能效果。选图页加入场景实拍和可放大战术图，修复观战转参战时重复开局。
- Node 24 下 226 项测试通过，6 张地图的 1,100 条路线均可达。Chromium 已验证 120 次按键施法、6 图对局模拟、D 点下包拆包和攻守指令。

- 阵亡、下包后可用 Z 下令，空格切换观战队友，T 向该队友集结。指令不打断安放或拆包。
- 226 项测试和 6 图模拟通过。Chromium 验证了阵亡切换、D 点安放、攻守指令、拆包进度及回合重置。
- 修复致盲导致 AI 安放和拆包计时暂停的问题。30 名角色分别担任拆包手，均完成拆包。

- 默认开启稳定镜头和暗色闪光，去掉周期摆头和驻点碎步。阵亡后按 V 切换视角，空格换人，T 仍向观战目标集结。
- 轨迹预览、玩家与 AI 投射物共用碰撞规则。新增蓄力和反弹、弧线闪光、可破坏侦察节点、连续屏障、双点选区及独立的手持装备模型。
- 239 项测试、6 图模拟、Chromium 120 次按键施法及观战、指挥、蓄力、屏障测试通过。按键测试固定靶场，对局模拟保留 AI 交火。晚下包时至少观察 6 秒回防。

- 开火与施法确认分开处理。连射期间屏蔽 C，装备后重新点击。修正不死鸟 Q/E、商店补给和 AI 选技。
- 夜露假人和锚点支持前送、预放、再次激活和击毁。侦察、传送装置等技能补上装备与取消操作。角色使用中文显示名，遐思保留内部标识 vector 和原创头像。
- 开局随机攻守。防守按 Z、9 就近前压，指定包点后可定向前压。购买阶段预下令，开战后执行 20 秒，敌方下包后转入回防。
- 新增三点地图云端，重绘五张地图，修正重庆茶楼西梯。七图实走检查覆盖 46 段楼梯、1,300 条关键路线，248 项单元测试通过。浏览器覆盖 30 名角色的 120 次施法、持续开火、跨层传送与前压。
- 清除结算时的烟雾遮罩，暂停时调整窗口会重绘画面。七图 AI 模拟和浏览器攻守、前压、地道传送复测通过。

- 分离禁灭、尚勃勒的锚点与技能充能。移除炼狱烟雾自动补给。免疫、护盾和伤害分别处理。修复控制技能跨层、黑梦衰减、壹决屏障、钢锁破茧和贴地爆炸判定。
- AI 会保留尚勃勒专武、使用超频、避开无敌目标、扶起 K/O 和击破茧体。补充位置音效、技能倒计时、锚点、换弹指示和队伍经济。
- 战术图可切换地道和天桥。七图共享训练靶场。新增赠枪、求枪和全员赛后统计。265 项单元测试与七图 AI 模拟通过。

- 新增上海百联 ZX，B1 至 6F 共七层、四个包点。双侧折返扶梯贯通各层，直梯连接 1F 和 6F，3F、5F 设置十字交错的连桥。
- 战术图按楼层投放技能，小地图随玩家或观战目标切层。修复 AI 抄近路跌入梯井的问题。270 项单元测试、八图 1,550 条关键路线、浏览器回归和新图四点带包 AI 测试通过。

- 华为练秋湖替换兰庭。按公开导览图重排双湖、八站和环线，新增彩虹桥上下通道、浅滩、车厢掩体与 A 红豆庭院、B 水镇。
- 百联 ZX 移除直梯与 1F 包点，B1 改为 A，保留 3F B 和 6F C。三层分别新增 42、42、36 米同层枪线。AI 分守各点和梯口，楼板隔绝跨层脚步，维斯见敌后再用闪光。
- 275 项单元测试、八图 1,500 条关键路线及浏览器回归通过。两张上海地图均完成 AI 实战模拟，另行验证五个包点的带包进攻和三条长廊的双向行走、射线。

- 练秋湖从 122 × 84 米扩至 160 × 124 米。双湖广场增设喷泉、咖啡亭、书屋、售票亭、花池、导览牌和长椅。两条 48 米直道贯通南北，A、B 两点的进攻路线约 114、108 米。
- 地图边界、导航、战术选点和碰撞网格按地图尺寸计算。277 项单元测试、八图 1,500 条路线、练秋湖 AI 对局、双点安放及东侧移动和投烟测试通过。

- 练秋湖中路改为 9 栋首层可穿行的楼，设 36 个出入口。西线经咖啡馆和书局上彩虹桥，东线穿 48 米展廊转向水镇。小地图标出可进入的楼层，布烟底图改为 460 × 460。
- 在地图中心 50 × 50 米范围内，从每个地面导航点沿 32 个方向测量 1.6 米高的水平视线。能看出至少 30 米的方向占比从 41.7% 降至 5.9%。战术图拒绝选取墙内落点，展廊和湖岸仍可投烟。280 项单元测试、八图 1,500 条关键路线、练秋湖 AI 攻防和双点安放测试通过。
