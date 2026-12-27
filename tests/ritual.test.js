import test from "node:test";
import assert from "node:assert/strict";
import { nextRitual } from "../shared/ritual.js";

test("a ritual respects consent, window, relevance and the per-slot limit", () => {
  const settings = { enabled: true, morning: "08:00", evening: "21:00" };
  const now = new Date(2026, 11, 26, 8, 15);
  const tea = { text: "我喜欢绿茶", topic: "饮品", term: "long", saved: now.getTime() };
  const music = { ...tea, text: "我喜欢轻音乐", topic: "音乐" };
  const evening = new Date(2026, 11, 26, 21, 0);
  assert.equal(nextRitual({ ...settings, enabled: false }, {}, [tea], now), null);
  assert.equal(nextRitual(settings, {}, [music], now), null);
  assert.equal(nextRitual(settings, {}, [tea], new Date(2026, 11, 26, 8, 30)), null);
  const morning = nextRitual(settings, {}, [tea], now);
  assert.match(morning.text, /绿茶/);
  assert.equal(nextRitual(settings, { morning: morning.day }, [tea], now), null);
  const night = nextRitual(settings, { morning: morning.day }, [music], evening);
  assert.match(night.text, /晚安.*轻音乐/);
  assert.equal(nextRitual(settings, { morning: morning.day, evening: night.day }, [music], evening), null);
});

test("late evening windows continue after midnight under the previous day's slot", () => {
  const settings = { enabled: true, evening: "23:45" };
  const saved = new Date(2026, 11, 26, 22, 0).getTime();
  const music = { text: "我喜欢轻音乐", topic: "音乐", term: "long", saved };
  const after = new Date(2026, 11, 27, 0, 5);
  const event = nextRitual(settings, {}, [music], after);
  assert.equal(event.day, "2026-12-26");
  assert.equal(nextRitual(settings, { evening: event.day }, [music], after), null);
  assert.equal(nextRitual(settings, {}, [music], new Date(2026, 11, 27, 0, 15)), null);
});

test("a late greeting counts toward the day when it is actually shown", () => {
  const now = new Date(2026, 11, 27, 0, 5);
  const tea = { text: "我喜欢绿茶", topic: "饮品", term: "long", saved: now.getTime() };
  const music = { text: "我喜欢轻音乐", topic: "音乐", term: "long", saved: now.getTime() };
  const settings = { enabled: true, morning: "08:00", evening: "23:45" };
  const late = nextRitual(settings, {}, [tea, music], now);
  assert.equal(late.delivered, "2026-12-27");
  const sent = { evening: late.day, displayed: { [late.delivered]: 1 } };
  const morning = nextRitual(settings, sent, [tea, music], new Date(2026, 11, 27, 8, 2));
  assert.equal(morning.slot, "morning");
  sent.morning = morning.day;
  sent.displayed[morning.delivered] += 1;
  assert.equal(nextRitual(settings, sent, [tea, music], new Date(2026, 11, 27, 23, 50)), null);
});
