export async function requestChat(payload, timeoutMs = 30000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  let data;
  try {
    response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (response.ok) data = await response.json();
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error("等待回复超时，暂时无法确认结果。");
    }
    if (error instanceof SyntaxError) {
      throw new Error("回复格式异常，请稍后再试。");
    }
    throw new Error("网络连接中断，暂时无法确认结果。");
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new Error(`对话服务暂时不可用（HTTP ${response.status}），请稍后再试。`);
  }
  if (typeof data?.reply !== "string" || !data.reply.trim()) {
    throw new Error("没有收到有效回复，请稍后再试。");
  }
  return data;
}
