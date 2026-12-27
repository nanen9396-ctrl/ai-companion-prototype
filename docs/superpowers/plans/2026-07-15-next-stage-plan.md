# 内容运营与提醒闭环 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:test-driven-development` for each task and `superpowers:verification-before-completion` before deployment.

**Goal:** 在不扩张技术栈的前提下，把当前原型推进到可供 20 人稳定内测、能持续更新共同生活内容并形成回访闭环的版本。

**Architecture:** 保留 React/Vite、Vercel Functions、Supabase、DeepSeek 与和风天气。共同生活玩法引擎和视觉资源继续留在前端，内容定义、曝光记录、提醒任务和通知记录进入 Supabase；前端保留少量离线内容。暂不建设独立运营后台，内容维护先使用 Supabase Studio。

**Tech Stack:** React 19、Vite 6、Vercel Functions、Supabase Postgres、Node.js 原生 `fetch`。

## 现有基线

- 可撤销会话、换机云端恢复、输入/输出审核、去标识化事件、用户数据导出和账号级联删除已上线。
- DeepSeek、和风天气与 Supabase 已有错误率和 P95 延迟数据源。
- 后端测试当前为 24/24；生产部署状态为 `READY`。
- 当前使用 7 个 Vercel Functions，新增两个接口后仍低于 12 个函数上限。

## 全局约束

- 对外内测前，角色姓名、立绘、Q 版、服饰、声音、台词与世界观必须替换为已授权或原创资产。
- 不引入新的状态管理、日期、定时任务或 CMS 依赖；现有能力足够完成本阶段。
- 不大规模重写 `src/App.jsx`，只抽离本阶段新增的 API 客户端和必要状态逻辑。
- Secret Key 只存在 Vercel 服务端环境变量中，前端不得接触 Supabase Service Role Key。
- 每项功能先写失败测试，再实现最小代码，最后执行完整后端测试、构建和浏览器验证。
- 当前本地目录没有可用 Git 历史；执行检查点使用测试与部署记录，恢复 GitHub 仓库连接后再按任务提交。

---

## 第一批：可配置内容池（预计 4 至 6 个开发日）

### Task 1: 内容目录与曝光数据

**Files:**
- Create: `migrations/012_content_catalog.sql`
- Create: `server/models/content.js`
- Test: `tests/content-selection.test.mjs`

**Data Model:**
- `content_items`: `id`、`content_type`、`scene`、`title`、`payload jsonb`、`tags text[]`、`weight`、`cooldown_days`、`relationship_min`、`start_at`、`end_at`、`enabled`、`version`、时间戳。
- `content_exposures`: `id`、`user_id`、`content_id`、`scene`、`shown_at`、`completed_at`、`outcome jsonb`；用户删除时级联清理。

**Rules:**
- [ ] 先测试：按场景、时段、关系阶段与活动有效期过滤内容。
- [ ] 先测试：排除冷却期内容和最近 30 次曝光中的明显重复。
- [ ] 使用 `user_id + date + scene` 作为稳定随机种子；同一天反复刷新不能无限重抽。
- [ ] 加权选择每个场景最多 4 项，内容不足时允许少于 4 项。
- [ ] 为料理、乐理、花园、委托、礼物剧情、服饰和家具迁入首批内容。

### Task 2: 内容接口

**Files:**
- Create: `api/content.js`
- Modify: `server/models/content.js`
- Test: `tests/content-api.test.mjs`

**Interface:**
- `GET /api/content?scene=<scene>`：鉴权后返回最多 4 个候选内容。
- `POST /api/content`：记录 `shown` 或 `completed`，接受 `contentId`、`eventType` 和可选 `outcome`。

**Acceptance:**
- [ ] 未登录请求返回 401，用户只能写入自己的曝光记录。
- [ ] 非法场景、内容 ID 和过大 `outcome` 被拒绝。
- [ ] 数据库暂时不可用时返回明确降级信号，不把内部错误暴露给前端。
- [ ] API 调用写入现有 `api_events`，不保存完整用户文本。

### Task 3: 共同生活前端接入

**Files:**
- Create: `src/api/contentClient.js`
- Modify: `src/App.jsx`
- Modify: `src/livingGame.js`
- Modify: `src/LivingGamePanel.jsx`
- Test: `src/livingGame.test.js`

**Behavior:**
- [ ] 进入或切换房间时读取远程候选内容，加载期间保持当前房间稳定。
- [ ] 将现有 `livingMissions` 缩减为离线兜底集，网络失败仍可完成一次完整互动。
- [ ] 曝光和完成采用幂等记录；重复点击不会重复发奖或重复写记忆。
- [ ] 服饰、礼物、布置继续改变具体场景，不回退为仅显示首页立绘。

**验收：** 同一测试账号连续模拟 7 天，每个房间一次最多出现 4 个热点，无连续重复；在 Supabase Studio 修改启停或权重后，无需重新部署即可生效；离线模式仍可玩。

---

## 第二批：服务端提醒与多端通知（预计 3 至 5 个开发日）

