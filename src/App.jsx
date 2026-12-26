import { companionFor, companionScope } from "../shared/companions.js";
import Checkin from "./Checkin.jsx";
import VoiceDemo from "./VoiceDemo.jsx";
import { nextRitual } from "../shared/ritual.js";
import { feedbackChoices, rateReply } from "../shared/feedback.js";
import { trialDay, trialLimit, trialWindow } from "../shared/trial.js";
import { changeMemory, memoryRequest, readMemories, relevantMemory } from "../shared/memory.js";
import { albumExport } from "../shared/album.js";
import { stories, storyChoice, storyScene } from "../shared/stories.js";
import { immediateReply } from "../shared/dialogue.js";
﻿import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  Briefcase,
  Calendar,
  Check,
  ChevronRight,
  Circle,
  Compass,
  Eye,
  EyeOff,
  Heart,
  Home,
  Lamp,
  Lock,
  Moon,
  Phone,
  Plus,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Smile,
  Sun,
  Trash2,
  User,
  Volume2,
  X,
} from "lucide-react";
import { LivingGamePanel } from "./LivingGamePanel.jsx";
import { chatMessages, MAX_MESSAGE_LENGTH } from "../shared/conversation.js";
import { requestChat } from "./chatRequest.js";
import {
  applyMissionMove,
  applyPlantCare,
  chooseRoomMissions,
  defaultPlantState,
  getPlantStage,
  houseRooms,
  livingMissions,
  missionLocations,
  premiumBenefits,
} from "./livingGame.js";


const moods = [
  { label: "低落", tone: "cool" },
  { label: "疲惫", tone: "mist" },
  { label: "平稳", tone: "teal" },
  { label: "很好", tone: "gold" },
];

const initialMessages = [
  { from: "him", text: "今天过得怎么样？要不要一起听首歌放松一下。", time: "10:32" },
  { from: "him", text: "午间心情确认：现在的心情是？我会按你的状态调整下午提醒。", time: "12:30", type: "mood" },
  { from: "me", text: "有点累，但和你聊完好多了。", time: "10:33" },
  { from: "him", text: "下午我再问你一次。要是你忙，我就把声音提醒换成轻提示。", time: "15:30", type: "mood" },
];

const initialTasks = [
  { id: 1, time: "10:00", title: "站立提醒", note: "每工作 1 小时", icon: Bell, done: true },
  { id: 2, time: "14:00", title: "项目复盘", note: "会议室 B", icon: Calendar, done: false },
  { id: 3, time: "16:30", title: "喝水提醒", note: "补充水分", icon: Volume2, done: true },
  { id: 4, time: "22:30", title: "睡前放松", note: "冥想 10 分钟", icon: Moon, done: false },
];

const scenes = [
  { id: "home", label: "回家模式", note: "灯光 · 空调 · 窗帘", icon: Lamp, accent: "teal" },
  { id: "day", label: "白天模式", note: "明亮 · 通风 · 开窗", icon: Sun, accent: "silver" },
  { id: "night", label: "夜晚模式", note: "柔光 · 安静 · 关窗", icon: Moon, accent: "silver" },
  { id: "away", label: "离家模式", note: "节能 · 安防 · 关闭", icon: Briefcase, accent: "silver" },
];

const tabs = [
  { id: "home", label: "首页", icon: Home },
  { id: "record", label: "记录", icon: Heart },
  { id: "smart", label: "共同生活", icon: Compass },
  { id: "me", label: "我的", icon: User },
];

const emojiOptions = ["🥺", "😊", "❤️", "🌙", "✨", "抱抱", "晚安", "想你"];
const periodOptions = [
  { label: "上午", value: "AM" },
  { label: "下午", value: "PM" },
];
const hourOptions = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, "0"));
const minuteOptions = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, "0"));
const baseKeys = {
  messages: "ai-companion.messages",
  memories: "ai-companion.memories",
  notifications: "ai-companion.notifications",
  preferences: "ai-companion.preferences",
  notifiedTasks: "ai-companion.notifiedTasks",
  modelTone: "ai-companion.modelTone",
  appearance: "ai-companion.appearance",
  activation: "ai-companion.activation",
  userProfile: "ai-companion.userProfile",
  freeMessagesSent: "ai-companion.freeMessagesSent",
  livingGame: "ai-companion.livingGame",
};

const deviceTypeOptions = ["灯", "空调", "窗帘", "插座", "音箱", "其他"];

const preferenceOptions = [
  { key: "gentle", label: "说话更温柔", note: "多安抚，少冷感" },
  { key: "clingy", label: "更黏人一点", note: "增加专属感和陪伴感" },
  { key: "concise", label: "回复更简短", note: "适合碎片时间聊天" },
  { key: "ritual", label: "加强仪式感", note: "早晚安、纪念日、问候更多" },
  { key: "jealous", label: "吃醋感更强", note: "嘴硬但会主动哄你" },
  { key: "protective", label: "护短更明显", note: "重要时刻更可靠" },
];

const modelStates = {
  calm: {
    src: "/assets/model-noble-hero.png",
    tone: "calm",
    label: "认真听你说话",
  },
  warm: {
    src: "/assets/model-noble-warm.png",
    tone: "warm",
    label: "温柔地回应你",
  },
  concern: {
    src: "/assets/model-noble-concern.png",
    tone: "concern",
    label: "关切地靠近你",
  },
  guard: {
    src: "/assets/model-noble-guard.png",
    tone: "guard",
    label: "克制地护着你",
  },
};

const nanyuOutfits = [
  { key: "butler", label: "智能管家", note: "全身 · 现代家居", src: "/assets/smart-butler-xiaxiaoyin.png" },
  { key: "auto", label: "随对话切换", note: "按回复切换表情与姿态" },
  { key: "moon", label: "月夜贵族", note: "克制 · 白色礼服", src: "/assets/model-noble-hero.png" },
  { key: "warm", label: "温柔近景", note: "柔和 · 陪伴感", src: "/assets/model-noble-warm.png" },
  { key: "guard", label: "守护状态", note: "冷静 · 安全感", src: "/assets/model-noble-guard.png" },
];

const chiyanOutfits = [
  { key: "linen", label: "浅色西装", note: "落日 · 高领衫", src: "/assets/model-listening.png" },
  { key: "vest", label: "叠穿马甲", note: "傍晚 · 灰色马甲", src: "/assets/model-concern.png" },
];

const backdrops = [
  { key: "original", label: "原景" },
  { key: "day", label: "日光客厅" },
  { key: "night", label: "夜色厨房" },
];

const quickActions = [
  { key: "voice", label: "想听你的声音", text: "想听你的声音", type: "message", icon: Phone },
  { key: "hug", label: "抱抱我", memory: "我抱了抱你", type: "action", icon: Heart },
  { key: "hand", label: "牵牵手", memory: "我牵了牵你的手", type: "action", icon: Heart },
  { key: "pat", label: "摸摸头", memory: "我摸了摸你的头", type: "action", icon: Smile },
  { key: "stay", label: "陪我一会儿", memory: "我靠近你，安静地陪了你一会儿", type: "action", icon: Moon },
];

function activityHistory(key) {
  const occurrences = new Map();
  return loadStoredValue(key, []).map(item => {
    if (item.id) return item;
    const signature = JSON.stringify([item.date, item.text]);
    const index = occurrences.get(signature) || 0;
    occurrences.set(signature, index + 1);
    return { ...item, id: "legacy:" + signature + ":" + index };
  });
}

