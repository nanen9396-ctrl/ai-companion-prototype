# 第二、三阶段实施路线

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把当前可联网、可云端持久化的原型升级为能通过首批真实用户内测，并具备账号、安全、内容运营和商业化基础的女性向 AI 共同生活产品。

**Architecture:** 保留现有 React/Vite 前端、Vercel Functions、Supabase、DeepSeek 与和风天气链路。第二阶段先完成身份、数据、安全和运营底座；第三阶段再做微信小程序适配、支付和规模化内容运营，不把真实智能家居与 3D 角色放入近期主线。

**Tech Stack:** React 19、Vite 6、Vercel Functions、Supabase Postgres、DeepSeek API、和风天气 API。

## Global Constraints

- 对外发布前必须把角色姓名、立绘、Q 版、服饰、声音、台词和世界观替换为已授权或原创资产。
- Secret Key、支付密钥和审核服务密钥只能保存在 Vercel 服务端环境变量中。
- 不做虚假支付流程；没有微信商户号前只展示商品与高级版入口，不创建真实订单。
- 用户必须能查看、纠正、导出和删除资料、记忆与共同生活状态。
- 保持不超过 12 个 Vercel API 路由，不把辅助模块放回 `api/`。

---

## 第二阶段 A：发布基础闭环（当前批次）

### Task 1: 恢复生产数据链路

**Files:**
- Modify: `server/models/supabase.js`
- Modify: `api/activate.js`
- Test: `tests/supabase.test.mjs`
- Test: `scripts/vercel-function-budget.test.mjs`

**Interfaces:**
- Consumes: Vercel `SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`、`SESSION_SECRET`
- Produces: 可用的 `/api/activate`、`/api/account`、`/api/state` 云端闭环

- [x] 增加 Secret Key ASCII/格式校验，并让激活接口返回可读错误。
- [x] 将 Vercel 函数数控制在 Hobby 上限内，并写入 12 函数上限回归测试。
- [x] 从 Supabase 重新复制 `sb_secret_...`，覆盖 Vercel 的 `SUPABASE_SERVICE_ROLE_KEY` 三个环境。
- [x] 重新生产部署并确认状态为 `READY`。
- [x] 用临时高级激活码验证：无效码 403、有效码 200、`cloudDurable=true`、账户、状态和设备均可读写。
- [x] 删除临时用户和临时激活码；永久个人测试码保持未公开。

**Verification:**
```powershell
npm run test:backend
npm run build
```

### Task 2: 正式账号与可撤销会话

**Files:**
- Create: `migrations/007_create_revocable_sessions.sql`
- Create: `server/models/session.js`
- Create: `api/session.js`
- Modify: `server/auth.js`
- Modify: `server/models/user.js`
- Modify: `src/App.jsx`
- Test: `tests/session.test.mjs`
- Test: `tests/session-api.test.mjs`

**Interfaces:**
- Consumes: 现有 `users` 账号记录；下一批接入微信 `openid/unionid`
- Produces: `createSession(userId)`、`findSessionByToken(token)`、`renewSession(token)`、`revokeSessionByToken(userId, token)` 和 `/api/session`

- [x] 复用 `users` 作为账号表并新建 `sessions`；会话只保存 SHA-256 哈希、到期时间、撤销时间和最近使用时间。
- [x] 新激活改发随机会话令牌；旧签名令牌仅作过渡兼容。
- [x] 实现续期、退出、设备会话列表和单会话撤销。
- [x] 前端启动时恢复会话；失效或退出后回到激活入口，不清空本地未同步聊天。
- [x] 资料保存改走 `/api/account PATCH`，不再重复兑换激活码或创建多余会话。
- [ ] 接入微信身份；账号凭微信身份恢复，激活码只负责首次权益兑换。
- [ ] 使用两台真机验证档案、记忆、共同生活状态和权益恢复。

**Verification:**
```powershell
node tests/session.test.mjs
npm run build
```

### Task 3: 内容安全与运行可观测性

**Files:**
- Create: `server/moderation.js`
- Create: `server/telemetry.js`
- Create: `migrations/008_moderation_and_api_events.sql`
- Modify: `api/chat.js`
- Modify: `api/report.js`
- Test: `tests/moderation.test.mjs`

**Interfaces:**
- Produces: `moderateText(text, direction)`、`recordApiEvent(event)`

- [x] 对用户输入和模型输出分别审核；命中高风险时不调用模型或不下发原文。
- [x] 保存去标识化事件：路由、供应商、状态码、耗时、错误类别和时间，不保存完整聊天正文。
- [x] 为 DeepSeek、天气、Supabase 建立错误率和 P95 延迟查询。
- [x] 举报记录增加处理状态、处理人、结论和完成时间字段；管理端处理入口随运营后台建设。
- [x] 本地规则审核采用保守降级并向用户显示可理解提示；正式第三方审核服务凭据在发布审核前接入。

## 第二阶段 B：留存与可运营内容

