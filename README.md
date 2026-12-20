# Tactical Protocol

[在线试玩](https://hecrereed.github.io/tactical-protocol/) · 浏览器单机 5v5 战术射击。8 张地图，30 名角色，20 把枪。可观战 AI 对局。标准 13 胜，快速 5 胜。

![云端天桥与地道入口](assets/maps/cloudline.jpg)

重庆、华为练秋湖、沉箱港设两处包点，浮冰站、日晷城、云端、上海百联 ZX 设三处。子午环设四处。点击右上角放大战术图。金色标记楼梯，云端的青色虚线标记地道。每场随机先攻或先守，半场换边。云端战术图可切换 L0 地道、L1 天桥，双点轰击可分别选层。

[华为练秋湖](https://hecrereed.github.io/tactical-protocol/?map=lianqiu) 参考[华为园区导览图](https://e.huawei.com/marketingcloud/pep/asset/20000001/Material/a30ef6db34a6498d9f3a856eab37ebfa/M3T1A669N1172496567271170099/%E4%B8%8A%E6%B5%B7%E5%8D%8E%E4%B8%BA%E7%BB%83%E7%A7%8B%E6%B9%96%E7%A0%94%E5%8F%91%E4%B8%AD%E5%BF%83-%E5%9C%B0%E5%9B%BEto%20G2.pdf#page=2)，按 5v5 压缩楼距。西路过彩虹桥，进 A 红豆庭院。东路沿浅滩，进 B 水镇。橙线标记环湖轨道，白点标记八站。红色车厢停在原地，可作掩体。

![华为练秋湖彩虹桥与钟楼](assets/maps/lianqiu.jpg)

[上海百联 ZX](https://hecrereed.github.io/tactical-protocol/?map=zx) 靠扶梯换层。1F 不设包点。AI 分守 B1 扭蛋街 A、3F 模型工坊 B、6F 天幕剧场 C 和两侧梯口。蓝线标出的同层枪线依次长 42、42、36 米。小地图随楼层切换，战术图可选层。

![上海百联 ZX 中庭和连桥](docs/screenshots/shanghai-zx.png)

| 操作 | 按键 |
| --- | --- |
| 移动、跳跃、静步、蹲下 | WASD、空格、Shift、Ctrl |
| 射击、瞄准、换弹 | 左键、右键、R |
| 主武器、副武器、近战 | 1、2、3 |
| 购买、出售本轮所购物品、提前开局 | B、商店右键、Enter |
| 使用技能、终极技能 | C / Q / E、X |
| 捡枪、回收装置 | 靠近按 F |
| 安放或拆除 Spike、扶起倒地队友 | 按住 F |
| 丢枪、放下 Spike | G、Shift + G |
| 赠枪、求枪 | 购买页先选队友，左键主武器赠枪，右键求枪。接收方需空出主武器栏 |
| 训练靶场 | 选图后点击训练靶场。B 换枪或换特工，H 重置，P 暂停 |
| 尚勃勒传送 | E 放置后再按 E 传送，或靠近按 F 回收。传送、回收或锚点被毁后冷却 30 秒 |
| 小队指令 | 按 Z，再按数字键。再按 Z 收起 |
| 进攻或布防 | Z 后按 1 / 2 / 3 / 4 选 A / B / C / D |
| 集结、架枪、分路 | Z 后按 5 / 6 / 7 |
| 静步、自由行动 | Z 后按 8 / 0 |
| 进攻快打、防守前压、下包后快速支援 | Z 后按 9 |
| 直接选点、集结 | 4 / 5 / 6 / 7、T |
| 计分板、暂停和设置 | 按住 Tab、P |
| 阵亡后切换队友、向观战队友集结 | 空格、T 或 Z 后按 5 |
| 观战切换队友、切换视角 | 空格、V |
| 箭矢蓄力、反弹 | 按住左键蓄力，松开发射。右键切换 0 / 1 / 2 次 |
| 不死鸟 | Q 火球，E 火闪。左键左弯，右键右弯。每两次击杀回复一次火闪 |
| 夜露假人 | C 装备，左键放出，右键预放。预放后再按 C 启动 |
| 夜露锚点 | E 装备，左键前送，右键留在原地。再按 E 传送 |
| 屏障选向、部署 | 右键旋转，左键确认 |
| 单体治疗 | 左键瞄准队友，右键自疗 |
| 无人机移动、升降、行动、退出 | WASD、空格 / Ctrl、左键、右键 |
| 双点轰击 | 点击两处发射，选一处后按 Enter 可单发，Esc 取消 |

靶场有五个固定敌方目标和一名受伤队友。目标阵亡后 1.5 秒重生。免费换装，技能和备用弹药自动补充。换特工保留位置，重置目标和训练统计。

结算页按实际伤害计算每回合平均伤害 ADR。HS% 为爆头命中数占子弹命中数的比例。残局胜记录最后一名存活队员以少打多或单挑获胜的回合。MVP 按总伤害、击杀数、较少阵亡依次判定。

持续开火时 C 锁定。松开左键再按 C，装备后需重新点击。按武器键取消装备。

防守按 Z、9 就近前压。也可先按 Z、2 布防 B，再按 Z、9 前压 B。最多两名队友前出 20 秒，购买阶段下令从开战计时。

阵亡后仍可指挥。下包后按 Z 选守包、回防或交叉架枪。指令不打断拆包。

鼠标未锁定时可用方向键转向。按 P 调整灵敏度、开镜倍率和准星。

「稳定镜头」和「暗色闪光」默认开启。前者取消持枪起伏和镜头上跳，保留弹道后坐力。后者用暗色遮挡代替白屏。两项可分别关闭。

遐思（内部标识 `vector`）沿用矢量原创头像与模型，可隔空拾取武器和 Spike。C 投掷折光弹，Q 向前腾跃，E 牵引同层敌人，X 让目标区域内的敌人短暂浮空。其他角色的技能说明见选人卡，悬停可查看技能名称。

![夜露放出假人并传送到地道](docs/screenshots/cloudline.png)

## 本地运行

开发环境使用 Node.js 24、npm 和 Python 3.11 以上版本。

```sh
npm ci
npm start
```

打开 [localhost:8080](http://localhost:8080)。修改源码后运行 `npm run build` 并刷新。GitHub Pages 从仓库根目录发布，提交时一起更新 `index.html` 和 `dist/game-*.js`。Three.js 和游戏素材随仓库加载。

## 验证

`npm test` 检查技能、伤害、导航与回合规则。`npm run validate` 检查购买区和关键路线。用 `node tools/map_photos.mjs` 更新选图实景。以下浏览器测试需要保持本地服务器运行，其他端口用 `GAME_URL` 指定。

```sh
npx playwright install chromium
npm run smoke
npm run smoke:roster
npm run simulate
```

## 代码结构

| 模块 | 职责 |
| --- | --- |
| `main.js`、`state.js`、`game.js` | 游戏循环、共享状态、经济与回合 |
| `training.js`、`rescue.js`、`matchStats.js` | 靶场、救援与赛后统计 |
| `mapData.js`、`map.js`、`lianqiu.js`、`campusScenery.js`、`zx.js`、`zxScenery.js`、`floorPlan.js`、`scenery.js`、`skyline.js`、`landmarks.js` | 地图布局、碰撞与导航、场景建模 |
| `player.js`、`viewMotion.js`、`combat.js`、`bots.js`、`radio.js` | 输入、武器、命中和 AI |
| `agentCatalog.js`、`abilities.js`、`flight.js`、`groundUtility.js`、`agentMechanics.js` | 角色配置、施法、资源与持续效果 |
| `models.js`、`abilityVisuals.js`、`effects.js`、`hud.js` | 模型、技能特效、商店与战术界面 |
