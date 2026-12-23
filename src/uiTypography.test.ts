import { describe, expect, it } from 'vitest'
import {
  DEFAULT_FONT_PRESET,
  FONT_PRESETS,
  loadFontPreset,
  loadSidebarAutoHide,
  normalizeFontPreset,
  saveFontPreset,
  saveSidebarAutoHide,
} from './uiTypography'

describe('ui typography & sidebar auto-hide settings', () => {
  it('provides three distinct font presets', () => {
    expect(FONT_PRESETS.map((item) => item.id)).toEqual(['classic', 'modern', 'editorial'])
  })

  it('normalizes invalid font preset safely', () => {
    expect(normalizeFontPreset('invalid')).toBe(DEFAULT_FONT_PRESET)
    expect(normalizeFontPreset(null)).toBe(DEFAULT_FONT_PRESET)
    expect(normalizeFontPreset('editorial')).toBe('editorial')
  })

  it('persists font preset and sidebar auto-hide settings', () => {
    const map = new Map<string, string>()
    const storage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, value)
      },
    }

    expect(loadFontPreset(storage)).toBe(DEFAULT_FONT_PRESET)
    expect(loadSidebarAutoHide(storage)).toBe(false)

    saveFontPreset('modern', storage)
    saveSidebarAutoHide(true, storage)

    expect(loadFontPreset(storage)).toBe('modern')
    expect(loadSidebarAutoHide(storage)).toBe(true)
  })
})
