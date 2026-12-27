# 共同生活游戏 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 AI 陪伴应用加入可轮换的共同生活委托、记忆奖励和高级版情感化商品入口。

**Architecture:** 将纯游戏内容和随机选择逻辑放入 `src/livingGame.js`，使其能独立测试。`src/App.jsx` 只持有本地状态并渲染共同生活页面，完成事件继续调用既有记忆与通知机制。`src/styles.css` 以现有温和、高级的移动端视觉为基础，增加任务舞台、进度和小铺状态。

**Tech Stack:** React 19、Vite、lucide-react、浏览器 localStorage、现有 PNG 角色素材。

## Global Constraints

- 保持现有聊天、天气、激活、日程与设备控制行为不变。
- 不新增依赖，不接真钱支付，不使用体力、抽卡、数值付费或失败惩罚。
- 委托池至少 24 个，最近八次不重复，三种互动类型均至少覆盖六个委托。
- 所有游戏结果写入记忆时间线；动画遵循用户的 reduced-motion 设置。

---

### Task 1: 内容池与随机选择

**Files:**
- Create: `src/livingGame.js`
- Create: `qa/living-game-test.mjs`

**Interfaces:**
- Produces: `livingMissions`, `chooseLivingMission(missions, recentIds, random)` 与 `livingShopItems`。
- Consumes: 无运行时 API。

- [ ] **Step 1: 写入失败测试**

```js
assert.equal(livingMissions.length >= 24, true);
assert.equal(new Set(livingMissions.map((mission) => mission.id)).size, livingMissions.length);
assert.notEqual(chooseLivingMission(livingMissions, livingMissions.slice(0, 8).map((mission) => mission.id), () => 0).id, livingMissions[0].id);
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node qa/living-game-test.mjs`
Expected: module-not-found failure for `src/livingGame.js`.

- [ ] **Step 3: 实现数据与选择函数**

```js
export function chooseLivingMission(missions, recentIds = [], random = Math.random) {
  const fresh = missions.filter((mission) => !recentIds.includes(mission.id));
  const pool = fresh.length ? fresh : missions;
  return pool[Math.floor(random() * pool.length)];
}
```

每个委托包含 `id`、`category`、`title`、`scene`、`kind`、`prompt`、`options`、`answer`、`memory` 和 `keepsake`；`kind` 仅使用 `choice`、`sequence`、`pair`。

- [ ] **Step 4: 运行测试确认通过**

Run: `node qa/living-game-test.mjs`
Expected: `Living game content test passed`.

### Task 2: 共同生活页面与委托结算

**Files:**
- Modify: `src/App.jsx`
- Modify: `src/styles.css`

**Interfaces:**
- Consumes: `livingMissions`、`chooseLivingMission`。
- Produces: localStorage 中的 `ai-companion.living-game` 状态、记忆时间线条目及生活印记。

- [ ] **Step 1: 写入页面状态失败测试**

在 `qa/living-game-test.mjs` 中断言任务类型限定为三种，且每个任务都有记忆与生活印记。

- [ ] **Step 2: 运行测试确认失败**

Run: `node qa/living-game-test.mjs`
Expected: task-shape assertion failure.

- [ ] **Step 3: 实现页面状态和三种互动**

在 `App.jsx` 增加 `livingGame`、`activeMission`、`missionProgress`、`missionSelection` 状态。保留 `smart` 路由键但将标签和页面标题改为“共同生活”。选择、顺序、配对均使用稳定尺寸按钮；完成后调用 `addTimelineMemory` 和 `addNotification`，并把最近委托限制为八项。

- [ ] **Step 4: 实现响应式舞台样式**

在 `styles.css` 添加无嵌套卡片的舞台布局、分类徽标、固定高度互动区域、完成状态和 reduced-motion 回退。复用现有角色图与 Q 版素材，不重做首页。

- [ ] **Step 5: 运行测试确认通过**

Run: `node qa/living-game-test.mjs`
Expected: `Living game content test passed`.

### Task 3: 高级版与心意小铺入口

**Files:**
- Modify: `src/App.jsx`
- Modify: `src/styles.css`

**Interfaces:**
- Consumes: `livingShopItems`。
- Produces: 高级版权益面板、按类别分组的商品预览与体验赠礼记录。

- [ ] **Step 1: 写入失败测试**

```js
assert.equal(livingShopItems.some((item) => item.category === "外观"), true);
assert.equal(livingShopItems.some((item) => item.category === "礼物"), true);
assert.equal(livingShopItems.some((item) => item.category === "布置"), true);
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node qa/living-game-test.mjs`
Expected: category assertion failure.

- [ ] **Step 3: 实现体验入口**

在“我的”中增加“高级版”入口，在共同生活页增加“心意小铺”。商品显示情感触发说明与后期开售价格参考；点击仅显示“体验赠予”结果、人物反馈和记忆，明确不触发真实付款。

- [ ] **Step 4: 运行测试确认通过**

Run: `node qa/living-game-test.mjs`
Expected: `Living game content test passed`.

### Task 4: 资产、构建与回归

**Files:**
- Create: `public/assets/living-kitchen.png`
- Modify: `src/App.jsx`
- Modify: `src/styles.css`

- [ ] **Step 1: 生成无人物的夜间厨房场景资产**

使用原创插画厨房背景，保留角色立绘作为前景，避免使用既有游戏官方场景。

- [ ] **Step 2: 检查移动端与桌面端**

Run: `pnpm run build`
Expected: Vite build exits 0.

- [ ] **Step 3: 检查后端回归**

Run: `node qa/qweather-request-test.mjs`
Expected: `QWeather request test passed`.
