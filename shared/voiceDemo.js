export const voiceFixture = {
  transcript: "今天想聊一聊下雨的声音。",
  reply: "听起来很适合慢下来。雨点落在窗沿时，你最想做什么？",
};

export function voiceDemoPhase(phase, event) {
  if (event?.version !== 1) return phase;
  if (event.type === "reset") return "idle";
  if (phase === "idle" && event.type === "start") return "capturing";
  if (phase === "capturing" && event.type === "finish") return "ready";
  if (phase === "ready" && event.type === "play") return "playing";
  if (phase === "playing" && (event.type === "ended" || event.type === "stop")) return "ready";
  return phase;
}
