export function chatErrorMessage(error, isOnline = typeof navigator === "undefined" || navigator.onLine) {
  if (["RATE_LIMITED", "ANONYMOUS_LIMIT_REACHED", "TURN_ACCEPTED", "TURN_EXPIRED", "TURN_RECOVERED"].includes(error?.code)) {
    return error.message;
  }
  if (!isOnline || error?.name === "TypeError" || /failed to fetch|network/i.test(String(error?.message))) {
    return "网络暂时断开了，这句话还没送到。恢复后请再发一次，我会在这里等你。";
  }
  return `模型暂时没有回应：${error?.message || "请稍后再试"}`;
}
