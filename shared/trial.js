export const trialDay = 86400000;

export function trialLimit(dev, value) {
  const limit = Number(value);
  return dev && Number.isSafeInteger(limit) && limit > 0 && limit <= 30 ? limit : 0;
}

export function trialWindow(saved, now = Date.now()) {
  if (Number.isSafeInteger(saved?.count) && saved.count >= 0 &&
      Number.isFinite(saved.started) && now >= saved.started && now - saved.started < trialDay) {
    return saved;
  }
  return { count: 0, started: now };
}
