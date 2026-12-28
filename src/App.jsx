import { renderAsset, homeBackground, homeCharacter as characterArt, actionFrame } from "./sceneManifest.js";
import { local as localStorage, sessionStore as sessionStorage } from "./browserStorage.js";
import { changedFields, mergeInbox } from "./cloudState.js";
import LegacyRecords from "./LegacyRecords.jsx";
import { CompanionFeatures, MemoryProposal, Ritual, recallPreference } from "./CompanionFeatures.jsx";
import { accountScope, localCompanionData, readLocal, scopedKey, useRoleValue, writeLocal } from "./companionStorage.js";
import { requestChat } from "./chatRequest.js";
import { companionFor } from "../shared/companions.js";
import { chatMessages } from "../shared/conversation.js";
import { feedbackChoices, rateReply } from "../shared/feedback.js";
import { memoryRequest } from "../shared/memory.js";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  Briefcase,
  Calendar,
  Check,
  ChevronRight,
  Circle,
  Compass,
  CreditCard,
  Eye,
  EyeOff,
  Heart,
  Home,
  Lamp,
  Lock,
  LogOut,
  Moon,
  Phone,
  Plus,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Smile,
  Smartphone,
  Sun,
  Trash2,
  User,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { LivingGamePanel } from "./LivingGamePanel.jsx";
import { fetchRoomContent, recordContentCompletion } from "./api/contentClient.js";
import {
  acknowledgeTaskReminder,
  cancelTaskReminder,
  fetchDueReminders,
  snoozeTaskReminder,
  upsertTaskReminder,
} from "./api/reminderClient.js";
import { mergeCatalogMissions } from "./contentCatalog.js";
import { chatErrorMessage } from "./chatErrors.js";
import { getHomeTimePhase, inferHomeWeather, resolveHomeCharacter } from "./homeScene.js";
import { buildCloudState, shouldShowUsageReminder } from "./launchFoundation.js";
import {
  backgroundMusicStorageKey,
  backgroundMusicVolume,
  getLivingAudioTrack,
  getRandomPlaylistIndex,
  livingAudioTracks,
} from "./livingAudio.js";
import { productConfig } from "./productConfig.js";
import { getPwaInstallState, requestPwaInstall, subscribePwaInstall } from "./pwa.js";
import {
  appendLivingAction,
  applyMissionMove,
  applyPlantCare,
  chooseRoomMissions,
  defaultPlantState,
  getPlantCareAvailability,
  getPlantStage,
  houseRooms,
  livingMissions,
  livingShopItems,
  missionLocations,
  premiumBenefits,
  reconcileOwnedShopItems,
  renamePlant,
  toggleOwnedShopItem,
  placedItems,
} from "./livingGame.js";

const nanyuName = productConfig.companionName;

