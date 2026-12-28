import { useState } from "react";
import { voiceDemoPhase, voiceFixture } from "../shared/voiceDemo.js";

export default function VoiceDemo({ onExit }) {
  const [phase, setPhase] = useState("idle");

  function send(type) {
    setPhase(previous => voiceDemoPhase(previous, { version: 1, type }));
  }

  return (
    <section className="surface story-panel" aria-label="本地模拟语音">
      <h2>模拟语音</h2>
      <p>仅展示固定示例转写，无需麦克风权限。</p>
      {phase === "idle" && <button type="button" onClick={() => send("start")}>开始模拟录音</button>}
      {phase === "capturing" && (
        <>
          <p role="status">正在模拟录音…</p>
          <button type="button" onClick={() => send("finish")}>结束并查看示例转写</button>
        </>
      )}
      {phase === "ready" && (
        <>
          <p>示例转写 · {voiceFixture.transcript}</p>
          <p>示例回复 · {voiceFixture.reply}</p>
          <p role="status">语音播放暂未接入。</p>
        </>
      )}
      {phase !== "idle" && <button type="button" onClick={() => send("reset")}>清除模拟记录</button>}
      <button type="button" onClick={onExit}>退出模拟语音</button>
    </section>
  );
}
