// Muse assets are opt-in. Missing renders keep an explicit waiting-for-art state.
export const roomIds = ["living", "kitchen", "wardrobe", "balcony", "bedroom"];
export const phases = ["morning", "day", "dusk", "night"];
export const characterIds = ["nanyu", "chiyan"];

export function homeBackground(phase, size) {
  return `/assets/home-bg-${phase}-${size}.png`;
}

export function homeCharacter(characterId, outfit, pose, emotion) {
  return `/assets/home-${characterId}-${outfit}-${pose}-${emotion}.png`;
}

export function roomBackground(roomId, time) {
  return `/assets/room-${roomId}-${time}.png`;
}

export function roomCharacter(characterId, roomId, outfit, action) {
  return `/assets/living-${characterId}-${roomId}-${outfit}-${action}.png`;
}

export function actionFrame(characterId, action) {
  return `/assets/action-${characterId}-${action}.png`;
}

export const roomLayers = Object.fromEntries(roomIds.map(room => [room, {
  // Temporary coordinates for layout. Recalibrate from Muse's transparent PNGs.
  pose: room === "bedroom" ? "sitting" : "foot",
  foot: { x: room === "balcony" ? 32 : 54, y: 80 },
  sitting: { x: 45, y: 71 },
  background: roomBackground(room, "day"),
  night: roomBackground(room, "night"),
  foreground: `/assets/overlay-${room}-front.png`,
}]));

export const propLayers = {
  "white-roses": "/assets/living-scene-white-roses.png",
  "music-box": "/assets/living-scene-music-box.png",
  "ink-pen": "/assets/living-scene-ink-pen.png",
  "window-lamp": "/assets/living-scene-window-lamp.png",
  "blue-wallpaper": "/assets/living-scene-blue-wallpaper.png",
  "reading-chair": "/assets/living-scene-reading-chair.png",
  "bed-blanket": "/assets/prop-bedroom-blanket.png",
  "bed-front-lamp": "/assets/prop-bedroom-front-lamp.png",
  "bed-light": "/assets/overlay-bedroom-warm-light.png",
};

// Register only approved transparent renders. Unknown paths never trigger a request.
const approved = new Set();

export function renderAsset(path, fallback) {
  return approved.has(path) ? path : fallback;
}
