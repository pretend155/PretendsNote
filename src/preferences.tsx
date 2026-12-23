import { flushSync } from 'react-dom'
import { convertFileSrc, invoke } from '@tauri-apps/api/core'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { heroAsset } from './data/mock'
import type { AppearanceSettings, AssistantSettings, PageBackgrounds, ProfileSettings, ReaderSettings, ShortcutSettings } from './types'
import { DEFAULT_SHORTCUTS, mergedShortcuts, type ShortcutMap } from './shortcuts'
import { cloneAppearance, DEFAULT_APPEARANCE } from './appearance'
import { DEFAULT_READER_SETTINGS } from './reader'
import { DEFAULT_ASSISTANT_SETTINGS } from './assistant'
import { loadMusicEffects, normalizeMusicEffects, type MusicEffectsSettings } from './musicEffects'
import {
  loadAmbientEffects,
  loadThemeSkin,
  saveAmbientEffects,
  saveThemeSkin,
  themeSkinMode,
  type AmbientEffectsSettings,
  type ThemeSkinId,
} from './themeSkin'
import {
  loadFontPreset,
  loadSidebarAutoHide,
  saveFontPreset,
  saveSidebarAutoHide,
  type FontPresetId,
} from './uiTypography'

export type BackgroundKind = 'home' | 'checkIn' | 'galgame' | 'bookshelf' | 'music' | 'bookmarks' | 'knowledgeMap'

type Preferences = {
  background: string
  checkInBackground: string
  galgameBackground: string
  bookshelfBackground: string
  musicBackground: string
  bookmarksBackground: string
  knowledgeMapBackground: string
  nickname: string
  avatar: string
  reduceMotion: boolean
  shortcuts: ShortcutMap
  appearance: AppearanceSettings
  readerSettings: ReaderSettings
  assistantSettings: AssistantSettings
  assistantSettingsLoaded: boolean
  musicEffects: MusicEffectsSettings
  autoTheme: boolean
  setAutoTheme: (enabled: boolean) => void
  themeSkin: ThemeSkinId
  ambientEffects: AmbientEffectsSettings
  fontPreset: FontPresetId
  sidebarAutoHide: boolean
  saveBackground: (kind: BackgroundKind, sourcePath: string | null) => Promise<void>
  setPreviewBackground: (kind: BackgroundKind, value: string) => void
  refreshBackgrounds: () => Promise<void>
  refreshProfile: () => Promise<void>
  saveProfile: (nickname: string, avatarSourcePath?: string, clearAvatar?: boolean) => Promise<void>
  setReduceMotion: (value: boolean) => void
  saveShortcuts: (value: ShortcutMap) => Promise<void>
  saveAppearance: (value: AppearanceSettings) => Promise<void>
  refreshAppearance: () => Promise<void>
  saveReaderSettings: (value: ReaderSettings) => Promise<void>
  refreshReaderSettings: () => Promise<void>
  saveAssistantSettings: (value: AssistantSettings) => Promise<void>
  previewAssistantSettings: (value: AssistantSettings) => void
  refreshAssistantSettings: () => Promise<void>
  setMusicEffects: (value: MusicEffectsSettings) => void
  setThemeSkin: (value: ThemeSkinId, point?: { clientX: number; clientY: number }) => void
  setAmbientEffects: (value: AmbientEffectsSettings) => void
  setFontPreset: (value: FontPresetId) => void
  setSidebarAutoHide: (value: boolean) => void
}

const PreferencesContext = createContext<Preferences | null>(null)
const isDesktop = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

