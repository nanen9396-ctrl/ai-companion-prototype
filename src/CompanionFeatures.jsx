import { local as localStorage } from "./browserStorage.js";
import { useEffect, useState } from "react";
import Checkin from "./Checkin.jsx";
import VoiceDemo from "./VoiceDemo.jsx";
import { albumExport } from "../shared/album.js";
import { storyChoice, stories, storyScene } from "../shared/stories.js";
import { nextRitual } from "../shared/ritual.js";
import { changeMemory, readMemories, relevantMemory } from "../shared/memory.js";
import { readLocal } from "./companionStorage.js";

export function recallPreference(key, text) {
  try {
    return relevantMemory(readMemories(localStorage, key), text)?.text;
  } catch {
    return undefined;
  }
}

export function MemoryProposal({ proposal, memoryKey, onClose }) {
  const [status, setStatus] = useState("");
  if (!proposal) return null;

  function confirm(term) {
    try {
      changeMemory(localStorage, memoryKey, proposal, term);
      onClose("已记住，可在记忆时间线查看或删除。");
    } catch {
      setStatus("本地存储不可用，未保存记忆。");
    }
  }

  return (
    <section className="companion-proposal" aria-label="确认保存记忆">
      <p>保存「{proposal.text}」为当前角色的本地偏好？</p>
      <button type="button" onClick={() => confirm("short")}>记住 24 小时</button>
      <button type="button" onClick={() => confirm("long")}>长期记住</button>
      <button type="button" onClick={() => onClose("已取消保存。")}>不保存</button>
      {status && <p role="status">{status}</p>}
    </section>
  );
}

