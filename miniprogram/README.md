# 微信小程序前端

该目录是项目唯一的小程序前端入口，复用当前 Vercel API 与 Supabase 数据，不依赖 React、React DOM、WebView 或 `node_modules`。不要把上一级 Web 项目根目录导入微信开发者工具。

## 项目结构

```text
miniprogram/
├─ project.config.json       微信开发者工具项目配置
├─ app.js                    小程序入口
├─ app.json                  页面、窗口与底部导航配置
├─ app.wxss                  全局样式
├─ config.js                 生产 API 与远程素材域名
├─ sitemap.json              索引规则
├─ pages/
│  ├─ home/                  首页与 AI 对话
│  ├─ record/                今日安排与记忆
│  ├─ living/                共同生活
│  └─ me/                    激活与个人资料
└─ utils/
   ├─ request.js             带会话认证的 wx.request 封装
   └─ storage.js             本地会话与匿名身份存储
```

## 导入

1. 在微信开发者工具中选择“导入项目”。
2. 项目目录选择本目录 `miniprogram/`，确保所选目录中能直接看到 `project.config.json` 和 `app.json`。
3. 首次本地预览可保留 `project.config.json` 中的 `touristappid`；真机测试和发布时替换为已注册小程序的 AppID。
4. 生产发布前，在微信公众平台配置服务器域名：
   - `request` 合法域名：`https://ai-companion-prototype-eta.vercel.app`
   - `downloadFile` 合法域名：`https://ai-companion-prototype-eta.vercel.app`
5. 仓库中的 `project.config.json` 已关闭开发阶段的合法域名校验；正式版仍必须在微信公众平台配置合法域名。

## 后端连接

- 小程序请求入口：`https://ai-companion-prototype-eta.vercel.app`
- Supabase 项目 URL：`https://pizlubapslwbpeopwqwc.supabase.co`
- AI Edge Function：`https://pizlubapslwbpeopwqwc.supabase.co/functions/v1/companion-chat`
- 当前小程序不直连 Supabase Secret Key；所有 Secret Key 只能保留在 Vercel 或 Supabase 服务端。

## 已适配

- 首页：AI 告知、对话持久化、逐字回复、弱网提示、匿名 10 条试聊与已激活会话。
- 记录：按时间添加/删除安排、服务端提醒轮询、跨设备同步、记忆时间线。
- 共同生活：五个房间、每日最多四个事件、自由选项互动、完成结果与记忆写入。
- 我的：激活码、称呼、城市、说话偏好和本机会话退出。

## 发布前清单

- 替换真实 AppID，并完成微信小程序主体认证、隐私保护指引和用户协议。
- 确认 Vercel 域名可从中国大陆稳定访问；正式商业版建议绑定已备案自有域名。
- 在开发者工具分别执行真机调试、体验版测试与代码质量检查。
- 微信网络请求与应用配置参考官方文档：
  - <https://developers.weixin.qq.com/miniprogram/dev/api/network/request/wx.request.html>
  - <https://developers.weixin.qq.com/miniprogram/dev/reference/configuration/app.html>
