# AI Companion Prototype

Mobile-first prototype for an otome-oriented AI companion and smart life assistant.

## Local Preview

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
   - `AI_COMPANION_STORE_PATH`: optional local JSON-store path for prototype data
5. Every future code update pushed to GitHub will update the same Vercel project link.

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

### 本地体验额度

开发模式可用 `VITE_MOCK_TRIAL_LIMIT=30 pnpm dev` 开启 24 小时额度示例。首次成功回复开启窗口，成功才扣额度，数据仅存当前标签页。开启时聊天走静态 fixture，其他 API 停用。构建产物仍使用原有原型额度。上线移植时应沿用生产的计量、鉴权和匿名请求头。
