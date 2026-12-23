export type FontPresetId = 'classic' | 'modern' | 'editorial'

export type FontPresetMeta = {
  id: FontPresetId
  name: string
  subtitle: string
  sample: string
}

export const FONT_PRESETS: readonly FontPresetMeta[] = [
  {
    id: 'classic',
    name: '经典雅韵',
    subtitle: '楷书标题 × 柔和黑体正文',
    sample: '月色与雪',
  },
  {
    id: 'modern',
    name: '现代清透',
    subtitle: '无衬线几何排印 · 干练锐利',
    sample: 'Note 01',
  },
  {
    id: 'editorial',
    name: '书卷印刷',
    subtitle: '人文衬线混排 · 杂志阅读感',
    sample: '手记拾光',
  },
] as const

export const DEFAULT_FONT_PRESET: FontPresetId = 'classic'
export const FONT_PRESET_STORAGE_KEY = 'pretends-note-font-preset'
export const SIDEBAR_AUTOHIDE_KEY = 'pretends-note-sidebar-autohide'

export function normalizeFontPreset(value: unknown): FontPresetId {
  if (value === 'classic' || value === 'modern' || value === 'editorial') {
    return value
  }
  return DEFAULT_FONT_PRESET
}

export function loadFontPreset(storage: Pick<Storage, 'getItem'> = localStorage): FontPresetId {
  try {
    return normalizeFontPreset(storage.getItem(FONT_PRESET_STORAGE_KEY))
  } catch {
    return DEFAULT_FONT_PRESET
  }
}

export function saveFontPreset(
  preset: FontPresetId,
  storage: Pick<Storage, 'setItem'> = localStorage,
): FontPresetId {
  const normalized = normalizeFontPreset(preset)
  storage.setItem(FONT_PRESET_STORAGE_KEY, normalized)
  return normalized
}

export function loadSidebarAutoHide(storage: Pick<Storage, 'getItem'> = localStorage): boolean {
  try {
    return storage.getItem(SIDEBAR_AUTOHIDE_KEY) === 'true'
  } catch {
    return false
  }
}

export function saveSidebarAutoHide(
  enabled: boolean,
  storage: Pick<Storage, 'setItem'> = localStorage,
): boolean {
  const normalized = Boolean(enabled)
  storage.setItem(SIDEBAR_AUTOHIDE_KEY, String(normalized))
  return normalized
}
