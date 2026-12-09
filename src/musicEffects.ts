export type MusicEffectsSettings = {
  enabled: boolean;
  vinylGlow: boolean;
  lyricGlow: boolean;
  playPulse: boolean;
};

export const DEFAULT_MUSIC_EFFECTS: MusicEffectsSettings = {
  enabled: true,
  vinylGlow: true,
  lyricGlow: true,
  playPulse: true,
};

export function normalizeMusicEffects(value: unknown): MusicEffectsSettings {
  if (!value || typeof value !== "object") return { ...DEFAULT_MUSIC_EFFECTS };
  const input = value as Partial<MusicEffectsSettings> & { level?: string; vinylParticles?: boolean };
  return {
    // Migrate the previous aurora setting without keeping its renderer or intensity levels.
    enabled: typeof input.enabled === "boolean" ? input.enabled : input.level !== "off",
    vinylGlow: typeof input.vinylGlow === "boolean" ? input.vinylGlow : typeof input.vinylParticles === "boolean" ? input.vinylParticles : DEFAULT_MUSIC_EFFECTS.vinylGlow,
    lyricGlow: typeof input.lyricGlow === "boolean" ? input.lyricGlow : DEFAULT_MUSIC_EFFECTS.lyricGlow,
    playPulse: typeof input.playPulse === "boolean" ? input.playPulse : DEFAULT_MUSIC_EFFECTS.playPulse,
  };
}

export function loadMusicEffects(storage: Pick<Storage, "getItem"> = localStorage) {
  try {
    return normalizeMusicEffects(JSON.parse(storage.getItem("pretends-note-music-effects") || "null"));
  } catch {
    return { ...DEFAULT_MUSIC_EFFECTS };
  }
}
