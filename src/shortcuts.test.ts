import { describe, expect, it } from 'vitest'
import { chordFromEvent, DEFAULT_SHORTCUTS, mergedShortcuts, SHORTCUT_DEFINITIONS, validateChord } from './shortcuts'

describe('音乐全局快捷键', () => {
  it('提供播放暂停、上一首和下一首的默认组合键', () => {
    expect(DEFAULT_SHORTCUTS.togglePlayback).toBe('Ctrl+Alt+Space')
    expect(DEFAULT_SHORTCUTS.previousTrack).toBe('Ctrl+Alt+←')
    expect(DEFAULT_SHORTCUTS.nextTrack).toBe('Ctrl+Alt+→')
    expect(SHORTCUT_DEFINITIONS.find(item => item.action === 'togglePlayback')?.scope).toBe('全局')
    expect(SHORTCUT_DEFINITIONS.find(item => item.action === 'previousTrack')?.scope).toBe('全局')
    expect(SHORTCUT_DEFINITIONS.find(item => item.action === 'nextTrack')?.scope).toBe('全局')
  })

  it('旧快捷键配置会保留自定义项并自动补齐音乐快捷键', () => {
    const merged = mergedShortcuts({ newNote: 'Alt+N' })
    expect(merged.newNote).toBe('Alt+N')
    expect(merged.togglePlayback).toBe('Ctrl+Alt+Space')
    expect(merged.previousTrack).toBe('Ctrl+Alt+←')
    expect(merged.nextTrack).toBe('Ctrl+Alt+→')
  })

  it('能从键盘事件记录空格和左右方向键组合', () => {
    const event = (key: string) => ({ key, ctrlKey: true, altKey: true, shiftKey: false, metaKey: false }) as KeyboardEvent
    expect(chordFromEvent(event(' '))).toBe('Ctrl+Alt+Space')
    expect(chordFromEvent(event('ArrowLeft'))).toBe('Ctrl+Alt+←')
    expect(chordFromEvent(event('ArrowRight'))).toBe('Ctrl+Alt+→')
    expect(validateChord('Ctrl+Alt+Space')).toBeNull()
    expect(validateChord('Ctrl+Alt+←')).toBeNull()
    expect(validateChord('Ctrl+Alt+→')).toBeNull()
  })
})
