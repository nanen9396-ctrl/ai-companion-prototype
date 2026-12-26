import { useState } from "react";
import { goals, moods, readJournal, routines, saveJournal } from "../shared/checkin.js";

export default function Checkin({ companionName, storageKey, onSkip }) {
  const [mood, setMood] = useState("");
  const [routine, setRoutine] = useState("");
  const [status, setStatus] = useState("");
  const [journal, setJournal] = useState(() => {
    try {
      return readJournal(sessionStorage, storageKey);
    } catch {
      return null;
    }
  });

  function change(action, message) {
    try {
      setJournal(saveJournal(sessionStorage, storageKey, action));
      setStatus(message);
      if (action.type === "save") {
        setMood("");
        setRoutine("");
      }
    } catch {
      setStatus("本次操作未保存，请检查浏览器存储。");
    }
  }

  return (
    <section className="surface journal" aria-label="自愿打卡">
      <div className="section-heading">
        <h2>今天的状态</h2>
        <button onClick={onSkip}>跳过并退出</button>
      </div>
      <p>按需填写，仅保存在本标签页。再次保存会替换今天的状态。</p>
      <div className="journal-fields">
        <label>心情
          <select value={mood} onChange={event => setMood(event.target.value)}>
            <option value="">跳过心情</option>
            {moods.map(value => <option key={value}>{value}</option>)}
          </select>
        </label>
        <label>作息
          <select value={routine} onChange={event => setRoutine(event.target.value)}>
            <option value="">跳过作息</option>
            {routines.map(value => <option key={value}>{value}</option>)}
          </select>
        </label>
      </div>
      <button disabled={!mood && !routine} onClick={() => change({ type: "save", mood, routine }, "已保存今天的状态")}>保存今日状态</button>
      <p role="status">{journal ? status : "暂时无法读取本地记录。"}</p>
      {journal && Object.keys(journal.entries).sort().reverse().map(day => {
        const entry = journal.entries[day];
        return (
          <div key={day} className="journal-row">
            <span>{day} · {[entry.mood, entry.routine].filter(Boolean).join(" / ")}</span>
            <button onClick={() => change({ type: "delete", day }, "状态已删除")}>删除状态</button>
          </div>
        );
      })}
      <h2>与{companionName}的共同目标</h2>
      <p>选一个想试的小目标，哪天想起来就记一次。</p>
      {journal && !journal.goal && goals.map(goal => (
        <button key={goal} onClick={() => change({ type: "goal", goal }, "目标已开启")}>{goal}</button>
      ))}
      {journal?.goal && <>
        <strong>{journal.goal} · 共 {journal.days.length} 天</strong>
        <button onClick={() => change({ type: "done" }, "今天已记录")}>今天完成了</button>
        {journal.days.slice().reverse().map(day => (
          <div className="journal-row" key={day}>
            <time>{day}</time>
            <button onClick={() => change({ type: "undo", day }, "已撤销这次打卡")}>撤销打卡</button>
          </div>
        ))}
        <button onClick={() => change({ type: "exit" }, "目标与打卡已清除")}>退出并清除目标</button>
      </>}
    </section>
  );
}
