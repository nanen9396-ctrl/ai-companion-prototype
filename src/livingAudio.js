export const livingAudioTracks = [
  "/assets/music/living-always-yours.mp3",
  "/assets/music/living-in-the-morning.mp3",
  "/assets/music/living-torn.mp3",
  "/assets/music/living-wildfire.mp3",
];

export const balconyAudioTrack = "/assets/music/balcony-wind-in-pines.mp3";
export const backgroundMusicStorageKey = "y-companion-background-music-muted";
export const backgroundMusicVolume = 0.055;

export function getRandomPlaylistIndex(length = livingAudioTracks.length, previousIndex = -1, random = Math.random) {
  const trackCount = Math.max(0, Number(length) || 0);
  if (trackCount <= 1) return 0;
  const sample = Math.min(0.999999, Math.max(0, Number(random()) || 0));
  const candidate = Math.floor(sample * trackCount);
  return candidate === previousIndex ? (candidate + 1) % trackCount : candidate;
}

export function getLivingAudioTrack(roomId, playlistIndex = 0) {
  if (roomId === "balcony") return balconyAudioTrack;
  const index = Math.abs(Number(playlistIndex) || 0) % livingAudioTracks.length;
  return livingAudioTracks[index];
}