function urls(value: PageBackgrounds) {
  return {
    home: value.home ? convertFileSrc(value.home) : heroAsset,
    checkIn: value.checkIn ? convertFileSrc(value.checkIn) : '',
    galgame: value.galgame ? convertFileSrc(value.galgame) : '',
    bookshelf: value.bookshelf ? convertFileSrc(value.bookshelf) : '',
    music: value.music ? convertFileSrc(value.music) : '',
    bookmarks: value.bookmarks ? convertFileSrc(value.bookmarks) : '',
    knowledgeMap: value.knowledgeMap ? convertFileSrc(value.knowledgeMap) : '',
  }
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const desktop = isDesktop()
  const [background, setBackground] = useState(heroAsset)
  const [checkInBackground, setCheckInBackground] = useState('')
  const [galgameBackground, setGalgameBackground] = useState('')
  const [bookshelfBackground, setBookshelfBackground] = useState('')
  const [musicBackground, setMusicBackground] = useState('')
  const [bookmarksBackground, setBookmarksBackground] = useState('')
  const [knowledgeMapBackground, setKnowledgeMapBackground] = useState('')
  const [nickname, setNickname] = useState('Pretend')
  const [avatar, setAvatar] = useState('')
  const [reduceMotion, setReduceMotionState] = useState(() => localStorage.getItem('pretends-note-reduce-motion') === 'true')
  const [shortcuts, setShortcuts] = useState<ShortcutMap>(DEFAULT_SHORTCUTS)
  const [appearance, setAppearance] = useState<AppearanceSettings>(() => cloneAppearance(DEFAULT_APPEARANCE))
  const [readerSettings, setReaderSettings] = useState<ReaderSettings>(DEFAULT_READER_SETTINGS)
  const [assistantSettings, setAssistantSettings] = useState<AssistantSettings>(DEFAULT_ASSISTANT_SETTINGS)
  const [assistantSettingsLoaded, setAssistantSettingsLoaded] = useState(false)
  const [musicEffects, setMusicEffectsState] = useState(loadMusicEffects)
  const [manualSkin, setThemeSkinState] = useState<ThemeSkinId>(() => loadThemeSkin())
  const [autoTheme, setAuto] = useState(() => localStorage.getItem('pretends-auto-theme') === 'true')
  const [hour, setHour] = useState(() => new Date().getHours())
  useEffect(() => {
    if (!autoTheme) return
    const update = () => setHour(new Date().getHours())
    update()
    const timer = window.setInterval(update, 60000)
    window.addEventListener('focus', update)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', update)
    }
  }, [autoTheme])
  const isManualDark = themeSkinMode(manualSkin) === 'dark'
  const daySkin: ThemeSkinId = isManualDark ? 'sakura-glass' : manualSkin
  const nightSkin: ThemeSkinId = isManualDark ? manualSkin : 'starry-night'
  const themeSkin = autoTheme ? (hour >= 19 || hour < 7 ? nightSkin : daySkin) : manualSkin
  function setAutoTheme(enabled: boolean) {
    localStorage.setItem('pretends-auto-theme', String(enabled))
    setAuto(enabled)
  }
  const [ambientEffects, setAmbientEffectsState] = useState<AmbientEffectsSettings>(() => loadAmbientEffects())
  const [fontPreset, setFontPresetState] = useState<FontPresetId>(() => loadFontPreset())
  const [sidebarAutoHide, setSidebarAutoHideState] = useState<boolean>(() => loadSidebarAutoHide())

  useEffect(() => {
    const mode = themeSkinMode(themeSkin)
    document.documentElement.dataset.themeSkin = themeSkin
    document.documentElement.dataset.themeMode = mode
    document.documentElement.style.colorScheme = mode
  }, [themeSkin])

  useEffect(() => {
    document.documentElement.dataset.fontPreset = fontPreset
  }, [fontPreset])

  const apply = useCallback((value: PageBackgrounds) => {
    const next = urls(value)
    setBackground(next.home)
    setCheckInBackground(next.checkIn)
    setGalgameBackground(next.galgame)
    setBookshelfBackground(next.bookshelf)
    setMusicBackground(next.music)
    setBookmarksBackground(next.bookmarks)
    setKnowledgeMapBackground(next.knowledgeMap)
  }, [])

  const refreshBackgrounds = useCallback(async () => {
    if (!desktop) return
    try { apply(await invoke<PageBackgrounds>('get_page_backgrounds')) }
    catch { /* 首次启动尚未选择资料库时保持系统默认。 */ }
  }, [apply, desktop])

  useEffect(() => { void refreshBackgrounds() }, [refreshBackgrounds])

  const refreshProfile = useCallback(async () => {
    if (!desktop) return
    try {
      const value = await invoke<ProfileSettings>('get_profile_settings')
      setNickname(value.nickname)
      setAvatar(value.avatarPath ? convertFileSrc(value.avatarPath) : '')
    } catch { /* 首次启动尚未选择资料库时保持默认资料。 */ }
  }, [desktop])

  useEffect(() => { void refreshProfile() }, [refreshProfile])

  useEffect(() => {
    if (!desktop) return
    void invoke<ShortcutSettings>('get_shortcut_settings')
      .then(value => setShortcuts(mergedShortcuts(value.bindings)))
      .catch(() => setShortcuts(DEFAULT_SHORTCUTS))
  }, [desktop])

  const refreshAppearance = useCallback(async () => {
    if (!desktop) return
    try { setAppearance(await invoke<AppearanceSettings>('get_appearance_settings')) }
    catch { setAppearance(cloneAppearance(DEFAULT_APPEARANCE)) }
  }, [desktop])

  useEffect(() => { void refreshAppearance() }, [refreshAppearance])

  const refreshReaderSettings = useCallback(async () => {
    if (!desktop) return
    try { setReaderSettings(await invoke<ReaderSettings>('get_reader_settings')) }
    catch { setReaderSettings(DEFAULT_READER_SETTINGS) }
  }, [desktop])

  useEffect(() => { void refreshReaderSettings() }, [refreshReaderSettings])

  const refreshAssistantSettings = useCallback(async () => {
    if (!desktop) { setAssistantSettingsLoaded(true); return }
    try {
      const saved = await invoke<AssistantSettings>('get_assistant_settings')
      const merged = { ...DEFAULT_ASSISTANT_SETTINGS, ...saved }
      const legacyEdgePosition = !saved.placement && saved.positionX !== null && saved.positionY !== null && (saved.positionX <= 16 || saved.side === 'right')
      setAssistantSettings(legacyEdgePosition ? { ...merged, placement: 'docked', positionX: null, positionY: null } : merged)
    }
    catch { setAssistantSettings(DEFAULT_ASSISTANT_SETTINGS) }
    finally { setAssistantSettingsLoaded(true) }
  }, [desktop])

  useEffect(() => { void refreshAssistantSettings() }, [refreshAssistantSettings])

  const saveProfile = useCallback(async (nextNickname: string, avatarSourcePath?: string, clearAvatar = false) => {
    if (!desktop) throw new Error('浏览器预览不会保存个人资料。')
    const value = await invoke<ProfileSettings>('save_profile_settings', { nickname: nextNickname, avatarSourcePath: avatarSourcePath || null, clearAvatar })
    setNickname(value.nickname)
    setAvatar(value.avatarPath ? convertFileSrc(value.avatarPath) : '')
  }, [desktop])

  const saveBackground = useCallback(async (kind: BackgroundKind, sourcePath: string | null) => {
    if (!desktop) throw new Error('浏览器预览不会保存背景图片。')
    apply(await invoke<PageBackgrounds>('set_page_background', { kind, sourcePath }))
  }, [apply, desktop])

  const setPreviewBackground = useCallback((kind: BackgroundKind, value: string) => {
    if (kind === 'home') setBackground(value || heroAsset)
    if (kind === 'checkIn') setCheckInBackground(value)
    if (kind === 'galgame') setGalgameBackground(value)
    if (kind === 'bookshelf') setBookshelfBackground(value)
    if (kind === 'music') setMusicBackground(value)
    if (kind === 'bookmarks') setBookmarksBackground(value)
    if (kind === 'knowledgeMap') setKnowledgeMapBackground(value)
  }, [])

  const saveShortcuts = useCallback(async (next: ShortcutMap) => {
    if (!desktop) { setShortcuts(next); return }
    const saved = await invoke<ShortcutSettings>('save_shortcut_settings', { input: { bindings: next } })
    setShortcuts(mergedShortcuts(saved.bindings))
  }, [desktop])

  const saveAppearance = useCallback(async (next: AppearanceSettings) => {
    if (!desktop) { setAppearance(cloneAppearance(next)); return }
    setAppearance(await invoke<AppearanceSettings>('save_appearance_settings', { input: next }))
  }, [desktop])

  const saveReaderSettings = useCallback(async (next: ReaderSettings) => {
    if (!desktop) { setReaderSettings(next); return }
    setReaderSettings(await invoke<ReaderSettings>('save_reader_settings', { input: next }))
  }, [desktop])

  const saveAssistantSettings = useCallback(async (next: AssistantSettings) => {
    if (!desktop) { setAssistantSettings(next); return }
    setAssistantSettings(await invoke<AssistantSettings>('save_assistant_settings', { input: next }))
  }, [desktop])
  const previewAssistantSettings = useCallback((next: AssistantSettings) => setAssistantSettings(next), [])

  const value = useMemo<Preferences>(() => ({
    background,
    checkInBackground,
    galgameBackground,
    bookshelfBackground,
    musicBackground,
    bookmarksBackground,
    knowledgeMapBackground,
    nickname,
    avatar,
    reduceMotion,
    shortcuts,
    appearance,
    readerSettings,
    assistantSettings,
    assistantSettingsLoaded,
    musicEffects,
    autoTheme, setAutoTheme, themeSkin,
    ambientEffects,
    fontPreset,
    sidebarAutoHide,
    saveBackground,
    setPreviewBackground,
    refreshBackgrounds,
    refreshProfile,
    saveProfile,
    saveShortcuts,
    saveAppearance,
    refreshAppearance,
    saveReaderSettings,
    refreshReaderSettings,
    saveAssistantSettings,
    previewAssistantSettings,
    refreshAssistantSettings,
    setMusicEffects(value) {
      const next = normalizeMusicEffects(value)
      setMusicEffectsState(next)
      localStorage.setItem('pretends-note-music-effects', JSON.stringify(next))
    },
    setReduceMotion(value) {
      setReduceMotionState(value)
      localStorage.setItem('pretends-note-reduce-motion', String(value))
    },
    setThemeSkin(value, point) {
      const apply = () => {
        if (autoTheme) setAutoTheme(false)
        setThemeSkinState(saveThemeSkin(value))
      }
      if (!point || !document.startViewTransition || !ambientEffects.enabled || !ambientEffects.ripple ||
          reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches || value === themeSkin) {
        apply()
        return
      }
      const x = point.clientX
      const y = point.clientY
      const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
      const transition = document.startViewTransition(() => flushSync(apply))
      void transition.ready.then(() => {
        document.documentElement.animate({
          clipPath: [0, radius].map(r => 'circle(' + r + 'px at ' + x + 'px ' + y + 'px)')
        }, { duration: 480, easing: 'ease-out', pseudoElement: '::view-transition-new(root)' })
      }).catch(() => undefined)
    },
    setAmbientEffects(value) {
      setAmbientEffectsState(saveAmbientEffects(value))
    },
    setFontPreset(value) {
      setFontPresetState(saveFontPreset(value))
    },
    setSidebarAutoHide(value) {
      setSidebarAutoHideState(saveSidebarAutoHide(value))
    },
  }), [autoTheme, manualSkin, ambientEffects, appearance, assistantSettings, assistantSettingsLoaded, avatar, background, bookmarksBackground, bookshelfBackground, checkInBackground, fontPreset, galgameBackground, knowledgeMapBackground, musicBackground, musicEffects, nickname, previewAssistantSettings, readerSettings, reduceMotion, refreshAppearance, refreshAssistantSettings, refreshBackgrounds, refreshProfile, refreshReaderSettings, saveAppearance, saveAssistantSettings, saveBackground, saveProfile, saveReaderSettings, saveShortcuts, setPreviewBackground, shortcuts, sidebarAutoHide, themeSkin])

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>
}

export function usePreferences() {
  const value = useContext(PreferencesContext)
  if (!value) throw new Error('usePreferences must be used inside PreferencesProvider')
  return value
}
