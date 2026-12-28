import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  appendLivingAction,
  applyPlantCare,
  defaultPlantState,
  getPlantCareAvailability,
  getPlantCareUsage,
  missionLocations,
  renamePlant,
  reconcileOwnedShopItems,
  sharedFlower,
  toggleOwnedShopItem,
} from "../src/livingGame.js";
import { livingPrompt } from "../api/chat.js";

const morning = new Date("2026-07-18T08:00:00+08:00");

test("shared flower enforces local daily care limits", () => {
  let plant = { ...defaultPlantState, log: [] };
  plant = applyPlantCare(plant, "water", morning);
  plant = applyPlantCare(plant, "water", new Date("2026-07-18T09:00:00+08:00"));

  const blocked = applyPlantCare(plant, "water", new Date("2026-07-18T10:00:00+08:00"));
  assert.deepEqual(blocked, plant);
  assert.deepEqual(getPlantCareUsage(plant, morning), { water: 2, fertilize: 0, prune: 0 });
  assert.equal(getPlantCareAvailability(plant, "water", morning).allowed, false);

  const nextDay = getPlantCareAvailability(plant, "water", new Date("2026-07-19T08:00:00+08:00"));
  assert.equal(nextDay.allowed, true);
});

test("shared flower no longer supports talk and can be named", () => {
  const plant = { ...defaultPlantState, log: [] };
  assert.deepEqual(applyPlantCare(plant, "talk", morning), plant);
  assert.equal(renamePlant(plant, "  小月光  ").name, "小月光");
  assert.equal(renamePlant(plant, "   ").name, plant.name);
});

test("living actions are newest first and bounded", () => {
  let game = { actions: [] };
  for (let index = 0; index < 40; index += 1) {
    game = appendLivingAction(game, { type: "mission", detail: `事件 ${index}`, at: `2026-07-18T00:${String(index).padStart(2, "0")}:00.000Z` });
  }
  assert.equal(game.actions.length, 30);
  assert.equal(game.actions[0].detail, "事件 39");
});

test("owned shop items can be equipped and put away without losing ownership", () => {
  const owned = {
    giftedIds: ["white-roses", "window-lamp", "moon-coat"],
    giftId: "",
    decorId: "window-lamp",
    outfitId: "moon-coat",
  };

  const giftEquipped = toggleOwnedShopItem(owned, { id: "white-roses", category: "礼物" });
  assert.equal(giftEquipped.giftId, "white-roses");
  assert.deepEqual(giftEquipped.giftedIds, owned.giftedIds);

  const decorPutAway = toggleOwnedShopItem(owned, { id: "window-lamp", category: "布置" });
  assert.equal(decorPutAway.decorId, "");
  assert.deepEqual(decorPutAway.giftedIds, owned.giftedIds);

  const outfitPutAway = toggleOwnedShopItem(owned, { id: "moon-coat", category: "外观" });
  assert.equal(outfitPutAway.outfitId, "home");
  assert.deepEqual(outfitPutAway.giftedIds, owned.giftedIds);

  const unowned = toggleOwnedShopItem(owned, { id: "music-box", category: "礼物" });
  assert.equal(unowned, owned);
});

test("server ownership removes refunded items and safely puts them away", () => {
  const reconciled = reconcileOwnedShopItems({
    giftedIds: ["moon-coat", "white-roses", "legacy-keepsake"],
    outfitId: "moon-coat",
    giftId: "white-roses",
    decorId: "window-lamp",
  }, ["window-lamp"]);

  assert.deepEqual(reconciled.giftedIds, ["window-lamp"]);
  assert.equal(reconciled.outfitId, "home");
  assert.equal(reconciled.giftId, "");
  assert.equal(reconciled.decorId, "window-lamp");
});

test("heart shop opens owned items in a dialog and toggles them directly", async () => {
  const source = await readFile(new URL("../src/LivingGamePanel.jsx", import.meta.url), "utf8");
  assert.match(source, /owned-shop-trigger/);
  assert.match(source, /role="dialog"/);
  assert.match(source, /setOwnedOpen/);
  assert.match(source, /onClick=\{\(\) => onToggleOwnedItem\(item\)\}/);
  assert.match(source, /再次点击即可撤下/);
});

test("heart shop sends unowned items through Alipay instead of granting them locally", async () => {
  const panel = await readFile(new URL("../src/LivingGamePanel.jsx", import.meta.url), "utf8");
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(panel, /onPurchaseItem\(selectedItem\)/);
  assert.match(panel, /支付宝购买/);
  assert.match(app, /requestShopPurchase/);
  assert.match(app, /heart_shop__/);
});

test("chat receives factual shared-life context", () => {
  const prompt = livingPrompt({
    activeRoom: "balcony",
    outfitId: "moon-coat",
    plant: { name: "小月光", carePoints: 20, hydration: 76, nutrition: 68 },
    actions: [{ detail: "我们今天给小月光浇了水。" }],
  });
  assert.match(prompt, /小月光/);
  assert.match(prompt, /静静含苞/);
  assert.match(prompt, /湿润 76%/);
  assert.match(prompt, /我们今天给小月光浇了水/);
  assert.match(prompt, /绝对不能自行补写/);
});

test("room changes render optimistically before remote content resolves", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const functionBody = source.match(/function changeLivingRoom\(roomId\) \{([\s\S]*?)\n  \}/)?.[1] || "";
  assert.match(functionBody, /refreshLivingMissions\(roomId\)/);
  assert.match(functionBody, /loadLivingMissions\(roomId/);
  assert.ok(functionBody.indexOf("refreshLivingMissions") < functionBody.indexOf("loadLivingMissions"));
});

test("living room uses audio playlist and outfit-specific room poses", async () => {
  const source = await readFile(new URL("../src/LivingGamePanel.jsx", import.meta.url), "utf8");
  assert.match(source, /livingAudioTracks/);
  assert.match(source, /outfitPoseAssets/);
  assert.match(source, /data-outfit-pose/);
});

test("shared flower hotspot stays clear of the flower rack", () => {
  const flowerRack = missionLocations["station-flowers"];
  const distance = Math.hypot(sharedFlower.x - flowerRack.x, sharedFlower.y - flowerRack.y);
  assert.ok(distance >= 12, `shared flower is only ${distance.toFixed(1)}% from the flower rack`);
});

test("living characters stay secondary to the room composition", async () => {
  const css = await readFile(new URL("../src/living-house.css", import.meta.url), "utf8");
  const characterWidths = [...css.matchAll(/\.house-character(?:\.outfit-room-pose)?\s*\{[\s\S]*?width:\s*(\d+)%/g)]
    .map((match) => Number(match[1]));
  assert.ok(characterWidths.length >= 1);
  assert.match(css, /left: var\(--foot-x\)/);
  assert.ok(Math.max(...characterWidths) <= 68, `largest character width is ${Math.max(...characterWidths)}%`);
});

test("gifts and decor render as quiet scene assets instead of hotspots", async () => {
  const source = await readFile(new URL("../src/LivingGamePanel.jsx", import.meta.url), "utf8");
  assert.match(source, /propLayers/);
  assert.match(source, /house-scene-prop/);
  assert.match(source, /deepsea-wallpaper-layer/);
  assert.doesNotMatch(source, /house-gift-layer/);
  assert.doesNotMatch(source, /house-decor-layer/);
});
