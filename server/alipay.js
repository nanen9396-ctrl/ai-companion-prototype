import { AlipaySdk } from "alipay-sdk";
import { createPrivateKey, createPublicKey, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { activationProduct } from "./models/payment.js";

const supportedGateways = new Set([
  "https://openapi.alipay.com/gateway.do",
  "https://openapi-sandbox.dl.alipaydev.com/gateway.do",
]);

function readLocalSandboxConfig() {
  if (process.env.NODE_ENV === "production") return null;
  try {
    return JSON.parse(readFileSync(resolve(process.cwd(), ".alipay-sandbox.json"), "utf8"));
  } catch {
    return null;
  }
}

function required(name, fallback = "") {
  const value = String(process.env[name] || fallback || "").trim();
  if (!value) throw Object.assign(new Error(`支付宝支付尚未配置：缺少 ${name}`), { statusCode: 503 });
  return value;
}

function paymentConfigError(message, code) {
  return Object.assign(new Error(message), { statusCode: 503, code });
}

function normalizePrivateKey(value) {
  const source = String(value || "").replace(/\\n/g, "\n").trim();
  const candidates = source.includes("BEGIN ")
    ? [source]
    : [
        `-----BEGIN RSA PRIVATE KEY-----\n${source}\n-----END RSA PRIVATE KEY-----`,
        `-----BEGIN PRIVATE KEY-----\n${source}\n-----END PRIVATE KEY-----`,
      ];
  for (const candidate of candidates) {
    try {
      const key = createPrivateKey(candidate);
      return {
        key,
        pem: key.export({ type: "pkcs1", format: "pem" }).toString(),
      };
    } catch {
      // Try the other supported application-private-key encoding.
    }
  }
  throw paymentConfigError("支付宝应用私钥无法解析，请重新填写完整私钥", "invalid_private_key");
}

function normalizePublicKey(value) {
  const source = String(value || "").replace(/\\n/g, "\n").trim();
  const pem = source.includes("BEGIN ")
    ? source
    : `-----BEGIN PUBLIC KEY-----\n${source}\n-----END PUBLIC KEY-----`;
  try {
    return createPublicKey(pem);
  } catch {
    throw paymentConfigError("支付宝应用公钥无法解析，请重新填写完整公钥", "invalid_app_public_key");
  }
}

function verifyApplicationKeyPair(privateKey, appPublicKey) {
  const expected = normalizePublicKey(appPublicKey).export({ type: "spki", format: "der" });
  const actual = createPublicKey(privateKey).export({ type: "spki", format: "der" });
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw paymentConfigError(
      "支付宝应用私钥与应用公钥不匹配，请使用同一套线上应用密钥",
      "application_key_mismatch",
    );
  }
}

export function readAlipayConfig() {
  const sandbox = readLocalSandboxConfig();
  const gateway = String(
    process.env.ALIPAY_GATEWAY
      || (sandbox ? "https://openapi-sandbox.dl.alipaydev.com/gateway.do" : "https://openapi.alipay.com/gateway.do"),
  ).trim();
  if (!supportedGateways.has(gateway)) {
    throw Object.assign(new Error("ALIPAY_GATEWAY 不是受支持的支付宝官方网关"), { statusCode: 500 });
  }
  const privateKey = normalizePrivateKey(required("ALIPAY_PRIVATE_KEY", sandbox?.appPrivatePkcsKey));
  const appPublicKey = required(
    "ALIPAY_APP_PUBLIC_KEY",
    process.env.AIPAY_PUBLIC_KEY || sandbox?.appPublicKey,
  );
  verifyApplicationKeyPair(privateKey.key, appPublicKey);
  return {
    appId: required("ALIPAY_APP_ID", sandbox?.appId),
    privateKey: privateKey.pem,
    keyType: "PKCS1",
    alipayPublicKey: required("ALIPAY_PUBLIC_KEY", sandbox?.alipayPublicKey),
    sellerId: String(process.env.ALIPAY_SELLER_ID || sandbox?.merchantAccount?.userId || "").trim(),
    gateway,
  };
}

