import { timingSafeEqual } from "node:crypto";
import { createAlipayService } from "../server/alipay.js";
import { requireActiveUser } from "../server/auth.js";
import {
  activationProduct,
  closePaymentOrder,
  createPaymentIdentity,
  createPaymentOrder,
  fulfillPaymentOrder,
  getPaymentProduct,
  getPaymentOrder,
  getPaymentOrderWithToken,
  pendingShopOrder,
  listOwnedShopItems,
  refundPaymentOrder,
} from "../server/models/payment.js";
import { consumeUsage, fingerprintRequest } from "../server/usage.js";

let cachedAlipayService = null;
let cachedAlipayConfigKey = "";

function alipayService() {
  const configKey = [
    process.env.ALIPAY_APP_ID,
    process.env.ALIPAY_GATEWAY,
    process.env.ALIPAY_PRIVATE_PKCS_KEY || process.env.ALIPAY_PRIVATE_KEY,
    process.env.ALIPAY_ALIPAY_PUBLIC_KEY,
  ].join("\u0000");
  if (!cachedAlipayService || cachedAlipayConfigKey !== configKey) {
    cachedAlipayService = createAlipayService();
    cachedAlipayConfigKey = configKey;
  }
  return cachedAlipayService;
}

function parseBody(req) {
  if (typeof req.body !== "string") return req.body || {};
  if (String(req.headers?.["content-type"] || "").includes("application/x-www-form-urlencoded")) {
    return Object.fromEntries(new URLSearchParams(req.body));
  }
  return JSON.parse(req.body || "{}");
}

function requestUrl(req) {
  return new URL(req.url || "/api/payment", "https://local.invalid");
}

function appBaseUrl(req) {
  const configured = String(process.env.PUBLIC_APP_URL || "").trim().replace(/\/$/, "");
  if (configured) return configured;
  const host = String(req.headers?.["x-forwarded-host"] || req.headers?.host || "localhost:5173").split(",")[0].trim();
  const protocol = String(req.headers?.["x-forwarded-proto"] || (host.startsWith("localhost") ? "http" : "https"));
  return `${protocol}://${host}`;
}

function paymentChannel(req) {
  if (String(req.headers?.["sec-ch-ua-mobile"] || "") === "?1") return "mobile";
  const userAgent = String(req.headers?.["user-agent"] || "");
  return /Android|webOS|iPhone|iPad|iPod|Mobile|HarmonyOS|AlipayClient|MicroMessenger/i.test(userAgent)
    ? "mobile"
    : "desktop";
}

function publicOrder(order) {
  const product = getPaymentProduct(order.product_id) || activationProduct;
  return {
    orderId: order.id,
    status: order.status,
    productId: product.id,
    amount: product.amount,
    ...(product.itemId ? { itemId: product.itemId } : {}),
    ...(order.status === "fulfilled" && order.activation_code
      ? { activationCode: order.activation_code }
      : {}),
  };
}

function requirePaymentAdmin(req) {
  const expected = String(process.env.PAYMENT_ADMIN_SECRET || "");
  const provided = String(req.headers?.authorization || "").replace(/^Bearer\s+/i, "");
  if (expected.length < 32) {
    throw Object.assign(new Error("支付管理服务尚未配置"), { statusCode: 503 });
  }
  const left = Buffer.from(expected);
  const right = Buffer.from(provided);
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    throw Object.assign(new Error("支付管理身份验证失败"), { statusCode: 401 });
  }
}

async function reconcileOrder(order, product) {
  const query = await alipayService().queryOrder(order.id);
  if (query.success && query.tradeStatus === "TRADE_CLOSED" && product.kind === "shop") {
    await closePaymentOrder(order.id);
    return getPaymentOrder(order.id);
  }
  if (query.success && ['TRADE_SUCCESS', 'TRADE_FINISHED'].includes(query.tradeStatus)) {
    if (Math.round(Number(query.amount) * 100) !== order.amount_cents) {
      throw Object.assign(new Error("支付宝返回金额与订单不一致"), { statusCode: 409 });
    }
    order = await fulfillPaymentOrder({
      orderId: order.id,
      providerTradeNo: query.tradeNo,
      amountCents: order.amount_cents,
    });
  }
  return order;
}

