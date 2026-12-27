import { useEffect, useState } from "react";
import { voiceDemoPhase, voiceFixture } from "../shared/voiceDemo.js";

export default function VoiceDemo({ onExit }) {
  const [phase, setPhase] = useState("idle");

  function send(type) {
    setPhase(previous => voiceDemoPhase(previous, { version: 1, type }));
  }

  useEffect(() => {
    if (phase !== "playing") return;
    const timer = setTimeout(() => {
      setPhase(previous => voiceDemoPhase(previous, { version: 1, type: "ended" }));
    }, 1800);
    return () => clearTimeout(timer);
  }, [phase]);

  return (
    <section className="surface story-panel" aria-label="本地模拟语音">
      <h2>模拟语音</h2>
      <p>使用固定示例模拟录音、转写与播放。演示静音，无需麦克风权限。</p>
      {phase === "idle" && <button type="button" onClick={() => send("start")}>开始模拟录音</button>}
      {phase === "capturing" && (
        <>
          <p role="status">正在模拟录音…</p>
          <button type="button" onClick={() => send("finish")}>结束并查看示例转写</button>
        </>
      )}
      {(phase === "ready" || phase === "playing") && (
        <>
          <p>示例转写 · {voiceFixture.transcript}</p>
          <p>示例回复 · {voiceFixture.reply}</p>
          {phase === "playing" ? (
            <>
              <p role="status">正在模拟播放…</p>
              <button type="button" onClick={() => send("stop")}>停止模拟播放</button>
            </>
          ) : (
            <button type="button" onClick={() => send("play")}>模拟播放回复</button>
          )}
        </>
      )}
      {phase !== "idle" && <button type="button" onClick={() => send("reset")}>清除模拟记录</button>}
      <button type="button" onClick={onExit}>退出模拟语音</button>
    </section>
  );
}
