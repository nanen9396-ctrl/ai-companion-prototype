import { useState } from "react";
import { legacyRecords, importLegacy } from "./legacyRecords.js";
import { readLocal } from "./companionStorage.js";

export default function LegacyRecords({ archiveKey }) {
  const [archive, setArchive] = useState(() => readLocal(archiveKey, null));
  const [confirmed, setConfirmed] = useState(false);
  const [status, setStatus] = useState("");
  const [available] = useState(() => {
    try {
      return legacyRecords(localStorage).some(rows => rows.length);
    } catch {
      return true;
    }
  });

  async function claim() {
    try {
      if (!confirmed || !navigator.locks) return;
      const saved = await navigator.locks.request("yi-legacy-import", () => importLegacy(localStorage, archiveKey));
      setArchive(saved);
      setStatus(saved ? "已归档在本机，可随账号数据导出。" : "旧记录已处理。");
    } catch {
      setStatus("归档未完成，请保留本机旧数据，检查格式和可用空间。");
    }
  }

  if (!archive && !available) return null;
  return (
    <section className="companion-feature">
      <h3>本机旧记录</h3>
      {archive ? (
        <details>
          <summary>查看已归档的聊天与历史记录</summary>
          {[...archive.messages, ...archive.memories].map((row, index) =>
            <p key={index}>{row.date || row.time} {row.text}</p>
          )}
        </details>
      ) : (
        <>
          <p>旧版记录缺少账号标识。确认后将移入当前账号的本机归档，不参与对话或云同步。共用设备上请先核对归属。</p>
          <label><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />我确认这些旧记录属于我</label>
          <button type="button" disabled={!confirmed || !navigator.locks} onClick={claim}>迁入本机归档</button>
          {!navigator.locks && <p>当前浏览器不支持安全迁入，旧记录已保留。</p>}
        </>
      )}
      {status && <p role="status">{status}</p>}
    </section>
  );
}
