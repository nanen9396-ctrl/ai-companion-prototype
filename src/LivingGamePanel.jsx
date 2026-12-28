import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  BedDouble,
  Check,
  ChefHat,
  Crown,
  Droplets,
  Flower2,
  Gift,
  Home,
  Leaf,
  MapPin,
  Music2,
  Palette,
  Scissors,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { ClickSpark } from "./ClickSpark.jsx";
import { LivingMiniGame } from "./LivingMiniGame.jsx";
import { productConfig } from "./productConfig.js";
import { useRoleValue } from "./companionStorage.js";
import { isBedroomLampPlaced, roomScene, thumbnail, taskArt } from "./sceneManifest.js";
import {
  backgroundMusicVolume,
  balconyAudioTrack,
  getLivingAudioTrack,
  getRandomPlaylistIndex,
  livingAudioTracks,
} from "./livingAudio.js";
import {
  placedItems,
  getPlantCareAvailability,
  getPlantStage,
  houseRooms,
  livingShopItems,
  miniGameConfigs,
  missionLocations,
  sharedFlower,
} from "./livingGame.js";

const roomIcons = {
  living: Home,
  kitchen: ChefHat,
  wardrobe: Palette,
  balcony: MapPin,
  bedroom: BedDouble,
};

const categoryIcons = {
  料理: ChefHat,
  设计: Palette,
  音乐: Music2,
  居家: Home,
  出行: MapPin,
  异境: Sparkles,
};

const interactionHints = {
  choice: "选一种你想和他一起留下的方式",
  sequence: "按你的方式安排顺序，没有标准答案",
  pair: "自由搭配两项，这次选择会被记住",
};

const plantStageAssets = Object.fromEntries(
  ["sprout", "leaf", "bud", "bloom"].map((stage) => [stage, `/muse/props/plant/plant-${stage}.webp`]),
);

const shopCategories = ["外观", "礼物", "布置"];

const defaultOutfit = {
  id: "home",
  name: "夜居衬衫",
  detail: "他在小屋里最常穿的那一套。",
};

function itemActionLabel(item, active, owned) {
  if (active) return item.category === "外观" ? "换回日常装" : "撤下";
  if (owned) return item.category === "外观" ? "重新换上" : "重新摆上";
  return `支付宝购买 ${item.price}`;
}

function playRoomMusic(audio, track) {
  if (audio.getAttribute("src") !== track) {
    audio.src = track;
    audio.loop = track === balconyAudioTrack;
  }
  audio.volume = backgroundMusicVolume;
  audio.muted = false;
  if (audio.paused) audio.play().catch(() => {});
}

