# Tactical Protocol

[在线试玩](https://hecrereed.github.io/tactical-protocol/) · 浏览器单机 5v5 战术射击。提供 16 张地图、30 名角色和 AI 观战模式。标准模式先赢 13 回合，快速模式先赢 5 回合。

![遗迹进攻方出生区，左侧通往 B 点，右侧通往 A 点](docs/screenshots/yiji.png)

| 操作 | 按键 |
| --- | --- |
| 移动、跳跃、静步、蹲下 | WASD、空格、Shift、Ctrl 或 Z |
| 射击、瞄准、换弹 | 左键、右键、R |
| 主武器、副武器、近战 | 1、2、3 |
| 购买、出售本轮所购物品、提前开局 | B、商店右键、Enter |
| 使用技能、终极技能 | C / Q / E、X |
| 捡枪、回收装置 | 靠近按 F |
| 安放或拆除 Spike、扶起倒地队友 | 按住 F |
| 丢枪、放下 Spike | G、Shift + G |
| 指挥进攻、呼叫集结 | 4 / 5 / 6 对应 A / B / C，T 集结 |
| 计分板、暂停和设置 | 按住 Tab、P |
| 观战时切换目标和视角 | 空格、V |

推荐桌面键鼠。浏览器拒绝锁定鼠标时可用方向键转向，手机端适合观战。按 P 打开设置，分别调整灵敏度、开镜倍率、准星、阴影和画质。设置保存在当前浏览器中。

Vector（矢量）可以隔空拾取武器和 Spike。C 投掷折光弹，Q 向前腾跃，E 牵引同层敌人，X 让目标区域内的敌人短暂浮空。其他角色的技能说明见选人卡，悬停可查看技能名称。

![潮门的吊机、厂房与进攻路线](docs/screenshots/chaomen.png)

## 本地运行

开发环境使用 Node.js 24、npm 和 Python 3.11 以上版本。

```sh
npm ci
npm start
```

打开 [localhost:8080](http://localhost:8080)。修改源码后运行 `npm run build` 并刷新。GitHub Pages 从仓库根目录发布，提交时一起更新 `index.html` 和 `dist/game-*.js`。Three.js 和游戏素材随仓库加载。

## 验证

`npm test` 检查技能、伤害、导航与回合规则。`npm run validate` 检查购买区和关键路线。以下浏览器测试需要保持本地服务器运行，其他端口用 `GAME_URL` 指定。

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
| `mapData.js`、`map.js`、`scenery.js` | 地图布局、碰撞与导航、场景建模 |
| `player.js`、`combat.js`、`bots.js` | 输入、武器、命中和 AI |
| `agentCatalog.js`、`abilities.js`、`agentMechanics.js` | 角色配置、施法、资源与持续效果 |
| `effects.js`、`audio.js`、`hud.js` | 特效、声音、商店和战术界面 |
