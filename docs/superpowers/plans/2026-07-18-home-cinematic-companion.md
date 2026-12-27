# 首页情境电影窗实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用时间场景、对话情绪立绘和克制的点击回应丰富首页顶部，不改变现有功能。

**Architecture:** 新建纯函数模块 `src/homeScene.js` 负责时间、天气和形象映射；`App.jsx` 只负责状态与渲染；`styles.css` 负责分层构图和 reduced-motion。素材均保存在 `public/assets`。

**Tech Stack:** React 19、CSS、Node test、Vite、Playwright。

## Global Constraints

- 不新增依赖。
- 不调用新的天气接口，不从 system prompt 猜测天气。
- 保留现有聊天、偏好、形象选择和消息保存行为。
- 首页顶部不新增可见说明文字或额外热点。

---

### Task 1: 场景选择逻辑

**Files:**
- Create: `src/homeScene.js`
- Create: `tests/home-scene.test.mjs`

- [ ] 先写时间边界、天气识别和人物映射测试，并运行确认因模块缺失而失败。
- [ ] 实现 `getHomeTimePhase(date)`、`inferHomeWeather(messages)` 和 `resolveHomeCharacter(appearance, modelTone)`。
- [ ] 运行 `node tests/home-scene.test.mjs`，确认全部通过。

### Task 2: 场景与人物素材

**Files:**
- Create: `public/assets/home-scene-{morning,day,dusk,night}.png`
- Create: `public/assets/home-character-{calm,warm,concern,guard,butler}.png`

- [ ] 生成一组无人物的四时居家背景。
- [ ] 生成与现有角色一致的四情绪人物和管家人物绿幕素材。
- [ ] 使用本地 chroma-key helper 去背景、去绿边并检查透明通道。

### Task 3: 首页分层舞台

**Files:**
- Modify: `src/App.jsx`
- Modify: `src/styles.css`
- Modify: `tests/mobile-resilience.test.mjs`

- [ ] 先写 DOM 分层、键盘互动、reduced-motion 和移动端尺寸的源码回归测试，运行确认失败。
- [ ] 接入背景、人物、天气氛围和点击回应状态。
- [ ] 保留固定形象映射，更新“随对话切换”的人物资源。
- [ ] 运行场景测试和移动端测试，确认通过。

### Task 4: 视觉与生产验证

**Files:**
- Modify: `tmp/verify-home-cinematic.mjs`

- [ ] 在 390×844、360×800 和桌面尺寸验证四时间场景、四人物状态、键盘激活与无重叠。
- [ ] 运行完整测试与 `vite build`。
- [ ] 部署 Vercel 生产环境并在线复验素材状态。
