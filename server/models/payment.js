import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { getShopItemByProductId } from "../../shared/shopCatalog.js";
import { nowIso, readStore, writeStore, withLocalLock } from "./jsonStore.js";
import { hasSupabase, supabaseRequest } from "./supabase.js";

export const activationProduct = Object.freeze({
  id: "lifetime_activation",
  kind: "activation",
  amountCents: 500,
  amount: "5.00",
  subject: "乙·永久陪伴通行证",
});

export function getPaymentProduct(productId = activationProduct.id) {
  if (!productId || productId === activationProduct.id) return activationProduct;
  const item = getShopItemByProductId(productId);
  if (!item) return null;
  return Object.freeze({
    id: item.productId,
    itemId: item.id,
    kind: "shop",
    amountCents: item.priceCents,
    amount: item.amount,
    subject: `心意小铺·${item.name}`,
  });
}

export function createPaymentIdentity() {
  return {
    orderId: `NY${Date.now().toString(36).toUpperCase()}${randomBytes(5).toString("hex").toUpperCase()}`,
    checkoutToken: randomBytes(32).toString("base64url"),
  };
}

export function hashCheckoutToken(token) {
  return createHash("sha256").update(String(token || "")).digest("hex");
}

function createActivationCode() {
  return `NY-${randomBytes(6).toString("hex").toUpperCase().match(/.{1,4}/g).join("-")}`;
}

export async function createPaymentOrder(
  { orderId, checkoutToken },
  { productId = activationProduct.id, userId = null } = {},
) {
  const product = getPaymentProduct(productId);
  if (!product) throw Object.assign(new Error("支付商品不存在"), { statusCode: 400 });
  if (product.kind === "shop" && !userId) {
    throw Object.assign(new Error("购买心意小铺物品前需要先激活"), { statusCode: 401 });
  }
  const order = {
    id: orderId,
    provider: "alipay",
    product_id: product.id,
    user_id: userId,
    amount_cents: product.amountCents,
    status: "pending",
    checkout_token_hash: hashCheckoutToken(checkoutToken),
    provider_trade_no: null,
    activation_code: null,
    created_at: nowIso(),
    updated_at: nowIso(),
    paid_at: null,
    fulfilled_at: null,
  };

  if (hasSupabase()) {
    const rows = await supabaseRequest("payment_orders", {
      method: "POST",
      body: order,
      prefer: "return=representation",
    });
    return rows?.[0] || order;
  }

  return withLocalLock(async () => {
    const store = await readStore();
    if (userId && store.paymentOrders.some(row => row.user_id === userId &&
        row.product_id === product.id && ["pending", "paid", "fulfilled"].includes(row.status))) {
      throw Object.assign(new Error("已有订单"), { statusCode: 409 });
    }
    store.paymentOrders.push(order);
    await writeStore(store);
    return order;
  });
}

export async function pendingShopOrder(userId, productId) {
  if (hasSupabase()) {
    const rows = await supabaseRequest(
      `payment_orders?user_id=eq.${encodeURIComponent(userId)}&product_id=eq.${encodeURIComponent(productId)}&status=eq.pending&select=id,amount_cents&limit=1`,
    );
    return rows?.[0];
  }
  const store = await readStore();
  return store.paymentOrders.find(row => row.user_id === userId && row.product_id === productId && row.status === "pending");
}

export async function getPaymentOrder(orderId) {
  if (!orderId) return null;
  if (hasSupabase()) {
    const rows = await supabaseRequest(
      `payment_orders?id=eq.${encodeURIComponent(orderId)}&select=*&limit=1`,
    );
    return rows?.[0] || null;
  }
  const store = await readStore();
  return store.paymentOrders.find((order) => order.id === orderId) || null;
}

export async function getPaymentOrderWithToken(orderId, checkoutToken) {
  const order = await getPaymentOrder(orderId);
  if (!order || !checkoutToken) return null;
  const supplied = Buffer.from(hashCheckoutToken(checkoutToken), "hex");
  const expected = Buffer.from(order.checkout_token_hash, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected) ? order : null;
}