async function createCheckout(req, res, body) {
  const usage = await consumeUsage({
    subjectHash: fingerprintRequest(req),
    scope: "payment_create_minute",
    limit: 5,
    windowSeconds: 60,
  });
  if (!usage.allowed) {
    res.setHeader?.("Retry-After", String(usage.retryAfter));
    return res.status(429).json({ error: "创建订单过于频繁，请稍后再试。" });
  }

  const product = getPaymentProduct(body.productId);
  if (!product) return res.status(400).json({ error: "支付商品不存在" });
  const user = product.kind === "shop" ? await requireActiveUser(req) : null;
  if (product.kind === "shop") {
    const owned = await listOwnedShopItems(user.userId);
    if (owned.includes(product.itemId)) {
      return res.status(409).json({ error: "这件心意已经属于你了" });
    }
  }
  const service = alipayService();
  let identity = createPaymentIdentity();
  const options = { productId: product.id, userId: user?.userId || null };
  let existing = user && await pendingShopOrder(user.userId, product.id);
  if (existing) {
    existing = await reconcileOrder(existing, product);
    if (existing.status === "closed") existing = null;
    else if (existing.status !== "pending") {
      return res.status(409).json({ error: "订单已支付，请刷新已拥有物品。" });
    }
  }
  if (!existing) {
    try {
      await createPaymentOrder(identity, options);
    } catch (error) {
      if (!user || error.statusCode !== 409) throw error;
      existing = await pendingShopOrder(user.userId, product.id);
      if (!existing) throw error;
    }
  }
  // The same merchant order can be reopened without another payment record.
  // Shop recovery uses the authenticated buyer; guest checkout keeps its token.
  if (existing) {
    if (existing.amount_cents !== product.amountCents) {
      return res.status(409).json({ error: "待支付订单金额已变更，请先处理原订单。" });
    }
    identity = { orderId: existing.id };
  }
  const baseUrl = appBaseUrl(req);
  const paymentHtml = service.createPaymentHtml({
    orderId: identity.orderId,
    notifyUrl: `${baseUrl}/api/payment?notify=1`,
    returnUrl: `${baseUrl}/?payment=return&product=${encodeURIComponent(product.id)}`,
    product,
    channel: paymentChannel(req),
  });
  return res.status(201).json({
    orderId: identity.orderId,
    checkoutToken: identity.checkoutToken,
    paymentHtml,
    productId: product.id,
    ...(product.itemId ? { itemId: product.itemId } : {}),
    amount: product.amount,
  });
}

async function handleNotification(req, res) {
  try {
    const payload = parseBody(req);
    const order = await getPaymentOrder(String(payload.out_trade_no || ""));
    if (!order) return res.status(200).send("failure");
    const service = alipayService();
    const verification = service.verifyNotification(payload, order);
    if (!verification.valid) return res.status(200).send("failure");
    await fulfillPaymentOrder({
      orderId: order.id,
      providerTradeNo: String(payload.trade_no),
      amountCents: Math.round(Number(payload.total_amount) * 100),
    });
    return res.status(200).send("success");
  } catch {
    return res.status(200).send("failure");
  }
}

