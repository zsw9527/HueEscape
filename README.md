# 色块大逃亡（Hue Escape）

一款在微信小程序内运行的休闲躲避类小游戏：玩家控制一颗小球，只吃与自身颜色相同的方块；每吃到一块，小球颜色会随机切换，难度随分数与时间逐步升高。

---

## 游戏功能

### 核心玩法

- **同色吞噬**：场上会持续从屏幕边缘生成彩色方块并向场内移动。小球只能碰撞**当前自身颜色**的方块；碰撞后得分 +1，小球颜色切换为新的随机色。
- **异色即死**：若撞到与当前颜色不同的方块，本局结束（在无敌状态下除外，见下文）。
- **拖拽控制**：在画布上拖动手指，小球会平滑跟随目标位置，且不会移出屏幕安全边界。

### 进阶机制

- **连击（Combo）**：连续吃到同色方块会累计 Combo；界面显示 Combo 进度条。若在时限内中断连击，Combo 清零。
- **狂暴（Frenzy）**：当 Combo 达到 **5** 时触发约 **3.2 秒**的狂暴：期间为无敌，且**与当前颜色相同的方块**会被吸附并向玩家加速靠拢，便于快速清场与续分。
- **短暂护盾**：吃到方块后会有极短无敌帧；狂暴与复活时会有更长的护盾时间。
- **难度曲线**：生成间隔、方块速度、场上颜色种类数量会随分数与游戏时长变化，整体节奏逐渐变快。

### 经济与外观

- **积分（金币）**：对局中得分会按规则转化为积分，用于在商店中解锁皮肤。
- **皮肤系统**：
  - **经典**：默认皮肤，标准拖尾长度。
  - **彩虹**：更长拖尾，拖尾颜色按色谱轮换。
  - **粒子**：移动时额外产生粒子特效。
  - 未拥有的皮肤需消耗积分解锁；已拥有可随时切换。

### 单局与存档

- **本局得分 / 历史最高**：面板与 HUD 中展示。
- **原地复活**：每局在首次死亡后，可选择**一次**原地复活：清除场上异色方块、回到中心并附带护盾，然后继续游戏。
- **本地存档**：最高分、上次得分、积分、已拥有皮肤、当前选中皮肤、最近若干局战绩等通过本地存储持久化；切后台若在游玩中会保存进度。

### 社交与反馈

- **分享**：支持分享给微信好友与分享到朋友圈（右上角菜单或面板内分享按钮），文案会带上本局坚持时长、得分与最高纪录等信息。
- **触感反馈**：吃到方块时轻震动，游戏结束时长震动。

### 界面说明

- 全屏 **Canvas** 负责游戏画面（背景网格、方块、粒子、玩家与飘字）。
- **WXML** 叠加 HUD（分数、当前模式文案、最高纪录、Combo 条）以及开始/结束时的半透明面板（统计、皮肤选择、开始/复活/分享等按钮）。

---

## 技术栈

| 类别 | 说明 |
|------|------|
| **运行平台** | [微信小程序](https://developers.weixin.qq.com/miniprogram/dev/framework/) |
| **项目形态** | 原生小程序（`compileType: miniprogram`），无额外前端框架依赖 |
| **逻辑语言** | JavaScript（ES6+，工程内开启 ES6 与 Babel 相关编译选项） |
| **视图结构** | WXML |
| **样式** | WXSS（含全局 `app.wxss` 与页面级样式）；小程序基础库 **Style v2**（`app.json` 中 `"style": "v2"`） |
| **渲染与动画** | **Canvas 2D**（`<canvas type="2d">` + `wx.createSelectorQuery` 获取节点后使用标准 **CanvasRenderingContext2D**）；主循环使用 `canvas.requestAnimationFrame`（降级为 `setTimeout`） |
| **小程序 API** | `Page` 生命周期；`wx.getStorageSync` / `wx.setStorageSync` 本地存储；`wx.showShareMenu`、`onShareAppMessage`、`onShareTimeline` 分享；`wx.vibrateShort` / `wx.vibrateLong` 震动；`wx.showToast` 提示；`wx.getWindowInfo` / `wx.getDeviceInfo`（新 API）与 `wx.getSystemInfoSync`（兼容降级）获取窗口与设备信息 |
| **工程配置** | `project.config.json`（如基础库版本、编译选项）；`app.json` 页面路由与窗口主题；`lazyCodeLoading: requiredComponents` 按需注入组件 |

### 实现要点（便于维护与扩展）

- 游戏状态（`ready` / `playing` / `ended`）与数据绑定在 `Page.data`，与 Canvas 内的实体状态（玩家、方块数组、粒子等）分工协作。
- 碰撞采用圆形玩家与方形色块之间的简化距离判定；方块运动使用速度向量与旋转角速度。
- 存档键名：`hue_escape_progress`（见 `pages/index/index.js` 中的常量）。

---

## 如何运行

1. 安装 [微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)。
2. 导入本项目目录，使用自己的小程序 AppID（或测试号）即可预览与调试。

---

## 仓库结构（简要）

- `app.js` / `app.json` / `app.wxss`：小程序全局入口与样式  
- `pages/index/`：游戏主页面（`index.js` 核心逻辑、`index.wxml` 布局、`index.wxss` 样式、`index.json` 页面配置）  
- `project.config.json`、`sitemap.json`：工程与索引配置  
