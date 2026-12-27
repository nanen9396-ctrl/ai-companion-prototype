# Interactive House Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将共同生活页重构为一座包含房间、物件事件、人物换装、礼物和布置的可探索模拟小屋。

**Architecture:** 使用单张 2x2 房屋剖面图作为稳定背景，React 状态控制房间镜头、热点和底部抽屉。事件抽取与热点映射保持在 `livingGame.js` 的纯函数中，UI 只消费结果；心意小铺继续复用当前购买体验状态。

**Tech Stack:** React 19、Vite 6、原生 CSS 动画、Canvas 点击火花、现有 Lucide 图标。

## Global Constraints

- 同屏随机事件最多四个。
- 原首页人物图不用于共同生活的换装展示。
- 不新增动画依赖，不接入真实支付。
- 动画必须支持 `prefers-reduced-motion`。
- 保留聊天、记忆、通知、今日安排与设备工具功能。

---

### Task 1: 房间与事件数据层

**Files:**
- Modify: `src/livingGame.js`
- Modify: `qa/living-game-test.mjs`

**Interfaces:**
- Produces: `houseRooms`, `missionLocations`, `chooseRoomMissions(missions, roomId, recentIds, random, limit)`。

- [ ] 在 `qa/living-game-test.mjs` 中先断言四个房间都有任务、每个任务热点合法、抽取结果不超过四个且排除最近任务。
- [ ] 运行 `node qa/living-game-test.mjs`，确认因接口不存在而失败。
- [ ] 在 `livingGame.js` 中添加最小房间配置、任务位置映射和抽取函数。
- [ ] 再次运行测试并确认通过。

### Task 2: 房屋与人物视觉资产

**Files:**
- Create: `public/assets/living-house.png`
- Create: `public/assets/living-outfit-home.png`
- Create: `public/assets/living-outfit-moon.png`
- Create: `public/assets/living-outfit-hairpin.png`
- Create: `public/assets/living-outfit-evening.png`

**Interfaces:**
- Produces: 一张 2x2 房屋剖面图和四张透明全身角色图。

- [ ] 生成无人物、无文字的四区域现代住宅剖面图并进行视觉检查。
- [ ] 以现有角色图为身份参考生成四套共同生活全身形象，使用纯色键控背景。
- [ ] 去除键控背景，检查透明角、主体覆盖率和发丝边缘。

### Task 3: 可探索房屋组件

**Files:**
- Create: `src/ClickSpark.jsx`
- Modify: `src/LivingGamePanel.jsx`
- Modify: `src/App.jsx`

**Interfaces:**
- Consumes: `houseRooms`、`missionLocations`、`chooseRoomMissions`。
- Produces: 房间导航、镜头转场、最多四个物件热点、任务底部抽屉。

- [ ] 扩展 UI 冒烟测试，先断言房间导航、热点数量和任务抽屉行为并确认失败。
- [ ] 添加基于 React Bits ClickSpark 的无依赖轻量组件。
- [ ] 重写 `LivingGamePanel` 为场景画布，热点点击后调用 `onOpenMission(id)`。
- [ ] 在 `App.jsx` 中补齐 `activeRoom`、`roomMissionIds` 与抽屉状态的持久化和更新。
- [ ] 运行内容测试与 UI 冒烟测试。

### Task 4: 心意小铺场景联动

**Files:**
- Modify: `src/livingGame.js`
- Modify: `src/LivingGamePanel.jsx`
- Modify: `src/App.jsx`
- Modify: `qa/living-ui-smoke.mjs`

**Interfaces:**
- Produces: `outfitId`、`giftId`、`decorId` 驱动的场景图层。

- [ ] 先写外观、礼物和布置可在场景中显示的 UI 断言并确认失败。
- [ ] 为商品增加场景资源或图层元数据。
- [ ] 让体验操作只更新共同生活场景，不修改首页聊天形象。
- [ ] 运行 UI 冒烟测试并确认三类商品均生效。

### Task 5: 样式、动效与发布验证

**Files:**
- Modify: `src/styles.css`
- Modify: `qa/capture-living-preview.mjs`

**Interfaces:**
- Produces: 390px 手机视图、桌面居中视图、减少动态效果模式。

- [ ] 实现场景镜头、热点呼吸、抽屉与商品预览样式。
- [ ] 运行内容测试和 UI 冒烟测试。
- [ ] 运行 `pnpm run build` 并确认无错误。
- [ ] 截取手机与桌面预览，检查热点、人物、抽屉和底部导航无重叠。
- [ ] 生成新的 Vercel 根目录部署包，排除 3D、QA、截图、`node_modules` 和 `dist`。