export async function fulfillPaymentOrder({ orderId, providerTradeNo, amountCents }) {
  if (hasSupabase()) {
    const rows = await supabaseRequest("rpc/fulfill_alipay_order", {
      method: "POST",
      body: {
        p_order_id: orderId,
        p_provider_trade_no: providerTradeNo,
        p_amount_cents: amountCents,
        p_activation_code: createActivationCode(),
      },
    });
    const result = rows?.[0];
    return result ? {
      id: result.order_id,
      status: result.order_status,
      activation_code: result.issued_activation_code,
      product_id: result.fulfilled_product_id,
      user_id: result.fulfilled_user_id,
    } : null;
  }

  const store = await readStore();
  const index = store.paymentOrders.findIndex((order) => order.id === orderId);
  if (index < 0) throw Object.assign(new Error("支付订单不存在"), { statusCode: 404 });
  const current = store.paymentOrders[index];
  if (amountCents !== current.amount_cents) {
    throw Object.assign(new Error("支付金额不一致"), { statusCode: 400 });
  }
  if (current.status === "fulfilled") return current;
  if (!['pending', 'paid'].includes(current.status)) {
    throw Object.assign(new Error("订单当前状态不能发放权益"), { statusCode: 409 });
  }
  const duplicateTrade = store.paymentOrders.find(
    (order) => order.id !== orderId && order.provider_trade_no === providerTradeNo,
  );
  if (duplicateTrade) throw Object.assign(new Error("支付宝交易号已处理"), { statusCode: 409 });

  const now = nowIso();
  const product = getPaymentProduct(current.product_id);
  if (!product) throw Object.assign(new Error("支付商品不存在"), { statusCode: 400 });
  const activationCode = product.kind === "activation" ? createActivationCode() : null;
  const fulfilled = {
    ...current,
    status: "fulfilled",
    provider_trade_no: providerTradeNo,
    activation_code: activationCode,
    paid_at: current.paid_at || now,
    fulfilled_at: now,
    updated_at: now,
  };
  store.paymentOrders[index] = fulfilled;
  if (product.kind === "activation") {
    store.activationCodes.push({
      code: activationCode,
      tier: "standard",
      status: "active",
      assigned_user_id: null,
      used_at: null,
      created_at: now,
      updated_at: now,
    });
  } else {
    if (!current.user_id) throw Object.assign(new Error("心意商品订单缺少用户"), { statusCode: 400 });
    const exists = store.userShopItems.some(
      (entry) => entry.user_id === current.user_id && entry.item_id === product.itemId,
    );
    if (!exists) {
      store.userShopItems.push({
        user_id: current.user_id,
        item_id: product.itemId,
        order_id: current.id,
        purchased_at: now,
      });
    }
  }
  await writeStore(store);
  return fulfilled;
}

export async function listOwnedShopItems(userId) {
  if (!userId) return [];
  if (hasSupabase()) {
    const rows = await supabaseRequest(
      `user_shop_items?user_id=eq.${encodeURIComponent(userId)}&select=item_id&order=purchased_at.asc`,
    );
    return (rows || []).map((row) => row.item_id);
  }
  const store = await readStore();
  return store.userShopItems
    .filter((entry) => entry.user_id === userId)
    .map((entry) => entry.item_id);
}

export async function refundPaymentOrder({ orderId, refundRequestNo, amountCents }) {
  if (hasSupabase()) {
    const rows = await supabaseRequest("rpc/refund_alipay_order", {
      method: "POST",
      body: {
        p_order_id: orderId,
        p_refund_request_no: refundRequestNo,
        p_amount_cents: amountCents,
      },
    });
    const result = rows?.[0];
    return result ? {
      id: result.order_id,
      status: result.order_status,
      refund_request_no: result.refund_request_no,
    } : null;
  }

  const store = await readStore();
  const order = store.paymentOrders.find((item) => item.id === orderId);
  if (!order) throw Object.assign(new Error("支付订单不存在"), { statusCode: 404 });
  if (order.status === "refunded") return order;
  if (!["paid", "fulfilled"].includes(order.status)) {
    throw Object.assign(new Error("订单当前状态不能退款"), { statusCode: 409 });
  }
  if (amountCents !== order.amount_cents) {
    throw Object.assign(new Error("退款金额不一致"), { statusCode: 400 });
  }

  const now = nowIso();
  order.status = "refunded";
  order.refund_request_no = refundRequestNo;
  order.refunded_at = now;
  order.updated_at = now;
  if (order.product_id === activationProduct.id) {
    const code = store.activationCodes.find((item) => item.code === order.activation_code);
    if (code) {
      code.status = "revoked";
      code.updated_at = now;
    }
    for (const user of store.users) {
      if (user.activation_code === order.activation_code) {
        user.status = "revoked";
        user.updated_at = now;
        for (const session of store.sessions) {
          if (session.user_id === user.id && !session.revoked_at) session.revoked_at = now;
        }
      }
    }
  } else {
    const product = getPaymentProduct(order.product_id);
    store.userShopItems = store.userShopItems.filter(
      (entry) => !(entry.order_id === order.id || (
        entry.user_id === order.user_id && entry.item_id === product?.itemId
      )),
    );
  }
  await writeStore(store);
  return order;
}

export async function closePaymentOrder(orderId) {
  if (hasSupabase()) {
    const rows = await supabaseRequest("rpc/close_alipay_order", {
      method: "POST",
      body: { p_order_id: orderId },
    });
    const result = rows?.[0];
    return result ? { id: result.order_id, status: result.order_status } : null;
  }

  const store = await readStore();
  const order = store.paymentOrders.find((item) => item.id === orderId);
  if (!order) throw Object.assign(new Error("支付订单不存在"), { statusCode: 404 });
  if (order.status === "closed") return order;
  if (order.status !== "pending") {
    throw Object.assign(new Error("订单当前状态不能关闭"), { statusCode: 409 });
  }
  const now = nowIso();
  order.status = "closed";
  order.closed_at = now;
  order.updated_at = now;
  await writeStore(store);
  return order;
}
