# Bedroom And Mini-games Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为共同生活小屋新增卧室与服装衣橱，并用时机、翻牌和节奏小游戏替代部分单纯文字选择。

**Architecture:** 房屋背景升级为 3x2 剖面图，五个房间通过同一张图片的镜头平移切换。小游戏由 `livingGame.js` 提供纯配置和判定函数，`LivingMiniGame.jsx` 负责表现，完成后继续调用现有 `completeLivingMission`。卧室衣橱直接读取 `giftedIds` 和 `outfitId`，不新建库存系统。

**Tech Stack:** React 19、Vite 6、原生 CSS 动画、现有 Canvas 点击反馈、Lucide 图标。

## Global Constraints

- 不新增依赖，不改变首页聊天人物资源。
- 房间热点仍不超过四个。
- 卧室展示默认服装和已体验/购买的外观。
- 小游戏支持触摸操作和 `prefers-reduced-motion`。
- 保留原有选择、顺序和配对事件，形成混合内容池。

---

### Task 1: 卧室与小游戏数据

**Files:**
- Modify: `qa/living-game-test.mjs`
- Modify: `src/livingGame.js`

**Interfaces:**
- Produces: `miniGameConfigs`、`evaluateTimingAttempt(progress)`、`createMemoryDeck(items, random)`、`evaluateRhythmInput(pattern, input)`。

- [ ] 先断言 `houseRooms` 包含 `bedroom`，卧室至少有四个事件，外观商品的 `sceneRoom` 为 `bedroom`。
- [ ] 先断言时机判定只在 0.42–0.58 成功；翻牌牌组包含成对项目；节奏判定能区分继续、完成和重置。
- [ ] 运行内容测试，确认新接口缺失导致失败。
- [ ] 添加卧室房间、迁移四个事件并实现三个最小纯函数。
- [ ] 运行内容测试并确认通过。

### Task 2: 五房间视觉背景

**Files:**
- Create: `public/assets/living-house-v2.png`
- Modify: `src/LivingGamePanel.jsx`
- Modify: `src/living-house.css`

**Interfaces:**
- Produces: 3x2 五房间主图和 `room-bedroom` 镜头位置。

- [ ] 使用内置 ImageGen 生成客厅、厨房、衣帽间、阳台、卧室和连接走廊组成的同一住宅。
- [ ] 检查卧室中的床、床头柜、衣柜和穿衣镜清晰可点击。
- [ ] 将房屋镜头从 2x2 调整为 3x2，并给五个房间设置稳定坐标。
- [ ] 将人物脚底锚定到每个房间的地面，按房间调整左右位置和比例。

### Task 3: 三种互动小游戏

**Files:**
- Create: `src/LivingMiniGame.jsx`
- Modify: `src/LivingGamePanel.jsx`
- Modify: `src/App.jsx`
- Modify: `src/living-house.css`
- Modify: `qa/living-ui-smoke.mjs`

**Interfaces:**
- Consumes: `miniGameConfigs` 和纯判定函数。
- Produces: `onCompleteMiniGame()`。

- [ ] 先在 UI 冒烟测试中断言小游戏区域可出现，确认旧界面失败。
- [ ] 实现料理时机条：光点进入金色区时点击。
- [ ] 实现六张翻牌配对：完成三组后结束。
- [ ] 实现四拍节奏复现：播放示范后由用户按顺序点击。
- [ ] 小游戏成功时调用现有任务完成函数并写入记忆。

### Task 4: 卧室衣橱

**Files:**
- Modify: `src/LivingGamePanel.jsx`
- Modify: `src/App.jsx`
- Modify: `src/living-house.css`
- Modify: `qa/living-ui-smoke.mjs`

**Interfaces:**
- Produces: 卧室内 `bedroom-closet`，只展示 `home` 与 `giftedIds` 中的外观商品。

- [ ] 先断言卧室存在衣橱入口，未获得服装不显示。
- [ ] 点击衣橱后以内联抽屉展示可用服饰。
- [ ] 点击服饰立即更新 `outfitId` 和场景人物，不重复写入购买记录。
- [ ] 运行 UI 冒烟测试验证衣橱持久化。

### Task 5: 验证与部署

**Files:**
- Modify: `qa/capture-living-preview.mjs`

**Interfaces:**
- Produces: 手机卧室、小游戏和人物落位截图；新的 Vercel 根目录部署包。

- [ ] 运行内容测试和浏览器冒烟测试。
- [ ] 截取客厅、厨房、卧室和小游戏手机画面，检查人物脚底、热点与导航。
- [ ] 运行生产构建；若外部额度审批阻断则明确记录。
- [ ] 生成部署包并核对包含新背景和小游戏文件，排除 QA、3D、`node_modules` 与 `dist`。