### Task 4: 提醒与通知数据模型

**Files:**
- Create: `migrations/013_reminder_jobs.sql`
- Create: `server/models/reminder.js`
- Test: `tests/reminders.test.mjs`

**Data Model:**
- `reminder_jobs`: `id`、`user_id`、`task_id`、`timezone`、`trigger_at`、`status`、`snooze_count`、`idempotency_key`、时间戳。
- `user_notifications`: `id`、`user_id`、`type`、`title`、`body`、`source_id`、`read_at`、`cancelled_at`、时间戳。

**Rules:**
- [ ] 今日安排改用稳定字符串 ID，并保存具体日期、时间和 IANA 时区。
- [ ] `user_id + task_id + trigger_at` 形成唯一幂等键。
- [ ] 修改安排取消旧任务并创建新任务；删除安排取消所有未触发任务。
- [ ] “稍后提醒”默认延后 10 分钟，并限制连续延后次数。
- [ ] 多设备领取同一到期提醒时，只允许一条有效通知记录。

### Task 5: 提醒接口与前端同步

**Files:**
- Create: `api/reminders.js`
- Create: `src/api/reminderClient.js`
- Modify: `src/App.jsx`
- Test: `tests/reminders-api.test.mjs`

**Interface:**
- `GET /api/reminders?dueBefore=<iso>`：获取当前用户的到期提醒和通知。
- `POST /api/reminders`：创建、修改或稍后提醒。
- `DELETE /api/reminders?id=<id>`：取消当前用户提醒。

**Behavior:**
- [ ] Web 原型在启动、回到前台和固定间隔时拉取到期提醒，不提前引入常驻任务服务。
- [ ] 新增、修改、删除今日安排后立即同步服务端；断网操作恢复网络后按更新时间对账。
- [ ] 弹窗沿用现有人物提醒样式；确认后所有设备同步已处理状态。
- [ ] 静默时段只延后非紧急应用内提醒，不丢失通知记录。
- [ ] 小程序阶段复用同一任务表接微信订阅消息，不改当前数据契约。

**验收：** 创建、修改、删除、延后提醒在双设备一致；重复请求不产生重复弹窗；关闭页面后重新打开仍能补发未处理提醒。

---

## 第三批：指标与 20 人内测（预计 2 至 3 个开发日）

### Task 6: 留存事件与发布门槛

**Files:**
- Modify: `server/telemetry.js`
- Modify: `api/content.js`
- Modify: `api/reminders.js`
- Modify: `src/App.jsx`
- Create: `docs/beta-test-checklist.md`
- Test: `tests/telemetry.test.mjs`

**Events:**
- `onboarding_complete`、`first_chat_complete`、`content_shown`、`content_completed`、`reminder_fired`、`reminder_acknowledged`、`return_day`。

**Release Gates:**
- [ ] API 成功率不低于 99%，空白页与阻断性崩溃为 0。
- [ ] 7 天内容明显重复率低于 10%，提醒重复数为 0。
- [ ] DeepSeek、和风天气与 Supabase 错误能在 Vercel 日志中定位到错误类别。
- [ ] 完成 iPhone、Android、桌面、弱网、断网恢复和双设备同步检查。
- [ ] 先邀请 20 人内部体验一周；通过门槛后再扩大到 50 至 100 人。

本阶段继续使用 Supabase Studio 与 Vercel 观察数据，不建设独立管理站或告警平台。

---

## 外部依赖并行轨道

1. **微信小程序：** 准备 `AppID`、`AppSecret`、合法域名、隐私政策、AI 内容标识与平台审核材料；到位后接微信身份和订阅消息。
2. **正式内容审核：** 获得第三方审核服务地址与密钥后接入现有审核网关，本地规则继续故障兜底。
3. **备份恢复：** Supabase 套餐支持备份或 PITR 后，在隔离项目完成一次真实恢复演练。
4. **支付：** 微信商户号、回调域名、商品与退款规则完备后，才实现订单、回调验签、权益发放、退款与恢复购买。
5. **版权：** 外部测试前完成原创角色和商业素材替换；未获得授权前不以任何现有游戏角色作为宣传案例。

## 后续阶段顺序

1. 可配置内容池与重复抑制。
2. 服务端提醒与多端通知。
3. 指标补齐与 20 人内部测试。
4. 微信身份、小程序适配和订阅消息。
5. 留存信号稳定后接支付、高级版权益与心意小铺商品。
6. 50 至 100 人商业内测后，再决定原生 App、多角色、3D 或实体终端。

## 明确延后

- 真实智能家居、3D 人物、实体终端。
- 独立 CMS、运营后台、自建推送服务。
- 大规模重构 `src/App.jsx` 或更换现有前端框架。
- 在留存数据和商户资质到位前实现模拟支付或复杂会员体系。

## 每批通用验证

```powershell
npm run test:backend
npm run build
```

随后使用 Playwright 验证桌面与手机视口的：首页聊天、共同生活热点、今日安排提醒、通知处理、断网降级和重新登录恢复；生产预览确认后再升级正式部署。