const moods = [
  { label: "低落", tone: "cool" },
  { label: "疲惫", tone: "mist" },
  { label: "平稳", tone: "teal" },
  { label: "很好", tone: "gold" },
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
const legacyKeys = {
  messages: "ai-companion.messages",
  memories: "ai-companion.memories",
  notifications: "ai-companion.notifications",
  preferences: "ai-companion.preferences",
  notifiedTasks: "ai-companion.notifiedTasks",
  modelTone: "ai-companion.modelTone",
  appearance: "ai-companion.appearance",
  activation: "ai-companion.activation",
  paymentOrder: "ai-companion.paymentOrder",
  anonymousId: "ai-companion.anonymousId",
  userProfile: "ai-companion.userProfile",
  freeMessagesSent: "ai-companion.freeMessagesSent",
  livingGame: "ai-companion.livingGame",
  tasks: "ai-companion.tasks",
  privacyAccepted: "ai-companion.privacyAccepted",
  usageStartedAt: "ai-companion.usageStartedAt",
  usageReminderAt: "ai-companion.usageReminderAt",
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

const appearanceOptions = [
  { key: "butler", label: "智能管家", note: "全身 · 现代家居", src: "/assets/smart-butler-nanyu.png" },
  { key: "auto", label: "随对话切换", note: "按回复切换表情与姿态" },
  { key: "moon", label: "月夜贵族", note: "克制 · 白色礼服", src: "/assets/model-noble-hero.png" },
  { key: "warm", label: "温柔近景", note: "柔和 · 陪伴感", src: "/assets/model-noble-warm.png" },
  { key: "guard", label: "守护状态", note: "冷静 · 安全感", src: "/assets/model-noble-guard.png" },
];

const homeSceneAssets = Object.fromEntries(
  ["morning", "day", "dusk", "night"].map((phase) => [phase, `/assets/home-scene-${phase}.webp`]),
);

const homeCharacterAssets = Object.fromEntries(
  ["calm", "warm", "concern", "guard", "butler"].map((state) => [state, `/assets/home-character-${state}.webp`]),
);

const quickActions = [
  { key: "voice", label: "想听你的声音", type: "voice", icon: Phone },
  { key: "hug", label: "抱抱我", memory: "我抱了抱你", type: "action", icon: Heart },
  { key: "hand", label: "牵牵手", memory: "我牵了牵你的手", type: "action", icon: Heart },
  { key: "pat", label: "摸摸头", memory: "我摸了摸你的头", type: "action", icon: Smile },
  { key: "stay", label: "陪我一会儿", memory: "我靠近你，安静地陪了你一会儿", type: "action", icon: Moon },
];

function loadStoredValue(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function getAnonymousId() {
  const stored = localStorage.getItem(legacyKeys.anonymousId);
  if (stored) return stored;
  const id = globalThis.crypto?.randomUUID?.() || `anon-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  localStorage.setItem(legacyKeys.anonymousId, id);
  return id;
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

function reminderLine(task) {
  const title = task?.title || "安排";
  if (/喝水|水/.test(title)) return `${nanyuName}提醒你，该喝点水了。`;
  if (/睡|放松|休息|冥想/.test(title)) return `${nanyuName}提醒你，该让自己放松一下了。`;
  if (/会议|复盘|项目|工作/.test(title)) return `${nanyuName}提醒你，${title}快开始了。`;
  return `${nanyuName}提醒你，该${title.replace(/提醒$/, "")}了。`;
}

function taskTriggerAt(time, base = new Date()) {
  const [hour, minute] = String(time || "20:00").split(":").map(Number);
  return new Date(base.getFullYear(), base.getMonth(), base.getDate(), hour || 0, minute || 0, 0, 0).toISOString();
}

function taskTimezone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Shanghai";
}

const chibiAssets = {
  hug: "/assets/chibi-nanyu.png",
  hand: "/assets/chibi-hand.png",
  pat: "/assets/chibi-pat.png",
  stay: "/assets/chibi-stay.png",
  remind: "/assets/chibi-nanyu.png",
};

function ChibiFigure({ mood = "hug", label = "Q 版动作" }) {
  const src = chibiAssets[mood] || chibiAssets.hug;
  return (
    <div className={`chibi-figure chibi-${mood}`} role="img" aria-label={`${nanyuName} ${label}`}>
      <span className="chibi-shadow" />
      <img src={src} alt="" aria-hidden="true" />
      <span className="chibi-spark one" />
      <span className="chibi-spark two" />
    </div>
  );
}

const chiyanOutfits = [
  { key: "linen", label: "浅色西装", note: "高领衫", src: "/assets/model-listening.webp" },
  { key: "vest", label: "叠穿马甲", note: "灰色马甲", src: "/assets/model-concern.webp" },
  { key: "warm", label: "温柔近景", note: "暖色", src: "/assets/model-warm.webp" },
];
const initialLook = id => id === "chiyan" ? "linen" : "butler";
const keepRecentMessages = messages => messages.filter(message => message.text.trim() || message.boundary).slice(-80);
const baseAccountKeys = ["userProfile", "notifications", "notifiedTasks", "livingGame", "tasks"];

function timedFetch(path, options) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  controller.signal.addEventListener("abort", () => clearTimeout(timeout));
  return fetch(path, { ...options, signal: controller.signal });
}

export function App() {
  const [session, setSession] = useState(() => {
    const cached = readLocal(legacyKeys.activation, null);
    return typeof cached?.sessionToken === "string" && cached.sessionToken.trim() ? cached : null;
  });
  const [verified, setVerified] = useState(() => !session?.sessionToken);
  const [sessionProblem, setSessionProblem] = useState("");
  const [activationStatus, setActivationStatus] = useState("");
  const [restoredProfile, setRestoredProfile] = useState(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const storedSession = useRef(session);
  const [resetGeneration, setResetGeneration] = useState(null);
  const [volatile, setVolatile] = useState(false);
  useEffect(() => {
    const warn = () => setVolatile(true);
    window.addEventListener("storage-unavailable", warn);
    return () => window.removeEventListener("storage-unavailable", warn);
  }, []);

  useEffect(() => {
    if (!storedSession.current?.sessionToken || verified) return;
    let cancelled = false;
    async function verify() {
      try {
        const original = storedSession.current;
        const headers = { Authorization: `Bearer ${original.sessionToken}` };
        const result = await timedFetch("/api/session", { headers });
        if (cancelled) return;
        if (result.status === 401) {
          localStorage.removeItem(legacyKeys.activation);
          setSession(null);
          setVerified(true);
          return;
        }
        const data = await result.json();
        if (!result.ok || !data.active || typeof data.userId !== "string" || !data.userId) throw new Error("会话验证失败");
        const account = { ...original, userId: data.userId, tier: data.tier,
          sessionToken: data.sessionToken || original.sessionToken,
          sessionExpiresAt: data.sessionExpiresAt, restoredSessions: data.sessions };
        setSession(account);
        setVerified(true);
      } catch {
        if (!cancelled) setSessionProblem("暂时无法验证账号，请联网后重试。");
      }
    }
    const timer = setTimeout(verify, 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [verified]);

  useEffect(() => {
    function accountChanged(event) {
      if (event.key === scopedKey(accountScope(session?.userId), "stateGeneration") && event.newValue) {
        window.location.reload();
        return;
      }
      if (event.key !== legacyKeys.activation) return;
      const latest = readLocal(legacyKeys.activation, null);
      if ((latest?.userId ?? null) === (session?.userId ?? null)) return;
      window.location.reload();
    }
    window.addEventListener("storage", accountChanged);
    return () => window.removeEventListener("storage", accountChanged);
  }, [session?.userId]);

  function changeAccount(next, profile, setup = false, status = "") {
    if (next && (!next.userId || !next.sessionToken)) throw new Error("激活响应缺少会话");
    if (next) writeLocal(legacyKeys.activation, next);
    else localStorage.removeItem(legacyKeys.activation);
    setRestoredProfile(profile || null);
    setNeedsSetup(setup);
    setActivationStatus(status);
    setSession(next);
    setVerified(true);
  }

  if (!verified) return <main className="app-shell session-shell">
    <div className="session-card"><strong>乙 · AI 陪伴</strong><p role="status">{sessionProblem || "正在验证账号…"}</p>
    {sessionProblem && <button type="button" onClick={() => window.location.reload()}>重试</button>}
    </div></main>;
  const scope = accountScope(session?.userId);
  return <>
    {volatile && <div className="sync-warning" role="alert">浏览器存储不可用，请在离开前导出本机记录。</div>}
    <AccountApp key={JSON.stringify([scope, resetGeneration])} onReset={setResetGeneration} scope={scope} initialActivation={session}
    initialProfile={restoredProfile} needsSetup={needsSetup} activationStatus={activationStatus} onAccountChange={changeAccount} /></>;
}

function AccountApp({ onReset, scope, initialActivation, initialProfile, needsSetup, activationStatus, onAccountChange }) {
  const storageKeys = useMemo(() => ({
    ...legacyKeys,
    ...Object.fromEntries(baseAccountKeys.map(name => [name, scopedKey(scope, name)])),
  }), [scope]);
  const selectedKey = scopedKey(scope, "selected");
  const [character, setCharacter] = useState(() => companionFor(readLocal(selectedKey, null, sessionStorage)));
  const roleKey = name => scopedKey(scope, character.id + ":" + name);
  const paymentKey = initialActivation ? roleKey("shopOrder") : legacyKeys.paymentOrder;
  const paymentContext = useRef(null);
  const [ownedIds, setOwnedIds] = useState([]);
  useEffect(() => {
    paymentContext.current = paymentKey;
    return () => { paymentContext.current = null; };
  }, [paymentKey]);
  const memoryKey = roleKey("confirmed");
  const ritualKey = roleKey("ritual");
  const feedbackKey = roleKey("feedback");
  const isNanyu = character.id === "nanyu";
  const companionName = isNanyu ? nanyuName : character.name;
  const portrait = character.portrait;
  const pending = useRef(null);
  const [proposal, setProposal] = useState(null);
  const [notice, setNotice] = useState("");
  const [sendingText, setSendingText] = useState("");
  const [retry, setRetry] = useState(null);
  const [draft, setDraft] = useState("");
  const [progressReply, setProgressReply] = useState("");
  const [feedback, setFeedback] = useRoleValue(scope, character.id, "feedback", () => ({}));
  const [scene, setScene] = useRoleValue(scope, character.id, "scene", () => "auto");

  function switchCompanion(id) {
    if (pending.current) return;
    const next = companionFor(id);
    if (next.id === character.id) return;
    try { sessionStorage.setItem(selectedKey, JSON.stringify(next.id)); } catch { /* In-memory selection still works. */ }
    ++livingRoomRequestRef.current;
    setLivingSelection([]);
    setLivingFeedback("");
    setLivingMissionOpen(false);
    setCatalogMissions([]);
    paymentContext.current = null;
    if (initialActivation) setPaymentOrder(readLocal(scopedKey(scope, next.id + ":shopOrder"), null));
    setShopPurchasingId("");
    setShopPurchaseStatus("");
    setGiftPreview(null);
    setGiftReaction("");
    setCharacter(next);
    setDraft("");
    setProposal(null);
    setNotice("");
    setRetry(null);
  }

  function feedbackButtons(message) {
    if (message.from !== "him" || !message.turnId || message.unconfirmed || message.safety) return null;
    return <div className="companion-feedback" role="group" aria-label="评价此条回复">
      {Object.entries(feedbackChoices).map(([choice, label]) => <button key={choice} type="button"
        aria-pressed={feedback[message.turnId] === choice} onClick={() => {
          try {
            const next = rateReply(localStorage, feedbackKey, message.turnId, feedback[message.turnId] === choice ? null : choice);
            setFeedback(next);
            setNotice(next[message.turnId] ? "已记录 · " + label : "已撤销反馈");
          }
          catch { setNotice("反馈暂未保存。"); }
        }}>{label}</button>)}
    </div>;
  }

  const [mood, setMood] = useState(3);
  const [tasks, setTasks] = useState(() =>
    loadStoredValue(storageKeys.tasks, initialTasks).map((task) => ({ ...task, icon: task.icon || Calendar })),
  );
  const [activeScene, setActiveScene] = useState(null);
  const [pendingScene, setPendingScene] = useState(null);
  const [activeTab, setActiveTab] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("payment") === "return") {
      const pendingOrder = loadStoredValue(paymentKey, null);
      return pendingOrder?.kind === "shop" ? "smart" : "me";
    }
    const tab = params.get("tab");
    return ["home", "record", "smart", "me"].includes(tab) ? tab : "home";
  });
  const [recordView, setRecordView] = useState(() => {
    const view = new URLSearchParams(window.location.search).get("view");
    return ["memory", "story", "checkin", "voice"].includes(view) ? view : "schedule";
  });
  const [activationCode, setActivationCode] = useState("");
  const [purchaseStatus, setPurchaseStatus] = useState(activationStatus);
  const [shopPurchaseStatus, setShopPurchaseStatus] = useState("");
  const [paymentOrder, setPaymentOrder] = useState(() => {
    const order = readLocal(paymentKey, null);
    if (initialActivation) return order?.kind === "shop" ? order : null;
    return order?.kind === "shop" ? null : order;
  });
  const [isPurchasing, setIsPurchasing] = useState(false);
  const [shopPurchasingId, setShopPurchasingId] = useState("");
  const [newTaskTime, setNewTaskTime] = useState("20:00");
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskNote, setNewTaskNote] = useState("");
  const [messages, setMessages, primaryMessages, setPrimaryMessages] = useRoleValue(scope, character.id, "messages", () => [], keepRecentMessages);
  const [memoryItems, setMemoryItems, primaryMemories, setPrimaryMemories] = useRoleValue(scope, character.id, "activities", () => []);
  const [notifications, setNotifications] = useState(() => loadStoredValue(storageKeys.notifications, []));
  const [preferences, setPreferences, primaryPreferences, setPrimaryPreferences] = useRoleValue(scope, character.id, "preferences", () => ["gentle"]);
  const [notifiedTaskKeys, setNotifiedTaskKeys] = useState(() => loadStoredValue(storageKeys.notifiedTasks, []));
  const [modelTone, setModelTone, primaryModelTone, setPrimaryModelTone] = useRoleValue(scope, character.id, "modelTone", () => "calm");
  const [appearance, setAppearance, primaryAppearance, setPrimaryAppearance] = useRoleValue(scope, character.id, "appearance", initialLook);
  const [homeTimePhase, setHomeTimePhase] = useState(() => getHomeTimePhase());
  const [homePortraitResponding, setHomePortraitResponding] = useState(false);
  const [backgroundMusicMuted, setBackgroundMusicMuted] = useState(() => {
    const stored = localStorage.getItem(backgroundMusicStorageKey)
      ?? localStorage.getItem("y-companion-living-music-muted");
    return stored === "true";
  });
  const [homePlaylistIndex, setHomePlaylistIndex] = useState(() => getRandomPlaylistIndex());
  const [activation, setActivation] = useState(initialActivation);
  const [userProfile, setUserProfile] = useState(() => initialProfile || loadStoredValue(storageKeys.userProfile, null));
  const [fixtureQuota, setFixtureQuota] = useState(null);
  const [freeMessagesSent, setFreeMessagesSent] = useState(() => loadStoredValue(storageKeys.freeMessagesSent, 0));
  const [profilePanel, setProfilePanel] = useState(null);
  const [pwaInstallState, setPwaInstallState] = useState(() => getPwaInstallState());
  const [showPwaInstallHelp, setShowPwaInstallHelp] = useState(false);
  const [actionEffect, setActionEffect] = useState(null);
  const [activeReminder, setActiveReminder] = useState(null);
  const [showConversation, setShowConversation] = useState(false);
  const [showProfileSetup, setShowProfileSetup] = useState(needsSetup);
  const [profileDraft, setProfileDraft] = useState(() => initialProfile || loadStoredValue(storageKeys.userProfile, {
    nickname: "",
    location: "",
    conversation_style: "",
  }));
  const [devices, setDevices] = useState([]);
  const [deviceDraft, setDeviceDraft] = useState({ device_name: "", device_type: "灯" });
  const [showActivationCode, setShowActivationCode] = useState(false);
  const [isReplying, setIsReplying] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [livingGame, setLivingGame, primaryLivingGame, setPrimaryLivingGame] = useRoleValue(scope, character.id, "livingGame", id => {
    const stored = readLocal(scopedKey(scope, id + ":livingGame"), {});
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
      placedIds: stored.placedIds,
      decorId: typeof stored.decorId === "string" ? stored.decorId : "",
      outfitId: typeof stored.outfitId === "string" ? stored.outfitId : "home",
      giftId: typeof stored.giftId === "string" ? stored.giftId : "",
      plant: {
        ...defaultPlantState,
        ...(stored.plant && typeof stored.plant === "object" ? stored.plant : {}),
        log: Array.isArray(stored.plant?.log) ? stored.plant.log.slice(0, 16) : [],
      },
      actions: Array.isArray(stored.actions) ? stored.actions.slice(0, 30) : [],
    };
  });
  const [catalogMissions, setCatalogMissions] = useState([]);
  const [livingSelection, setLivingSelection] = useState([]);
  const [livingFeedback, setLivingFeedback] = useState("");
  const [livingView, setLivingView] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const pendingOrder = loadStoredValue(paymentKey, null);
    return params.get("payment") === "return" && pendingOrder?.kind === "shop" ? "shop" : "mission";
  });
  const [livingMissionOpen, setLivingMissionOpen] = useState(false);
  const [giftPreview, setGiftPreview] = useState(null);
  const [giftReaction, setGiftReaction] = useState("");
  const [privacyAccepted, setPrivacyAccepted] = useState(() => loadStoredValue(storageKeys.privacyAccepted, false));
  const [privacyChecks, setPrivacyChecks] = useState({ ai: false, data: false });
  const [showUsageReminder, setShowUsageReminder] = useState(false);
  const [cloudReady, setCloudReady] = useState(false);
  const [restoreError, setRestoreError] = useState(false);
  const [restoring, setRestoring] = useState(Boolean(initialActivation?.sessionToken));
  const [reportDraft, setReportDraft] = useState("");
  const [dataMessage, setDataMessage] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [accountSessions, setAccountSessions] = useState([]);
  const cloudSaveTimerRef = useRef(null);
  const cloudWriteRef = useRef(null);
  const generationKey = scopedKey(scope, "stateGeneration");
  const generation = useRef(null);
  const savedCloud = useRef(null);
  const initialSnapshot = useRef(null);
  const revision = useRef(null);
  const cloudConflict = useRef(false);
  const conflictKey = scopedKey(scope, "unsynced");
  const [conflictCopy, setConflictCopy] = useState(() => readLocal(conflictKey, null));

  const latestSnapshot = useRef(null);
  const previousConflict = useRef(conflictCopy);

  function preserveConflict() {
    const previous = previousConflict.current;
    const earlier = previous ? [...(previous.earlier || []), previous.snapshot] : [];
    const copy = { generation: generation.current, snapshot: latestSnapshot.current, earlier };
    writeLocal(conflictKey, copy);
    setConflictCopy(copy);
  }
  const livingRoomRequestRef = useRef(0);
  const homePortraitTimerRef = useRef(null);
  const homeAudioRef = useRef(null);
  const paymentCheckRef = useRef(false);
  const paymentWarmRef = useRef(false);

  const isActivated = Boolean(activation?.sessionToken);
  const isRestrictedTab = !isActivated && activeTab === "smart";
  const activeMood = moods[mood];
  const completedCount = useMemo(() => tasks.filter((task) => task.done).length, [tasks]);
  const unreadCount = notifications.filter((item) => !item.read).length;
  const pageClass = `tab-${activeTab} ${isRestrictedTab ? "is-restricted" : ""}`;
  const modelState = modelStates[modelTone] || modelStates.calm;
  const outfits = isNanyu ? appearanceOptions : chiyanOutfits;
  const appearanceState = outfits.find((item) => item.key === appearance) || outfits[0];
  const authorizedGame = useMemo(() => reconcileOwnedShopItems(livingGame, ownedIds), [livingGame, ownedIds]);
  const homeWeather = useMemo(() => inferHomeWeather(messages), [messages]);
  const homeCharacter = resolveHomeCharacter(appearanceState.key, modelState.tone);

  useEffect(() => subscribePwaInstall(setPwaInstallState), []);
  const homePose = characterArt(character.id, appearanceState.key, "idle", modelState.tone);
  const phase = scene === "auto" ? homeTimePhase : scene;
  const homeCharacterSrc = renderAsset(homePose, isNanyu ? homeCharacterAssets[homeCharacter] || homeCharacterAssets.calm : appearanceState.src);
  const homeSceneSrc = homeSceneAssets[phase] || homeSceneAssets.night;
  const taskTime = splitTaskTime(newTaskTime);
  const allLivingMissions = useMemo(
    () => mergeCatalogMissions(livingMissions, catalogMissions),
    [catalogMissions],
  );
  const activeLivingMission = allLivingMissions.find((mission) => mission.id === livingGame.activeMissionId)
    || allLivingMissions[0];
  const visibleLivingMissions = livingGame.roomMissionIds
    .map((id) => allLivingMissions.find((mission) => mission.id === id))
    .filter(Boolean);



  useEffect(() => {
    localStorage.setItem(storageKeys.notifications, JSON.stringify(notifications.slice(0, 30)));
  }, [notifications]);


  useEffect(() => {
    localStorage.setItem(storageKeys.notifiedTasks, JSON.stringify(notifiedTaskKeys.slice(-80)));
  }, [notifiedTaskKeys]);


  useEffect(() => {
    const updateTimePhase = () => setHomeTimePhase(getHomeTimePhase());
    const timer = window.setInterval(() => !document.hidden && updateTimePhase(), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const audio = homeAudioRef.current;
    if (!audio) return;
    if (activeTab !== "home") {
      audio.pause();
      return;
    }
    const nextTrack = getLivingAudioTrack("home", homePlaylistIndex);
    if (audio.getAttribute("src") !== nextTrack) audio.src = nextTrack;
    audio.volume = backgroundMusicVolume;
    audio.muted = backgroundMusicMuted;
    if (!backgroundMusicMuted) audio.play().catch(() => {});
  }, [activeTab, backgroundMusicMuted, homePlaylistIndex]);

  useEffect(() => {
    if (paymentWarmRef.current || !["me", "smart"].includes(activeTab)) return;
    paymentWarmRef.current = true;
    fetch("/api/payment?warm=1", { cache: "no-store" }).catch(() => {
      paymentWarmRef.current = false;
    });
  }, [activeTab]);

  useEffect(() => () => window.clearTimeout(homePortraitTimerRef.current), []);


  useEffect(() => {
    if (activation) {
      localStorage.setItem(storageKeys.activation, JSON.stringify(activation));
    }
  }, [activation]);

  useEffect(() => {
    if (!paymentOrder?.orderId || (paymentOrder.kind !== "shop" && isActivated)) return undefined;
    if (paymentOrder.kind === "shop" && (!isActivated || paymentOrder.characterId !== character.id || paymentOrder.owner !== scope)) return;
    const returnedFromAlipay = new URLSearchParams(window.location.search).get("payment") === "return";
    checkPendingPayment(paymentOrder, !returnedFromAlipay);
    const timer = window.setInterval(() => !document.hidden && checkPendingPayment(paymentOrder, true), 4_000);
    return () => window.clearInterval(timer);
  }, [paymentOrder?.orderId, isActivated, character.id, scope]);

  useEffect(() => {
    if (!activation?.sessionToken) return undefined;
    let cancelled = false;
    fetch("/api/shop", { headers: { Authorization: `Bearer ${activation.sessionToken}` } })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "已拥有物品同步失败");
        if (cancelled || !Array.isArray(data.itemIds)) return;
        setOwnedIds(data.itemIds);
      })
      .catch((error) => console.error(error));
    return () => {
      cancelled = true;
    };
  }, [activation?.sessionToken]);

  useEffect(() => {
    if (userProfile) localStorage.setItem(storageKeys.userProfile, JSON.stringify(userProfile));
  }, [userProfile]);

  useEffect(() => {
    localStorage.setItem(storageKeys.freeMessagesSent, JSON.stringify(freeMessagesSent));
  }, [freeMessagesSent]);



  useEffect(() => {
    localStorage.setItem(
      storageKeys.tasks,
      JSON.stringify(tasks.map(({ id, time, title, note, done }) => ({ id, time, title, note, done }))),
    );
  }, [tasks]);

  useEffect(() => {
    const existing = Number(localStorage.getItem(storageKeys.usageStartedAt));
    const startedAt = Number.isFinite(existing) && existing > 0 ? existing : Date.now();
    if (!existing) localStorage.setItem(storageKeys.usageStartedAt, String(startedAt));
    function checkUsageTime() {
      const lastReminderAt = Number(localStorage.getItem(storageKeys.usageReminderAt)) || 0;
      if (shouldShowUsageReminder(startedAt, Date.now(), lastReminderAt)) setShowUsageReminder(true);
    }
    checkUsageTime();
    const timer = window.setInterval(checkUsageTime, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!activation?.sessionToken) {
      setCloudReady(false);
      setAccountSessions([]);
      return undefined;
    }
    let cancelled = false;
    setCloudReady(false);

    async function restoreCloudState() {
      let token = activation.sessionToken;
      let sessionValid = false;
      try {
        const authHeaders = () => ({ Authorization: `Bearer ${token}` });
        const sessionData = activation.restoredSessions && initialActivation.sessionToken === token
          ? { ...activation, sessions: activation.restoredSessions }
          : await timedFetch("/api/session", { headers: authHeaders() }).then(async response => {
              if (!response.ok) throw new Error("会话校验失败");
              return response.json();
            });
        if (cancelled) return;
        if (sessionData.userId !== initialActivation.userId) {
          if (!cancelled) onAccountChange(null);
          return;
        }

        if (sessionData.sessionToken) {
          token = sessionData.sessionToken;
          if (!cancelled) {
            setActivation((current) => ({
              ...current,
              sessionToken: token,
              sessionExpiresAt: sessionData.sessionExpiresAt,
            }));
          }
        }
        if (!cancelled) setAccountSessions(sessionData.sessions || []);

        if (Date.parse(sessionData.sessionExpiresAt) - Date.now() < 7 * 24 * 60 * 60 * 1000) {
          const renewalResponse = await timedFetch("/api/session", { method: "PATCH", headers: authHeaders() });
          const renewal = await renewalResponse.json().catch(() => ({}));
          if (renewalResponse.ok && renewal.sessionToken) {
            token = renewal.sessionToken;
            if (!cancelled) {
              setActivation((current) => ({
                ...current,
                sessionToken: token,
                sessionExpiresAt: renewal.sessionExpiresAt,
              }));
            }
          }
        }

        void timedFetch("/api/account", { headers: authHeaders() })
          .then(response => response.ok ? response.json() : null)
          .then(account => {
            if (cancelled || !account?.profile) return;
            setUserProfile(account.profile);
            setProfileDraft(account.profile);
          }).catch(() => {});
        const stateResponse = await timedFetch("/api/state", { headers: authHeaders() });
        const data = await stateResponse.json();
        if (!stateResponse.ok) throw new Error(data.error || "云端记录读取失败");
        if (cancelled) return;
        generation.current = data.generation || null;
        revision.current = data.revision || null;
        initialSnapshot.current = null;
        savedCloud.current = data.state ? {} : null;
        cloudConflict.current = false;
        if (generation.current && readLocal(generationKey, null) !== generation.current) {
          // A different device cleared the synchronized state. Never seed it
          // from a stale local copy, even if this tab first opened offline.
          localStorage.removeItem(conflictKey);
          const fields = ["messages", "activities", "preferences", "livingGame", "modelTone", "appearance"];
          for (const field of fields) localStorage.removeItem(scopedKey(scope, "nanyu:" + field));
          for (const field of ["notifications", "notifiedTasks", "tasks"]) localStorage.removeItem(storageKeys[field]);
          localStorage.setItem(generationKey, JSON.stringify(generation.current));
          onReset(generation.current);
          return;
        }
        sessionValid = true;
        if (!data.state) {
          if (generation.current) {
            setTasks([]);
            setNotifications([]);
            setActiveReminder(null);
          }
          return;
        }
        const state = data.state;
        if (Array.isArray(state.messages)) setPrimaryMessages(state.messages);
        if (Array.isArray(state.memories)) setPrimaryMemories(state.memories);
        if (Array.isArray(state.notifications)) setNotifications(state.notifications);
        if (Array.isArray(state.preferences)) setPrimaryPreferences(state.preferences);
        if (Array.isArray(state.tasks)) setTasks(state.tasks.map((task) => ({ ...task, icon: Calendar })));
        if (state.livingGame && typeof state.livingGame === "object") {
          setPrimaryLivingGame((current) => ({ ...current, ...state.livingGame }));
        }
        if (state.modelTone) setPrimaryModelTone(state.modelTone);
        if (state.appearance) setPrimaryAppearance(state.appearance);

      } catch {
        if (!cancelled) setRestoreError(true);
      } finally {
        if (!cancelled) {
          setRestoring(false);
          if (sessionValid) setCloudReady(true);
        }
      }
    }

    restoreCloudState();
    return () => {
      cancelled = true;
    };
  }, [activation?.sessionToken]);

  useEffect(() => {
    if (!cloudReady || !activation?.sessionToken) return undefined;
    const snapshot = buildCloudState({
      messages: keepRecentMessages(primaryMessages),
      memoryItems: primaryMemories,
      notifications: notifications.filter(item => !item.reminderId),
      preferences: primaryPreferences,
      tasks,
      livingGame: primaryLivingGame,
      modelTone: primaryModelTone,
      appearance: primaryAppearance,
      freeMessagesSent,
    });
    latestSnapshot.current = snapshot;
    if (!initialSnapshot.current) {
      initialSnapshot.current = snapshot;
      if (savedCloud.current) savedCloud.current = snapshot;
      return;
    }
    if (cloudConflict.current) {
      preserveConflict();
      return;
    }
    async function save() {
      if (cloudConflict.current) return;
      const state = changedFields(savedCloud.current, snapshot, initialSnapshot.current);
      if (!Object.keys(state).length) return;
      const response = await fetch("/api/state", {
        method: "PUT",
        headers: sessionHeaders(true),
        body: JSON.stringify({ state, changes: true, generation: generation.current, revision: revision.current }),
      });
      if (response.status === 409) {
        cloudConflict.current = true;
        preserveConflict();
        return;
      }
      if (!response.ok) throw new Error("Cloud sync failed");
      revision.current = (await response.json()).revision;
      savedCloud.current = snapshot;
    }
    cloudSaveTimerRef.current = window.setTimeout(() => {
      cloudWriteRef.current = Promise.resolve(cloudWriteRef.current).then(save)
        .catch(() => setNotice("本机记录尚未同步，请检查网络。"));
    }, 1200);
    return () => window.clearTimeout(cloudSaveTimerRef.current);
  }, [
    activation?.sessionToken,
    primaryAppearance,
    cloudReady,
    freeMessagesSent,
    primaryLivingGame,
    primaryMemories,
    primaryMessages,
    primaryModelTone,
    notifications,
    primaryPreferences,
    tasks,
  ]);

  useEffect(() => {
    if (!isActivated) return;
    fetchDevices();
  }, [isActivated, activation?.sessionToken, activeTab]);

  useEffect(() => {
    if (!isActivated || !cloudReady || activeTab !== "smart") return;
    loadLivingMissions(livingGame.activeRoom);
  }, [isActivated, cloudReady, activation?.sessionToken, activeTab, character.id]);

  useEffect(() => {
    function checkDueTasks() {
      if (isActivated && (restoring || (cloudReady && navigator.onLine))) return;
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
  }, [cloudReady, isActivated, restoring, notifiedTaskKeys, tasks]);

  useEffect(() => {
    if (!isActivated || !cloudReady) return undefined;
    const token = activation.sessionToken;
    let stopped = false;

    let polling = false;
    async function pullDue() {
      if (polling || stopped || document.visibilityState !== "visible") return;
      polling = true;
      try {
        const data = await fetchDueReminders(token);
        if (stopped || !Array.isArray(data.notifications)) return;
        const remote = data.notifications.map((item) => ({
          id: item.id,
          reminderId: item.reminderId,
          taskId: item.metadata?.taskId,
          time: item.createdAt ? new Date(item.createdAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false }) : nowLabel(),
          read: Boolean(item.readAt),
          title: item.title,
          text: item.text,
          tab: "record",
          view: "schedule",
        }));
        setNotifications(current => mergeInbox(current, remote));
        const due = data.notifications.find((item) => !item.readAt);
        if (due) {
          setActiveReminder((current) => current || {
            id: due.metadata?.taskId,
            title: due.metadata?.title || "安排",
            note: due.metadata?.note || "",
            time: due.metadata?.triggerAt
              ? new Date(due.metadata.triggerAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false })
              : nowLabel(),
            reminderId: due.reminderId,
            notificationId: due.id,
          });
        }
      } catch {
        // Local reminders remain available while offline.
      } finally {
        polling = false;
      }
    }

    pullDue();
    const timer = window.setInterval(pullDue, 30_000);
    const onVisible = () => { if (document.visibilityState === "visible") pullDue(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [activation?.sessionToken, cloudReady, isActivated]);

  useEffect(() => {
    if (!isActivated || !cloudReady) return;
    const now = Date.now();
    tasks.filter((task) => !task.done && Date.parse(taskTriggerAt(task.time)) > now).forEach((task) => {
      upsertTaskReminder(activation.sessionToken, task, taskTriggerAt(task.time), taskTimezone(), fetch, generation.current).catch(() => {});
    });
  }, [activation?.sessionToken, cloudReady, isActivated]);

  function addTimelineMemory(text) {
    setMemoryItems((current) => [{ date: `刚刚 ${nowLabel()}`, text }, ...current].slice(0, 12));
  }

  function refreshLivingMissions(roomId = livingGame.activeRoom) {
    const nextMissions = chooseRoomMissions(allLivingMissions, roomId, livingGame.recentIds);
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

  async function loadLivingMissions(roomId = livingGame.activeRoom, requestId = ++livingRoomRequestRef.current) {
    if (!activation?.sessionToken) {
      return;
    }
    try {
      const data = await fetchRoomContent(activation.sessionToken, roomId);
      if (requestId !== livingRoomRequestRef.current) return;
      if (!data.items.length) {
        return;
      }
      setCatalogMissions((current) => mergeCatalogMissions(current, data.items));
      setLivingGame((current) => ({
        ...current,
        activeRoom: roomId,
        roomMissionIds: data.items.map((mission) => mission.id),
        activeMissionId: data.items[0]?.id || current.activeMissionId,
      }));
      setLivingSelection([]);
      setLivingFeedback("");
      setLivingMissionOpen(false);
    } catch (error) {
      console.error(error);
      if (requestId === livingRoomRequestRef.current && livingGame.activeRoom !== roomId) {
        refreshLivingMissions(roomId);
      }
    }
  }

  function changeLivingRoom(roomId) {
    const requestId = ++livingRoomRequestRef.current;
    refreshLivingMissions(roomId);
    void loadLivingMissions(roomId, requestId);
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
    if (item.sceneRoom && item.sceneRoom !== livingGame.activeRoom) changeLivingRoom(item.sceneRoom);
  }

  function completeLivingMission(mission, outcome = {}) {
    if (livingGame.completedIds.includes(mission.id)) return;
    setLivingGame((current) => appendLivingAction({
      ...current,
      completedIds: current.completedIds.includes(mission.id)
        ? current.completedIds
        : [mission.id, ...current.completedIds].slice(0, 48),
      keepsakes: current.keepsakes.includes(mission.keepsake)
        ? current.keepsakes
        : [mission.keepsake, ...current.keepsakes].slice(0, 36),
      recentIds: [mission.id, ...current.recentIds.filter((id) => id !== mission.id)].slice(0, 8),
    }, { type: "mission", detail: outcome.memory || mission.memory }));
    addTimelineMemory(outcome.memory || mission.memory);
    addNotification({ title: "共同生活 · 新印记", text: `获得「${mission.keepsake}」`, tab: "smart" });
    setModelTone("warm");
    if (activation?.sessionToken) {
      recordContentCompletion(activation.sessionToken, mission.id, outcome).catch((error) => console.error(error));
    }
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
    const availability = getPlantCareAvailability(livingGame.plant, action);
    if (!availability.allowed) {
      return { ok: false, message: `今天的${action === "water" ? "浇水" : action === "fertilize" ? "施肥" : "修剪"}次数已经用完，明天再一起照顾它。` };
    }
    const beforeStage = getPlantStage(livingGame.plant);
    const nextPlant = applyPlantCare(livingGame.plant, action);
    const nextStage = getPlantStage(nextPlant);
    const actionLabel = { water: "给花浇了水", fertilize: "给花施了肥", prune: "修剪了花枝" }[action];
    setLivingGame((current) => appendLivingAction(
      { ...current, plant: applyPlantCare(current.plant, action) },
      { type: `plant_${action}`, detail: `我们一起${actionLabel}，它现在是「${nextStage.label}」。` },
    ));
    if (beforeStage.id !== nextStage.id) {
      addTimelineMemory(`我们一起照料的${nextPlant.name}长到了「${nextStage.label}」。`);
    }
    setModelTone("warm");
    return { ok: true };
  }

  function renameLivingPlant(name) {
    const nextPlant = renamePlant(livingGame.plant, name);
    if (nextPlant === livingGame.plant) return { ok: false, message: "先给它写下一个名字。" };
    setLivingGame((current) => appendLivingAction(
      { ...current, plant: renamePlant(current.plant, name) },
      { type: "plant_rename", detail: `我们把共同养的花命名为「${nextPlant.name}」。` },
    ));
    addTimelineMemory(`我们把共同养的花命名为「${nextPlant.name}」。`);
    return { ok: true, name: nextPlant.name };
  }

  function selectOwnedOutfit(outfitId) {
    setLivingGame((current) => {
      if (outfitId !== "home" && !ownedIds.includes(outfitId)) return current;
      const outfitName = outfitId === "home"
        ? "夜居衬衫"
        : livingShopItems.find((item) => item.id === outfitId)?.name || "新衣服";
      return appendLivingAction({ ...current, outfitId }, { type: "outfit", detail: `他换上了「${outfitName}」。` });
    });
    setModelTone("warm");
  }

  function experienceGift(item) {
    setLivingGame((current) => appendLivingAction({
      ...current,
      placedIds: item.category === "外观" ? current.placedIds
        : [...new Set([...placedItems(current), item.id])],
      giftedIds: current.giftedIds.includes(item.id) ? current.giftedIds : [item.id, ...current.giftedIds].slice(0, 24),
      decorId: item.category === "布置" ? item.id : current.decorId,
      outfitId: item.category === "外观" ? item.id : current.outfitId,
      giftId: item.category === "礼物" ? item.id : current.giftId,
    }, { type: `shop_${item.category}`, detail: item.memory }));
    addTimelineMemory(item.memory);
    addNotification({ title: "心意小铺 · 心意已收下", text: item.name, tab: "smart" });
    setGiftReaction(item.reaction);
    setModelTone("warm");
  }

  function toggleOwnedLivingItem(item) {
    if (!ownedIds.includes(item.id)) return;
    setLivingGame((current) => {
      const wasActive = item.category === "外观"
        ? current.outfitId === item.id
        : placedItems(current).includes(item.id);
      const next = toggleOwnedShopItem(reconcileOwnedShopItems(current, ownedIds), item);
      if (next === current) return current;
      const detail = wasActive
        ? item.category === "外观"
          ? `他换回了「夜居衬衫」。`
          : `我们把「${item.name}」从小屋里收好了。`
        : item.category === "外观"
          ? `他重新换上了「${item.name}」。`
          : `我们重新把「${item.name}」摆进了小屋。`;
      return appendLivingAction(next, { type: `shop_toggle_${item.category}`, detail });
    });
    setGiftPreview(null);
    setGiftReaction("");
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
    if (item.reminderId && activation?.sessionToken) {
      acknowledgeTaskReminder(activation.sessionToken, item.reminderId).catch(() => {});
    }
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
          text: enabled ? `我记住了。接下来我会${option.label}，但还是会好好听你说。` : `好，我会把「${option.label}」收一点，按你舒服的方式来。`,
          time: nowLabel(),
        },
      ]);
      setModelTone("warm");
    }
  }

  function toggleTask(taskId) {
    setTasks((current) => current.map((task) => {
      if (task.id !== taskId) return task;
      const next = { ...task, done: !task.done };
      if (activation?.sessionToken) {
        if (next.done) cancelTaskReminder(activation.sessionToken, task.id).catch(() => {});
        else upsertTaskReminder(activation.sessionToken, next, taskTriggerAt(next.time), taskTimezone(), fetch, generation.current).catch(() => {});
      }
      return next;
    }));
  }

  function addTask() {
    const title = newTaskTitle.trim();
    if (!title) return;

    const task = {
      id: Date.now(),
      time: newTaskTime || "20:00",
      title,
      note: newTaskNote.trim(),
      icon: Calendar,
      done: false,
    };
    setTasks((current) => [...current, task].sort((a, b) => a.time.localeCompare(b.time)));
    if (activation?.sessionToken) {
      upsertTaskReminder(activation.sessionToken, task, taskTriggerAt(task.time), taskTimezone(), fetch, generation.current).catch(() => {});
    }
    setNewTaskTitle("");
    setNewTaskNote("");
  }

  function updateTaskTime(part, value) {
    setNewTaskTime(composeTaskTime({ ...splitTaskTime(newTaskTime), [part]: value }));
  }

  function deleteTask(taskId) {
    setTasks((current) => current.filter((task) => task.id !== taskId));
    if (activation?.sessionToken) cancelTaskReminder(activation.sessionToken, taskId).catch(() => {});
  }

  function dismissReminder() {
    if (activeReminder?.reminderId && activation?.sessionToken) {
      acknowledgeTaskReminder(activation.sessionToken, activeReminder.reminderId).catch(() => {});
    }
    if (activeReminder) {
      setTasks((current) => current.map((task) => (task.id === activeReminder.id ? { ...task, done: true } : task)));
    }
    setActiveReminder(null);
  }

  function snoozeReminder() {
    if (!activeReminder) return;
    const next = new Date(Date.now() + 10 * 60 * 1000);
    setTasks((current) =>
      current.map((task) => (task.id === activeReminder.id ? { ...task, time: formatTaskTime(next), done: false } : task)),
    );
    if (activeReminder.reminderId && activation?.sessionToken) {
      snoozeTaskReminder(activation.sessionToken, activeReminder.reminderId, 10).catch(() => {});
    }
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

  function sessionHeaders(json = false) {
    return {
      ...(json ? { "Content-Type": "application/json" } : {}),
      ...(activation?.sessionToken ? { Authorization: `Bearer ${activation.sessionToken}` } : {}),
    };
  }

  function clearLocalSession() {
    localStorage.removeItem(storageKeys.activation);
    onAccountChange(null);
  }

  async function logoutCurrentSession() {
    if (!activation?.sessionToken) return;
    const response = await fetch("/api/session", { method: "DELETE", headers: sessionHeaders() });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      setDataMessage(data.error || "退出失败，请稍后再试。");
      return;
    }
    clearLocalSession();
  }

  async function revokeAccountSession(session) {
    if (!activation?.sessionToken) return;
    const response = await fetch("/api/session", {
      method: "DELETE",
      headers: sessionHeaders(true),
      body: JSON.stringify({ id: session.id }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      setDataMessage(data.error || "会话退出失败，请稍后再试。");
      return;
    }
    if (session.current || data.current) {
      clearLocalSession();
      return;
    }
    setAccountSessions((current) => current.filter((item) => item.id !== session.id));
    setDataMessage("该设备会话已退出。");
  }

  function acceptPrivacyNotice() {
    if (!privacyChecks.ai || !privacyChecks.data) return;
    setPrivacyAccepted(true);
    localStorage.setItem(storageKeys.privacyAccepted, "true");
  }

  function dismissUsageNotice() {
    localStorage.setItem(storageKeys.usageReminderAt, String(Date.now()));
    setShowUsageReminder(false);
  }

  async function exportUserData() {
    setDataMessage("");
    let cloudExport = null;
    if (isActivated) {
      const response = await fetch("/api/account?export=1", { headers: sessionHeaders() });
      if (response.ok) cloudExport = await response.json();
    }
    const localState = buildCloudState({
      messages,
      memoryItems,
      notifications,
      preferences,
      tasks,
      livingGame,
      modelTone,
      appearance,
      freeMessagesSent,
    });
    const blob = new Blob(
      [JSON.stringify({
        formatVersion: 1,
        exportedAt: new Date().toISOString(),
        localDeviceState: { profile: userProfile, state: localState, companions: localCompanionData(scope) },
        cloud: cloudExport,
      }, null, 2)],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${productConfig.appName}-陪伴数据.json`;
    link.click();
    URL.revokeObjectURL(url);
    setDataMessage(cloudExport
      ? "数据文件已生成，包含云端资料与当前设备记录。"
      : "数据文件已生成，当前仅包含这台设备上的记录。");
  }

  async function clearCompanionData() {
    setActiveReminder(null);
    setCloudReady(false);
    window.clearTimeout(cloudSaveTimerRef.current);
    await cloudWriteRef.current;
    let clearedGeneration;
    if (isActivated) {
      const response = await fetch("/api/state", { method: "DELETE", headers: sessionHeaders() });
      if (!response.ok) {
        setCloudReady(true);
        setDataMessage("云端记录暂时无法清空，请稍后再试。");
        return;
      }
      clearedGeneration = (await response.json()).generation;
    }
    const keep = new Set([
      legacyKeys.messages,
      legacyKeys.memories,
      storageKeys.anonymousId,
      storageKeys.freeMessagesSent,
      storageKeys.activation,
      storageKeys.userProfile,
      storageKeys.privacyAccepted,
      storageKeys.usageStartedAt,
      storageKeys.usageReminderAt,
    ]);
    Object.values(storageKeys).forEach((key) => {
      if (!keep.has(key)) localStorage.removeItem(key);
    });
    localCompanionData(scope, true);
    if (clearedGeneration) {
      writeLocal(generationKey, clearedGeneration);
      onReset(clearedGeneration);
      return;
    }
    window.location.reload();
  }

  async function deleteAccount() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      setDataMessage("再次点击“确认删除账号”才会永久删除云端资料和激活绑定。");
      return;
    }
    if (isActivated) {
      setCloudReady(false);
      window.clearTimeout(cloudSaveTimerRef.current);
      await cloudWriteRef.current;
      const response = await fetch("/api/account", {
        method: "DELETE",
        headers: sessionHeaders(true),
        body: JSON.stringify({ confirmation: "DELETE" }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setDataMessage(data.error || "账号删除失败，请稍后再试。");
        return;
      }
    }
    localCompanionData(scope, true);
    for (const key of Object.values(storageKeys)) {
      if (![legacyKeys.messages, legacyKeys.memories, legacyKeys.anonymousId, legacyKeys.freeMessagesSent].includes(key)) {
        localStorage.removeItem(key);
      }
    }
    window.location.reload();
  }

  async function submitContentReport(event) {
    event.preventDefault();
    if (!isActivated) {
      setDataMessage("激活后可以提交内容问题，便于我们联系到对应的会话记录。");
      return;
    }
    const detail = reportDraft.trim();
    if (!detail) return;
    const response = await fetch("/api/report", {
      method: "POST",
      headers: sessionHeaders(true),
      body: JSON.stringify({ category: "内容问题", detail }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      setDataMessage(data.error || "提交失败，请稍后再试。");
      return;
    }
    setReportDraft("");
    setDataMessage("问题已提交，我们会按记录核查。");
  }

  function submitAlipayForm(paymentHtml) {
    const container = document.createElement("div");
    container.className = "payment-redirect-surface";
    container.setAttribute("aria-label", "正在跳转支付宝");
    container.innerHTML = paymentHtml;
    const form = container.querySelector("form");
    if (!form) throw new Error("支付宝支付表单无效");
    const actionHost = new URL(form.action).host;
    if (!["openapi.alipay.com", "openapi-sandbox.dl.alipaydev.com"].includes(actionHost)) {
      throw new Error("支付宝支付地址校验失败");
    }
    document.body.appendChild(container);
    form.submit();
  }

  async function requestActivationPurchase() {
    if (isPurchasing) return;
    setIsPurchasing(true);
    setPurchaseStatus("正在创建安全订单…");
    try {
      const response = await fetch("/api/payment", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Anonymous-Id": getAnonymousId() },
        body: JSON.stringify({ action: "create" }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "支付订单创建失败");
      if (paymentContext.current !== paymentKey) return;
      const nextOrder = {
        orderId: data.orderId,
        checkoutToken: data.checkoutToken,
        productId: data.productId,
        kind: "activation",
        status: "pending",
      };
      localStorage.setItem(paymentKey, JSON.stringify(nextOrder), { requirePersistence: true });
      setPaymentOrder(nextOrder);
      setPurchaseStatus(`正在前往支付宝，请在收银台确认金额为 ¥${data.amount}。`);
      submitAlipayForm(data.paymentHtml);
    } catch (error) {
      setPurchaseStatus(error.message || "支付宝通道暂时不可用，请稍后再试。");
      setIsPurchasing(false);
    }
  }

  async function requestShopPurchase(item) {
    if (!item?.productId?.startsWith("heart_shop__") || shopPurchasingId) return;
    setShopPurchasingId(item.id);
    setShopPurchaseStatus(`正在为「${item.name}」创建安全订单…`);
    try {
      const response = await fetch("/api/payment", {
        method: "POST",
        headers: sessionHeaders(true),
        body: JSON.stringify({ action: "create", productId: item.productId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "支付订单创建失败");
      if (paymentContext.current !== paymentKey) return;
      const nextOrder = {
        owner: scope,
        characterId: character.id,
        orderId: data.orderId,
        productId: data.productId,
        itemId: data.itemId,
        kind: "shop",
        status: "pending",
      };
      localStorage.setItem(paymentKey, JSON.stringify(nextOrder), { requirePersistence: true });
      setPaymentOrder(nextOrder);
      setShopPurchaseStatus(`正在前往支付宝，请确认「${item.name}」金额为 ¥${data.amount}。`);
      submitAlipayForm(data.paymentHtml);
    } catch (error) {
      if (paymentContext.current !== paymentKey) return;
      setGiftPreview(null);
      setShopPurchaseStatus(error.message || "支付宝通道暂时不可用，请稍后再试。");
      setShopPurchasingId("");
    }
  }

  async function checkPendingPayment(order = paymentOrder, silent = false) {
    if (!order?.orderId || paymentCheckRef.current) return false;
    const shop = order.kind === "shop";
    if (shop && (!isActivated || order.owner !== scope || order.characterId !== character.id)) return false;
    if (!shop && (isActivated || !order.checkoutToken)) return false;
    const stillCurrent = () => paymentContext.current === paymentKey &&
      readLocal(paymentKey, null)?.orderId === order.orderId;
    paymentCheckRef.current = true;
    const setStatus = order.kind === "shop" ? setShopPurchaseStatus : setPurchaseStatus;
    if (!silent) setStatus("正在向支付宝确认支付结果…");
    try {
      const params = new URLSearchParams({ order_id: order.orderId });
      if (!shop) params.set("token", order.checkoutToken);
      if (!silent) params.set("verify", "1");
      const response = await fetch(`/api/payment?${params}`, { headers: shop ? sessionHeaders() : {} });
      const data = await response.json().catch(() => ({}));
      if (!stillCurrent()) return false;
      if (!response.ok) throw new Error(data.error || "订单查询失败");
      if (data.status === "closed" || data.status === "refunded") {
        if (shop) setGiftPreview(null);
        localStorage.removeItem(paymentKey);
        setPaymentOrder(null);
        setShopPurchasingId("");
        setStatus("该订单已结束，可重新购买。");
        return false;
      }
      setPaymentOrder((current) => current ? { ...current, status: data.status } : current);
      if (data.status !== "fulfilled") {
        setStatus(data.verificationPending
          ? "支付宝正在确认订单，请稍后再看。"
          : order.kind === "shop"
            ? "尚未收到付款结果，完成支付后物品会自动放入“已拥有”。"
            : "尚未收到付款结果。完成支付后会自动激活。");
        return false;
      }
      if (shop) {
        if (data.itemId !== order.itemId || data.orderId !== order.orderId) return false;
        const ownership = await fetch("/api/shop", { headers: sessionHeaders() });
        const owned = await ownership.json();
        if (!stillCurrent() || !ownership.ok || !Array.isArray(owned.itemIds) || !owned.itemIds.includes(data.itemId)) return false;
        setOwnedIds(owned.itemIds);
        const item = livingShopItems.find((entry) => entry.id === data.itemId);
        if (!item) throw new Error("付款已确认，但商品资料暂时不可用");
        localStorage.removeItem(paymentKey);
        experienceGift(item);
        setPaymentOrder(null);
        setShopPurchasingId("");
        setShopPurchaseStatus(`「${item.name}」已放入“已拥有”，现在可以随时使用或撤下。`);
        setLivingView("shop");
        setActiveTab("smart");
        window.history.replaceState({}, "", `${window.location.pathname}?tab=smart`);
        return true;
      }
      if (data.itemId || !data.activationCode) throw new Error("付款已确认，但激活码尚未发放");
      setActivationCode(data.activationCode);
      setPurchaseStatus("支付成功，正在为你绑定永久陪伴席位…");
      return redeemActivation(data.activationCode, true);
    } catch (error) {
      if (!silent) setStatus(error.message || "暂时无法查询订单，请稍后再试。");
      return false;
    } finally {
      paymentCheckRef.current = false;
    }
  }

  async function installWebApp() {
    const result = await requestPwaInstall();
    if (result.outcome === "manual") setShowPwaInstallHelp(true);
  }

  async function redeemActivation(codeOverride = activationCode, fromPayment = false) {
    const code = String(codeOverride || "").trim();
    if (!code) return;
    try {
      const response = await fetch("/api/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || "激活失败");
      const nextActivation = {
        code: code.toUpperCase(),
        userId: data.userId,
        sessionToken: data.sessionToken,
        sessionExpiresAt: data.sessionExpiresAt,
        tier: data.tier || "standard",
        entitlements: data.entitlements || [],
        cloudDurable: Boolean(data.cloudDurable),
      };
      onAccountChange(nextActivation, data.profile, data.needsProfile !== false, fromPayment ? "支付成功，永久陪伴席位已激活。" : "");
      if (fromPayment) {
        localStorage.removeItem(storageKeys.paymentOrder);
        setPaymentOrder(null);
        setPurchaseStatus("支付成功，永久陪伴席位已激活。");
      }
      return true;
    } catch (error) {
      addNotification({ title: "激活失败", text: error.message, tab: "me" });
      if (fromPayment) setPurchaseStatus(`付款已确认，但自动激活失败：${error.message}`);
      return false;
    }
  }

  async function saveProfileSetup() {
    if (!activation?.sessionToken) return;
    const profile = {
      nickname: profileDraft.nickname?.trim() || "",
      location: profileDraft.location?.trim() || "",
      conversation_style: profileDraft.conversation_style?.trim() || "",
    };
    const response = await fetch("/api/account", {
      method: "PATCH",
      headers: sessionHeaders(true),
      body: JSON.stringify({ profile }),
    });
    const data = await response.json();
    if (!response.ok) {
      addNotification({ title: "资料保存失败", text: data?.error || "请稍后再试", tab: "me" });
      return;
    }
    setUserProfile(data.profile || profile);
    setShowProfileSetup(false);
    addNotification({ title: "资料已保存", text: "他会把这些信息用于之后的对话。", tab: "me" });
  }

  async function fetchDevices() {
    if (!activation?.sessionToken) return;
    const response = await fetch("/api/devices", {
      headers: sessionHeaders(),
    });
    const data = await response.json().catch(() => ({}));
    if (response.ok) setDevices(data.devices || []);
  }

  async function addDevice(event) {
    event.preventDefault();
    if (!activation?.sessionToken || !deviceDraft.device_name.trim()) return;
    const response = await fetch("/api/devices", {
      method: "POST",
      headers: sessionHeaders(true),
      body: JSON.stringify(deviceDraft),
    });
      if (response.ok) {
      setDeviceDraft({ device_name: "", device_type: "灯" });
      await fetchDevices();
    }
  }

  async function renameDevice(device, field, value) {
    if (!activation?.sessionToken) return;
    const next = { ...device, [field]: value };
    setDevices((current) => current.map((item) => (item.id === device.id ? next : item)));
    await fetch("/api/devices", {
      method: "PATCH",
      headers: sessionHeaders(true),
      body: JSON.stringify({ id: device.id, [field]: value }),
    });
    await fetchDevices();
  }

  async function toggleDevicePower(device) {
    if (!activation?.sessionToken) return;
    const status = device.status === "on" ? "off" : "on";
    setDevices((current) => current.map((item) => (item.id === device.id ? { ...item, status } : item)));
    await fetch("/api/devices", {
      method: "PATCH",
      headers: sessionHeaders(true),
      body: JSON.stringify({ id: device.id, status }),
    });
    await fetchDevices();
  }

  async function removeDevice(id) {
    if (!activation?.sessionToken) return;
    await fetch("/api/devices", {
      method: "DELETE",
      headers: sessionHeaders(true),
      body: JSON.stringify({ id }),
    });
    await fetchDevices();
  }

  useEffect(() => () => pending.current?.abort(), []);

  async function sendMessage(forcedText, replacingTurn) {
    const text = (forcedText ?? draft).trim();
    if (!text || pending.current || restoring) return;
    const candidate = memoryRequest(text);
    if (candidate) {
      setDraft("");
      setProposal(candidate.blocked ? null : candidate);
      setNotice(candidate.blocked ? "未保存。仅支持明确的日常饮品、音乐、颜色和活动偏好。" : "");
      return;
    }
    if (!isActivated && freeMessagesSent >= 10) {
      setNotice("首页免费对话已用完，请先在「我的」输入激活码。");
      return;
    }

    const controller = new AbortController();
    pending.current = controller;
    setSendingText(text);
    setProposal(null);
    setNotice("");
    setRetry(null);
    const turnId = replacingTurn || `${Date.now()}.${crypto.randomUUID()}`;
    const outgoing = { turnId, from: "me", text, time: nowLabel(), unconfirmed: true };
    setModelTone(inferModelTone(text, mood));

    setDraft("");
    setShowTools(false);
    setShowEmoji(false);
    setProgressReply("");
    setIsReplying(true);

    try {
      const data = await requestChat({
        turnId,
        messages: chatMessages(messages, text),
        characterId: character.id,
        memory: recallPreference(memoryKey, text),
        preferences,
        profile: userProfile,
        devices,
        livingContext: authorizedGame,
      }, {
        headers: { ...sessionHeaders(true), "X-Anonymous-Id": getAnonymousId() },
        signal: controller.signal,
        onProgress: setProgressReply,
      });
      if (Array.isArray(data.devices)) setDevices(data.devices);

      setModelTone(inferModelTone(data.reply, mood));
      setMessages(current => [
        ...current, { ...outgoing, unconfirmed: Boolean(data.safety) },
        { turnId, from: "him", text: data.reply, time: nowLabel(), unconfirmed: Boolean(data.safety), safety: Boolean(data.safety) },
      ]);
      if (data.fixture === true && Number.isFinite(data.remaining) && Number.isFinite(data.limit)) {
        setFixtureQuota({ remaining: data.remaining, limit: data.limit });
      }
      if (!isActivated && Number.isFinite(data.anonymousRemaining)) {
        setFreeMessagesSent(Math.max(0, 10 - data.anonymousRemaining));
      }
      const progressKey = ritualKey + ":progress";
      const progress = readLocal(progressKey, null);
      if (progress?.enabled && !data.safety) {
        writeLocal(progressKey, { ...progress, count: (progress.count || 0) + 1 });
        window.dispatchEvent(new window.Event("companion-progress"));
      }
    } catch (error) {
      setNotice(chatErrorMessage(error));
      if (error.code === "ANONYMOUS_LIMIT_REACHED") setFreeMessagesSent(10);
      else if (error.code === "TURN_RECOVERED") {
        if (!isActivated && Number.isFinite(error.anonymousRemaining)) {
          setFreeMessagesSent(Math.max(0, 10 - error.anonymousRemaining));
        }
        if (isActivated && error.deviceOutcome !== "none") void fetchDevices().catch(() => {});
      } else if (error.code !== "TURN_EXPIRED") setRetry({ text, turnId });
    } finally {
      pending.current = null;
      setSendingText("");
      setProgressReply("");
      setIsReplying(false);
    }
  }

  function startNewConversation() {
    if (pending.current) return;
    setMessages(current => [...current, { from: "system", text: "已开始新对话。", boundary: true, time: nowLabel() }]);
    setRetry(null);
    setNotice("");
  }

  function chooseEmoji(emoji) {
    setDraft((current) => `${current}${current ? " " : ""}${emoji}`);
    setShowEmoji(false);
  }

  async function handleQuickAction(action) {
    setShowTools(false);
    if (action.type === "voice") {
      setShowTools(false);
      setNotice("语音点播暂未接入。");
      return;
    }
    if (action.type === "message") {
      await sendMessage(action.text);
      return;
    }
    addTimelineMemory(`${nowLabel()}，${action.memory}`);
    setModelTone("warm");
    setActionEffect({ key: action.key, label: action.label, stamp: Date.now() });
    window.setTimeout(() => setActionEffect(null), 3400);
  }

  function triggerHomePortraitResponse() {
    if (!backgroundMusicMuted) homeAudioRef.current?.play().catch(() => {});
    window.clearTimeout(homePortraitTimerRef.current);
    setHomePortraitResponding(false);
    window.requestAnimationFrame(() => setHomePortraitResponding(true));
    homePortraitTimerRef.current = window.setTimeout(() => setHomePortraitResponding(false), 950);
  }

  function toggleBackgroundMusic() {
    const nextMuted = !backgroundMusicMuted;
    localStorage.setItem(backgroundMusicStorageKey, String(nextMuted));
    setBackgroundMusicMuted(nextMuted);
    if (!nextMuted) window.requestAnimationFrame(() => homeAudioRef.current?.play().catch(() => {}));
  }

  function handleHomePortraitKeyDown(event) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    triggerHomePortraitResponse();
  }

  return (
    <main className="app-shell">
      {restoreError && <aside className="sync-warning" role="alert">云端记录加载失败，保留本机记录。<button onClick={() => window.location.reload()}>重试</button></aside>}
      {conflictCopy && <aside className="sync-warning" role="alert">
        另一设备已更新记录，本机改动未上传。请导出副本后刷新核对。
        <button type="button" onClick={() => {
          const records = conflictCopy.earlier?.length
            ? { ...conflictCopy.snapshot, earlier: conflictCopy.earlier }
            : conflictCopy.snapshot;
          const url = URL.createObjectURL(new Blob([JSON.stringify(records)], { type: "application/json" }));
          const link = document.createElement("a");
          link.href = url;
          link.download = "乙伴-未同步记录.json";
          link.click();
          URL.revokeObjectURL(url);
          localStorage.removeItem(conflictKey);
          previousConflict.current = null;
          setConflictCopy(null);
          if (cloudConflict.current) window.location.reload();
        }}>导出未同步记录</button>
      </aside>}
      <section className={`app-home ${pageClass}`} aria-label="AI 陪伴助手首页">
        <header className="hero">
          <div className="portrait-wrap">
            <img loading="lazy" src={portrait} alt={`${companionName} 头像`} />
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

        <div className="companion-controls">
          <label>角色 <select aria-label="切换角色" value={character.id} disabled={isReplying} onChange={event => switchCompanion(event.target.value)}>
            <option value="nanyu">{nanyuName}</option><option value="chiyan">迟砚</option>
          </select></label>
          <details>
            <summary>换装与场景</summary>
            <label>换装 <select aria-label="换装" value={appearanceState.key} onChange={event => setAppearance(event.target.value)}>
              {outfits.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}
            </select></label>
            <label>场景 <select aria-label="场景" value={scene} onChange={event => setScene(event.target.value)}>
              <option value="auto">随时间变化</option><option value="day">日光客厅</option><option value="night">夜色室内</option>
            </select></label>
            <button type="button" onClick={() => { setAppearance(initialLook(character.id)); setScene("auto"); }}>恢复默认</button>
          </details>
          <p>{character.intro} · AI 虚构角色</p>
        </div>
        <section
          className={`model-stage ${isNanyu ? "" : "chiyan-stage"} model-${modelState.tone} appearance-${appearanceState.key} scene-${homeTimePhase} weather-${homeWeather} ${homePortraitResponding ? "is-responding" : ""}`}
          aria-label={`${companionName}正在${modelState.label}，点击与他互动`}
          data-pending-art={homeCharacterSrc !== homePose ? homePose : undefined}
          data-background={homeBackground(phase, window.innerWidth >= 1024 ? "desktop" : "mobile")}
          data-home-character={homeCharacter}
          data-home-scene={homeTimePhase}
          data-home-weather={homeWeather}
          onClick={triggerHomePortraitResponse}
          onKeyDown={handleHomePortraitKeyDown}
          role="button"
          tabIndex="0"
        >
          <img key={homeSceneSrc} className="home-scene-background" src={renderAsset(homeBackground(phase, "mobile"), homeSceneSrc)}
            srcSet={renderAsset(homeBackground(phase, "desktop")) && `${homeBackground(phase, "desktop")} 1440w, ${renderAsset(homeBackground(phase, "mobile"), homeSceneSrc)} 390w`}
            alt="" aria-hidden="true" fetchPriority="high" />
          <span className="home-weather-layer" aria-hidden="true" />
          <span className="home-character-shadow" aria-hidden="true" />
          <img
            key={homeCharacterSrc}
            className="home-scene-character"
            src={homeCharacterSrc}
            fetchPriority="high"
            alt={`${companionName}：${modelState.label}`}
          />
          <span className="home-scene-light" aria-hidden="true" />
        </section>
        <audio
          ref={homeAudioRef}
          preload="none"
          onEnded={() => setHomePlaylistIndex((current) => getRandomPlaylistIndex(livingAudioTracks.length, current))}
        />
        <button
          className="home-bgm-button"
          type="button"
          onClick={toggleBackgroundMusic}
          aria-label={backgroundMusicMuted ? "播放首页背景音乐" : "静音首页背景音乐"}
          title={backgroundMusicMuted ? "播放背景音乐" : "静音背景音乐"}
        >
          {backgroundMusicMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>

        <section className="today-panel" aria-labelledby="today-title">
          <div className="section-title">
            <span className="title-mark" />
            <h1 id="today-title">今日与他</h1>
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
                {(sendingText || retry) && <div className="message me"><p>{sendingText || retry.text}</p></div>}
                {isReplying && (
                  <div className="message him typing">
                    <p role="status">{progressReply || "正在回复…"}</p>
                  </div>
                )}
              </div>
              <button className="link-button" type="button" onClick={() => setShowConversation(true)}>
                查看全部对话
                <ChevronRight size={17} />
              </button>
            </div>

            <div className="companion-chat-tools">
              <button type="button" disabled={isReplying} onClick={startNewConversation}>新对话</button>
              {!isActivated && <p role="status">{fixtureQuota
                ? `本地模拟 · 剩余 ${fixtureQuota.remaining} / ${fixtureQuota.limit} · 24 小时重置`
                : `免费对话剩余 ${Math.max(0, 10 - freeMessagesSent)} / 10`}</p>}
              <MemoryProposal key={memoryKey + (proposal?.text || "")} proposal={proposal} memoryKey={memoryKey}
                onClose={message => { setProposal(null); setNotice(message); }} />
              {notice && <p role="status">{notice}</p>}
              {retry && <div>
                <p>结果未确认。如涉及设备操作，请先核对设备状态。</p>
                <button type="button" onClick={() => sendMessage(retry.text, retry.turnId)}>手动重试</button>
              </div>}
              <Ritual key={ritualKey} settingsKey={ritualKey} memoryKey={memoryKey} active={activeTab === "home"} busy={isReplying} />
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
            <p>当前账号尚未激活。你可以继续使用首页 10 条免费对话，激活后会开放记录、智能管家、设备管理和联网能力。</p>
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
          {["story", "checkin", "voice"].map((view, index) => <button type="button" key={view}
            className={recordView === view ? "active" : ""} onClick={() => setRecordView(view)}>
            {["分支故事", "状态打卡", "模拟语音"][index]}
          </button>)}
        </div>

        <div className={`content-grid record-${recordView}`}>
          {activeTab === "record" && <CompanionFeatures key={memoryKey + ":" + recordView}
            view={recordView} memoryKey={memoryKey} journalKey={roleKey("journal")} companionName={companionName}
            onClose={() => setRecordView("memory")} />}
          <section className="surface memory" aria-labelledby="memory-title">
            <div className="section-heading">
              <div>
                <span className="title-mark" />
                <h2 id="memory-title">活动记录</h2>
              </div>
              <button className="tiny-link" type="button">
                全部
                <ChevronRight size={16} />
              </button>
            </div>
            <ol>
              {memoryItems.map((item) => (
                <li key={`${item.date}-${item.text}`}>
                  <span className="timeline-dot" />
                  <time>{item.date}</time>
                  <p>{item.text}</p>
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
          characterId={character.id}
          accountScope={scope}
          mission={activeLivingMission}
          visibleMissions={visibleLivingMissions}
          livingGame={authorizedGame}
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
          onPurchaseItem={requestShopPurchase}
          onToggleOwnedItem={toggleOwnedLivingItem}
          onCompleteMiniGame={completeLivingMiniGame}
          onSelectOwnedOutfit={selectOwnedOutfit}
          onCarePlant={careForLivingPlant}
          onRenamePlant={renameLivingPlant}
          onOpenPremium={openPremiumPanel}
          shopPurchasingId={shopPurchasingId}
          shopPurchaseStatus={shopPurchaseStatus}
          musicMuted={backgroundMusicMuted}
          onToggleMusic={toggleBackgroundMusic}
          active={activeTab === "smart" && isActivated}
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
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={isReplying ? "等他回复中..." : "有什么想对他说..."}
            aria-label={`输入给${companionName}的消息`}
            disabled={isReplying || restoring}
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
          {isReplying
            ? <button className="send-button" type="button" aria-label="停止接收" onClick={() => pending.current?.abort()}>停止</button>
            : <button className="send-button" type="submit" aria-label="发送" disabled={restoring || (!isActivated && freeMessagesSent >= 10)}>
              <Send size={22} />
            </button>}
        </form>

        <section className="surface personal-center" aria-labelledby="personal-title">
          {!isActivated && (
            <>
              <section className="activation-offer" aria-label="购买激活码">
                <div className="activation-offer-heading">
                  <div>
                    <p className="profile-kicker">专属陪伴通行证</p>
                    <h2>购买激活码</h2>
                  </div>
                  <div className="activation-price" aria-label="售价五元一个">
                    <strong><span>¥</span>5</strong>
                    <small>/ 个</small>
                  </div>
                </div>
                <p className="activation-offer-summary">一次购买，永久使用</p>
                <ul className="activation-offer-benefits">
                  <li><Check size={16} />不限次数陪伴对话</li>
                  <li><Check size={16} />记录与记忆时间线</li>
                  <li><Check size={16} />解锁共同生活内容</li>
                </ul>
                <button
                  className="primary-button activation-purchase-button"
                  type="button"
                  onClick={requestActivationPurchase}
                  disabled={isPurchasing}
                  aria-busy={isPurchasing}
                >
                  <CreditCard size={18} />
                  {isPurchasing ? "正在前往支付宝" : "支付宝安全支付"}
                </button>
                <p className="activation-purchase-status" role="status">
                  {purchaseStatus || "付款完成后自动发放并绑定激活码，无需发送截图。"}
                </p>
                {paymentOrder?.status === "pending" && (
                  <button className="payment-query-button" type="button" onClick={() => checkPendingPayment(paymentOrder)}>
                    已完成支付？查询订单
                    <ChevronRight size={15} />
                  </button>
                )}
              </section>

              <form
                className="redeem-box purchase-redeem"
                onSubmit={(event) => {
                  event.preventDefault();
                  redeemActivation();
                }}
              >
                <label htmlFor="activation-code">已有激活码</label>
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
              </form>
            </>
          )}

          <div className="profile-card">
            <div className="profile-avatar">
            <img src={portrait} loading="lazy" alt={`${companionName} 头像`} />
            </div>
            <div>
              <p className="profile-kicker">一对一陪伴服务</p>
              <h2 id="personal-title">个人中心</h2>
              <span>{isActivated ? "已激活专属席位" : "等待激活码绑定"}</span>
            </div>
          </div>

          {pwaInstallState !== "installed" && (
            <button className="pwa-install-row" type="button" onClick={installWebApp} aria-label="安装网页版应用">
              <span className="pwa-install-icon"><Smartphone size={21} /></span>
              <span>
                <strong>安装到手机</strong>
                <small>从桌面直接打开，体验更完整</small>
              </span>
              <ChevronRight size={18} />
            </button>
          )}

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
            <button
              className={profilePanel === "data" ? "active" : ""}
              type="button"
              onClick={() => setProfilePanel((panel) => (panel === "data" ? null : "data"))}
            >
              <ShieldCheck size={18} />
              <span>数据</span>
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
                {outfits.map((option) => (
                  <button
                    className={appearance === option.key ? "appearance-option active" : "appearance-option"}
                    key={option.key}
                    type="button"
                    onClick={() => setAppearance(option.key)}
                  >
                    {option.src ? <img loading="lazy" src={option.src} alt="" /> : <span className="appearance-auto">AI</span>}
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

          {profilePanel === "data" && (
            <section className="data-center-panel" aria-label="安全与数据" data-data-center>
              <span className="profile-kicker">安全与数据</span>
              <h3>你的记录，由你决定去留。</h3>
              <div className="data-status-list">
                <p>
                  <ShieldCheck size={17} />
                  <span><strong>AI 身份已标识</strong><small>{productConfig.modelDisclosure}</small></span>
                </p>
                <p>
                  <ShieldCheck size={17} />
                  <span><strong>{activation?.cloudDurable ? "云端持久同步已开启" : "当前保存在本机"}</strong><small>{activation?.cloudDurable ? "换设备后可恢复已同步记录" : "配置正式数据库后开放跨设备恢复"}</small></span>
                </p>
              </div>
              {isActivated && cloudReady && <LegacyRecords archiveKey={scopedKey(scope, "nanyu:archive")} />}
              <div className="data-control-grid">
                <button className="secondary-button" type="button" onClick={exportUserData} data-export-data>
                  导出我的数据
                </button>
                <button className="secondary-button" type="button" onClick={clearCompanionData} data-clear-data>
                  清空陪伴记录
                </button>
              </div>
              {isActivated && (
                <section className="session-management" aria-labelledby="session-management-title">
                  <div className="session-management-heading">
                    <span>
                      <Smartphone size={17} />
                      <strong id="session-management-title">登录设备</strong>
                    </span>
                    <button type="button" className="session-logout" onClick={logoutCurrentSession}>
                      <LogOut size={15} />
                      退出当前账号
                    </button>
                  </div>
                  <div className="session-list">
                    {accountSessions.map((session) => (
                      <div className="session-row" key={session.id}>
                        <Smartphone size={16} aria-hidden="true" />
                        <span>
                          <strong>{session.deviceLabel}{session.current ? " · 当前设备" : ""}</strong>
                          <small>最近使用 {new Date(session.lastUsedAt).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</small>
                        </span>
                        <button
                          type="button"
                          onClick={() => revokeAccountSession(session)}
                          aria-label={`退出${session.deviceLabel}会话`}
                          title="退出此会话"
                        >
                          <LogOut size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}
              <form className="report-form" onSubmit={submitContentReport}>
                <label htmlFor="content-report">内容问题与举报</label>
                <textarea
                  id="content-report"
                  value={reportDraft}
                  onChange={(event) => setReportDraft(event.target.value)}
                  placeholder="描述不准确、冒犯或不安全的回复"
                  maxLength={2000}
                />
                <button className="secondary-button" type="submit">提交问题</button>
              </form>
              <button
                className={confirmDelete ? "danger-button confirming" : "danger-button"}
                type="button"
                onClick={deleteAccount}
                data-delete-account
              >
                {confirmDelete ? "确认删除账号" : "删除账号与全部云端数据"}
              </button>
              {dataMessage && <p className="data-message" role="status">{dataMessage}</p>}
            </section>
          )}

          {isActivated && (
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

        {!privacyAccepted && (
          <div className="modal-backdrop consent-backdrop" role="presentation">
            <section className="consent-modal" role="dialog" aria-modal="true" aria-labelledby="consent-title" data-privacy-consent>
              <div className="consent-mark"><ShieldCheck size={26} /></div>
              <span className="profile-kicker">开始之前</span>
              <h2 id="consent-title">这是 AI 陪伴，不是真人。</h2>
              <p>对话由 {productConfig.modelDisclosure} 生成，可能出现错误。请不要输入身份证号、银行卡、精确住址等敏感信息。</p>
              <label>
                <input
                  type="checkbox"
                  checked={privacyChecks.ai}
                  onChange={(event) => setPrivacyChecks((current) => ({ ...current, ai: event.target.checked }))}
                />
                <span>我知道正在与 AI 互动，不把回复当作医疗、法律或财务结论。</span>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={privacyChecks.data}
                  onChange={(event) => setPrivacyChecks((current) => ({ ...current, data: event.target.checked }))}
                />
                <span>我同意保存必要的对话与偏好，并可随时在“我的 · 数据”中导出或删除。</span>
              </label>
              <button
                className="primary-button"
                type="button"
                disabled={!privacyChecks.ai || !privacyChecks.data}
                onClick={acceptPrivacyNotice}
                data-privacy-continue
              >
                同意并进入
              </button>
            </section>
          </div>
        )}

        {showUsageReminder && privacyAccepted && (
          <div className="modal-backdrop usage-backdrop" role="presentation">
            <section className="usage-modal" role="dialog" aria-modal="true" aria-label="理性使用提醒" data-usage-reminder>
              <Moon size={30} />
              <h2>先把目光还给现实一会儿</h2>
              <p>你已经连续陪伴了一段时间。起来喝口水、看看远处，或和现实中的朋友说句话，再回来也不迟。</p>
              <button className="primary-button" type="button" onClick={dismissUsageNotice}>我去休息一下</button>
            </section>
          </div>
        )}

        {showPwaInstallHelp && (
          <div className="modal-backdrop" role="presentation">
            <section className="confirm-modal pwa-install-modal" role="dialog" aria-modal="true" aria-label="安装网页版应用">
              <button className="modal-close" type="button" onClick={() => setShowPwaInstallHelp(false)} aria-label="关闭">
                <X size={22} />
              </button>
              <Smartphone size={38} />
              <h2>安装到手机</h2>
              <p>
                {pwaInstallState === "manual-ios"
                  ? "请使用 Safari 打开，点击分享按钮，再选择“添加到主屏幕”。"
                  : "请打开浏览器菜单，选择“安装应用”或“添加到主屏幕”。"}
              </p>
              <button className="primary-button" type="button" onClick={() => setShowPwaInstallHelp(false)}>知道了</button>
            </section>
          </div>
        )}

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
              <h2>全部对话</h2>
              <div className="conversation-scroll">
                {messages.map((message, index) => (
                  <div className={`message ${message.from}`} key={`${message.time}-${index}-full`}>
                    <p>{message.text}</p>
                    <span>{message.time}</span>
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
                {isNanyu && <ChibiFigure mood="remind" label="Q 版提醒" />}
              </div>
              <p>{reminderLine(activeReminder)}</p>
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
            {isNanyu ? <ChibiFigure mood={actionEffect.key} label={`Q 版${actionEffect.label}`} />
              : <span data-pending-art={actionFrame(character.id, actionEffect.key)}>迟砚动作待素材</span>}
            <span className="action-caption">{actionEffect.label === "陪我一会儿" ? "他安静地靠近了你。" : "收到你的心意了。"}</span>
          </div>
        )}
      </section>
    </main>
  );
}
