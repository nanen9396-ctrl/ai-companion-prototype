async function readEvents(response, signal, onProgress) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let buffer = "";
  let reply = "";
  const cancel = () => reader.cancel().catch(() => {});
  signal.addEventListener("abort", cancel);
  try {
    while (!signal.aborted) {
      const chunk = await reader.read();
      if (chunk.done || signal.aborted) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      if (buffer.length > 65536) throw new SyntaxError();
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop();
      for (const frame of frames) {
        const data = frame.split(/\r?\n/).filter(line => line.startsWith("data:"))
          .map(line => line.slice(5).trimStart()).join("\n");
        if (!data) continue;
        const event = JSON.parse(data);
        if (event.error === true) return event;
        if (event.done === true) return { ...event, reply: event.reply ?? reply };
        if (typeof event.delta !== "string" || reply.length + event.delta.length > 16000) {
          throw new SyntaxError();
        }
        reply += event.delta;
        onProgress?.(reply);
      }
    }
    throw new Error("Incomplete stream");
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
  }
}

export async function requestChat(payload, { headers = {}, timeoutMs = 30000, signal, onProgress } = {}) {
  const controller = new AbortController();
  const requestSignal = controller.signal;
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  let data;
  try {
    response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(onProgress && { Accept: "text/event-stream" }), ...headers },
      body: JSON.stringify(payload),
      signal: requestSignal,
    });
    data = response.ok && response.headers.get("content-type")?.startsWith("text/event-stream")
      ? await readEvents(response, requestSignal, onProgress)
      : await response.json();
    if (requestSignal.aborted) throw new Error("Aborted");
  } catch (error) {
    if (signal?.aborted) throw new Error("已停止接收，暂时无法确认结果。");
    if (controller.signal.aborted) {
      throw new Error("等待回复超时，暂时无法确认结果。");
    }
    if (response && !response.ok) {
      // A gateway may respond with HTML or an empty body. Keep its HTTP status.
      data = null;
    } else if (error instanceof SyntaxError) {
      throw new Error("回复格式异常，请稍后再试。");
    } else {
      throw new Error("网络连接中断，暂时无法确认结果。");
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }

  if (!response.ok || data?.error === true) {
    const status = response.ok ? data.status : response.status;
    const error = new Error(`对话服务暂时不可用（HTTP ${status}），请稍后再试。`);
    error.status = status;
    error.code = data?.code;
    if (error.code === "TURN_ACCEPTED") error.message = "这条请求已受理，暂未确认结果。";
    if (error.code === "TURN_EXPIRED") error.message = "这条消息的重试窗口已结束，请先核对结果。";
    if (error.code === "TURN_RECOVERED") {
      error.anonymousRemaining = data.anonymousRemaining;
      error.deviceOutcome = data.deviceOutcome;
      error.message = data.deviceOutcome === "updated" ? "已找回回执，设备更新成功。"
        : data.deviceOutcome === "uncertain" ? "已找回回执，设备状态未确认，请在设备面板核对。"
        : "已找回回执，此轮已完成。原回复无法从回执恢复。";
    }
    if (["ANONYMOUS_LIMIT_REACHED", "RATE_LIMITED"].includes(error.code) && typeof data.error === "string") {
      error.message = data.error;
    }
    throw error;
  }
  if (typeof data?.reply !== "string" || !data.reply.trim()) {
    throw new Error("没有收到有效回复，请稍后再试。");
  }
  return data;
}
