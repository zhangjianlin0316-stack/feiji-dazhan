# 飞机大战 · 苍穹征途

三维垂直卷轴空战。驾驶战机穿过云海、群岛、熔岩与星云，直取外星母舰核心。全部图形由代码绘制，Three.js 已内置在 `vendor/`，无需安装依赖，断网也能在本地游玩。

**在线试玩：** [https://zhangjianlin0316-stack.github.io/feiji-dazhan/](https://zhangjianlin0316-stack.github.io/feiji-dazhan/)

## 特性

- 五关连续战役，每关独立场景、敌机编队与关底首领
- 首领三阶段弹幕，血量越低攻势越密
- 自动射击，并可拾取散射、激光、追踪导弹、护盾、僚机、炸弹、加血、时间减速与磁吸金币
- 通关后进入补给站，用本局金币强化火力与装备
- 标题画面可选高 / 中 / 低画质，兼顾 4K 与低配设备
- 键鼠与触摸均可操作，最高分保存在浏览器 `localStorage`

## 关卡与首领

1. 云海上空 · 破晓远征 — 云巅空母「曦光」
2. 海洋与岛屿 · 碧波航线 — 深海铁卫「利维坦」
3. 火山熔岩 · 焦土炼狱 — 熔核魔神「祝融」
4. 太空星云 · 星环远征 — 星云主宰「赫利俄斯」
5. 母舰核心 · 终焉决战 — 外星母核「阿特拉斯」

## 操作

- **移动**：方向键 / WASD / 鼠标拖拽 / 触摸滑动
- **射击**：自动开火，空格亦可
- **炸弹**：`B` 键或右下角按钮
- **暂停**：`P` / `Esc`，或右上角按钮

## 本地运行

游戏使用 ES Module，请通过本地 HTTP 服务打开，不要直接双击 `index.html`。

```bash
python3 -m http.server 8080
```

浏览器访问 [http://localhost:8080](http://localhost:8080) 。

## 画面

![标题画面](shots/01-menu.png)

![第 1 关 · 云海上空](shots/02-level1-clouds.png)

![第 2 关 · 海洋与岛屿](shots/03-level2-ocean.png)

![第 3 关 · 火山熔岩](shots/04-level3-volcano.png)

![第 5 关 · 母舰核心](shots/05-level5-mothership.png)
