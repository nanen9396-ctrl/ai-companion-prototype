import { AlipaySdk } from "alipay-sdk";
import assert from "node:assert/strict";
import { createSign, generateKeyPairSync } from "node:crypto";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";

function withoutPem(value) {
  return value.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
}

function signNotification(payload, privateKey) {
  const content = Object.entries(payload)
    .filter(([key, value]) => key !== "sign" && key !== "sign_type" && value !== "")
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  return createSign("RSA-SHA256").update(content, "utf8").sign(privateKey, "base64");
}

const storePath = join(tmpdir(), `ai-companion-payment-test-${process.pid}.json`);
const appKeys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const alipayKeys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const appPrivatePem = appKeys.privateKey.export({ type: "pkcs1", format: "pem" });
const appPublicPem = appKeys.publicKey.export({ type: "spki", format: "pem" });
const alipayPrivatePem = alipayKeys.privateKey.export({ type: "pkcs1", format: "pem" });
const alipayPublicPem = alipayKeys.publicKey.export({ type: "spki", format: "pem" });

process.env.AI_COMPANION_STORE_PATH = storePath;
process.env.ALIPAY_APP_ID = "2026000000000000";
process.env.ALIPAY_PRIVATE_KEY = withoutPem(appPrivatePem);
process.env.ALIPAY_APP_PUBLIC_KEY = withoutPem(appPublicPem);
process.env.ALIPAY_PUBLIC_KEY = withoutPem(alipayPublicPem);
process.env.ALIPAY_SELLER_ID = "2088000000000000";
process.env.ALIPAY_GATEWAY = "https://openapi-sandbox.dl.alipaydev.com/gateway.do";
process.env.PUBLIC_APP_URL = "https://yi.nanen.top";
process.env.PAYMENT_ADMIN_SECRET = "payment-test-admin-secret-at-least-32-characters";
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const paymentHandler = (await import("../api/payment.js")).default;
const activateHandler = (await import("../api/activate.js")).default;
const { createAlipayService, readAlipayConfig } = await import("../server/alipay.js");
const {
  closePaymentOrder,
  createPaymentIdentity,
  createPaymentOrder,
  fulfillPaymentOrder,
  getPaymentOrder,
  listOwnedShopItems,
  refundPaymentOrder,
} = await import("../server/models/payment.js");
const { activateUser, getUserById } = await import("../server/models/user.js");
const { createUserSession } = await import("../server/auth.js");

function invoke(handler, { method = "GET", body, url = "/api/payment", headers = {} } = {}) {
  const req = {
    method,
    body,
    url,
    headers: { "user-agent": "payment-test", "x-anonymous-id": "payment-test-user", ...headers },
  };
  const result = { statusCode: 200, body: null, headers: {} };
  const res = {
    status(code) { result.statusCode = code; return this; },
    json(value) { result.body = value; return value; },
    send(value) { result.body = value; return value; },
    setHeader(name, value) { result.headers[name] = value; },
  };
  return Promise.resolve(handler(req, res)).then(() => result);
}