### Task 4: 可配置内容池与重复抑制

**Files:**
- Create: `migrations/009_content_catalog.sql`
- Create: `server/models/content.js`
- Create: `api/content.js`
- Modify: `src/App.jsx`
- Test: `tests/content-selection.test.mjs`

**Interfaces:**
- Produces: `selectContent(userId, scene, now)`，返回最多 4 个符合场景、时段、偏好和冷却规则的事件

- [ ] 将随机委托、料理配方、乐理题、阳台花园事件、礼物剧情、服饰和家具迁入内容表。
- [ ] 支持权重、场景、时段、关系阶段、冷却天数、开始/结束时间和启停状态。
- [ ] 保存用户最近 30 次内容曝光与完成记录，连续 7 天避免明显重复。
- [ ] 前端保留离线内置内容作为网络失败降级，不再作为主内容源。

### Task 5: 服务端提醒与通知闭环

**Files:**
- Create: `migrations/010_reminder_jobs.sql`
- Create: `api/reminders.js`
- Create: `server/models/reminder.js`
- Modify: `src/App.jsx`
- Test: `tests/reminders.test.mjs`

**Interfaces:**
- Produces: `scheduleReminder`、`snoozeReminder`、`cancelReminder`、`claimDueReminders`

- [ ] 今日安排保存时创建服务端提醒任务，记录时区、静默时段和幂等键。
- [ ] “再晚一会”创建新触发时间；删除安排同步取消未触发任务。
- [ ] Web 内测先使用应用内提醒；小程序阶段接微信订阅消息。
- [ ] 同一安排在多端只生成一条有效提醒和一条通知记录。

### Task 6: 隐私、备份与恢复

**Files:**
- Create: `api/export.js`
- Create: `migrations/011_privacy_jobs.sql`
- Modify: `api/account.js`
- Test: `tests/privacy.test.mjs`

- [x] 生成用户可读 JSON 导出，包含档案、记忆、安排、共同生活状态、设备模拟状态、举报记录和权益。
- [x] 删除账号时级联清理业务数据、撤销全部会话，并保留不可逆的激活码已使用标记。
- [ ] 每日备份数据库，并完成一次从备份恢复到隔离项目的演练。
- [x] 保存删除/导出任务的状态与完成时间，不把导出文件永久公开。

## 第三阶段：小程序首发与商业化

### Task 7: 微信小程序适配

**Deliverable:** 小程序负责首次体验、分享和回访；当前 Web/App 版本继续承载完整沉浸场景。

- [ ] 抽离 `src/App.jsx` 中的数据请求与领域状态，形成可供 Web 和小程序复用的 API 客户端。
- [ ] 先适配登录、聊天、今日安排、记忆、共同生活和我的；3D 实验不进入小程序包。
- [ ] 对立绘、Q 版和房间素材做分包与按需加载，验证首包、弱网和低内存设备。
- [ ] 接入微信隐私授权、订阅消息、AI 内容标识和平台审核材料。

### Task 8: 订单、会员与心意小铺

**Dependencies:** 微信商户号、回调域名、商品与退款规则准备完毕后开始。

- [ ] 新建商品、订单、支付事件、权益发放和退款表，金额统一用整数分。
- [ ] 支付回调先验签、再按事件 ID 幂等入库，事务内完成订单和权益更新。
- [ ] 换装、礼物与房间装饰作为一次性情感商品；高级版作为有期限权益，不出售战力数值。
- [ ] 实现恢复购买、退款回收未消耗权益和客服补发审计。
- [ ] 支付沙箱覆盖成功、重复回调、失败、退款和到账延迟。

### Task 9: 首批商业内测

- [ ] 仅邀请 50 至 100 名用户，记录首聊完成率、次日/七日留存、内容重复率和付费理解度。
- [ ] 核心 API 成功率目标 99%，建立 DeepSeek 首字延迟和天气失败率基线。
- [ ] 每周发布一批新共同生活内容，不依赖重新发版。
- [ ] 完成原创 IP、隐私、内容安全、未成年人和平台审核清单后再扩大投放。

## 明确延后

- 真实智能家居控制：国内生态碎片化且偏离当前“共同生活”核心，不进入第二、三阶段。
- 3D 人物：继续作为独立实验，不进入部署包；等 2D 内容留存得到验证后再评估。
- 实体终端：在账号、内容、付费和留存均稳定前不投入。

## 执行顺序

1. 修正 Supabase Secret Key 并完成 Task 1 线上验收。
2. 完成 Task 2 的可撤销会话、Task 3 与 Task 6 的应用闭环；微信身份、正式审核供应商和备份恢复演练受外部资质约束。
3. 下一批完成 Task 4、Task 5，提高共同生活内容更新能力与回访率。
4. 取得微信与商户资质后执行 Task 7、Task 8。
5. 以 Task 9 的 50 至 100 人内测数据决定是否扩展独立 App、3D 与更多角色。