async function queryCheckout(req, res, url) {
  const orderId = String(url.searchParams.get("order_id") || "");
  const token = String(url.searchParams.get("token") || "");
  let order = await getPaymentOrder(orderId);
  if (order && getPaymentProduct(order.product_id)?.kind === "shop") {
    const buyer = await requireActiveUser(req);
    if (!order.user_id || order.user_id !== buyer.userId) order = null;
  } else if (order) {
    order = await getPaymentOrderWithToken(orderId, token);
  }
  if (!order) return res.status(404).json({ error: "订单不存在或查询凭证无效" });

  if (order.status === "pending" && url.searchParams.get("verify") === "1") {
    try {
      const product = getPaymentProduct(order.product_id);
      if (!product) return res.status(409).json({ error: "订单商品不存在" });
      order = await reconcileOrder(order, product);
    } catch (error) {
      if (error.statusCode === 409) return res.status(409).json({ error: error.message });
      return res.status(200).json({ ...publicOrder(order), verificationPending: true });
    }
  }
  return res.status(200).json(publicOrder(order));
}

function refundRequestNo(orderId) {
  return `RF-${orderId}`;
}

async function administerPayment(req, res, body) {
  requirePaymentAdmin(req);
  const orderId = String(body.orderId || "").trim();
  const order = await getPaymentOrder(orderId);
  if (!order) return res.status(404).json({ error: "支付订单不存在" });
  const product = getPaymentProduct(order.product_id);
  if (!product) return res.status(409).json({ error: "订单商品不存在" });
  const service = alipayService();

  if (body.action === "close") {
    if (order.status === "closed") return res.status(200).json({ orderId, status: "closed" });
    if (order.status !== "pending") return res.status(409).json({ error: "订单当前状态不能关闭" });
    const result = await service.closeOrder(orderId);
    if (!result.success) {
      return res.status(502).json({ error: "支付宝关单未成功", providerCode: result.subCode });
    }
    const closed = await closePaymentOrder(orderId);
    return res.status(200).json({ orderId, status: closed.status });
  }

  const requestNo = refundRequestNo(orderId);
  if (body.action === "refund") {
    if (order.status === "refunded") return res.status(200).json({ orderId, status: "refunded" });
    if (!["paid", "fulfilled"].includes(order.status)) {
      return res.status(409).json({ error: "订单当前状态不能退款" });
    }
    const result = await service.refundOrder(orderId, requestNo, product.amount);
    if (result.success) {
      const refunded = await refundPaymentOrder({
        orderId,
        refundRequestNo: requestNo,
        amountCents: order.amount_cents,
      });
      return res.status(200).json({ orderId, status: refunded.status });
    }
    if (result.accepted) {
      return res.status(202).json({ orderId, status: "verifying", refundRequestNo: requestNo });
    }
    return res.status(502).json({ error: "支付宝退款请求未成功", providerCode: result.subCode });
  }

  if (body.action === "refund_query") {
    const result = await service.queryRefund(orderId, order.refund_request_no || requestNo);
    if (
      result.success
      && result.refundStatus === "REFUND_SUCCESS"
      && Math.round(Number(result.refundAmount) * 100) === order.amount_cents
    ) {
      const refunded = await refundPaymentOrder({
        orderId,
        refundRequestNo: order.refund_request_no || requestNo,
        amountCents: order.amount_cents,
      });
      return res.status(200).json({ orderId, status: refunded.status });
    }
    return res.status(200).json({
      orderId,
      status: order.status,
      refundStatus: result.refundStatus || "UNKNOWN",
    });
  }

  return res.status(400).json({ error: "不支持的支付管理操作" });
}

export default async function handler(req, res) {
  const url = requestUrl(req);
  try {
    if (req.method === "GET" && url.searchParams.get("warm") === "1") {
      alipayService();
      return res.status(204).send("");
    }
    if (req.method === "POST" && url.searchParams.get("notify") === "1") {
      return await handleNotification(req, res);
    }
    if (req.method === "POST") {
      const body = parseBody(req);
      if (body.action === "create") return await createCheckout(req, res, body);
      return await administerPayment(req, res, body);
    }
    if (req.method === "GET") return await queryCheckout(req, res, url);
    res.setHeader?.("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    if (error.statusCode === 503) {
      return res.status(503).json({ error: "支付宝通道正在开通，请稍后再试。" });
    }
    return res.status(error.statusCode || 500).json({ error: error.message || "支付服务暂时不可用" });
  }
}