export function createAlipayService(config = readAlipayConfig(), sdkOverride) {
  const sdk = sdkOverride || new AlipaySdk({
    appId: config.appId,
    privateKey: config.privateKey,
    alipayPublicKey: config.alipayPublicKey,
    gateway: config.gateway,
    signType: "RSA2",
    keyType: config.keyType || "PKCS1",
    camelcase: false,
    timeout: 8_000,
  });

  return {
    createPaymentHtml({ orderId, notifyUrl, returnUrl, product = activationProduct, channel = "desktop" }) {
      const mobile = channel === "mobile";
      return sdk.pageExec(mobile ? "alipay.trade.wap.pay" : "alipay.trade.page.pay", "POST", {
        notifyUrl,
        returnUrl,
        bizContent: {
          out_trade_no: orderId,
          total_amount: product.amount,
          subject: product.subject,
          product_code: mobile ? "QUICK_WAP_WAY" : "FAST_INSTANT_TRADE_PAY",
          ...(mobile ? { quit_url: returnUrl } : {}),
        },
      });
    },

    verifyNotification(payload, order) {
      if (!sdk.checkNotifySign(payload)) return { valid: false, reason: "invalid_signature" };
      if (String(payload.app_id) !== config.appId) return { valid: false, reason: "app_id_mismatch" };
      if (String(payload.out_trade_no) !== order?.id) return { valid: false, reason: "order_mismatch" };
      const notifiedCents = Math.round(Number(payload.total_amount) * 100);
      if (!Number.isFinite(notifiedCents) || notifiedCents !== Number(order?.amount_cents)) {
        return { valid: false, reason: "amount_mismatch" };
      }
      if (config.sellerId && String(payload.seller_id) !== config.sellerId) {
        return { valid: false, reason: "seller_mismatch" };
      }
      if (!['TRADE_SUCCESS', 'TRADE_FINISHED'].includes(String(payload.trade_status))) {
        return { valid: false, reason: "trade_not_paid" };
      }
      if (!String(payload.trade_no || "").trim()) return { valid: false, reason: "missing_trade_no" };
      return { valid: true };
    },

    async queryOrder(orderId) {
      const result = await sdk.exec("alipay.trade.query", {
        bizContent: { out_trade_no: orderId },
      });
      return {
        success: result?.code === "10000",
        tradeStatus: result?.trade_status || "",
        tradeNo: result?.trade_no || "",
        amount: result?.total_amount || "",
        subCode: result?.sub_code || "",
      };
    },

    async refundOrder(orderId, refundRequestNo, amount = activationProduct.amount) {
      const result = await sdk.exec("alipay.trade.refund", {
        bizContent: {
          out_trade_no: orderId,
          refund_amount: amount,
          refund_reason: "用户申请退款",
          out_request_no: refundRequestNo,
        },
      });
      return {
        accepted: result?.code === "10000",
        success: result?.code === "10000" && result?.fund_change === "Y",
        fundChange: result?.fund_change || "",
        refundFee: result?.refund_fee || "",
        subCode: result?.sub_code || "",
      };
    },

    async queryRefund(orderId, refundRequestNo) {
      const result = await sdk.exec("alipay.trade.fastpay.refund.query", {
        bizContent: {
          out_trade_no: orderId,
          out_request_no: refundRequestNo,
        },
      });
      return {
        success: result?.code === "10000",
        refundStatus: result?.refund_status || "",
        refundAmount: result?.refund_amount || result?.refund_fee || "",
        subCode: result?.sub_code || "",
      };
    },

    async closeOrder(orderId) {
      const result = await sdk.exec("alipay.trade.close", {
        bizContent: { out_trade_no: orderId },
      });
      return {
        success: result?.code === "10000",
        subCode: result?.sub_code || "",
      };
    },
  };
}
