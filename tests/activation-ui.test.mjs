import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("personal center and restricted tabs share the active-session source", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

  assert.match(source, /<span>\{isActivated \? "已激活专属席位" : "等待激活码绑定"\}<\/span>/);
  assert.doesNotMatch(source, /\bredeemedCode\b|setRedeemedCode/);
});

test("unactivated personal center leads with the five-yuan Alipay offer", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const offerIndex = source.indexOf('aria-label="购买激活码"');
  const profileIndex = source.indexOf('className="profile-card"');

  assert.ok(offerIndex >= 0, "purchase offer should exist");
  assert.ok(offerIndex < profileIndex, "purchase offer should appear before account controls");
  assert.match(source, /<strong><span>¥<\/span>5<\/strong>/);
  assert.match(source, /一次购买，永久使用/);
  assert.match(source, /onClick=\{requestActivationPurchase\}[\s\S]*?支付宝安全支付/);
  assert.match(source, /\/api\/payment/);
  assert.doesNotMatch(source, /navigator\.share|navigator\.clipboard/);
});

test("Alipay return opens the server-verified payment status in personal center", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

  assert.match(source, /params\.get\("payment"\) === "return"/);
  assert.match(source, /pendingOrder\?\.kind === "shop" \? "smart" : "me"/);
  assert.match(source, /params\.set\("verify", "1"\)/);
  assert.match(source, /尚未收到付款结果。完成支付后会自动激活/);
});