export function LivingGamePanel({
  characterId = "nanyu",
  accountScope = "guest",
  mission,
  visibleMissions,
  livingGame,
  selection,
  feedback,
  view,
  missionOpen,
  giftPreview,
  giftReaction,
  onSelectOption,
  onChangeRoom,
  onOpenMission,
  onCloseMission,
  onViewChange,
  onPreviewGift,
  onPurchaseItem,
  onToggleOwnedItem,
  onCompleteMiniGame,
  onSelectOwnedOutfit,
  onCarePlant,
  onRenamePlant,
  onOpenPremium,
  shopPurchasingId = "",
  shopPurchaseStatus = "",
  musicMuted = false,
  onToggleMusic = () => {},
  active = true,
}) {
  const [bedroomLayers, setBedroomLayers] = useRoleValue(accountScope, characterId, "bedroomLayers", () => ({
    blanket: false, lampPlaced: false, lamp: false,
  }));
  const [roomTasks, setRoomTasks] = useRoleValue(accountScope, characterId, "roomTasks", () => ({}));
  const [showWatering, setWatering] = useRoleValue(accountScope, characterId, "watering", () => false);
  const watering = showWatering && Boolean(livingGame.plant?.lastWaterAt);
  const [editingChoices, setEditingChoices] = useState(false);
  const [cookingChoices, setCookingChoices] = useState([]);

  function fortLayers(options, current) {
    const lampPlaced = options.includes("小夜灯");
    return {
      ...current,
      blanket: options.includes("柔软毛毯"),
      lampPlaced,
      lamp: lampPlaced && (!isBedroomLampPlaced(current) || current.lamp),
    };
  }

  function selectOption(index) {
    const outcome = onSelectOption(index);
    if (!outcome) return;
    setEditingChoices(!outcome.completed);
    if (!outcome.completed) return;
    const options = outcome.selection.map(i => mission.options[i]);
    saveRoomTask(options);
    if (currentLocation?.room !== activeRoom.id) return;
    if (mission.id === "blanket-fort") setBedroomLayers(current => fortLayers(options, current));
    if (mission.id === "lamp-shade") {
      setBedroomLayers(current => ({ ...current, lampPlaced: true, lamp: true, tint: options[0] }));
    }
  }

  function saveRoomTask(options) {
    if (!currentLocation?.objectId || currentLocation.room !== activeRoom.id) return;
    const task = { id: mission.id, options, location: currentLocation };
    setRoomTasks(current => ({ ...current, [currentLocation.objectId]: task }));
  }

  function openMission(item) {
    setEditingChoices(false);
    if (!missionOpen || item.id !== mission.id) setCookingChoices([]);
    setPlantOpen(false);
    const location = item.location || missionLocations[item.id];
    const saved = roomTasks[location?.objectId];
    const options = saved?.id === item.id ? saved.options : [];
    onOpenMission(item.id, options.map(option => item.options.indexOf(option)).filter(index => index >= 0));
  }

  const [closetOpen, setClosetOpen] = useState(false);
  const [ownedOpen, setOwnedOpen] = useState(false);
  const [plantOpen, setPlantOpen] = useState(false);
  const [plantFeedback, setPlantFeedback] = useState("它记得你们每一次靠近。");
  const [plantNameDraft, setPlantNameDraft] = useState(livingGame.plant?.name || sharedFlower.name);
  const [playlistIndex, setPlaylistIndex] = useState(() => getRandomPlaylistIndex());
  const audioRef = useRef(null);
  const activeRoom = houseRooms.find((room) => room.id === livingGame.activeRoom) || houseRooms[0];
  const RoomIcon = roomIcons[activeRoom.id];
  const CategoryIcon = categoryIcons[mission.category] || Sparkles;
  const completed = livingGame.completedIds.includes(mission.id);
  const furnishingTask = mission.id === "blanket-fort" || mission.id === "lamp-shade";
  const currentLocation = mission.location || missionLocations[mission.id];
  const cooking = miniGameConfigs[mission.id]?.type === "cooking";
  const previewChoices = missionOpen && currentLocation?.room === activeRoom.id &&
    (editingChoices || (cooking && !completed));
  const currentOptions = cooking ? cookingChoices : selection.map(index => mission.options[index]);
  const bed = previewChoices && mission.id === "blanket-fort"
    ? fortLayers(currentOptions, bedroomLayers) : bedroomLayers;
  const visibleTasks = previewChoices && currentLocation.objectId
    ? { ...roomTasks, [currentLocation.objectId]: { id: mission.id, options: currentOptions, location: currentLocation } }
    : roomTasks;
  const taskSlots = Object.values(visibleTasks).filter(task =>
    task.location.room === activeRoom.id && task.options.length && task.id !== "lamp-shade");
  const selectedItem = giftPreview || livingShopItems[0];
  const previewOutfitId = giftPreview?.category === "外观" ? giftPreview.id : livingGame.outfitId;
  const timePhase = activeRoom.id === "bedroom" ? "night" : "day";
  const visibleProps = livingShopItems.filter(item => item.sceneRoom === activeRoom.id &&
    (placedItems(livingGame).includes(item.id) || giftPreview?.id === item.id));
  const layers = roomScene(activeRoom.id, characterId, visibleProps, bed, watering);
  const ownedOutfits = [
    defaultOutfit,
    ...livingShopItems.filter((item) => item.category === "外观" && livingGame.giftedIds.includes(item.id)),
  ];
  const ownedShopItems = livingShopItems.filter((item) => livingGame.giftedIds.includes(item.id));
  const hasMiniGame = Boolean(miniGameConfigs[mission.id]);
  const plantStage = getPlantStage(livingGame.plant);
  const plantName = livingGame.plant?.name || sharedFlower.name;
  const plantActions = [
    { id: "water", label: "浇水", Icon: Droplets },
    { id: "fertilize", label: "施肥", Icon: Leaf },
    { id: "prune", label: "修剪", Icon: Scissors },
  ].map((item) => ({ ...item, availability: getPlantCareAvailability(livingGame.plant, item.id) }));
  const stageMissionCount = visibleMissions.length + (activeRoom.id === sharedFlower.room ? 1 : 0);

  useEffect(() => {
    if (!active || activeRoom.id !== "balcony") return;
    for (const layer of roomScene("balcony", characterId, [], {}, !watering)) {
      const image = new window.Image();
      image.src = layer.src;
    }
  }, [active, activeRoom.id, characterId, watering]);

  useEffect(() => {
    setPlantNameDraft(plantName);
  }, [plantName]);

  useEffect(() => {
    if (!ownedOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setOwnedOpen(false);
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [ownedOpen]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!active || musicMuted) {
      audio.muted = musicMuted;
      audio.pause();
      return;
    }
    playRoomMusic(audio, getLivingAudioTrack(activeRoom.id, playlistIndex));
  }, [active, activeRoom.id, musicMuted, playlistIndex]);

  function startRoomMusic(roomId) {
    const audio = audioRef.current;
    if (!audio || !active) return;
    playRoomMusic(audio, getLivingAudioTrack(roomId, playlistIndex));
  }

  function toggleMusic() {
    onToggleMusic();
    if (musicMuted) startRoomMusic(activeRoom.id);
  }

  function careForPlant(action) {
    const feedbackByAction = {
      water: "水落进土里时，他替你扶住了微微摇晃的花枝。",
      fertilize: "他把用量看得很仔细，说照顾它不能着急。",
      prune: "你们剪去一片旧叶，新芽显得更清晰了。",
    };
    const result = onCarePlant(action);
    if (action === "water" && result?.ok) setWatering(true);
    setPlantFeedback(result?.ok === false ? result.message : feedbackByAction[action]);
  }

  function submitPlantName(event) {
    event.preventDefault();
    const result = onRenamePlant(plantNameDraft);
    setPlantFeedback(result?.ok === false ? result.message : `从今天起，它叫「${result?.name || plantNameDraft.trim()}」。`);
  }

  function isItemActive(item) {
    if (item.category === "外观") return livingGame.outfitId === item.id;
    return placedItems(livingGame).includes(item.id);
  }

  return (
    <section className="living-game" aria-label="共同生活模拟小屋">
      <ClickSpark>
        <section
          className={`living-house-stage room-${activeRoom.id} time-${timePhase} ${visibleProps.map(item => "preview-decor-" + item.id).join(" ")}`}
          data-time-phase={timePhase}
          aria-labelledby="living-house-title"
        >
          {active && <div className="room-canvas" data-tint={bed.tint}>
            {layers.map(layer => (
              <img key={layer.src} className={layer.className} src={layer.src}
                alt={layer.className === "house-character"
                  ? (characterId === "chiyan" ? "迟砚" : productConfig.companionName) + "在" + activeRoom.label + "中"
                  : layer.alt} />
            ))}
            {taskSlots.map(({ id, options, location }) => (
              <div key={location.objectId} className="room-task-slot" data-task-slot={location.objectId} style={{
                "--task-x": `${location.x}%`, "--task-y": `${location.y}%`,
              }}>
                {options.map(option => {
                  if (id === "blanket-fort" && ["柔软毛毯", "小夜灯"].includes(option)) return null;
                  if (id === "balcony-herbs" && option === "迷迭香") return null;
                  return Object.hasOwn(taskArt, option)
                    ? <img key={option} src={`/muse/task-props/${taskArt[option]}.webp`} alt={option} />
                    : <span key={option}>{option} · 待素材</span>;
                })}
              </div>
            ))}
          </div>}
          <div className="house-vignette" />
          {active && previewOutfitId !== "home" && livingShopItems.some(item =>
            item.category === "外观" && item.id === previewOutfitId) && (
            <div className="room-outfit" data-outfit-pose={previewOutfitId}>
              <img src={thumbnail(previewOutfitId)} alt={livingShopItems.find(item => item.id === previewOutfitId).name} />
              <span>穿戴动作待素材</span>
            </div>
          )}
          {activeRoom.id === "balcony" && <div className="bedroom-layer-controls">
            {watering
              ? <button type="button" onClick={() => setWatering(false)}>收起水壶</button>
              : <button type="button" disabled={!plantActions[0].availability.allowed}
                  onClick={() => careForPlant("water")}>给盆栽浇水</button>}
          </div>}

          <header className="house-toolbar">
            <div>
              <span>共同生活</span>
              <h1 id="living-house-title">{activeRoom.label}</h1>
              <p>{activeRoom.note}</p>
            </div>
            <button type="button" onClick={toggleMusic} aria-label={musicMuted ? "播放共同生活背景音乐" : "静音共同生活背景音乐"} title={musicMuted ? "播放背景音乐" : "静音背景音乐"}>
              {musicMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
          </header>
          {activeRoom.id === "bedroom" && isBedroomLampPlaced(bed) &&
            <div className="bedroom-layer-controls">
              <button type="button" aria-pressed={bed.lamp} disabled={previewChoices}
                onClick={() => setBedroomLayers(current => ({ ...current, lampPlaced: true, lamp: !current.lamp }))}>
                床前灯
              </button>
            </div>}

          <audio
            ref={audioRef}
            preload="none"
            onEnded={() => {
              if (activeRoom.id !== "balcony") {
                setPlaylistIndex((current) => getRandomPlaylistIndex(livingAudioTracks.length, current));
              }
            }}
          />

          {view === "mission" && visibleMissions.map((item, index) => {
            const location = item.location || missionLocations[item.id];
            const isDone = livingGame.completedIds.includes(item.id);
            return (
              <button
                className={`house-hotspot ${isDone ? "done" : ""}`}
                style={{ "--hotspot-x": `${location.x}%`, "--hotspot-y": `${location.y}%`, "--hotspot-delay": `${index * 60}ms` }}
                key={item.id}
                type="button"
                onClick={() => openMission(item)}
                aria-label={`${location.label}：${item.title}${isDone ? "，已完成" : ""}`}
              >
                <span className="hotspot-pulse" />
                <span className="hotspot-label">{isDone ? "已完成" : location.label}</span>
              </button>
            );
          })}

          {view === "mission" && activeRoom.id === sharedFlower.room && (
            <button
              className={`house-hotspot shared-flower-hotspot stage-${plantStage.id}`}
              style={{ "--hotspot-x": `${sharedFlower.x}%`, "--hotspot-y": `${sharedFlower.y}%`, "--hotspot-delay": `${visibleMissions.length * 60}ms` }}
              type="button"
              onClick={() => setPlantOpen(true)}
              aria-label={`${plantName}：${plantStage.label}`}
            >
              <span className="hotspot-pulse" />
              <Flower2 size={17} />
              <span className="hotspot-label">{sharedFlower.label}</span>
            </button>
          )}

          {plantOpen && activeRoom.id === sharedFlower.room && (
            <aside className="plant-care-panel" aria-label="共同花朵照料">
              <header>
                <div>
                  <span>共同养成 · {plantStage.label}</span>
                  <strong>{plantName}</strong>
                </div>
                <button type="button" onClick={() => setPlantOpen(false)} aria-label="收起花朵照料">
                  <X size={17} />
                </button>
              </header>
              <div className={`plant-portrait stage-${plantStage.id}`}>
                <img className="plant-stage-art" src={plantStageAssets[plantStage.id]} alt={`${plantName}${plantStage.label}的样子`} />
                <div>
                  <strong>{plantStage.label}</strong>
                  <span>成长 {plantStage.progress}%</span>
                </div>
              </div>
              <form className="plant-name-form" onSubmit={submitPlantName}>
                <label htmlFor="shared-flower-name">给我们的花取名</label>
                <div>
                  <input id="shared-flower-name" value={plantNameDraft} maxLength={12} onChange={(event) => setPlantNameDraft(event.target.value)} />
                  <button type="submit">保存</button>
                </div>
              </form>
              <div className="plant-meters">
                <div>
                  <span><Droplets size={14} />湿润</span>
                  <i><b style={{ width: `${livingGame.plant?.hydration || 0}%` }} /></i>
                </div>
                <div>
                  <span><Leaf size={14} />养分</span>
                  <i><b style={{ width: `${livingGame.plant?.nutrition || 0}%` }} /></i>
                </div>
              </div>
              <div className="plant-actions">
                {plantActions.map(({ id, label, Icon, availability }) => (
                  <button data-plant-action={id} key={id} type="button" disabled={!availability.allowed} onClick={() => careForPlant(id)}>
                    <Icon size={16} />
                    <span>{label}</span>
                    <small>{availability.used}/{availability.limit}</small>
                  </button>
                ))}
              </div>
              <p aria-live="polite">{plantFeedback}</p>
            </aside>
          )}

          {view === "mission" && activeRoom.id === "bedroom" && (
            <>
              <button
                className={`bedroom-closet-trigger ${closetOpen ? "active" : ""}`}
                type="button"
                onClick={() => setClosetOpen((current) => !current)}
                aria-expanded={closetOpen}
              >
                <Palette size={17} />
                打开衣橱
              </button>
              {closetOpen && (
                <aside className="bedroom-closet" aria-label="卧室衣橱">
                  <header>
                    <div>
                      <strong>他的衣橱</strong>
                      <span>心意小铺中的服饰会收进这里</span>
                    </div>
                    <button type="button" onClick={() => setClosetOpen(false)} aria-label="收起衣橱">
                      <X size={17} />
                    </button>
                  </header>
                  <div className="bedroom-outfits">
                    {ownedOutfits.map((item) => {
                      const active = livingGame.outfitId === item.id;
                      return (
                        <button
                          className={active ? "active" : ""}
                          data-closet-outfit={item.id}
                          key={item.id}
                          type="button"
                          onClick={() => onSelectOwnedOutfit(item.id)}
                          aria-pressed={active}
                        >
                          <span><img src={item.id === "home" ? "/muse/characters/home-" + characterId + "-home-standing-calm.webp" : thumbnail(item.id)} alt="" /></span>
                          <strong>{item.name}</strong>
                          <small>{active ? "正在穿" : "换上"}</small>
                        </button>
                      );
                    })}
                  </div>
                </aside>
              )}
            </>
          )}

          <nav className="house-room-nav" aria-label="切换房间">
            {houseRooms.map((room) => {
              const Icon = roomIcons[room.id];
              return (
                <button
                  className={room.id === activeRoom.id ? "active" : ""}
                  key={room.id}
                  type="button"
                  onClick={() => {
                    setClosetOpen(false);
                    setPlantOpen(false);
                    if (!musicMuted) startRoomMusic(room.id);
                    if (room.id === activeRoom.id && missionOpen && !completed) return;
                    onChangeRoom(room.id);
                  }}
                  aria-pressed={room.id === activeRoom.id}
                >
                  <Icon size={17} />
                  <span>{room.label}</span>
                </button>
              );
            })}
          </nav>
        </section>
      </ClickSpark>

      <div className="living-mode-switch" role="tablist" aria-label="共同生活内容">
        <button className={view === "mission" ? "active" : ""} type="button" onClick={() => onViewChange("mission")}>
          小屋
        </button>
        <button className={view === "shop" ? "active" : ""} type="button" onClick={() => onViewChange("shop")}>
          心意小铺
        </button>
      </div>

      {view === "mission" && (
        <>
          <section className={`mission-drawer ${missionOpen ? "open" : ""}`} aria-hidden={!missionOpen}>
            <div className="mission-drawer-handle" />
            <div className="living-mission-heading">
              <div>
                <span className="living-category">
                  <CategoryIcon size={15} />
                  {mission.category}
                </span>
                <h2>{mission.title}</h2>
                <p>{mission.scene}</p>
              </div>
              <button type="button" onClick={onCloseMission} aria-label="收起当前事件">
                <X size={19} />
              </button>
            </div>

            {completed && !furnishingTask ? (
              <div className="living-complete">
                <Sparkles size={21} />
                <div>
                  <strong>这件小事，已经被好好收下了。</strong>
                  <p>获得生活印记「{mission.keepsake}」</p>
                </div>
                {mission.id === "balcony-herbs" && <button type="button" className="secondary-button"
                  disabled={!plantActions[0].availability.allowed} onClick={() => careForPlant("water")}>给香草盆浇水</button>}
                <button className="secondary-button" type="button" onClick={onCloseMission}>回到小屋</button>
              </div>
            ) : (
              <>
                {hasMiniGame ? missionOpen && (
                  <LivingMiniGame key={mission.id} missionId={mission.id} onSceneOptions={setCookingChoices}
                    onComplete={outcome => {
                      if (cooking) saveRoomTask(cookingChoices);
                      onCompleteMiniGame(outcome);
                    }} />
                ) : (
                  <>
                    <div className="living-prompt">
                      <strong>{mission.prompt}</strong>
                      <span>{interactionHints[mission.kind]}</span>
                    </div>
                    <div className={`living-options ${mission.kind}`}>
                      {mission.options.map((option, index) => {
                        const selected = selection.includes(index);
                        return (
                          <button
                            className={selected ? "selected" : ""}
                            key={option}
                            type="button"
                            onClick={() => selectOption(index)}
                            aria-pressed={selected}
                          >
                            {mission.kind === "sequence" && <small>{selection.length + 1}</small>}
                            {active && missionOpen && Object.hasOwn(taskArt, option) &&
                              <img src={`/muse/task-props/${mission.id === "balcony-herbs" && option === "迷迭香"
                                ? "task-balcony-potted-rosemary" : taskArt[option]}.webp`} alt="" width="36" height="36" />}
                            <span>{option}</span>
                          </button>
                        );
                      })}
                    </div>
                    {mission.id === "balcony-herbs" && <button type="button" className="secondary-button"
                      disabled={!plantActions[0].availability.allowed} onClick={() => careForPlant("water")}>给香草盆浇水</button>}
                    <p className={`living-feedback ${feedback ? "visible" : ""}`} aria-live="polite">{feedback || " "}</p>
                  </>
                )}
              </>
            )}
          </section>

          {!missionOpen && (
            <section className="house-idle-note" aria-live="polite">
              <RoomIcon size={18} />
              <div>
                <strong>{stageMissionCount} 件小事正在{activeRoom.label}等你</strong>
                <span>点击画面中发光的物件开始。</span>
              </div>
              <small>{livingGame.keepsakes.length} 枚生活印记</small>
            </section>
          )}
        </>
      )}

      {view === "shop" && (
        <section className="living-shop" aria-labelledby="shop-title">
          <div className="living-shop-heading">
            <div>
              <span>场景内实时预览</span>
              <h2 id="shop-title">心意小铺</h2>
              <p>选择外观、礼物或布置，变化会先出现在上方小屋中。</p>
            </div>
            <div className="shop-heading-actions">
              <button
                className="owned-shop-trigger"
                type="button"
                onClick={() => setOwnedOpen(true)}
                aria-haspopup="dialog"
              >
                已拥有
                <span>{ownedShopItems.length}</span>
              </button>
              <button className="premium-badge" type="button" onClick={onOpenPremium}>
                <Crown size={16} />
                高级版
              </button>
            </div>
          </div>

          {shopCategories.map((category) => (
            <section className="shop-row" key={category} aria-label={category}>
              <h3>{category}</h3>
              <div className="shop-items">
                {livingShopItems.filter((item) => item.category === category).map((item) => {
                  const active = isItemActive(item);
                  const owned = livingGame.giftedIds.includes(item.id);
                  return (
                    <button
                      className={`${selectedItem.id === item.id ? "shop-item selected" : "shop-item"} ${active ? "equipped" : ""}`}
                      data-shop-id={item.id}
                      key={item.id}
                      type="button"
                      onClick={() => onPreviewGift(item)}
                    >
                      <span className={`shop-item-icon ${item.category}`}>
                        <img src={thumbnail(item.id)} loading="lazy" alt="" width="34" height="34" />
                      </span>
                      <strong>{item.name}</strong>
                      <small>{owned ? active ? "正在使用" : "已拥有" : item.price}</small>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}

          <section className="gift-preview" aria-live="polite">
            <span className={`shop-item-icon ${selectedItem.category}`}>
              {selectedItem.category === "礼物" ? <Gift size={20} /> : selectedItem.category === "外观" ? <Sparkles size={20} /> : <Home size={20} />}
            </span>
            <div>
              <strong>{selectedItem.name}</strong>
              <p>{selectedItem.detail}</p>
            </div>
            <button
              className={isItemActive(selectedItem) ? "secondary-button shop-put-away" : "primary-button"}
              type="button"
              disabled={shopPurchasingId === selectedItem.id}
              aria-busy={shopPurchasingId === selectedItem.id}
              onClick={() => livingGame.giftedIds.includes(selectedItem.id)
                ? onToggleOwnedItem(selectedItem)
                : onPurchaseItem(selectedItem)}
            >
              {shopPurchasingId === selectedItem.id
                ? "正在创建订单"
                : itemActionLabel(selectedItem, isItemActive(selectedItem), livingGame.giftedIds.includes(selectedItem.id))}
            </button>
          </section>
          <p className={`gift-reaction ${giftReaction ? "visible" : ""}`}>{giftReaction || " "}</p>
          <p className={`shop-payment-status ${shopPurchaseStatus ? "visible" : ""}`} role="status">
            {shopPurchaseStatus || "支付宝支付，购买后永久加入“已拥有”。"}
          </p>
        </section>
      )}

      {ownedOpen && createPortal((
        <div className="owned-shop-backdrop" role="presentation" onMouseDown={() => setOwnedOpen(false)}>
          <section
            className="owned-shop-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="owned-shop-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header>
              <div>
                <span>{ownedShopItems.length} 件心意</span>
                <h2 id="owned-shop-title">已拥有</h2>
                <p>点击一次使用，再次点击即可撤下。</p>
              </div>
              <button type="button" onClick={() => setOwnedOpen(false)} aria-label="关闭已拥有" autoFocus>
                <X size={18} />
              </button>
            </header>
            {ownedShopItems.length > 0 ? (
              <div className="owned-shop-dialog-items">
                {ownedShopItems.map((item) => {
                  const active = isItemActive(item);
                  return (
                    <button
                      className={active ? "owned-shop-dialog-item active" : "owned-shop-dialog-item"}
                      key={item.id}
                      type="button"
                      onClick={() => onToggleOwnedItem(item)}
                      aria-pressed={active}
                    >
                      <span className={`shop-item-icon ${item.category}`}>
                        {active ? <Check size={17} /> : item.category === "礼物" ? <Gift size={17} /> : item.category === "外观" ? <Sparkles size={17} /> : <Home size={17} />}
                      </span>
                      <span>
                        <strong>{item.name}</strong>
                        <small>{active ? "正在使用 · 点击撤下" : `${item.category} · 点击使用`}</small>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="owned-shop-empty">
                <Gift size={22} />
                <strong>还没有收藏心意</strong>
                <span>购买后会永久收进这里。</span>
              </div>
            )}
          </section>
        </div>
      ), document.body)}
    </section>
  );
}
