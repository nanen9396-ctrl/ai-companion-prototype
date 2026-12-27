import assert from "node:assert/strict";
import test from "node:test";

import {
  getHomeTimePhase,
  inferHomeWeather,
  resolveHomeCharacter,
} from "../src/homeScene.js";

function localHour(hour) {
  const date = new Date(2026, 6, 18, hour, 0, 0);
  return date;
}

test("home time phases have stable local-hour boundaries", () => {
  assert.equal(getHomeTimePhase(localHour(5)), "morning");
  assert.equal(getHomeTimePhase(localHour(9)), "morning");
  assert.equal(getHomeTimePhase(localHour(10)), "day");
  assert.equal(getHomeTimePhase(localHour(16)), "day");
  assert.equal(getHomeTimePhase(localHour(17)), "dusk");
  assert.equal(getHomeTimePhase(localHour(19)), "dusk");
  assert.equal(getHomeTimePhase(localHour(20)), "night");
  assert.equal(getHomeTimePhase(localHour(4)), "night");
});

test("home weather follows recent factual conversation only", () => {
  assert.equal(inferHomeWeather([]), "clear");
  assert.equal(inferHomeWeather([{ from: "him", text: "郑州今天有阵雨，出门记得带伞。" }]), "rain");
  assert.equal(inferHomeWeather([{ from: "him", text: "窗外正在下雪。" }]), "snow");
  assert.equal(inferHomeWeather([{ from: "him", text: "北京今天多云，风不大。" }]), "cloud");
  assert.equal(inferHomeWeather([
    { from: "him", text: "刚才下过雨。" },
    { from: "him", text: "现在已经放晴了。" },
  ]), "clear");
});

test("appearance preferences keep fixed looks while auto follows conversation tone", () => {
  assert.equal(resolveHomeCharacter("auto", "calm"), "calm");
  assert.equal(resolveHomeCharacter("auto", "concern"), "concern");
  assert.equal(resolveHomeCharacter("butler", "warm"), "butler");
  assert.equal(resolveHomeCharacter("moon", "guard"), "calm");
  assert.equal(resolveHomeCharacter("warm", "guard"), "warm");
  assert.equal(resolveHomeCharacter("guard", "warm"), "guard");
});
