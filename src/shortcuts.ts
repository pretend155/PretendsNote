export type ShortcutAction =
  | 'newNote'
  | 'saveNote'
  | 'quickOpen'
  | 'findNote'
  | 'commandPalette'
  | 'openSettings'
  | 'togglePlayback'
  | 'previousTrack'
  | 'nextTrack'
  | 'bold'
  | 'italic'
  | 'link'
  | 'strikethrough'
  | 'inlineCode'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'quote'
  | 'bulletList'
  | 'orderedList'
  | 'taskList'
  | 'codeBlock'
  | 'horizontalRule'
  | 'table'

export type ShortcutMap = Record<ShortcutAction, string>

export const DEFAULT_SHORTCUTS: ShortcutMap = {
  newNote: 'Ctrl+N',
  saveNote: 'Ctrl+S',
  quickOpen: 'Ctrl+P',
  findNote: 'Ctrl+F',
  commandPalette: 'Ctrl+Shift+P',
  openSettings: 'Ctrl+,',
  togglePlayback: 'Ctrl+Alt+Space',
  previousTrack: 'Ctrl+Alt+←',
  nextTrack: 'Ctrl+Alt+→',
  bold: 'Ctrl+B',
  italic: 'Ctrl+I',
  link: 'Ctrl+K',
  strikethrough: 'Ctrl+Shift+X',
  inlineCode: 'Ctrl+Alt+C',
  heading1: 'Ctrl+Alt+1',
  heading2: 'Ctrl+Alt+2',
  heading3: 'Ctrl+Alt+3',
  quote: 'Ctrl+Shift+.',
  bulletList: 'Ctrl+Shift+8',
  orderedList: 'Ctrl+Shift+7',
  taskList: 'Ctrl+Alt+L',
  codeBlock: 'Ctrl+Shift+C',
  horizontalRule: 'Ctrl+Alt+H',
  table: 'Ctrl+Alt+T',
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
  { action: 'togglePlayback', name: '播放 / 暂停', description: '切换当前歌曲的播放状态', scope: '全局' },
  { action: 'previousTrack', name: '播放上一首', description: '切换到当前队列的上一首歌曲', scope: '全局' },
  { action: 'nextTrack', name: '播放下一首', description: '切换到当前队列的下一首歌曲', scope: '全局' },
  { action: 'saveNote', name: '保存当前笔记', description: '安全写入 Markdown', scope: '编辑器' },
  { action: 'findNote', name: '当前笔记查找', description: '定位正文文字', scope: '编辑器' },
  { action: 'bold', name: '粗体', description: '为选中文字添加粗体', scope: '编辑器' },
  { action: 'italic', name: '斜体', description: '为选中文字添加斜体', scope: '编辑器' },
  { action: 'link', name: '链接', description: '插入 Markdown 链接', scope: '编辑器' },
  { action: 'strikethrough', name: '删除线', description: '为选中文字添加删除线', scope: '编辑器' },
  { action: 'inlineCode', name: '行内代码', description: '为选中文字添加代码标记', scope: '编辑器' },
  { action: 'heading1', name: '一级标题', description: '将当前行设为一级标题', scope: '编辑器' },
  { action: 'heading2', name: '二级标题', description: '将当前行设为二级标题', scope: '编辑器' },
  { action: 'heading3', name: '三级标题', description: '将当前行设为三级标题', scope: '编辑器' },
  { action: 'quote', name: '引用', description: '将当前行设为引用', scope: '编辑器' },
  { action: 'bulletList', name: '无序列表', description: '为选中行添加无序列表', scope: '编辑器' },
  { action: 'orderedList', name: '有序列表', description: '为选中行添加有序列表', scope: '编辑器' },
  { action: 'taskList', name: '任务列表', description: '为选中行添加任务复选框', scope: '编辑器' },
  { action: 'codeBlock', name: '代码块', description: '插入 Markdown 代码块', scope: '编辑器' },
  { action: 'horizontalRule', name: '分隔线', description: '插入 Markdown 分隔线', scope: '编辑器' },
  { action: 'table', name: '表格', description: '插入两列表格模板', scope: '编辑器' },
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