function MemoryAlbum({ memoryKey }) {
  const [entries, setEntries] = useState([]);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState("");
  useEffect(() => {
    function refresh() {
      try { setEntries(readMemories(localStorage, memoryKey)); }
      catch { setStatus("暂时无法读取记忆。"); }
    }
    refresh();
    window.addEventListener("storage", refresh);
    document.addEventListener("visibilitychange", refresh);
    const expiryTimer = setInterval(refresh, 60000);
    return () => {
      window.removeEventListener("storage", refresh);
      document.removeEventListener("visibilitychange", refresh);
      clearInterval(expiryTimer);
    };
  }, [memoryKey]);

  function remove(entry) {
    try {
      setEntries(changeMemory(localStorage, memoryKey, entry));
      setStatus("这条记忆已删除。");
    } catch {
      setStatus("未能删除这条记忆。");
    }
  }

  function download() {
    try {
      const url = URL.createObjectURL(new Blob([albumExport(localStorage, memoryKey)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "乙伴记忆相册.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch {
      setStatus("暂时无法导出记忆。");
    }
  }

  return (
    <section className="surface companion-feature" aria-label="记忆时间线">
      <h2>已确认记忆</h2>
      {entries.length === 0 && <p>暂无已确认的记忆。</p>}
      <ol>{entries.map(entry => (
        <li key={entry.text}>
          <p>{entry.text} · {entry.term === "long" ? "长期" : "24 小时"}</p>
          <button type="button" onClick={() => remove(entry)}>删除记忆</button>
        </li>
      ))}</ol>
      <button type="button" onClick={() => setOpen(value => !value)} aria-expanded={open}>记忆相册</button>
      <button type="button" onClick={download}>导出相册 JSON</button>
      {open && <div aria-label="已确认记忆相册">
        {[...entries].sort((a, b) => b.saved - a.saved).map(entry => (
          <article key={entry.text}>
            <time dateTime={new Date(entry.saved).toISOString()}>{new Date(entry.saved).toLocaleDateString("zh-CN")}</time>
            <p>{entry.text}</p>
            <button type="button" onClick={() => remove(entry)}>从相册和提示中删除</button>
          </article>
        ))}
      </div>}
      {status && <p role="status">{status}</p>}
    </section>
  );
}

function Story() {
  const [story, setStory] = useState(null);
  const scene = storyScene(story);
  const start = id => setStory({ id, step: 0, choices: [] });
  return (
    <section className="surface companion-feature" aria-label="虚构分支故事">
      <h2>南屿的虚构故事</h2>
      <p>原创 AI 虚构情境，可随时退出或重新开始。选择只影响本地故事结局。</p>
      {!scene && Object.entries(stories).map(([id, script]) => <button type="button" key={id} onClick={() => start(id)}>{script.title}</button>)}
      {scene && <>
        <h3>{stories[story.id].title}</h3>
        <p>{scene.text}</p>
        {scene.choices.map((choice, index) => <button type="button" key={choice} onClick={() => setStory(storyChoice(story, index))}>{choice}</button>)}
        <button type="button" onClick={() => start(story.id)}>重新开始</button>
        <button type="button" onClick={() => setStory(null)}>退出故事</button>
      </>}
    </section>
  );
}

export function CompanionFeatures({ view, memoryKey, journalKey, companionName, onClose }) {
  if (view === "memory") return <MemoryAlbum memoryKey={memoryKey} />;
  if (view === "story") return <Story />;
  if (view === "checkin") return <Checkin companionName={companionName} storageKey={journalKey} store={localStorage} onSkip={onClose} />;
  if (view === "voice") return <VoiceDemo onExit={onClose} />;
  return null;
}

export function Ritual({ settingsKey, memoryKey, active, busy }) {
  const [settings, setSettings] = useState(() => readLocal(settingsKey, {}));
  const [greeting, setGreeting] = useState("");
  const [status, setStatus] = useState("");
  const [progress, setProgress] = useState(() => readLocal(settingsKey + ":progress", null));

  useEffect(() => {
    if (!active || busy || !settings.enabled || !navigator.locks) return;
    let stopped = false;
    function check() {
      if (document.visibilityState !== "visible") return;
      navigator.locks.request(settingsKey, () => {
        if (stopped || document.visibilityState !== "visible") return;
        const sentKey = settingsKey + ":sent";
        const sent = readLocal(sentKey, {});
        const next = nextRitual(readLocal(settingsKey, {}), sent, readMemories(localStorage, memoryKey));
        if (!next) return;
        localStorage.setItem(sentKey, JSON.stringify({
          ...sent, [next.slot]: next.day,
          displayed: { [next.delivered]: (sent.displayed?.[next.delivered] || 0) + 1 },
        }));
        setGreeting(next.text);
      }).catch(() => {});
    }
    check();
    const timer = setInterval(check, 15000);
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [active, busy, settings.enabled, settingsKey, memoryKey]);

  function save(event) {
    event.preventDefault();
    const { elements } = event.currentTarget;
    const next = { enabled: elements.enabled.checked, morning: elements.morning.value, evening: elements.evening.value };
    try {
      localStorage.setItem(settingsKey, JSON.stringify(next));
      setSettings(next);
      if (!next.enabled) setGreeting("");
      setStatus("问候设置已保存。");
    } catch {
      setStatus("问候设置未保存。");
    }
  }

  useEffect(() => {
    const sync = () => setProgress(readLocal(settingsKey + ":progress", null));
    window.addEventListener("companion-progress", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("companion-progress", sync);
      window.removeEventListener("storage", sync);
    };
  }, [settingsKey]);

  function toggleProgress() {
    try {
      if (progress) localStorage.removeItem(settingsKey + ":progress");
      else localStorage.setItem(settingsKey + ":progress", JSON.stringify({ enabled: true, count: 0 }));
      setProgress(readLocal(settingsKey + ":progress", null));
    } catch {
      setStatus("进度设置未保存。");
    }
  }

  return (
    <div className="companion-ritual">
      {active && greeting && <div role="status">{greeting} <button type="button" onClick={() => setGreeting("")}>关闭问候</button></div>}
      <details>
        <summary>每日问候与关系进度</summary>
        <form onSubmit={save}>
          <label><input type="checkbox" name="enabled" defaultChecked={settings.enabled} /> 允许在本页显示问候</label>
          <label>早安 <input type="time" name="morning" max="11:59" defaultValue={settings.morning || "08:00"} required /></label>
          <label>晚安 <input type="time" name="evening" min="12:00" defaultValue={settings.evening || "21:00"} required /></label>
          <button type="submit">保存问候设置</button>
        </form>
        <button type="button" onClick={toggleProgress}>{progress ? "退出并清除关系进度" : "开启自愿关系记录"}</button>
        {progress && <span> 已记录 {progress.count} 轮成功对话，可随时退出。</span>}
        {status && <p role="status">{status}</p>}
      </details>
    </div>
  );
}
