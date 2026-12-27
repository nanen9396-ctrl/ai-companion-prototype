export const moods = ["轻松", "平静", "有点累", "低落"];
export const routines = ["早睡", "按时休息", "晚睡"];
export const goals = ["一起读十分钟", "一起伸展一下", "一起观察天空"];

export function localDay(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(n => String(n).padStart(2, "0")).join("-");
}

export function readJournal(store, key) {
  const data = JSON.parse(store.getItem(key) || "{}");
  const entries = {};
  for (const [day, entry] of Object.entries(data.entries || {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    const mood = moods.includes(entry?.mood) ? entry.mood : "";
    const routine = routines.includes(entry?.routine) ? entry.routine : "";
    if (mood || routine) entries[day] = { mood, routine };
  }
  const goal = goals.includes(data.goal) ? data.goal : "";
  const days = goal && Array.isArray(data.days)
    ? [...new Set(data.days.filter(day => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)))] : [];
  return { entries, goal, days };
}

export function saveJournal(store, key, action, today = localDay()) {
  const data = readJournal(store, key);
  switch (action.type) {
    case "save": {
      const { mood = "", routine = "" } = action;
      if ((!mood && !routine) || (mood && !moods.includes(mood)) || (routine && !routines.includes(routine))) {
        throw new Error("Invalid check-in");
      }
      data.entries[today] = { mood, routine };
      break;
    }
    case "delete":
      delete data.entries[action.day];
      break;
    case "goal":
      if (!goals.includes(action.goal)) throw new Error("Invalid goal");
      if (data.goal) throw new Error("Exit the current goal first");
      data.goal = action.goal;
      break;
    case "done":
      if (!data.goal) throw new Error("No goal");
      if (!data.days.includes(today)) data.days.push(today);
      break;
    case "undo":
      data.days = data.days.filter(day => day !== action.day);
      break;
    case "exit":
      data.goal = "";
      data.days = [];
      break;
    default:
      throw new Error("Unknown action");
  }
  if (!data.goal && !Object.keys(data.entries).length) store.removeItem(key);
  else store.setItem(key, JSON.stringify(data));
  return data;
}
