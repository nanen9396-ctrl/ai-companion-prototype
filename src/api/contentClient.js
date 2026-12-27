async function readJson(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "共同生活内容暂不可用");
  return data;
}

export async function fetchRoomContent(token, scene, fetchImpl = fetch) {
  const response = await fetchImpl(`/api/content?scene=${encodeURIComponent(scene)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await readJson(response);
  return {
    ...data,
    items: Array.isArray(data.items) ? data.items : [],
  };
}

export async function recordContentCompletion(token, contentId, outcome = {}, fetchImpl = fetch) {
  const response = await fetchImpl("/api/content", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ contentId, eventType: "completed", outcome }),
  });
  return readJson(response);
}