function loadStoredValue(key, fallback, storage = localStorage) {
  try {
    const value = storage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function nowLabel() {
  return new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
}

function inferModelTone(text, moodValue) {
  if (moodValue <= 1 || /累|难过|焦虑|害怕|烦|压力|哭|不开心|生病/.test(text)) return "concern";
  if (/别人|同事|男|约|危险|门锁|燃气|摄像头|离家|回家|空调|灯|窗帘|智能|管家/.test(text)) {
    return "guard";
  }
  if (/谢谢|好多了|喜欢|开心|想你|陪|晚安|早安|抱抱|牵|摸摸头|声音/.test(text)) return "warm";
  return "calm";
}

function formatTaskTime(date) {
  return date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
}

function splitTaskTime(time) {
  const [rawHour = "20", minute = "00"] = time.split(":");
  const hour24 = Number(rawHour);
  const period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 || 12;
  return { period, hour: String(hour12).padStart(2, "0"), minute };
}

function composeTaskTime({ period, hour, minute }) {
  const hourNumber = Number(hour);
  const hour24 = period === "PM" ? (hourNumber % 12) + 12 : hourNumber % 12;
  return `${String(hour24).padStart(2, "0")}:${minute}`;
}

function TimeWheel({ options, value, onChange, ariaLabel }) {
  const listRef = useRef(null);
  const timerRef = useRef(null);
  const ignoreScrollRef = useRef(false);
  const itemHeight = 38;
  const getValue = (option) => (typeof option === "string" ? option : option.value);
  const getLabel = (option) => (typeof option === "string" ? option : option.label);

  useEffect(() => {
    const index = Math.max(0, options.findIndex((option) => getValue(option) === value));
    const node = listRef.current;
    if (node && Math.abs(node.scrollTop - index * itemHeight) > 2) {
      ignoreScrollRef.current = true;
      node.scrollTo({ top: index * itemHeight, behavior: "auto" });
      window.setTimeout(() => {
        ignoreScrollRef.current = false;
      }, 0);
    }
  }, [options, value]);

  function settleSelection() {
    const node = listRef.current;
    if (!node) return;
    const index = Math.max(0, Math.min(options.length - 1, Math.round(node.scrollTop / itemHeight)));
    const nextValue = getValue(options[index]);
    onChange(nextValue);
    node.scrollTo({ top: index * itemHeight, behavior: "smooth" });
  }

  return (
    <div
      className="wheel-column"
      ref={listRef}
      role="listbox"
      aria-label={ariaLabel}
      tabIndex={0}
      onScroll={() => {
        if (ignoreScrollRef.current) return;
        window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(settleSelection, 40);
      }}
    >
      {options.map((option) => {
        const optionValue = getValue(option);
        return (
          <button
            className={`wheel-option ${optionValue === value ? "selected" : ""}`}
            type="button"
            role="option"
            aria-selected={optionValue === value}
            key={optionValue}
            onClick={() => onChange(optionValue)}
          >
            {getLabel(option)}
          </button>
        );
      })}
    </div>
  );
}

function reminderLine(task, companionName) {
  const title = task?.title || "安排";
  if (/喝水|水/.test(title)) return `${companionName}提醒你，该喝点水了。`;
  if (/睡|放松|休息|冥想/.test(title)) return `${companionName}提醒你，该让自己放松一下了。`;
  if (/会议|复盘|项目|工作/.test(title)) return `${companionName}提醒你，${title}快开始了。`;
  return `${companionName}提醒你，该${title.replace(/提醒$/, "")}了。`;
}

const chibiAssets = {
  hug: "/assets/chibi-xiaxiaoyin.png",
  hand: "/assets/chibi-hand.png",
  pat: "/assets/chibi-pat.png",
  stay: "/assets/chibi-stay.png",
  remind: "/assets/chibi-xiaxiaoyin.png",
};

function ChibiFigure({ companionName, mood = "hug", label = "Q 版动作" }) {
  const src = chibiAssets[mood] || chibiAssets.hug;
  return (
    <div className={`chibi-figure chibi-${mood}`} role="img" aria-label={`${companionName} ${label}`}>
      <span className="chibi-shadow" />
      <img src={src} alt="" aria-hidden="true" />
      <span className="chibi-spark one" />
      <span className="chibi-spark two" />
    </div>
  );
}

export function App() {
  const [account, setAccount] = useState(() => ({
    activation: loadStoredValue(baseKeys.activation, null),
  }));
  useEffect(() => {
    function syncAccount(event) {
      if (event.key === baseKeys.activation || event.key === null) {
        setAccount({ activation: loadStoredValue(baseKeys.activation, null) });
      }
    }
    window.addEventListener("storage", syncAccount);
    return () => window.removeEventListener("storage", syncAccount);
  }, []);

  const scope = account.activation?.userId ? `user:${account.activation.userId}` : "guest";
  return <CompanionPicker key={scope} accountScope={scope} account={account} onActivate={setAccount} />;
}

function CompanionPicker({ accountScope, ...props }) {
  const key = "ai-companion.character:" + accountScope;
  const [tasks, setTasks] = useState(initialTasks);
  const transcripts = useRef(new Map());
  const [character, setCharacter] = useState(() => companionFor(loadStoredValue(key, null, sessionStorage)));
  function switchCharacter(id) {
    const next = companionFor(id);
    try {
      sessionStorage.setItem(key, JSON.stringify(next.id));
    } catch {
      // Selection can still change for the lifetime of this page.
    }
    setCharacter(next);
  }
  return (
    <Companion key={character.id} {...props} character={character} onSwitch={switchCharacter}
      accountScope={accountScope} scope={companionScope(accountScope, character.id)}
      transcripts={transcripts.current} tasks={tasks} setTasks={setTasks} />
  );
}

function Companion({ scope, accountScope, character, onSwitch, account, onActivate, tasks, setTasks, transcripts }) {
  const companionName = character.name;
  const isNanyu = character.id === "nanyu";
  const { activation } = account;
  const mockLimit = trialLimit(import.meta.env.DEV, import.meta.env.VITE_MOCK_TRIAL_LIMIT);
  const storageKeys = useMemo(() => {
    const keys = { ...baseKeys };
    for (const name of ["messages", "memories", "preferences", "notifications"]) {
      keys[name] += `:${scope}`;
    }
    keys.userProfile += `:${accountScope}`;
    if (!isNanyu) {
      for (const name of ["appearance", "modelTone", "livingGame"]) {
        keys[name] += `:${scope}`;
      }
    }
    if (mockLimit) {
      keys.messages += ":mock";
      keys.memories += ":mock";
    }
    return keys;
  }, [scope, accountScope, mockLimit, isNanyu]);
  const pending = useRef(null);
  const [partial, setPartial] = useState("");
  useEffect(() => () => pending.current?.abort(), []);
  const [mood, setMood] = useState(3);
  const [activeScene, setActiveScene] = useState(null);
  const [pendingScene, setPendingScene] = useState(null);
  const [activeTab, setActiveTab] = useState(() => {
    const tab = new URLSearchParams(window.location.search).get("tab");
    return ["home", "record", "smart", "me"].includes(tab) ? tab : "home";
  });
  const [story, setStory] = useState(null);
  const currentScene = storyScene(story);
  const [recordView, setRecordView] = useState(() => {
    const view = new URLSearchParams(window.location.search).get("view");
    return ["memory", "story", "checkin", "voice"].includes(view) ? view : "schedule";
  });
  const [activationCode, setActivationCode] = useState("");
  const redeemedCode = activation?.code || "";
  const [newTaskTime, setNewTaskTime] = useState("20:00");
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskNote, setNewTaskNote] = useState("");
  const [messages, setMessages] = useState(() => transcripts.get(storageKeys.messages) ?? loadStoredValue(storageKeys.messages, isNanyu ? initialMessages : [], sessionStorage));
  const memoryStore = !activation?.userId ? sessionStorage : localStorage;
  const feedbackKey = "ai-companion.feedback:" + scope;
  const [feedback, setFeedback] = useState(() => loadStoredValue(feedbackKey, {}, memoryStore));
  const [feedbackError, setFeedbackError] = useState(false);

  function feedbackButtons(message) {
    if (message.from !== "him" || !message.turnId || message.unconfirmed) return null;
    return (
      <div className="reply-feedback" role="group" aria-label="评价此条回复">
        {Object.entries(feedbackChoices).map(([choice, label]) => (
          <button key={choice} type="button" aria-pressed={feedback[message.turnId] === choice} onClick={() => {
            try {
              setFeedback(rateReply(memoryStore, feedbackKey, message.turnId, choice));
              setFeedbackError(false);
            } catch {
              setFeedbackError(true);
            }
          }}>
            {label}
          </button>
        ))}
      </div>
    );
  }

  const memoryKey = storageKeys.memories + ":confirmed";
  const ritualKey = "ai-companion.ritual:" + scope + (trialLimit(import.meta.env.DEV, import.meta.env.VITE_MOCK_TRIAL_LIMIT) ? ":mock" : "");
  const [ritual, setRitual] = useState(() => loadStoredValue(ritualKey, { enabled: false }, memoryStore));
  const [ritualMessage, setRitualMessage] = useState("");
  const [progress, setProgress] = useState(() => loadStoredValue(ritualKey + ":progress", null, memoryStore));
  const [ritualError, setRitualError] = useState("");

  function saveRitual(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const next = {
      enabled: form.elements.enabled.checked,
      morning: form.elements.morning.value,
      evening: form.elements.evening.value,
    };
    try {
      memoryStore.setItem(ritualKey, JSON.stringify(next));
      setRitual(next);
      setRitualMessage("");
      setRitualError("");
    } catch {
      setRitualError("本地设置未保存。");
    }
  }

  function changeProgress(next) {
    try {
      if (next === null) memoryStore.removeItem(ritualKey + ":progress");
      else memoryStore.setItem(ritualKey + ":progress", JSON.stringify(next));
      setProgress(next);
    } catch {
      setRitualError("本地进度未保存。");
    }
  }

  useEffect(() => {
    if (!ritual.enabled || activeTab !== "home" || !navigator.locks) return;
    let stopped = false;
    async function check() {
      if (document.visibilityState !== "visible" || pending.current) return;
      await navigator.locks.request(ritualKey, () => {
        if (stopped || document.visibilityState !== "visible" || pending.current) return;
        const latest = loadStoredValue(ritualKey, {}, memoryStore);
        const sentKey = ritualKey + ":sent";
        const sent = loadStoredValue(sentKey, {});
        const next = nextRitual(latest, sent, readMemories(memoryStore, memoryKey));
        if (!next) return;
        localStorage.setItem(sentKey, JSON.stringify({
          ...sent, [next.slot]: next.day,
          displayed: { [next.delivered]: (sent.displayed?.[next.delivered] || 0) + 1 },
        }));
        setRitualMessage(next.text);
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
  }, [activeTab, ritual, ritualKey, memoryStore, memoryKey]);

  const [confirmed, setConfirmed] = useState([]);
  const [albumOpen, setAlbumOpen] = useState(false);

  function downloadAlbum() {
    try {
      const data = albumExport(memoryStore, memoryKey);
      const url = URL.createObjectURL(new window.Blob([data], { type: "application/json;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "乙伴记忆相册.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch {
      setNotice("暂时无法导出本地记忆。");
    }
  }
  const [proposal, setProposal] = useState(null);
  const [notice, setNotice] = useState("");
  const [memoryItems, setMemoryItems] = useState([]);
  useEffect(() => {
    function refresh() {
      try {
        setConfirmed(readMemories(memoryStore, memoryKey));
      } catch {
        setConfirmed([]);
        setNotice("暂时无法读取本地记忆。");
      }
    }
    refresh();
    const timer = setInterval(refresh, 60000);
    window.addEventListener("storage", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("storage", refresh);
    };
  }, [memoryStore, memoryKey]);

  const [notifications, setNotifications] = useState(() => loadStoredValue(storageKeys.notifications, []));
  const [preferences, setPreferences] = useState(() => loadStoredValue(storageKeys.preferences, ["gentle"]));
  const [notifiedTaskKeys, setNotifiedTaskKeys] = useState(() => loadStoredValue(storageKeys.notifiedTasks, []));
  const [modelTone, setModelTone] = useState(() => loadStoredValue(storageKeys.modelTone, "calm"));
  const appearanceOptions = isNanyu ? nanyuOutfits : chiyanOutfits;
  const defaultLook = appearanceOptions[0].key;
  const [appearance, setAppearance] = useState(() => loadStoredValue(storageKeys.appearance, defaultLook));
  const backdropKey = "ai-companion.backdrop:" + scope;
  const [backdrop, setBackdrop] = useState(() => loadStoredValue(backdropKey, "original"));
  const [styling, setStyling] = useState(false);
  useEffect(() => {
    localStorage.setItem(backdropKey, JSON.stringify(backdrop));
  }, [backdropKey, backdrop]);
  const [userProfile, setUserProfile] = useState(() => account.profile || loadStoredValue(storageKeys.userProfile, null));
  const trialKey = "ai-companion.mockTrial";
  const [trial, setTrial] = useState(() => trialWindow(mockLimit && loadStoredValue(trialKey, null, sessionStorage)));
  useEffect(() => {
    if (!mockLimit || !trial.count) return;
    const timer = setTimeout(() => setTrial(trialWindow(null)), Math.max(0, trial.started + trialDay - Date.now()));
    return () => clearTimeout(timer);
  }, [mockLimit, trial]);
  const [freeMessagesSent, setFreeMessagesSent] = useState(() => loadStoredValue(storageKeys.freeMessagesSent, 0));
  const [profilePanel, setProfilePanel] = useState(null);
  const [actionEffect, setActionEffect] = useState(null);
  const [activeReminder, setActiveReminder] = useState(null);
  const [showConversation, setShowConversation] = useState(false);
  const [showProfileSetup, setShowProfileSetup] = useState(Boolean(account.needsProfile));
  const [profileDraft, setProfileDraft] = useState(() => userProfile || {
    nickname: "",
    location: "",
    conversation_style: "",
  });
  const [devices, setDevices] = useState([]);
  const [deviceDraft, setDeviceDraft] = useState({ device_name: "", device_type: "灯" });
  const [showActivationCode, setShowActivationCode] = useState(false);
  const [draft, setDraft] = useState("");
  const [isReplying, setIsReplying] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [livingGame, setLivingGame] = useState(() => {
    const stored = loadStoredValue(storageKeys.livingGame, {});
    const activeRoom = houseRooms.some((room) => room.id === stored.activeRoom) ? stored.activeRoom : "living";
    const recentIds = Array.isArray(stored.recentIds) ? stored.recentIds.slice(0, 8) : [];
    const storedRoomMissionIds = Array.isArray(stored.roomMissionIds)
      ? stored.roomMissionIds
          .filter((id) => livingMissions.some((mission) => mission.id === id) && missionLocations[id]?.room === activeRoom)
          .slice(0, activeRoom === "balcony" ? 3 : 4)
      : [];
    const roomMissionIds = storedRoomMissionIds.length
      ? storedRoomMissionIds
      : chooseRoomMissions(livingMissions, activeRoom, recentIds).map((mission) => mission.id);
    const activeMissionId = roomMissionIds.includes(stored.activeMissionId) ? stored.activeMissionId : roomMissionIds[0];
    return {
      activeMissionId,
      activeRoom,
      roomMissionIds,
      recentIds,
      completedIds: Array.isArray(stored.completedIds) ? stored.completedIds.slice(0, 48) : [],
      keepsakes: Array.isArray(stored.keepsakes) ? stored.keepsakes.slice(0, 36) : [],
      giftedIds: Array.isArray(stored.giftedIds) ? stored.giftedIds.slice(0, 24) : [],
      decorId: typeof stored.decorId === "string" ? stored.decorId : "",
      outfitId: typeof stored.outfitId === "string" ? stored.outfitId : "home",
      giftId: typeof stored.giftId === "string" ? stored.giftId : "",
      plant: {
        ...defaultPlantState,
        ...(stored.plant && typeof stored.plant === "object" ? stored.plant : {}),
        log: Array.isArray(stored.plant?.log) ? stored.plant.log.slice(0, 8) : [],
      },
    };
  });
  const [livingSelection, setLivingSelection] = useState([]);
  const [livingFeedback, setLivingFeedback] = useState("");
  const [livingView, setLivingView] = useState("mission");
  const [livingMissionOpen, setLivingMissionOpen] = useState(false);
  const [giftPreview, setGiftPreview] = useState(null);
  const [giftReaction, setGiftReaction] = useState("");

  const isActivated = Boolean(activation?.userId);
  const isRestrictedTab = !isActivated && (activeTab === "smart" || (activeTab === "record" && recordView === "schedule"));
  const activeMood = moods[mood];
  const completedCount = useMemo(() => tasks.filter((task) => task.done).length, [tasks]);
  const unreadCount = notifications.filter((item) => !item.read).length;
  const pageClass = `tab-${activeTab} ${isRestrictedTab ? "is-restricted" : ""}`;
  const modelState = modelStates[modelTone] || modelStates.calm;
  const appearanceState = appearanceOptions.find((item) => item.key === appearance) || appearanceOptions[0];
  const displayModelSrc = appearanceState.src || modelState.src;
  const taskTime = splitTaskTime(newTaskTime);
  const activeLivingMission = livingMissions.find((mission) => mission.id === livingGame.activeMissionId) || livingMissions[0];
  const visibleLivingMissions = livingGame.roomMissionIds
    .map((id) => livingMissions.find((mission) => mission.id === id))
    .filter(Boolean);

  useEffect(() => {
    transcripts.set(storageKeys.messages, messages);
    sessionStorage.setItem(storageKeys.messages, JSON.stringify(messages.slice(-80)));
  }, [messages, storageKeys.messages, transcripts]);

  useEffect(() => {
    function syncHistory(event) {
      if (event?.key && event.key !== storageKeys.memories) return;
      try {
        setMemoryItems(activityHistory(storageKeys.memories));
      } catch {
        setNotice("无法读取历史记录。");
      }
    }
    syncHistory();
    window.addEventListener("storage", syncHistory);
    return () => window.removeEventListener("storage", syncHistory);
  }, [storageKeys.memories]);

  useEffect(() => {
    localStorage.setItem(storageKeys.notifications, JSON.stringify(notifications.slice(0, 30)));
  }, [notifications]);

  useEffect(() => {
    localStorage.setItem(storageKeys.preferences, JSON.stringify(preferences));
  }, [preferences]);

  useEffect(() => {
    localStorage.setItem(storageKeys.notifiedTasks, JSON.stringify(notifiedTaskKeys.slice(-80)));
  }, [notifiedTaskKeys]);

  useEffect(() => {
    localStorage.setItem(storageKeys.modelTone, JSON.stringify(modelTone));
  }, [modelTone]);

  useEffect(() => {
    localStorage.setItem(storageKeys.appearance, JSON.stringify(appearance));
  }, [appearance]);

  useEffect(() => {
    if (userProfile) localStorage.setItem(storageKeys.userProfile, JSON.stringify(userProfile));
  }, [userProfile]);

  useEffect(() => {
    localStorage.setItem(storageKeys.freeMessagesSent, JSON.stringify(freeMessagesSent));
  }, [freeMessagesSent]);

  useEffect(() => {
    localStorage.setItem(storageKeys.livingGame, JSON.stringify(livingGame));
  }, [livingGame]);

  useEffect(() => {
    if (!isActivated) return;
    fetchDevices();
  }, [isActivated, activation?.userId, activeTab]);

  useEffect(() => {
    function checkDueTasks() {
      const now = new Date();
      const today = now.toISOString().slice(0, 10);
      const current = now.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
      tasks.forEach((task) => {
        const key = `${today}-${task.id}-${task.time}`;
        if (!task.done && task.time === current && !notifiedTaskKeys.includes(key)) {
          setActiveReminder(task);
          addNotification({
            title: "今日安排提醒",
            text: `${task.time} · ${task.title}`,
            tab: "record",
            view: "schedule",
          });
          setNotifiedTaskKeys((items) => [...items, key]);
        }
      });
    }

    checkDueTasks();
    const timer = window.setInterval(checkDueTasks, 30000);
    return () => window.clearInterval(timer);
  }, [notifiedTaskKeys, tasks]);

  function updateMemory(item, term) {
    try {
      setConfirmed(changeMemory(memoryStore, memoryKey, item, term));
      setProposal(null);
      setNotice(term ? "已记住，可在记忆时间线查看或删除。" : "已删除这条记忆。");
    } catch {
      setNotice("本地存储不可用，操作未完成。");
    }
  }

  function recall(text) {
    try {
      return relevantMemory(readMemories(memoryStore, memoryKey), text)?.text;
    } catch {
      return undefined;
    }
  }

  async function updateHistory(transform) {
    function write() {
      const next = transform(activityHistory(storageKeys.memories)).slice(0, 30);
      localStorage.setItem(storageKeys.memories, JSON.stringify(next));
      setMemoryItems(next);
    }
    try {
      if (navigator.locks) await navigator.locks.request(storageKeys.memories, write);
      else write();
    } catch {
      setNotice("本地存储不可用，操作未完成。");
    }
  }

  function addTimelineMemory(text) {
    updateHistory(current => [{ id: crypto.randomUUID(), date: `刚刚 ${nowLabel()}`, text }, ...current]);
  }

  function refreshLivingMissions(roomId = livingGame.activeRoom) {
    const nextMissions = chooseRoomMissions(livingMissions, roomId, livingGame.recentIds);
    setLivingGame((current) => ({
      ...current,
      activeRoom: roomId,
      roomMissionIds: nextMissions.map((mission) => mission.id),
      activeMissionId: nextMissions[0]?.id || current.activeMissionId,
    }));
    setLivingSelection([]);
    setLivingFeedback("");
    setLivingMissionOpen(false);
  }

  function changeLivingRoom(roomId) {
    refreshLivingMissions(roomId);
  }

  function openLivingMission(missionId) {
    setLivingGame((current) => ({ ...current, activeMissionId: missionId }));
    setLivingSelection([]);
    setLivingFeedback("");
    setLivingMissionOpen(true);
  }

  function changeLivingView(nextView) {
    setLivingView(nextView);
    setLivingMissionOpen(false);
    if (nextView === "mission") {
      setGiftPreview(null);
      setGiftReaction("");
    }
  }

  function previewLivingItem(item) {
    setGiftPreview(item);
    setGiftReaction("");
    if (item.sceneRoom && item.sceneRoom !== livingGame.activeRoom) refreshLivingMissions(item.sceneRoom);
  }

  function completeLivingMission(mission, outcome = {}) {
    setLivingGame((current) => ({
      ...current,
      completedIds: current.completedIds.includes(mission.id)
        ? current.completedIds
        : [mission.id, ...current.completedIds].slice(0, 48),
      keepsakes: current.keepsakes.includes(mission.keepsake)
        ? current.keepsakes
        : [mission.keepsake, ...current.keepsakes].slice(0, 36),
      recentIds: [mission.id, ...current.recentIds.filter((id) => id !== mission.id)].slice(0, 8),
    }));
    addTimelineMemory(outcome.memory || mission.memory);
    addNotification({ title: "共同生活 · 新印记", text: `获得「${mission.keepsake}」`, tab: "smart" });
    setModelTone("warm");
  }

  function handleLivingOption(optionIndex) {
    const outcome = applyMissionMove(activeLivingMission, livingSelection, optionIndex);
    setLivingSelection(outcome.selection);

    if (outcome.completed) {
      setLivingFeedback("他把这件小事认真收好，像收藏一段只属于你们的日常。");
      const choices = outcome.selection.map((index) => activeLivingMission.options[index]).filter(Boolean);
      completeLivingMission(activeLivingMission, {
        memory: `${activeLivingMission.title}：我们选择了${choices.join("、")}。`,
      });
      return;
    }

    setLivingFeedback(
      activeLivingMission.kind === "sequence"
        ? `很好，接下来还有 ${activeLivingMission.answer.length - outcome.selection.length} 步。`
        : "再选一样，看看今晚的默契会落在哪里。",
    );
  }

  function completeLivingMiniGame(outcome = {}) {
    setLivingFeedback("你们配合得刚刚好，这一刻已经被他认真收下。");
    completeLivingMission(activeLivingMission, outcome);
  }

  function careForLivingPlant(action) {
    const beforeStage = getPlantStage(livingGame.plant);
    const nextPlant = applyPlantCare(livingGame.plant, action);
    const nextStage = getPlantStage(nextPlant);
    setLivingGame((current) => ({ ...current, plant: applyPlantCare(current.plant, action) }));
    if (beforeStage.id !== nextStage.id) {
      addTimelineMemory(`我们一起照料的月白蔷薇长到了「${nextStage.label}」。`);
    }
    setModelTone("warm");
  }

  function selectOwnedOutfit(outfitId) {
    setLivingGame((current) => {
      if (outfitId !== "home" && !current.giftedIds.includes(outfitId)) return current;
      return { ...current, outfitId };
    });
    setModelTone("warm");
  }

  function experienceGift(item) {
    setLivingGame((current) => ({
      ...current,
      giftedIds: current.giftedIds.includes(item.id) ? current.giftedIds : [item.id, ...current.giftedIds].slice(0, 24),
      decorId: item.category === "布置" ? item.id : current.decorId,
      outfitId: item.category === "外观" ? item.id : current.outfitId,
      giftId: item.category === "礼物" ? item.id : current.giftId,
    }));
    addTimelineMemory(item.memory);
    addNotification({ title: "心意小铺 · 心意已收下", text: item.name, tab: "smart" });
    setGiftReaction(item.reaction);
    setModelTone("warm");
  }

  function openPremiumPanel() {
    setActiveTab("me");
    setProfilePanel("premium");
  }

  function addNotification(item) {
    setNotifications((current) => [
      {
        id: Date.now(),
        time: nowLabel(),
        read: false,
        ...item,
      },
      ...current,
    ].slice(0, 20));
  }

  function openNotification(item) {
    if (item.tab) setActiveTab(item.tab);
    if (item.view) setRecordView(item.view);
    setNotifications((current) =>
      current.map((notification) => (notification.id === item.id ? { ...notification, read: true } : notification)),
    );
  }

  function deleteNotification(id) {
    setNotifications((current) => current.filter((notification) => notification.id !== id));
  }

  function cancelNotificationAction(item) {
    if (item.actionType === "scene") {
      setActiveScene(item.previousScene ?? null);
    }
    if (item.actionType === "pendingScene" && pendingScene === item.sceneId) {
      setPendingScene(null);
    }
    setNotifications((current) =>
      current.map((notification) =>
        notification.id === item.id
          ? { ...notification, read: true, cancelable: false, title: "已取消操作", text: "已撤回刚刚的智能管家操作" }
          : notification,
      ),
    );
  }

  function togglePreference(key) {
    const option = preferenceOptions.find((item) => item.key === key);
    const enabled = !preferences.includes(key);
    setPreferences((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
    );
    if (option) {
      setMessages((current) => [
        ...current,
        {
          from: "him",
          text: enabled ? `接下来我会${option.label}，但还是会好好听你说。` : `好，我会把「${option.label}」收一点，按你舒服的方式来。`,
          time: nowLabel(),
        },
      ]);
      setModelTone("warm");
    }
  }

  function toggleTask(taskId) {
    setTasks((current) =>
      current.map((task) => (task.id === taskId ? { ...task, done: !task.done } : task)),
    );
  }

  function addTask() {
    const title = newTaskTitle.trim();
    if (!title) return;

    setTasks((current) =>
      [
        ...current,
        {
          id: Date.now(),
          time: newTaskTime || "20:00",
          title,
          note: newTaskNote.trim(),
          icon: Calendar,
          done: false,
        },
      ].sort((a, b) => a.time.localeCompare(b.time)),
    );
    setNewTaskTitle("");
    setNewTaskNote("");
  }

  function updateTaskTime(part, value) {
    setNewTaskTime(composeTaskTime({ ...splitTaskTime(newTaskTime), [part]: value }));
  }

  function deleteTask(taskId) {
    setTasks((current) => current.filter((task) => task.id !== taskId));
  }

  function dismissReminder() {
    if (activeReminder) toggleTask(activeReminder.id);
    setActiveReminder(null);
  }

  function snoozeReminder() {
    if (!activeReminder) return;
    const next = new Date(Date.now() + 10 * 60 * 1000);
    setTasks((current) =>
      current.map((task) => (task.id === activeReminder.id ? { ...task, time: formatTaskTime(next), done: false } : task)),
    );
    setActiveReminder(null);
  }

  function requestScene(sceneId) {
    setModelTone("guard");
    if (sceneId === "away") {
      setPendingScene(sceneId);
      addNotification({
        title: "智能管家待确认",
        text: "离家模式需要你确认后才会执行",
        tab: "smart",
        actionType: "pendingScene",
        sceneId,
        cancelable: false,
      });
      return;
    }
    const previousScene = activeScene;
    setActiveScene(sceneId);
    const scene = scenes.find((item) => item.id === sceneId);
    addNotification({
      title: "智能管家已执行",
      text: scene ? `已切换到${scene.label}` : "场景已执行",
      tab: "smart",
      actionType: "scene",
      sceneId,
      previousScene,
      cancelable: true,
    });
  }

  function confirmScene() {
    if (pendingScene) {
      setModelTone("guard");
      const scene = scenes.find((item) => item.id === pendingScene);
      const previousScene = activeScene;
      setActiveScene(pendingScene);
      setPendingScene(null);
      addNotification({
        title: "智能管家已执行",
        text: scene ? `已确认并开启${scene.label}` : "已确认高风险场景",
        tab: "smart",
        actionType: "scene",
        sceneId: pendingScene,
        previousScene,
        cancelable: true,
      });
    }
  }

  async function redeemActivation() {
    const code = activationCode.trim();
    if (!code) return;
    try {
      const response = await fetch("/api/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || "激活失败");
      const nextActivation = { code: code.toUpperCase(), userId: data.userId };
      localStorage.setItem(baseKeys.activation, JSON.stringify(nextActivation));
      onActivate({ activation: nextActivation, profile: data.profile, needsProfile: data.needsProfile !== false });
    } catch (error) {
      addNotification({ title: "激活失败", text: error.message, tab: "me" });
    }
  }

  async function saveProfileSetup() {
    if (!activation?.code) return;
    const profile = {
      nickname: profileDraft.nickname?.trim() || "",
      location: profileDraft.location?.trim() || "",
      conversation_style: profileDraft.conversation_style?.trim() || "",
    };
    const response = await fetch("/api/activate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: activation.code, profile }),
    });
    const data = await response.json();
    if (!response.ok) {
      addNotification({ title: "资料保存失败", text: data?.error || "请稍后再试", tab: "me" });
      return;
    }
    const savedProfile = data.profile || profile;
    setUserProfile(savedProfile);
    onActivate({ ...account, profile: savedProfile, needsProfile: false });
    setShowProfileSetup(false);
    addNotification({ title: "资料已保存", text: "他会把这些信息用于之后的对话。", tab: "me" });
  }

  async function fetchDevices(timeoutMs) {
    if (!activation?.userId) return;
    const response = await fetch("/api/devices", {
      signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined,
      headers: { "x-user-id": activation.userId },
    });
    const data = await response.json().catch(() => null);
    if (response.ok && Array.isArray(data?.devices)) setDevices(data.devices);
  }

  async function addDevice(event) {
    event.preventDefault();
    if (!activation?.userId || !deviceDraft.device_name.trim()) return;
    const response = await fetch("/api/devices", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-id": activation.userId },
      body: JSON.stringify(deviceDraft),
    });
      if (response.ok) {
      setDeviceDraft({ device_name: "", device_type: "灯" });
      await fetchDevices();
    }
  }

  async function renameDevice(device, field, value) {
    if (!activation?.userId) return;
    const next = { ...device, [field]: value };
    setDevices((current) => current.map((item) => (item.id === device.id ? next : item)));
    await fetch("/api/devices", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-user-id": activation.userId },
      body: JSON.stringify({ id: device.id, [field]: value }),
    });
    await fetchDevices();
  }

  async function toggleDevicePower(device) {
    if (!activation?.userId) return;
    const status = device.status === "on" ? "off" : "on";
    setDevices((current) => current.map((item) => (item.id === device.id ? { ...item, status } : item)));
    await fetch("/api/devices", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-user-id": activation.userId },
      body: JSON.stringify({ id: device.id, status }),
    });
    await fetchDevices();
  }

  async function removeDevice(id) {
    if (!activation?.userId) return;
    await fetch("/api/devices", {
      method: "DELETE",
      headers: { "Content-Type": "application/json", "x-user-id": activation.userId },
      body: JSON.stringify({ id }),
    });
    await fetchDevices();
  }

  const remaining = Math.max(0, (mockLimit || 10) - (mockLimit ? trialWindow(trial).count : freeMessagesSent));
  const quotaReached = !isActivated && remaining === 0;

  async function sendMessage(forcedText) {
    const text = (forcedText ?? draft).trim();
    if (!text || pending.current || quotaReached) return;
    const candidate = memoryRequest(text);
    setNotice("");
    setProposal(null);
    if (candidate) {
      setDraft("");
      if (candidate.blocked) {
        setNotice(immediateReply(text) || "暂未保存。目前只支持常见饮品、音乐、活动和颜色偏好，例如「记住我喜欢绿茶」。");
      } else {
        setProposal(candidate);
      }
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    const turnId = crypto.randomUUID();
    const outgoing = { turnId, from: "me", text, time: nowLabel(), unconfirmed: true };
    const nextMessages = [...messages, outgoing];
    setModelTone(inferModelTone(text, mood));
    setMessages(nextMessages);
    setDraft("");
    setShowTools(false);
    setShowEmoji(false);
    setIsReplying(true);

    try {
      const data = await requestChat({
        characterId: character.id,
        messages: chatMessages(messages, text),
        confirmedPreference: recall(text),
        preferences,
        userId: activation?.userId,
        profile: userProfile,
        devices,
      }, { signal: controller.signal, onProgress: setPartial });
      const reply = { turnId, from: "him", text: data.reply, time: nowLabel() };
      setMessages((current) => [...current.map((message) =>
        message === outgoing ? { ...message, unconfirmed: false } : message
      ), reply]);
      if (Array.isArray(data.devices)) {
        setDevices(data.devices);
      } else if (isActivated) {
        fetchDevices(5000).catch(() => console.warn("设备状态刷新失败"));
      }
      setModelTone(inferModelTone(data.reply, mood));
      const progressKey = ritualKey + ":progress";
      const advance = () => {
        const latest = loadStoredValue(progressKey, null, memoryStore);
        if (latest === null || latest >= 3) return;
        changeProgress(latest + 1);
      };
      if (navigator.locks) await navigator.locks.request(progressKey, advance);
      else advance();
      if (!isActivated && mockLimit) {
        const current = trialWindow(trial.count ? trial : null);
        const next = { ...current, count: current.count + 1 };
        setTrial(next);
        try {
          sessionStorage.setItem(trialKey, JSON.stringify(next));
        } catch {
          // If local storage is unavailable, the current page still enforces its quota.
        }
      } else if (!isActivated) setFreeMessagesSent((count) => count + 1);
    } catch (error) {
      setMessages((current) => [
        ...current,
        { from: "system", text: error.message, time: nowLabel() },
      ]);
    } finally {
      pending.current = null;
      setPartial("");
      setIsReplying(false);
    }
  }

  function chooseEmoji(emoji) {
    setDraft((current) => `${current}${current ? " " : ""}${emoji}`);
    setShowEmoji(false);
  }

  async function handleQuickAction(action) {
    setShowTools(false);
    if (action.type === "message") {
      await sendMessage(action.text);
      return;
    }
    addTimelineMemory(`${nowLabel()}，${action.memory}`);
    setModelTone("warm");
    setActionEffect({ key: action.key, label: action.label, stamp: Date.now() });
    window.setTimeout(() => setActionEffect(null), 3400);
  }

  return (
    <main className="app-shell">
      <section className={`app-home ${pageClass}`} aria-label="AI 陪伴助手首页">
        <header className="hero">
          <div className="portrait-wrap">
            <img src={character.portrait} alt={`${companionName} 头像`} />
            <span className="presence-dot" aria-label="在线" />
          </div>

          <div className="relationship">
            <button className="ghost-button" type="button">
              关系记录
              <ChevronRight size={18} strokeWidth={1.8} />
            </button>
            <p className="relationship-days">
              <span>关系</span>
              <strong>127</strong>
              <span>天</span>
            </p>
            <div className="divider" />
            <div className="status-row">
              <span className="status-dot" />
              <span>在线 · 随时在你身边</span>
              <button className="icon-button" type="button" aria-label="偏好设置">
                <SlidersHorizontal size={22} />
              </button>
            </div>
            <p className="ai-notice">
              <ShieldCheck size={18} />
              AI 由算法生成，不具备人类意识。内容仅供参考，请理性使用。
            </p>
          </div>
        </header>

        <section
          className={`model-stage model-${modelState.tone} appearance-${appearanceState.key} backdrop-${backdrop}`}
          aria-label={`模型状态：${modelState.label}`}
        >
          <div className="companion-bar">
            <label>AI 角色
              <select aria-label="切换角色" disabled={isReplying} value={character.id} onChange={e => onSwitch(e.target.value)}>
                <option value="nanyu">南屿</option>
                <option value="chiyan">迟砚</option>
              </select>
            </label>
            <button type="button" aria-expanded={styling} onClick={() => setStyling(!styling)}>换装与场景</button>
          </div>
          {styling && (
            <section className="styling-panel" aria-label="角色造型">
              <strong>{companionName} · 虚构 AI 角色</strong>
              <p>{character.intro}</p>
              <div role="group" aria-label="换装">
                {appearanceOptions.map(option => (
                  <button type="button" key={option.key} aria-pressed={appearanceState.key === option.key}
                    onClick={() => setAppearance(option.key)}>{option.label}</button>
                ))}
              </div>
              <div role="group" aria-label="场景">
                {backdrops.map(option => (
                  <button type="button" key={option.key} aria-pressed={backdrop === option.key}
                    onClick={() => setBackdrop(option.key)}>{option.label}</button>
                ))}
              </div>
              <div>
                <button type="button" onClick={() => {
                  setAppearance(defaultLook);
                  setBackdrop("original");
                }}>恢复默认</button>
                <button type="button" onClick={() => setStyling(false)}>完成</button>
              </div>
            </section>
          )}
          <img src={displayModelSrc} alt={`${companionName} 模型：${modelState.label}`} />
        </section>

        <section className="today-panel" aria-labelledby="today-title">
          <div className="section-title">
            <span className="title-mark" />
            <h1 id="today-title">与{companionName}对话</h1>
          </div>

          <div className="today-grid">
            <div className="chat-preview">
              <div className="chat-window">
                {messages.slice(-6).map((message, index) => (
                  <div className={`message ${message.from}`} key={`${message.time}-${index}`}>
                    <p>{message.text}</p>
                    <span>{message.time}</span>
                    {feedbackButtons(message)}
                    {message.type === "mood" && (
                      <div className="chat-mood-options" role="group" aria-label="聊天内选择心情">
                        {moods.map((item, moodIndex) => (
                          <button
                            className={mood === moodIndex ? "selected" : ""}
                            key={item.label}
                            type="button"
                            onClick={() => setMood(moodIndex)}
                            aria-label={item.label}
                          >
                            <Smile size={17} />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                {isReplying && messages.at(-1)?.from !== "him" && (
                  <div className="message him typing">
                    <p role="status">{partial || "正在输入…"}</p>
                  </div>
                )}
              </div>
              {ritualMessage && (
                <div className="preference-card">
                  <p role="status">{ritualMessage}</p>
                  <button type="button" onClick={() => setRitualMessage("")}>关闭问候</button>
                </div>
              )}
              {proposal && (
                <div className="preference-card">
                  <p>要在本机记住「{proposal.text}」吗？{!activation?.userId && "访客记忆仅在本标签页有效。"}</p>
                  <button onClick={() => updateMemory(proposal, "short")}>记住 24 小时</button>
                  <button onClick={() => updateMemory(proposal, "long")}>长期记住</button>
                  <button onClick={() => setProposal(null)}>取消</button>
                </div>
              )}
              {notice && <p role="status">{notice}</p>}
              {feedbackError && <p role="status">反馈暂未保存。</p>}
              {!isActivated && mockLimit > 0 && (
                <p className="trial-status">本地体验额度 · 剩余 {remaining}/{mockLimit} 条 · 每 24 小时重置</p>
              )}
              <button className="link-button" type="button" onClick={() => setShowConversation(true)}>
                查看全部对话
                <ChevronRight size={17} />
              </button>
            </div>

            <div className="mood-check">
              <h2>情绪 check-in</h2>
              <div className={`mood-orb ${activeMood.tone}`}>
                <Smile size={48} strokeWidth={1.8} />
              </div>
              <p>现在的心情是？</p>
              <div className="mood-options" role="group" aria-label="选择心情">
                {moods.map((item, index) => (
                  <button
                    className={mood === index ? "selected" : ""}
                    key={item.label}
                    type="button"
                    onClick={() => setMood(index)}
                    aria-label={item.label}
                  >
                    <Smile size={20} />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {isRestrictedTab && (
          <section className="surface restricted-panel" aria-label="功能受限">
            <Lock size={34} />
            <h2>功能受限，不可用</h2>
            <p>当前账号尚未激活。你可以继续使用首页 10 条免费对话，记忆时间线可免费使用。激活后会开放日程、智能管家、设备管理和联网能力。</p>
            <button className="primary-button" type="button" onClick={() => setActiveTab("me")}>
              去激活
            </button>
          </section>
        )}

        <div className="record-switch" role="tablist" aria-label="记录内容切换">
          <button
            className={recordView === "schedule" ? "active" : ""}
            type="button"
            onClick={() => setRecordView("schedule")}
          >
            今日安排
          </button>
          <button
            className={recordView === "memory" ? "active" : ""}
            type="button"
            onClick={() => setRecordView("memory")}
          >
            记忆时间线
          </button>
          <button className={recordView === "story" ? "active" : ""} type="button" onClick={() => setRecordView("story")}>分支故事</button>
          <button className={recordView === "checkin" ? "active" : ""} type="button" onClick={() => setRecordView("checkin")}>状态打卡</button>
          <button className={recordView === "voice" ? "active" : ""} type="button" onClick={() => setRecordView("voice")}>模拟语音</button>
        </div>

        <div className={`content-grid record-${recordView}`}>
          {activeTab === "record" && recordView === "checkin" && (
            <Checkin companionName={companionName} storageKey={"ai-companion.journal:" + JSON.stringify([scope, mockLimit > 0])} onSkip={() => setActiveTab("home")} />
          )}
          {activeTab === "record" && recordView === "voice" && (
            <VoiceDemo onExit={() => setRecordView("memory")} />
          )}
          {recordView === "story" && (
            <section className="surface story-panel" aria-label="虚构分支故事">
              <h2>南屿的虚构故事</h2>
              <p>以下为固定原创 AI 虚构情境，可随时退出或重新开始。选择只影响本地故事结局。</p>
              {!story && Object.entries(stories).map(([id, script]) => (
                <button key={id} type="button" onClick={() => setStory({ id, step: 0, choices: [] })}>{script.title}</button>
              ))}
              {story && (
                <div className="story-scene">
                  <h3>{stories[story.id].title}</h3>
                  <p>{currentScene.text}</p>
                  {currentScene.choices.map((choice, index) => (
                    <button type="button" key={choice} onClick={() => setStory(storyChoice(story, index))}>{choice}</button>
                  ))}
                  <button type="button" onClick={() => setStory({ id: story.id, step: 0, choices: [] })}>重新开始</button>
                  <button type="button" onClick={() => setStory(null)}>退出故事</button>
                </div>
              )}
            </section>
          )}
          <section className="surface memory" aria-labelledby="memory-title">
            <div className="section-heading">
              <div>
                <span className="title-mark" />
                <h2 id="memory-title">记忆时间线</h2>
              </div>
              <button className="tiny-link" type="button">
                全部
                <ChevronRight size={16} />
              </button>
            </div>
            <ol>
              {confirmed.map(item => (
                <li key={item.text}>
                  <time>{item.term === "long" ? "长期偏好" : "短期 · 24 小时"}</time>
                  <p>{item.text}</p>
                  <button className="link-button" onClick={() => updateMemory(item)}>删除记忆</button>
                </li>
              ))}
            </ol>
            <div className="album-controls">
              <button type="button" className="link-button" onClick={() => setAlbumOpen(open => !open)} aria-expanded={albumOpen}>记忆相册</button>
              <button type="button" className="link-button" onClick={downloadAlbum}>导出相册 JSON</button>
            </div>
            {albumOpen && (
              <section aria-label="已确认记忆相册" className="album-list">
                {confirmed.length === 0 && <p>暂无已确认的记忆。</p>}
                {[...confirmed].sort((a, b) => b.saved - a.saved).map(item => (
                  <article key={`${item.text}-${item.saved}`}>
                    <time dateTime={new Date(item.saved).toISOString()}>{new Date(item.saved).toLocaleDateString("zh-CN")} · {item.term === "long" ? "长期" : "短期"}</time>
                    <p>{item.text}</p>
                    <button type="button" className="link-button" onClick={() => updateMemory(item)}>从相册和提示中删除</button>
                  </article>
                ))}
              </section>
            )}
            {notice && <p role="status">{notice}</p>}
            <h3>活动与历史记录</h3>
            <ol>
              {memoryItems.map((item) => (
                <li key={item.id}>
                  <span className="timeline-dot" />
                  <time>{item.date}</time>
                  <p>{item.text}</p>
                  <button className="link-button" onClick={() => updateHistory(items => items.filter(other => other.id !== item.id))}>删除记录</button>
                </li>
              ))}
            </ol>
          </section>

          <section className="surface schedule" aria-labelledby="schedule-title">
            <div className="section-heading">
              <div>
                <span className="title-mark" />
                <h2 id="schedule-title">今日安排</h2>
              </div>
              <button className="tiny-link" type="button">
                {completedCount}/{tasks.length}
                <ChevronRight size={16} />
              </button>
            </div>
            <form
              className="schedule-add"
              onSubmit={(event) => {
                event.preventDefault();
                addTask();
              }}
            >
                <div className="time-picker" aria-label="安排时间">
                  <div className="time-picker-top">
                  <strong>编辑时间</strong>
                </div>
                <div className="time-wheels">
                  <TimeWheel options={periodOptions} value={taskTime.period} onChange={(value) => updateTaskTime("period", value)} ariaLabel="上午或下午" />
                  <TimeWheel options={hourOptions} value={taskTime.hour} onChange={(value) => updateTaskTime("hour", value)} ariaLabel="小时" />
                  <TimeWheel options={minuteOptions} value={taskTime.minute} onChange={(value) => updateTaskTime("minute", value)} ariaLabel="分钟" />
                </div>
              </div>
              <input
                value={newTaskTitle}
                onChange={(event) => setNewTaskTitle(event.target.value)}
                placeholder="添加新的安排"
                aria-label="安排内容"
              />
              <input
                value={newTaskNote}
                onChange={(event) => setNewTaskNote(event.target.value)}
                placeholder="备注"
                aria-label="安排备注"
              />
              <button className="primary-button" type="submit">
                添加
              </button>
            </form>
            <div className="task-list">
              {tasks.map((task) => {
                const Icon = task.icon;
                return (
                  <div className="task-row" key={task.id}>
                    <button className="task-main" type="button" onClick={() => toggleTask(task.id)}>
                      <Icon size={26} />
                      <span className="task-time">{task.time}</span>
                      <span className="task-copy">
                        <strong>{task.title}</strong>
                        {task.note ? <small>{task.note}</small> : null}
                      </span>
                      <span className={`task-check ${task.done ? "done" : ""}`}>
                        {task.done ? <Check size={18} /> : <Circle size={18} />}
                      </span>
                    </button>
                    <button
                      className="delete-task"
                      type="button"
                      onClick={() => deleteTask(task.id)}
                      aria-label={`删除${task.title}`}
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <LivingGamePanel
          companionName={companionName}
          mission={activeLivingMission}
          visibleMissions={visibleLivingMissions}
          livingGame={livingGame}
          selection={livingSelection}
          feedback={livingFeedback}
          view={livingView}
          missionOpen={livingMissionOpen}
          giftPreview={giftPreview}
          giftReaction={giftReaction}
          onSelectOption={handleLivingOption}
          onChangeRoom={changeLivingRoom}
          onOpenMission={openLivingMission}
          onCloseMission={() => setLivingMissionOpen(false)}
          onViewChange={changeLivingView}
          onPreviewGift={previewLivingItem}
          onExperienceGift={experienceGift}
          onCompleteMiniGame={completeLivingMiniGame}
          onSelectOwnedOutfit={selectOwnedOutfit}
          onCarePlant={careForLivingPlant}
          onOpenPremium={openPremiumPanel}
        />

        <details className="surface smart-home living-device-tools">
          <summary>
            <span>小屋场景与设备</span>
            <small>可选生活工具</small>
          </summary>
          <div className="section-heading">
            <div>
              <span className="title-mark" />
              <h2 id="home-title">智能家居 · 快捷场景</h2>
            </div>
            <button className="tiny-link" type="button">
              全部
              <ChevronRight size={16} />
            </button>
          </div>
          <div className="scene-grid">
            {scenes.map((scene) => {
              const Icon = scene.icon;
              const active = activeScene === scene.id;
              return (
                <button
                  className={`scene ${active ? "active" : ""} ${scene.accent}`}
                  key={scene.id}
                  type="button"
                  onClick={() => requestScene(scene.id)}
                >
                  <Icon size={31} />
                  <strong>{scene.label}</strong>
                  <span>{scene.note}</span>
                </button>
              );
            })}
          </div>

          <section className="device-manager" aria-label="设备管理">
            <h3>我的设备</h3>
            <form className="device-add" onSubmit={addDevice}>
              <input
                value={deviceDraft.device_name}
                onChange={(event) => setDeviceDraft((current) => ({ ...current, device_name: event.target.value }))}
                placeholder="设备名，如客厅灯"
                aria-label="设备名"
              />
              <select
                value={deviceDraft.device_type}
                onChange={(event) => setDeviceDraft((current) => ({ ...current, device_type: event.target.value }))}
                aria-label="设备类型"
              >
                {deviceTypeOptions.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
              <button className="primary-button" type="submit">
                添加
              </button>
            </form>
            <div className="device-list">
              {devices.length === 0 ? (
                <p>还没有设备。先添加一个“客厅灯”，之后你可以直接对他说“打开客厅灯”。</p>
              ) : (
                devices.map((device) => (
                  <div className="device-row" key={device.id}>
                    <input
                      value={device.device_name}
                      onChange={(event) =>
                        setDevices((current) =>
                          current.map((item) =>
                            item.id === device.id ? { ...item, device_name: event.target.value } : item,
                          ),
                        )
                      }
                      onBlur={(event) => renameDevice(device, "device_name", event.target.value)}
                      aria-label="修改设备名"
                    />
                    <span>{device.status}</span>
                    <button className="device-toggle" type="button" onClick={() => toggleDevicePower(device)}>
                      {device.status === "on" ? "关闭" : "开启"}
                    </button>
                    <button
                      className="device-delete"
                      type="button"
                      onClick={() => removeDevice(device.id)}
                      aria-label={`删除${device.device_name}`}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        </details>

        <form
          className="composer"
          onSubmit={(event) => {
            event.preventDefault();
            sendMessage();
          }}
        >
          <button
            className="voice-button"
            type="button"
            aria-label="更多对话选项"
            onClick={() => {
              setShowTools((value) => !value);
              setShowEmoji(false);
            }}
          >
            <Plus size={24} />
          </button>
          {showTools && (
            <div className="composer-popover tools-menu">
              {quickActions.map((action) => {
                const Icon = action.icon;
                return (
                  <button key={action.key} type="button" onClick={() => handleQuickAction(action)}>
                    <Icon size={18} />
                    <span>{action.label}</span>
                  </button>
                );
              })}
            </div>
          )}
          <input
            maxLength={MAX_MESSAGE_LENGTH}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={quotaReached ? "本次免费体验已用完" : isReplying ? "等他回复中..." : "有什么想对他说..."}
            aria-label={`输入给${companionName}的消息`}
            disabled={isReplying || quotaReached}
          />
          <button
            className="icon-button"
            type="button"
            aria-label="表情"
            onClick={() => {
              setShowEmoji((value) => !value);
              setShowTools(false);
            }}
          >
            <Smile size={23} />
          </button>
          {showEmoji && (
            <div className="composer-popover emoji-menu">
              {emojiOptions.map((emoji) => (
                <button key={emoji} type="button" onClick={() => chooseEmoji(emoji)}>
                  {emoji}
                </button>
              ))}
            </div>
          )}
          {isReplying ? (
            <button key="stop" className="send-button" type="button" aria-label="停止接收" onClick={() => pending.current?.abort()}>
              <X size={22} />
            </button>
          ) : (
            <button key="send" className="send-button" type="submit" aria-label="发送" disabled={quotaReached}>
              <Send size={22} />
            </button>
          )}
        </form>

        <section className="surface personal-center" aria-labelledby="personal-title">
          <div className="profile-card">
            <div className="profile-avatar">
              <img src={character.portrait} alt={`${companionName} 头像`} />
            </div>
            <div>
              <p className="profile-kicker">一对一陪伴服务</p>
              <h2 id="personal-title">个人中心</h2>
              <span>{redeemedCode ? "已激活专属席位" : "等待激活码绑定"}</span>
            </div>
          </div>

          <div className="profile-actions" aria-label="个人功能">
            <button
              className={profilePanel === "notifications" ? "active" : ""}
              type="button"
              onClick={() => setProfilePanel((panel) => (panel === "notifications" ? null : "notifications"))}
            >
              <Bell size={18} />
              <span>通知</span>
              {unreadCount > 0 && <strong>{unreadCount}</strong>}
            </button>
            <button
              className={profilePanel === "preferences" ? "active" : ""}
              type="button"
              onClick={() => setProfilePanel((panel) => (panel === "preferences" ? null : "preferences"))}
            >
              <SlidersHorizontal size={18} />
              <span>偏好</span>
            </button>
            <button
              className={profilePanel === "premium" ? "active" : ""}
              type="button"
              onClick={() => setProfilePanel((panel) => (panel === "premium" ? null : "premium"))}
            >
              <Heart size={18} />
              <span>高级版</span>
            </button>
          </div>

          {profilePanel === "preferences" && (
            <section className="preference-panel" aria-label="对话偏好">
              <h3>他说话的方式</h3>
              <div className="preference-grid">
                {preferenceOptions.map((option) => (
                  <button
                    className={preferences.includes(option.key) ? "preference-option active" : "preference-option"}
                    key={option.key}
                    type="button"
                    onClick={() => togglePreference(option.key)}
                  >
                    <span>{option.label}</span>
                    <small>{option.note}</small>
                  </button>
                ))}
              </div>
              <h3>首页形象</h3>
              <div className="appearance-grid">
                {appearanceOptions.map((option) => (
                  <button
                    className={appearance === option.key ? "appearance-option active" : "appearance-option"}
                    key={option.key}
                    type="button"
                    onClick={() => setAppearance(option.key)}
                  >
                    {option.src ? <img src={option.src} alt="" /> : <span className="appearance-auto">AI</span>}
                    <span>{option.label}</span>
                    <small>{option.note}</small>
                  </button>
                ))}
              </div>
            </section>
          )}

          {profilePanel === "notifications" && (
            <section className="notification-panel" aria-label="通知记录">
              <h3>通知</h3>
              {notifications.length === 0 ? (
                <p className="notification-empty">暂无通知，今日安排和智能管家会在这里提醒你。</p>
              ) : (
                <div className="notification-list">
                  {notifications.slice(0, 6).map((item) => (
                    <div className="notification-swipe" key={item.id}>
                      <button
                        className={item.read ? "notification-item" : "notification-item unread"}
                        type="button"
                        onClick={() => openNotification(item)}
                      >
                        <span>
                          <strong>{item.title}</strong>
                          <small>{item.text}</small>
                        </span>
                        <time>{item.time}</time>
                      </button>
                      <div className="notification-actions">
                        <button type="button" onClick={() => deleteNotification(item.id)}>
                          删除
                        </button>
                        {item.cancelable && (
                          <button className="cancel" type="button" onClick={() => cancelNotificationAction(item)}>
                            取消
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {profilePanel === "premium" && (
            <section className="premium-panel" aria-label="高级版预览">
              <span className="profile-kicker">高级版预览</span>
              <h3>把陪伴，延伸成更完整的共同生活。</h3>
              <ul>
                {premiumBenefits.map((benefit) => (
                  <li key={benefit}>
                    <Check size={16} />
                    {benefit}
                  </li>
                ))}
              </ul>
              <p>前期先开放内容体验，支付能力会在服务正式上线时接入。</p>
              <button
                className="primary-button"
                type="button"
                onClick={() => {
                  setActiveTab("smart");
                  setLivingView("shop");
                }}
              >
                前往心意小铺
              </button>
            </section>
          )}

          <details>
            <summary>每日仪式与关系进度</summary>
            <form className="preference-card" onSubmit={saveRitual}>
              <label><input type="checkbox" name="enabled" defaultChecked={ritual.enabled} /> 允许在首页显示早晚问候</label>
              <p>在所选时间起 30 分钟内，页面可见且有相关记忆时显示。每天最多两次。</p>
              <label>早安 <input type="time" name="morning" defaultValue={ritual.morning || "08:00"} max="11:59" required /></label>
              <label>晚安 <input type="time" name="evening" defaultValue={ritual.evening || "21:00"} min="12:00" required /></label>
              <button type="submit">保存问候设置</button>
            </form>
            <div className="preference-card">
              {progress !== null && <p>初识进度 {progress}/3</p>}
              <button type="button" onClick={() => changeProgress(progress === null ? 0 : null)}>
                {progress === null ? "开启关系进度" : "关闭并清除关系进度"}
              </button>
            </div>
            {ritualError && <p role="status">{ritualError}</p>}
          </details>

          {isActivated ? (
            <section className="redeem-box activation-bound" aria-label="已绑定激活码">
              <label>激活码</label>
              <div className="activation-code-row">
                <strong>{showActivationCode ? activation.code : "XXXXXX"}</strong>
                <button
                  className="icon-button"
                  type="button"
                  onClick={() => setShowActivationCode((value) => !value)}
                  aria-label={showActivationCode ? "隐藏激活码" : "显示激活码"}
                >
                  {showActivationCode ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <p>专属陪伴契约已激活。</p>
            </section>
          ) : (
            <form
              className="redeem-box"
              onSubmit={(event) => {
                event.preventDefault();
                redeemActivation();
              }}
            >
              <label htmlFor="activation-code">激活码兑换</label>
              <div className="redeem-row">
                <input
                  id="activation-code"
                  value={activationCode}
                  onChange={(event) => setActivationCode(event.target.value)}
                  placeholder="输入你的专属激活码"
                />
                <button className="primary-button" type="submit">
                  兑换
                </button>
              </div>
              <p>激活属于你的专属陪伴契约。</p>
            </form>
          )}
        </section>

        <nav className="bottom-nav" aria-label="主导航">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                className={activeTab === tab.id ? "active" : ""}
                key={tab.label}
                type="button"
                onClick={() => setActiveTab(tab.id)}
              >
                <Icon size={24} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {pendingScene && (
          <div className="modal-backdrop" role="presentation">
            <div className="confirm-modal" role="dialog" aria-modal="true" aria-label="确认高风险设备操作">
              <button className="modal-close" type="button" onClick={() => setPendingScene(null)} aria-label="关闭">
                <X size={22} />
              </button>
              <ShieldCheck size={42} />
              <h2>确认安全后再执行</h2>
              <p>
                涉及安防、加热或离家场景时，需要你主动确认。所有设备指令都会记录，可在「我的」中随时撤销授权。
              </p>
              <div className="modal-actions">
                <button className="secondary-button" type="button" onClick={() => setPendingScene(null)}>
                  暂不执行
                </button>
                <button className="primary-button" type="button" onClick={confirmScene}>
                  我已确认
                </button>
              </div>
            </div>
          </div>
        )}
        {showConversation && (
          <div className="modal-backdrop" role="presentation">
            <div className="conversation-modal" role="dialog" aria-modal="true" aria-label="全部对话">
              <button className="modal-close" type="button" onClick={() => setShowConversation(false)} aria-label="关闭">
                <X size={22} />
              </button>
              <h2>全部对话 <button className="link-button" type="button" disabled={isReplying}
                onClick={() => {
                  setMessages((current) => [...current, {
                    boundary: true, from: "system", text: "新对话已开始", time: nowLabel(),
                  }]);
                  setDraft("");
                  setProposal(null);
                  setNotice("");
                  setShowConversation(false);
                }}>开启新对话</button></h2>
              <div className="conversation-scroll">
                {messages.map((message, index) => (
                  <div className={`message ${message.from}`} key={`${message.time}-${index}-full`}>
                    <p>{message.text}</p>
                    <span>{message.time}</span>
                    {feedbackButtons(message)}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
        {showProfileSetup && (
          <div className="modal-backdrop" role="presentation">
            <div className="profile-setup-modal" role="dialog" aria-modal="true" aria-label="完善陪伴资料">
              <button className="modal-close" type="button" onClick={() => setShowProfileSetup(false)} aria-label="关闭">
                <X size={22} />
              </button>
              <h2>激活属于你的{companionName}</h2>
              <p>这些信息只用于让他更自然地回应你，不需要填写真实隐私。</p>
              <label>
                他怎么称呼你
                <input
                  value={profileDraft.nickname || ""}
                  onChange={(event) => setProfileDraft((current) => ({ ...current, nickname: event.target.value }))}
                  placeholder="例如：南南"
                />
              </label>
              <label>
                所在城市
                <input
                  value={profileDraft.location || ""}
                  onChange={(event) => setProfileDraft((current) => ({ ...current, location: event.target.value }))}
                  placeholder="例如：上海"
                />
              </label>
              <label>
                额外偏好
                <input
                  value={profileDraft.conversation_style || ""}
                  onChange={(event) =>
                    setProfileDraft((current) => ({ ...current, conversation_style: event.target.value }))
                  }
                  placeholder="例如：多提醒我休息"
                />
              </label>
              <button className="primary-button" type="button" onClick={saveProfileSetup}>
                保存并开始
              </button>
            </div>
          </div>
        )}
        {activeReminder && (
          <div className="alarm-backdrop" role="presentation">
            <section className="alarm-card" role="dialog" aria-modal="true" aria-label="今日安排提醒">
              <div className="alarm-figure">
                <ChibiFigure companionName={companionName} mood="remind" label="Q 版提醒" />
              </div>
              <p>{reminderLine(activeReminder, companionName)}</p>
              <div className="alarm-actions">
                <button type="button" onClick={dismissReminder}>
                  我知道了
                </button>
                <button type="button" onClick={snoozeReminder}>
                  稍后再提醒
                </button>
              </div>
            </section>
          </div>
        )}
        {actionEffect && (
          <div className={`hug-layer action-${actionEffect.key}`} aria-live="polite" key={actionEffect.stamp}>
            <ChibiFigure companionName={companionName} mood={actionEffect.key} label={`Q 版${actionEffect.label}`} />
            <span className="action-caption">{actionEffect.label === "陪我一会儿" ? "他安静地靠近了你。" : "收到你的心意了。"}</span>
          </div>
        )}
      </section>
    </main>
  );
}
