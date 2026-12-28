# AI Companion Prototype

Mobile-first prototype for an otome-oriented AI companion and smart life assistant.

> Current primary deliverable: the mobile-first React Web/PWA in `src/` and `public/`, continuously deployed through Vercel. The Mini Program is paused reference work.

## Project Map

- `src/` and `public/`: primary React Web/PWA frontend and media.
- `api/`: Vercel server routes used by the Web app for chat, activation, Alipay checkout, reminders, content, devices and account data.
- `miniprogram/`: paused native WeChat Mini Program reference.
- `server/`: shared server-side authentication, safety, usage and persistence modules.
- `supabase/functions/companion-chat/`: source for the deployed Supabase Edge Function.
- `migrations/`: versioned SQL source for the Supabase database.
- `tests/`: backend, Mini Program adapter and product regression tests.
- `dist/`: generated Web build output; do not edit it.

## Local Web Preview

```bash
pnpm install
pnpm run dev
```

Create `.env.local` for real local chat:

```bash
DEEPSEEK_API_KEY=sk-your-deepseek-api-key
DEEPSEEK_MODEL=deepseek-v4-flash
```

## Build

```bash
pnpm run build
```

The production build includes a Web App Manifest and Service Worker. On supported mobile browsers, users can install the site from “我的 · 安装到手机”. Navigation checks the network first so a new Vercel deployment appears on the same link; API requests are never cached by the Service Worker.

## Continuous Deployment

Recommended setup:

1. Push this project to a GitHub repository.
2. Import the repository into Vercel.
3. Use the default Vite settings:
   - Install command: `pnpm install`
   - Build command: `pnpm run build`
   - Output directory: `dist`
4. Add environment variables in Vercel:
   - `DEEPSEEK_API_KEY`: your DeepSeek API key
   - `DEEPSEEK_MODEL`: optional, defaults to `deepseek-v4-flash`
   - `QWEATHER_API_KEY`: the API Key created in the QWeather Console
   - `QWEATHER_API_HOST`: the project-specific API Host from QWeather Console Settings, e.g. `abcxyz.def.qweatherapi.com`. A copied full `https://.../` URL also works, but do not use `devapi.qweather.com` or a documentation placeholder.
   - `ACTIVATION_CODES`: comma-separated activation codes
   - `PREMIUM_ACTIVATION_CODES`: optional comma-separated codes that grant preview premium entitlement
   - `SESSION_SECRET`: random secret of at least 32 characters used to sign login sessions
   - `SUPABASE_URL`: Supabase project URL for durable production data
   - `SUPABASE_SERVICE_ROLE_KEY`: server-only Supabase service-role key; never use a `VITE_` prefix
   - `COMPANION_NAME`: server-side public companion name used in the system prompt
   - `VITE_APP_NAME`, `VITE_COMPANION_NAME`: public app and companion names used by the client
   - `AI_COMPANION_STORE_PATH`: optional local JSON-store path for prototype data
   - `PUBLIC_APP_URL`: public Web origin, currently `https://yi.nanen.top`
   - `ALIPAY_APP_ID`: Alipay web-payment application ID
   - `ALIPAY_PRIVATE_KEY`: server-only application private key; PKCS#1 and PKCS#8 are normalized for the Node.js SDK
   - `ALIPAY_APP_PUBLIC_KEY`: application public key uploaded under the same Alipay application; checked against the private key before checkout
   - `ALIPAY_PUBLIC_KEY`: Alipay public key used to verify notifications
   - `ALIPAY_SELLER_ID`: merchant PID used for notification field validation
   - `ALIPAY_GATEWAY`: production uses `https://openapi.alipay.com/gateway.do`
   - `PAYMENT_ADMIN_SECRET`: at least 32 random characters; protects server-only refund, refund-query and close operations
5. Every future code update pushed to GitHub will update the same Vercel project link.

For local Alipay sandbox work, copy `alipay-sandbox.template.json` to `.alipay-sandbox.json` and fill it with the sandbox's original values. The local server reads that file directly; it is ignored by Git and is never deployed. Website checkout uses `alipay.trade.page.pay`, while refund, refund query and close remain server-admin operations.

Heart Shop purchases use the same signed Alipay flow. Product IDs and prices are fixed in `shared/shopCatalog.js`; the browser cannot choose an amount. Successful payment writes ownership to `user_shop_items`, `/api/shop` restores that ownership on other devices, and a completed refund removes the corresponding item. Apply migration `022_heart_shop_purchases.sql` before deploying this code.

## DeepSeek Chat

The browser calls `/api/chat`; the serverless route reads `DEEPSEEK_API_KEY` and forwards messages to DeepSeek. Do not put the API key in frontend code.

The chat API now supports DeepSeek tool calling:

- `control_device`: controls a user's saved device.
- `get_weather`: queries QWeather for live weather using the user's saved city. The request uses your project-specific API Host and `X-QW-Api-Key` header; device and weather intents are forced through tools before normal chat.

Device CRUD lives at `/api/devices` and requires the activated `x-user-id` header. Activation and profile collection live at `/api/activate`.

Plain `pnpm run dev` also serves `/api/chat` locally.

## Database

Prototype data uses a file-backed store when no production database adapter is configured. SQL migrations for a real database are in `migrations/`:

- `001_create_users_and_profiles.sql`
- `002_create_devices.sql`
- `003_create_user_states_and_reports.sql`

For Vercel production, create a Supabase project, run all migrations in order, then configure `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `SESSION_SECRET`. Without Supabase, Vercel's temporary filesystem is only suitable for local previews and disposable tests.

## Launch Safety

- Activation exchanges a code for a signed session. Protected APIs ignore client-supplied user IDs.
- Activated users synchronize chat, memories, schedules, preferences, and living-game state through `/api/state`.
- The personal center includes export, clear, account deletion, and content-report controls.
- The first-run screen discloses AI identity and data use. A rational-use reminder appears after two hours of continuous use.

### 聊天轮次恢复

应用随聊天请求提供带签发时间的轮次 ID，服务端接受 15 分钟内的原轮次重试，允许客户端时钟最多快 2 分钟。同一身份和角色的同一 ID 只对应一轮。未扣额的明确限流可以重试。已扣额但尚未开始执行设备操作的失败轮次可再尝试一次并复用原额度。已开始设备操作但无法确认结果时，请在设备面板核对。旧 JSON 客户端可以省略轮次 ID，此时没有重试回执。

迁移 024 只保存不透明轮次键、过期时间、额度和简短完成回执，不保存提示词、回复、账号明文或设备明细。收到完成回执时客户端显示结果状态，不补写聊天历史。过期 ID 即使已清理也会拒绝。每次登记会清理过期行；部署时还应在 Supabase 调度器以拥有该函数执行权限的数据库角色每小时执行 `select public.purge_expired_chat_turns();`，以覆盖闲置时段。应用回退到安全热修版本时保留 024 表及清理任务，提醒迁移 023 独立应用和验证。未配置 Supabase 的本地开发回执仅保留在单一进程。
