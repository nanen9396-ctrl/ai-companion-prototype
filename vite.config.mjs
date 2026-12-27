import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import chatHandler from "./api/chat.js";
import activateHandler from "./api/activate.js";
import devicesHandler from "./api/devices.js";
import stateHandler from "./api/state.js";
import accountHandler from "./api/account.js";
import reportHandler from "./api/report.js";
import contentHandler from "./api/content.js";
import sessionHandler from "./api/session.js";
import remindersHandler from "./api/reminders.js";
import shopHandler from "./api/shop.js";
import paymentHandler from "./api/payment.js";
import { resolve } from "node:path";

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      try {
        if (String(req.headers["content-type"] || "").includes("application/x-www-form-urlencoded")) {
          resolve(raw);
          return;
        }
        resolve(raw ? JSON.parse(raw) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function localApiPlugin() {
  return {
    name: "local-api",
    configureServer(server) {
      const routes = {
        "/api/chat": chatHandler,
        "/api/activate": activateHandler,
        "/api/devices": devicesHandler,
        "/api/state": stateHandler,
        "/api/account": accountHandler,
        "/api/report": reportHandler,
        "/api/content": contentHandler,
        "/api/session": sessionHandler,
        "/api/reminders": remindersHandler,
        "/api/payment": paymentHandler,
        "/api/shop": shopHandler,
      };

      server.middlewares.use(async (req, res, next) => {
        const pathname = new URL(req.url || "/", "http://localhost").pathname;
        const handler = routes[pathname];
        if (!handler) {
          next();
          return;
        }

        req.body = await readBody(req).catch(() => ({}));
        const response = {
          status(code) {
            res.statusCode = code;
            return this;
          },
          write: (chunk) => res.write(chunk),
          end: (chunk) => res.end(chunk),
          get headersSent() { return res.headersSent; },
          json(data) {
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.end(JSON.stringify(data));
          },
          send(data) {
            if (!res.hasHeader("Content-Type")) res.setHeader("Content-Type", "text/plain; charset=utf-8");
            res.end(String(data));
          },
          setHeader(name, value) {
            res.setHeader(name, value);
          },
        };

        await handler(req, response).catch((error) => {
          console.error(error);
          response.status(500).json({ error: "Local API error" });
        });
      });
    },
  };
}

function applyServerEnv(env, names) {
  for (const name of names) {
    if (!process.env[name] && env[name]) process.env[name] = env[name];
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  applyServerEnv(env, [
    "DEEPSEEK_API_KEY",
    "DEEPSEEK_MODEL",
    "QWEATHER_API_KEY",
    "QWEATHER_API_HOST",
    "ACTIVATION_CODES",
    "PREMIUM_ACTIVATION_CODES",
    "SESSION_SECRET",
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "COMPANION_NAME",
    "PUBLIC_APP_URL",
    "ALIPAY_APP_ID",
    "ALIPAY_PRIVATE_KEY",
    "ALIPAY_PUBLIC_KEY",
    "ALIPAY_SELLER_ID",
    "ALIPAY_GATEWAY",
    "PAYMENT_ADMIN_SECRET",
  ]);

  return {
    optimizeDeps: {
      include: ["react", "react-dom/client"],
    },
    server: {
      warmup: {
        clientFiles: ["./src/main.jsx"],
      },
    },
    build: {
      rollupOptions: {
        input: {
          main: resolve(process.cwd(), "index.html"),
        },
      },
    },
    plugins: [localApiPlugin(), react()],
  };
});
