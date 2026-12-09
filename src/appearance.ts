import type { CSSProperties } from 'react'
import type { AppearanceSettings, SceneAppearance } from './types'

export const THEME_PRESETS = [
  { name: '樱花', value: '#D8759A' },
  { name: '藤花', value: '#9B83C4' },
  { name: '天空', value: '#6FAFC6' },
  { name: '夕照', value: '#D98C72' },
  { name: '薄荷', value: '#76A98F' },
] as const

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  accentColor: '#D8759A',
  density: 'comfortable',
  scenes: {
    home: { opacity: 72, blur: 0, brightness: 95, maskColor: '#F8F5F8', maskStrength: 58, fit: 'cover', focusX: 50, focusY: 50, zoom: 1 },
    welcome: { opacity: 100, blur: 0, brightness: 98, maskColor: '#FFF9FC', maskStrength: 12, fit: 'cover', focusX: 50, focusY: 50, zoom: 1 },
    checkIn: { opacity: 88, blur: 0, brightness: 90, maskColor: '#3D3044', maskStrength: 20, fit: 'cover', focusX: 50, focusY: 50, zoom: 1 },
    galgame: { opacity: 65, blur: 0, brightness: 85, maskColor: '#F8F5F8', maskStrength: 72, fit: 'cover', focusX: 50, focusY: 50, zoom: 1 },
    bookshelf: { opacity: 72, blur: 0, brightness: 92, maskColor: '#F7F1F6', maskStrength: 55, fit: 'cover', focusX: 50, focusY: 50, zoom: 1 },
    music: { opacity: 72, blur: 0, brightness: 90, maskColor: '#30273A', maskStrength: 42, fit: 'cover', focusX: 50, focusY: 50, zoom: 1 },
    bookmarks: { opacity: 72, blur: 0, brightness: 92, maskColor: '#F7F1F6', maskStrength: 48, fit: 'cover', focusX: 50, focusY: 50, zoom: 1 },
    knowledgeMap: { opacity: 68, blur: 0, brightness: 96, maskColor: '#FFF7FB', maskStrength: 72, fit: 'cover', focusX: 50, focusY: 50, zoom: 1 },
  },
}

function clamp(value: number, minimum: number, maximum: number) { return Math.max(minimum, Math.min(maximum, value)) }

function hexToRgb(hex: string) {
  const value = /^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : 'D8759A'
  return [Number.parseInt(value.slice(0, 2), 16), Number.parseInt(value.slice(2, 4), 16), Number.parseInt(value.slice(4, 6), 16)] as const
}

function rgbToHsl([red, green, blue]: readonly number[]) {
  const r = red / 255, g = green / 255, b = blue / 255
  const maximum = Math.max(r, g, b), minimum = Math.min(r, g, b)
  let hue = 0
  const lightness = (maximum + minimum) / 2
  const delta = maximum - minimum
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1))
  if (delta) {
    if (maximum === r) hue = 60 * (((g - b) / delta) % 6)
    else if (maximum === g) hue = 60 * ((b - r) / delta + 2)
    else hue = 60 * ((r - g) / delta + 4)
  }
  return { h: (hue + 360) % 360, s: saturation * 100, l: lightness * 100 }
}

export function themeVariables(accent: string): CSSProperties {
  const { h, s, l } = rgbToHsl(hexToRgb(accent))
  return {
    '--primary': accent,
    '--primary-deep': `hsl(${h.toFixed(1)} ${clamp(s + 7, 35, 78).toFixed(1)}% ${clamp(l - 14, 28, 52).toFixed(1)}%)`,
    '--primary-soft': `hsl(${h.toFixed(1)} ${clamp(s - 4, 24, 62).toFixed(1)}% 94%)`,
    '--lavender': `hsl(${((h + 43) % 360).toFixed(1)} ${clamp(s - 18, 24, 52).toFixed(1)}% 67%)`,
    '--sky': `hsl(${((h + 82) % 360).toFixed(1)} ${clamp(s - 12, 28, 60).toFixed(1)}% 68%)`,
  } as CSSProperties
}

export function sceneVariables(image: string, scene: SceneAppearance): CSSProperties {
  const [r, g, b] = hexToRgb(scene.maskColor)
  const zoom = scene.zoom ?? 1
  return {
    '--scene-image': image ? `url(${image})` : 'none',
    '--scene-opacity': String(scene.opacity / 100),
    '--scene-blur': `${scene.blur}px`,
    '--scene-bleed': `${scene.blur * 2}px`,
    '--scene-brightness': `${scene.brightness}%`,
    '--scene-mask': `${r},${g},${b}`,
    '--scene-mask-strength': String(scene.maskStrength / 100),
    '--scene-fit': scene.fit,
    '--scene-position': `${scene.focusX ?? 50}% ${scene.focusY ?? 50}%`,
    '--scene-focus-x': `${scene.focusX ?? 50}%`,
    '--scene-focus-y': `${scene.focusY ?? 50}%`,
    '--scene-zoom': String(zoom),
    '--scene-transform': Math.abs(zoom - 1) < 0.001 ? 'none' : `scale(${zoom})`,
  } as CSSProperties
}

export function hasReadabilityRisk(scene: SceneAppearance) {
  return (scene.brightness > 115 && scene.maskStrength < 20) || (scene.opacity > 85 && scene.maskStrength < 12)
}

export function cloneAppearance(value: AppearanceSettings): AppearanceSettings {
  return JSON.parse(JSON.stringify(value)) as AppearanceSettings
}
