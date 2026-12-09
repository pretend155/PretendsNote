import { describe, expect, it } from "vitest";
import { DEFAULT_MUSIC_EFFECTS, loadMusicEffects, normalizeMusicEffects } from "./musicEffects";

describe("music effects settings", () => {
  it("normalizes invalid persisted values", () => {
    expect(normalizeMusicEffects({ enabled: false, lyricGlow: false })).toEqual({
      ...DEFAULT_MUSIC_EFFECTS,
      enabled: false,
      lyricGlow: false,
    });
  });

  it("migrates the previous aurora preference to the local atmosphere switch", () => {
    expect(normalizeMusicEffects({ level: "off", vinylParticles: false })).toEqual({
      ...DEFAULT_MUSIC_EFFECTS,
      enabled: false,
      vinylGlow: false,
    });
  });

  it("falls back when storage contains invalid json", () => {
    expect(loadMusicEffects({ getItem: () => "{" })).toEqual(DEFAULT_MUSIC_EFFECTS);
  });
});
