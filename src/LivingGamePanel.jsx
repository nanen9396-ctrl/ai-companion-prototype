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
import { renderAsset, roomLayers, roomCharacter, propLayers } from "./sceneManifest.js";
import {
  backgroundMusicVolume,
  balconyAudioTrack,
  getLivingAudioTrack,
  getRandomPlaylistIndex,
  livingAudioTracks,
} from "./livingAudio.js";
import {
  placedItems,
  getHouseTimePhase,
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

const outfitAssets = {
  home: "/assets/living-outfit-home.png",
  "moon-coat": "/assets/living-outfit-moon.png",
  "silver-hairpin": "/assets/living-outfit-hairpin.png",
  "evening-suit": "/assets/living-outfit-evening.png",
};

const roomPoseAssets = {
  living: "/assets/living-pose-living.png",
  kitchen: "/assets/living-pose-kitchen.png",
  wardrobe: "/assets/living-pose-wardrobe.png",
  balcony: "/assets/living-pose-balcony.png",
  bedroom: "/assets/living-pose-bedroom.png",
};

const outfitPoseAssets = {
  "moon-coat": Object.fromEntries(Object.keys(roomPoseAssets).map((room) => [room, `/assets/living-pose-moon-${room}.png`])),
  "silver-hairpin": Object.fromEntries(Object.keys(roomPoseAssets).map((room) => [room, `/assets/living-pose-hairpin-${room}.png`])),
  "evening-suit": Object.fromEntries(Object.keys(roomPoseAssets).map((room) => [room, `/assets/living-pose-evening-${room}.png`])),
};

const plantStageAssets = Object.fromEntries(
  ["sprout", "leaf", "bud", "bloom"].map((stage) => [stage, `/assets/shared-flower-${stage}.png`]),
);

const availablePropIds = new Set(["white-roses", "music-box", "ink-pen", "window-lamp", "reading-chair"]);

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
    blanket: false, lamp: false,
  }));
  const [closetOpen, setClosetOpen] = useState(false);
  const [ownedOpen, setOwnedOpen] = useState(false);
  const [plantOpen, setPlantOpen] = useState(false);
  const [plantFeedback, setPlantFeedback] = useState("它记得你们每一次靠近。");
  const [plantNameDraft, setPlantNameDraft] = useState(livingGame.plant?.name || sharedFlower.name);
  const [playlistIndex, setPlaylistIndex] = useState(() => getRandomPlaylistIndex());
  const [timePhase, setTimePhase] = useState(() => getHouseTimePhase());
  const audioRef = useRef(null);
  const sceneLoading = active ? "eager" : "lazy";
  const activeRoom = houseRooms.find((room) => room.id === livingGame.activeRoom) || houseRooms[0];
  const RoomIcon = roomIcons[activeRoom.id];
  const CategoryIcon = categoryIcons[mission.category] || Sparkles;
  const completed = livingGame.completedIds.includes(mission.id);
  const selectedItem = giftPreview || livingShopItems[0];
  const previewOutfitId = giftPreview?.category === "外观" ? giftPreview.id : livingGame.outfitId;
  const nanyuSrc = previewOutfitId === "home"
    ? roomPoseAssets[activeRoom.id]
    : outfitPoseAssets[previewOutfitId]?.[activeRoom.id] || outfitAssets[previewOutfitId] || outfitAssets.home;
  const characterSrc = characterId === "chiyan" ? "/assets/model-listening.webp" : nanyuSrc;
  const layer = roomLayers[activeRoom.id];
  const anchor = layer[layer.pose];
  const background = timePhase === "day" ? layer.background : layer.night;
  const pose = roomCharacter(characterId, activeRoom.id, previewOutfitId, layer.pose);
  const visibleProps = livingShopItems.filter(item => item.sceneRoom === activeRoom.id &&
    (placedItems(livingGame).includes(item.id) || giftPreview?.id === item.id));
  const wallpaper = visibleProps.some(item => item.id === "blue-wallpaper");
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
    const timer = window.setInterval(() => !document.hidden && setTimePhase(getHouseTimePhase()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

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
          style={{ "--foot-x": `${anchor.x}%`, "--foot-y": `${anchor.y}%` }}
          data-time-phase={timePhase}
          aria-labelledby="living-house-title"
        >
          {renderAsset(background)
            ? <img className="house-room-art" src={background} alt={activeRoom.label} loading={sceneLoading} />
            : <div className="house-room-placeholder" role="img"
            aria-label={`${activeRoom.label}的独立场景底图待 Muse 素材`}
            data-pending-art={background} />}
          {wallpaper && (
            <div className="deepsea-wallpaper-layer" role="img" aria-label="衣帽间已换上深海壁纸" />
          )}
          {!renderAsset(background) && <span className="house-pending-art">房间底图待 Muse 素材</span>}
          <div className="house-vignette" />
          {renderAsset(layer.foreground) && <img className="house-foreground" src={layer.foreground} alt="" />}
          {activeRoom.id === "bedroom" && bedroomLayers.blanket && (
            <div className="bed-surface-blanket" data-pending-art={propLayers["bed-blanket"]} role="img" aria-label="床面毛毯预览，待素材" />
          )}
          {activeRoom.id === "bedroom" && bedroomLayers.lamp && (
            <div className="bed-front-lamp-preview" data-pending-art={propLayers["bed-front-lamp"]} data-light={propLayers["bed-light"]} role="img" aria-label="床前灯暖光预览，待素材" />
          )}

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
          {activeRoom.id === "bedroom" && <div className="bedroom-layer-controls">
            {[
              ["blanket", "毛毯预览"],
              ["lamp", "床前灯预览"],
            ].map(([layer, label]) => (
              <button key={layer} type="button" aria-pressed={bedroomLayers[layer]}
                onClick={() => setBedroomLayers(current => ({ ...current, [layer]: !current[layer] }))}>
                {label} · 待素材
              </button>
            ))}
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

          <span className="house-character-shadow" aria-hidden="true" />
          <img
            className={`house-character ${previewOutfitId === "home" ? "" : "outfit-room-pose"}`}
            loading={sceneLoading}
            src={renderAsset(pose, characterSrc)}
            alt={`${characterId === "chiyan" ? "迟砚" : productConfig.companionName}在${activeRoom.label}中`}
            data-pending-art={renderAsset(pose) ? undefined : pose}
            {...(previewOutfitId === "home" ? {} : { "data-outfit-pose": `${previewOutfitId}:${activeRoom.id}` })}
          />
          {characterId === "chiyan" && !renderAsset(pose) && <span className="house-pending-art">迟砚小屋姿态待 Muse 素材</span>}

          {visibleProps.filter(item => availablePropIds.has(item.id)).map(item => (
            <figure key={item.id} className={`house-scene-prop ${item.category === "礼物" ? "gift" : "decor"}-${item.id}`}
              role="img" aria-label={`${item.name}小屋预览`}>
              <img loading={sceneLoading} src={propLayers[item.id]} alt="" />
            </figure>
          ))}

          {view === "mission" && visibleMissions.map((item, index) => {
            const location = item.location || missionLocations[item.id];
            const isDone = livingGame.completedIds.includes(item.id);
            return (
              <button
                className={`house-hotspot ${isDone ? "done" : ""}`}
                style={{ "--hotspot-x": `${location.x}%`, "--hotspot-y": `${location.y}%`, "--hotspot-delay": `${index * 60}ms` }}
                key={item.id}
                type="button"
                onClick={() => onOpenMission(item.id)}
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
                          <span>{characterId === "chiyan" ? "待素材" : <img src={outfitAssets[item.id]} alt="" />}</span>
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

            {completed ? (
              <div className="living-complete">
                <Sparkles size={21} />
                <div>
                  <strong>这件小事，已经被好好收下了。</strong>
                  <p>获得生活印记「{mission.keepsake}」</p>
                </div>
                <button className="secondary-button" type="button" onClick={onCloseMission}>回到小屋</button>
              </div>
            ) : (
              <>
                {hasMiniGame ? (
                  <LivingMiniGame key={mission.id} missionId={mission.id} onComplete={onCompleteMiniGame} />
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
                            onClick={() => onSelectOption(index)}
                            aria-pressed={selected}
                          >
                            {mission.kind === "sequence" && <small>{selection.length + 1}</small>}
                            <span>{option}</span>
                          </button>
                        );
                      })}
                    </div>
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
                        {active ? <Check size={18} /> : item.category === "礼物" ? <Gift size={18} /> : item.category === "外观" ? <Sparkles size={18} /> : <Home size={18} />}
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