test("a verified Alipay payment creates a private activation and can redeem it", async () => {
  const created = await invoke(paymentHandler, { method: "POST", body: { action: "create" } });
  assert.equal(created.statusCode, 201);
  assert.match(created.body.orderId, /^NY[A-Z0-9]+$/);
  assert.match(created.body.checkoutToken, /^[A-Za-z0-9_-]{43}$/);
  assert.match(created.body.paymentHtml, /<form/i);
  assert.match(created.body.paymentHtml, /alipay\.trade\.page\.pay/);
  assert.match(created.body.paymentHtml, /5\.00/);

  const notify = {
    app_id: process.env.ALIPAY_APP_ID,
    out_trade_no: created.body.orderId,
    trade_no: "20260722000000000001",
    trade_status: "TRADE_SUCCESS",
    total_amount: "5.00",
    seller_id: process.env.ALIPAY_SELLER_ID,
    sign_type: "RSA2",
  };
  notify.sign = signNotification(notify, alipayPrivatePem);

  const notified = await invoke(paymentHandler, {
    method: "POST",
    url: "/api/payment?notify=1",
    body: notify,
    headers: { "content-type": "application/x-www-form-urlencoded" },
  });
  assert.equal(notified.statusCode, 200);
  assert.equal(notified.body, "success");

  const hidden = await invoke(paymentHandler, {
    url: `/api/payment?order_id=${created.body.orderId}&token=wrong-token`,
  });
  assert.equal(hidden.statusCode, 404);

  const status = await invoke(paymentHandler, {
    url: `/api/payment?order_id=${created.body.orderId}&token=${created.body.checkoutToken}`,
  });
  assert.equal(status.statusCode, 200);
  assert.equal(status.body.status, "fulfilled");
  assert.match(status.body.activationCode, /^NY-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

  const activated = await invoke(activateHandler, {
    method: "POST",
    url: "/api/activate",
    body: { code: status.body.activationCode },
  });
  assert.equal(activated.statusCode, 200);
  assert.equal(activated.body.active, true);
});

test("mobile checkout uses Alipay WAP pay while desktop keeps page pay", async () => {
  const mobile = await invoke(paymentHandler, {
    method: "POST",
    body: { action: "create" },
    headers: {
      "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148",
    },
  });
  assert.equal(mobile.statusCode, 201);
  assert.match(mobile.body.paymentHtml, /alipay\.trade\.wap\.pay/);
  assert.match(mobile.body.paymentHtml, /QUICK_WAP_WAY/);

  const desktop = await invoke(paymentHandler, {
    method: "POST",
    body: { action: "create" },
    headers: {
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    },
  });
  assert.equal(desktop.statusCode, 201);
  assert.match(desktop.body.paymentHtml, /alipay\.trade\.page\.pay/);
  assert.match(desktop.body.paymentHtml, /FAST_INSTANT_TRADE_PAY/);
});

test("notifications with a mismatched amount are rejected without fulfillment", async () => {
  const created = await invoke(paymentHandler, { method: "POST", body: { action: "create" } });
  const notify = {
    app_id: process.env.ALIPAY_APP_ID,
    out_trade_no: created.body.orderId,
    trade_no: "20260722000000000002",
    trade_status: "TRADE_SUCCESS",
    total_amount: "0.01",
    seller_id: process.env.ALIPAY_SELLER_ID,
    sign_type: "RSA2",
  };
  notify.sign = signNotification(notify, alipayPrivatePem);

  const notified = await invoke(paymentHandler, {
    method: "POST",
    url: "/api/payment?notify=1",
    body: notify,
  });
  assert.equal(notified.body, "failure");

  const status = await invoke(paymentHandler, {
    url: `/api/payment?order_id=${created.body.orderId}&token=${created.body.checkoutToken}`,
  });
  assert.equal(status.body.status, "pending");
  assert.equal(status.body.activationCode, undefined);
});

test("missing Alipay configuration returns a safe service response", async () => {
  const appId = process.env.ALIPAY_APP_ID;
  const nodeEnv = process.env.NODE_ENV;
  delete process.env.ALIPAY_APP_ID;
  process.env.NODE_ENV = "production";
  try {
    const response = await invoke(paymentHandler, { method: "POST", body: { action: "create" } });
    assert.equal(response.statusCode, 503);
    assert.equal(response.body.error, "支付宝通道正在开通，请稍后再试。");
  } finally {
    process.env.ALIPAY_APP_ID = appId;
    if (nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = nodeEnv;
  }
});

test("Alipay configuration rejects an application key mismatch before checkout", () => {
  const mismatched = generateKeyPairSync("rsa", { modulusLength: 2048 }).publicKey
    .export({ type: "spki", format: "pem" });
  const original = process.env.ALIPAY_APP_PUBLIC_KEY;
  process.env.ALIPAY_APP_PUBLIC_KEY = withoutPem(mismatched);
  try {
    assert.throws(
      () => readAlipayConfig(),
      /应用私钥与应用公钥不匹配/,
    );
  } finally {
    process.env.ALIPAY_APP_PUBLIC_KEY = original;
  }
});

test("Alipay configuration normalizes a PKCS8 private key for the Node SDK", () => {
  const original = process.env.ALIPAY_PRIVATE_KEY;
  process.env.ALIPAY_PRIVATE_KEY = withoutPem(
    appKeys.privateKey.export({ type: "pkcs8", format: "pem" }),
  );
  try {
    const config = readAlipayConfig();
    assert.match(config.privateKey, /BEGIN RSA PRIVATE KEY/);
    assert.equal(config.keyType, "PKCS1");
  } finally {
    process.env.ALIPAY_PRIVATE_KEY = original;
  }
});

test("Alipay operations use the official refund, refund query and close methods", async () => {
  const calls = [];
  const fakeSdk = {
    exec(method, payload) {
      calls.push({ method, payload });
      if (method === "alipay.trade.refund") {
        return { code: "10000", fund_change: "Y", refund_fee: "5.00" };
      }
      if (method === "alipay.trade.fastpay.refund.query") {
        return { code: "10000", refund_status: "REFUND_SUCCESS", refund_amount: "5.00" };
      }
      return { code: "10000", out_trade_no: payload.bizContent.out_trade_no };
    },
  };
  const service = createAlipayService({
    appId: process.env.ALIPAY_APP_ID,
    privateKey: process.env.ALIPAY_PRIVATE_KEY,
    alipayPublicKey: process.env.ALIPAY_PUBLIC_KEY,
    sellerId: process.env.ALIPAY_SELLER_ID,
    gateway: process.env.ALIPAY_GATEWAY,
  }, fakeSdk);

  const refunded = await service.refundOrder("ORDER-REFUND", "RF-ORDER-REFUND");
  const queried = await service.queryRefund("ORDER-REFUND", "RF-ORDER-REFUND");
  const closed = await service.closeOrder("ORDER-CLOSE");

  assert.equal(refunded.success, true);
  assert.equal(queried.refundStatus, "REFUND_SUCCESS");
  assert.equal(closed.success, true);
  assert.deepEqual(calls.map((call) => call.method), [
    "alipay.trade.refund",
    "alipay.trade.fastpay.refund.query",
    "alipay.trade.close",
  ]);
  assert.equal(calls[0].payload.bizContent.refund_amount, "5.00");
  assert.equal(calls[0].payload.bizContent.out_request_no, "RF-ORDER-REFUND");
});

test("payment administration rejects requests without the server secret", async () => {
  const response = await invoke(paymentHandler, {
    method: "POST",
    body: { action: "close", orderId: "ORDER-UNKNOWN" },
  });
  assert.equal(response.statusCode, 401);
  assert.equal(response.body.error, "支付管理身份验证失败");
});

test("a completed refund revokes the issued activation and user access", async () => {
  const identity = createPaymentIdentity();
  await createPaymentOrder(identity);
  const fulfilled = await fulfillPaymentOrder({
    orderId: identity.orderId,
    providerTradeNo: `TRADE-${identity.orderId}`,
    amountCents: 500,
  });
  const user = await activateUser(fulfilled.activation_code);
  assert.ok(user);

  await refundPaymentOrder({
    orderId: identity.orderId,
    refundRequestNo: `RF-${identity.orderId}`,
    amountCents: 500,
  });

  assert.equal((await getPaymentOrder(identity.orderId)).status, "refunded");
  assert.equal(await activateUser(fulfilled.activation_code), null);
  assert.equal(await getUserById(user.id), null);
});

test("a pending Alipay order closes idempotently", async () => {
  const identity = createPaymentIdentity();
  await createPaymentOrder(identity);
  const closed = await closePaymentOrder(identity.orderId);
  assert.equal(closed.status, "closed");
  assert.equal((await closePaymentOrder(identity.orderId)).status, "closed");
});

test("an activated user can buy a server-priced heart-shop item", async () => {
  const activationIdentity = createPaymentIdentity();
  await createPaymentOrder(activationIdentity);
  const activationOrder = await fulfillPaymentOrder({
    orderId: activationIdentity.orderId,
    providerTradeNo: `TRADE-${activationIdentity.orderId}`,
    amountCents: 500,
  });
  const user = await activateUser(activationOrder.activation_code);
  const session = await createUserSession(user, { headers: { "user-agent": "payment-test" } });

  const created = await invoke(paymentHandler, {
    method: "POST",
    body: { action: "create", productId: "heart_shop__white-roses" },
    headers: { authorization: `Bearer ${session.token}` },
  });

  assert.equal(created.statusCode, 201);
  assert.equal(created.body.productId, "heart_shop__white-roses");
  assert.equal(created.body.itemId, "white-roses");
  assert.equal(created.body.amount, "6.00");
  assert.match(created.body.paymentHtml, /一束白玫瑰/);

  const stored = await getPaymentOrder(created.body.orderId);
  assert.equal(stored.user_id, user.id);
  assert.equal(stored.amount_cents, 600);

  await fulfillPaymentOrder({
    orderId: created.body.orderId,
    providerTradeNo: `TRADE-${created.body.orderId}`,
    amountCents: 600,
  });
  assert.deepEqual(await listOwnedShopItems(user.id), ["white-roses"]);

  const status = await invoke(paymentHandler, {
    headers: { authorization: `Bearer ${session.token}` },
    url: `/api/payment?order_id=${created.body.orderId}&token=${created.body.checkoutToken}`,
  });
  assert.equal(status.body.status, "fulfilled");
  assert.equal(status.body.itemId, "white-roses");
  assert.equal(status.body.activationCode, undefined);

  await refundPaymentOrder({
    orderId: created.body.orderId,
    refundRequestNo: `RF-${created.body.orderId}`,
    amountCents: 600,
  });
  assert.deepEqual(await listOwnedShopItems(user.id), []);
});

test("heart-shop checkout requires an active user session", async () => {
  const response = await invoke(paymentHandler, {
    method: "POST",
    body: { action: "create", productId: "heart_shop__music-box" },
  });
  assert.equal(response.statusCode, 401);
});

test.after(async () => {
  await rm(storePath, { force: true });
});


test("shop retries resume one pending order and only the buyer can recover it", async (t) => {
  let trade_status = "WAIT_BUYER_PAY";
  t.mock.method(AlipaySdk.prototype, "exec", async () => ({ code: "10000", trade_status }));
  async function buyer() {
    const identity = createPaymentIdentity();
    await createPaymentOrder(identity);
    const order = await fulfillPaymentOrder({
      orderId: identity.orderId, providerTradeNo: "fixture-" + identity.orderId, amountCents: 500,
    });
    const user = await activateUser(order.activation_code);
    const session = await createUserSession(user, { headers: {} });
    return { authorization: "Bearer " + session.token, "x-anonymous-id": user.id };
  }
  const first = await buyer();
  const other = await buyer();
  const purchase = () => invoke(paymentHandler, {
    method: "POST", headers: first, body: { action: "create", productId: "heart_shop__music-box" },
  });
  const created = await purchase();
  const resumed = await purchase();
  assert.equal(created.statusCode, 201);
  assert.equal(resumed.body.orderId, created.body.orderId);
  const url = "/api/payment?order_id=" + created.body.orderId;
  assert.equal((await invoke(paymentHandler, { url, headers: other })).statusCode, 404);
  assert.equal((await invoke(paymentHandler, { url, headers: first })).body.status, "pending");
  trade_status = "TRADE_CLOSED";
  const replacement = await purchase();
  assert.equal(replacement.statusCode, 201);
  assert.notEqual(replacement.body.orderId, created.body.orderId);
  assert.equal((await getPaymentOrder(created.body.orderId)).status, "closed");
});
