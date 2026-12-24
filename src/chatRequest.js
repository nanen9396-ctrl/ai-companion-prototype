export function chatMessages(history, text) {
  const messages = history
    .filter((message) => message.from === "him" || (message.from === "me" && !message.unconfirmed))
    .slice(-11)
    .map((message) => ({
      role: message.from === "him" ? "assistant" : "user",
      content: message.text,
    }));
  return [...messages, { role: "user", content: text }];
}

export async function requestChat(payload, { headers = {}, timeoutMs = 30000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  let data;
  try {
    response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    data = await response.json();
  } catch (error) {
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
  }

  if (!response.ok) {
    const error = new Error(`对话服务暂时不可用（HTTP ${response.status}），请稍后再试。`);
    error.status = response.status;
    error.code = data?.code;
    throw error;
  }
  if (typeof data?.reply !== "string" || !data.reply.trim()) {
    throw new Error("没有收到有效回复，请稍后再试。");
  }
  return data;
}
