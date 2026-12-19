export type ThemeSkinId = 'sakura-glass' | 'starry-night' | 'aurora-prism'

export type ThemeSkinMeta = {
  id: ThemeSkinId
  name: string
  subtitle: string
  mode: 'light' | 'dark'
  swatches: [string, string, string]
}

export const THEME_SKINS: readonly ThemeSkinMeta[] = [
  {
    id: 'sakura-glass',
    name: '樱落琉璃',
    subtitle: '清透毛玻璃 × 柔粉光晕画册',
    mode: 'light',
    swatches: ['#fcf7fa', '#d8759a', '#9b83c4'],
  },
  {
    id: 'starry-night',
    name: '深夜星穹',
    subtitle: '深空护眼暗黑 × 流光微星',
    mode: 'dark',
    swatches: ['#12101a', '#e888af', '#7d98e8'],
  },
  {
    id: 'aurora-prism',
    name: '极光幻境',
    subtitle: '霓虹薄纱渐变 × 幻彩玻璃折射',
    mode: 'light',
    swatches: ['#f2f9fd', '#5aa6e8', '#b87ce8'],
  },
] as const

export type AmbientEffectsSettings = {
  enabled: boolean
  particles: boolean
  cardTilt: boolean
  quality: 'low' | 'normal' | 'high'
  glow: boolean
  transitions: boolean
  tint: boolean
  clicks: boolean
  ripple: boolean
}

export const DEFAULT_THEME_SKIN: ThemeSkinId = 'sakura-glass'

export const DEFAULT_AMBIENT_EFFECTS: AmbientEffectsSettings = {
  enabled: true,
  particles: true,
  cardTilt: true,
  quality: 'normal',
  glow: true,
  transitions: true,
  tint: true,
  clicks: true,
  ripple: true,
}

export const THEME_SKIN_STORAGE_KEY = 'pretends-note-theme-skin'
export const AMBIENT_EFFECTS_STORAGE_KEY = 'pretends-note-ambient-effects'

export function normalizeThemeSkin(value: unknown): ThemeSkinId {
  if (value === 'sakura-glass' || value === 'starry-night' || value === 'aurora-prism') {
    return value
  }
  return DEFAULT_THEME_SKIN
}

export function normalizeAmbientEffects(value: unknown): AmbientEffectsSettings {
  if (!value || typeof value !== 'object') {
    return { ...DEFAULT_AMBIENT_EFFECTS }
  }
  const input = value as Partial<AmbientEffectsSettings>
  return {
    quality: input.quality === 'low' || input.quality === 'high' ? input.quality : 'normal',
    glow: input.glow !== false,
    transitions: input.transitions !== false,
    tint: input.tint !== false,
    clicks: input.clicks !== false,
    ripple: input.ripple !== false,
    enabled: typeof input.enabled === 'boolean' ? input.enabled : DEFAULT_AMBIENT_EFFECTS.enabled,
    particles: typeof input.particles === 'boolean' ? input.particles : DEFAULT_AMBIENT_EFFECTS.particles,
    cardTilt: typeof input.cardTilt === 'boolean' ? input.cardTilt : DEFAULT_AMBIENT_EFFECTS.cardTilt,
  }
}

export function loadThemeSkin(storage: Pick<Storage, 'getItem'> = localStorage): ThemeSkinId {
  try {
    return normalizeThemeSkin(storage.getItem(THEME_SKIN_STORAGE_KEY))
  } catch {
    return DEFAULT_THEME_SKIN
  }
}

export function saveThemeSkin(skin: ThemeSkinId, storage: Pick<Storage, 'setItem'> = localStorage): ThemeSkinId {
  const normalized = normalizeThemeSkin(skin)
  storage.setItem(THEME_SKIN_STORAGE_KEY, normalized)
  return normalized
}

export function loadAmbientEffects(storage: Pick<Storage, 'getItem'> = localStorage): AmbientEffectsSettings {
  try {
    return normalizeAmbientEffects(JSON.parse(storage.getItem(AMBIENT_EFFECTS_STORAGE_KEY) || 'null'))
  } catch {
    return { ...DEFAULT_AMBIENT_EFFECTS }
  }
}

export function saveAmbientEffects(
  value: AmbientEffectsSettings,
  storage: Pick<Storage, 'setItem'> = localStorage,
): AmbientEffectsSettings {
  const normalized = normalizeAmbientEffects(value)
  storage.setItem(AMBIENT_EFFECTS_STORAGE_KEY, JSON.stringify(normalized))
  return normalized
}

export function themeSkinMode(skin: ThemeSkinId): 'light' | 'dark' {
  return skin === 'starry-night' ? 'dark' : 'light'
}
