import { describe, expect, it } from 'vitest'
import {
  DEFAULT_AMBIENT_EFFECTS,
  DEFAULT_THEME_SKIN,
  THEME_SKINS,
  loadAmbientEffects,
  loadThemeSkin,
  normalizeAmbientEffects,
  normalizeThemeSkin,
  saveAmbientEffects,
  saveThemeSkin,
  themeSkinMode,
} from './themeSkin'

describe('theme skin & ambient effects settings', () => {
  it('provides eight distinct skins with light and dark modes', () => {
    expect(THEME_SKINS.map((item) => item.id)).toEqual([
      'sakura-glass',
      'starry-night',
      'aurora-prism',
      'maple-dusk',
      'first-snow',
      'summer-sky',
      'warm-study',
      'cyber-noir',
    ])
    expect(themeSkinMode('sakura-glass')).toBe('light')
    expect(themeSkinMode('starry-night')).toBe('dark')
    expect(themeSkinMode('aurora-prism')).toBe('light')
    expect(themeSkinMode('maple-dusk')).toBe('light')
    expect(themeSkinMode('first-snow')).toBe('light')
    expect(themeSkinMode('summer-sky')).toBe('light')
    expect(themeSkinMode('warm-study')).toBe('dark')
    expect(themeSkinMode('cyber-noir')).toBe('dark')
  })

  it('normalizes invalid skin and ambient payloads safely', () => {
    expect(normalizeThemeSkin('unknown')).toBe(DEFAULT_THEME_SKIN)
    expect(normalizeThemeSkin('starry-night')).toBe('starry-night')
    expect(normalizeAmbientEffects(null)).toEqual(DEFAULT_AMBIENT_EFFECTS)
    expect(normalizeAmbientEffects({ enabled: false, cardTilt: 'yes' })).toEqual({
      ...DEFAULT_AMBIENT_EFFECTS,
      enabled: false,
      particles: true,
      cardTilt: true,
    })
  })

  it('persists and loads skin and ambient settings using storage interface', () => {
    const map = new Map<string, string>()
    const storage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, value)
      },
    }

    expect(loadThemeSkin(storage)).toBe(DEFAULT_THEME_SKIN)
    expect(loadAmbientEffects(storage)).toEqual(DEFAULT_AMBIENT_EFFECTS)

    saveThemeSkin('starry-night', storage)
    saveAmbientEffects({ ...DEFAULT_AMBIENT_EFFECTS, enabled: true, particles: false, cardTilt: true }, storage)

    expect(loadThemeSkin(storage)).toBe('starry-night')
    expect(loadAmbientEffects(storage)).toEqual({
      ...DEFAULT_AMBIENT_EFFECTS,
      enabled: true,
      particles: false,
      cardTilt: true,
    })
  })
})
