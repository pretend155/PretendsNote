export type ShortcutAction =
  | 'newNote'
  | 'saveNote'
  | 'quickOpen'
  | 'findNote'
  | 'commandPalette'
  | 'openSettings'
  | 'bold'
  | 'italic'
  | 'link'

export type ShortcutMap = Record<ShortcutAction, string>

export const DEFAULT_SHORTCUTS: ShortcutMap = {
  newNote: 'Ctrl+N',
  saveNote: 'Ctrl+S',
  quickOpen: 'Ctrl+P',
  findNote: 'Ctrl+F',
  commandPalette: 'Ctrl+Shift+P',
  openSettings: 'Ctrl+,',
  bold: 'Ctrl+B',
  italic: 'Ctrl+I',
  link: 'Ctrl+K',
}

export const SHORTCUT_DEFINITIONS: Array<{
  action: ShortcutAction
  name: string
  description: string
  scope: '全局' | '编辑器'
}> = [
  { action: 'newNote', name: '新建空白笔记', description: '直接进入一张新纸页', scope: '全局' },
  { action: 'quickOpen', name: '快速打开笔记', description: '在标题索引中查找', scope: '全局' },
  { action: 'commandPalette', name: '命令面板', description: '搜索当前可用操作', scope: '全局' },
  { action: 'openSettings', name: '打开设置', description: '整理书房偏好', scope: '全局' },
  { action: 'saveNote', name: '保存当前笔记', description: '安全写入 Markdown', scope: '编辑器' },
  { action: 'findNote', name: '当前笔记查找', description: '定位正文文字', scope: '编辑器' },
  { action: 'bold', name: '粗体', description: '为选中文字添加粗体', scope: '编辑器' },
  { action: 'italic', name: '斜体', description: '为选中文字添加斜体', scope: '编辑器' },
  { action: 'link', name: '链接', description: '插入 Markdown 链接', scope: '编辑器' },
]

const keyNames: Record<string, string> = {
  ' ': 'Space',
  Escape: 'Esc',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
}

export function chordFromEvent(event: KeyboardEvent): string | null {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return null
  const key = keyNames[event.key] || (event.key.length === 1 ? event.key.toUpperCase() : event.key)
  return [event.ctrlKey && 'Ctrl', event.altKey && 'Alt', event.shiftKey && 'Shift', event.metaKey && 'Meta', key].filter(Boolean).join('+')
}

export function validateChord(chord: string | null): string | null {
  if (!chord) return '请同时按下修饰键和一个普通按键。'
  if (chord.includes('Meta+')) return '不支持 Windows 键组合。'
  if (!chord.startsWith('Ctrl+') && !chord.startsWith('Alt+')) return '快捷键必须包含 Ctrl 或 Alt。'
  if (chord.toLowerCase() === 'alt+f4') return 'Alt+F4 是系统关闭窗口快捷键，不能覆盖。'
  return null
}

export function mergedShortcuts(bindings?: Record<string, string>): ShortcutMap {
  return { ...DEFAULT_SHORTCUTS, ...(bindings || {}) }
}

