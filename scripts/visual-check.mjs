import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'

const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const outputDir = new URL('../artifacts/visual-check/', import.meta.url)
await mkdir(outputDir, { recursive: true })

const browser = await chromium.launch({ executablePath: edgePath, headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
const consoleErrors = []
page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
page.on('pageerror', error => consoleErrors.push(error.message))

const checks = [
  { name: 'home', hash: '#/', selector: '.welcome-panel', inspect: () => page.locator('.note-card').count() },
  { name: 'notes', hash: '#/notes', selector: '.filter-panel', inspect: () => page.locator('.note-card').count() },
  { name: 'notes-timeline', hash: '#/notes', selector: '.filter-panel', action: async () => { await page.getByRole('button', { name: '时间归档' }).click() }, inspect: () => page.locator('.note-timeline-entry').count() },
  { name: 'notebooks', hash: '#/notebooks', selector: '.bookshelf-page', inspect: () => page.locator('.notebook-book').count() },
  { name: 'bookmarks', hash: '#/bookmarks', selector: '.bookmarks-page', inspect: () => page.locator('.bookmark-ticket').count() },
  { name: 'notebook-directory', hash: `#/notebooks/${encodeURIComponent('学习笔记')}`, selector: '.notebook-directory-page', inspect: () => page.locator('.directory-groups article').count() },
  { name: 'note-reader', hash: '#/note/preview-java', selector: '.note-reader-page', inspect: () => page.locator('.reader-paper').count() },
  { name: 'templates', hash: '#/templates', selector: '.templates-page', inspect: () => page.locator('.template-preview').count() },
  { name: 'editor', hash: '#/editor/preview-java', selector: '.editor-workspace', inspect: () => page.locator('.source-pane, .preview-pane').count() },
  { name: 'galgame', hash: '#/galgames', selector: '.galgame-filter-panel', inspect: () => page.locator('.galgame-library-card').count() },
  { name: 'galgame-editor', hash: '#/galgame/new', selector: '.galgame-form', inspect: () => page.locator('.galgame-form input').count() },
  { name: 'galgame-character-editor', hash: '#/galgame/new', selector: '.detail-tabs', action: async () => { await page.getByRole('button', { name: '喜爱角色' }).click(); await page.getByRole('button', { name: '添加角色' }).click() }, inspect: () => page.locator('.character-edit-card').count() },
  { name: 'music-room', hash: '#/music', selector: '.music-room-grid', inspect: () => page.locator('.music-library-panel, .record-player-panel, .lyrics-panel').count() },
  { name: 'check-in', hash: '#/check-in', selector: '.checkin-page', inspect: () => page.locator('.checkin-dashboard').count() },
  { name: 'settings', hash: '#/settings', selector: '.settings-hub-page', inspect: () => page.locator('.settings-entry-card, .shortcut-settings-entry').count() },
  { name: 'music-settings', hash: '#/settings/backgrounds', selector: '.music-disc-settings', inspect: () => page.locator('.scene-setting-card').count() },
  { name: 'shortcut-settings', hash: '#/settings/shortcuts', selector: '.shortcut-settings-page', inspect: () => page.locator('.shortcut-group article').count() },
  { name: 'trash-notes', hash: '#/trash', selector: '.trash-kind-tabs', inspect: () => page.locator('.trash-kind-tabs button').count() },
  { name: 'trash-music', hash: '#/trash', selector: '.trash-kind-tabs', action: async () => { await page.getByRole('button', { name: /音乐/ }).click() }, inspect: () => page.locator('.trash-empty').count() },
]

for (const check of checks) {
  await page.goto(`http://127.0.0.1:5173/${check.hash}`)
  await page.waitForSelector(check.selector)
  if (check.action) await check.action()
  await page.waitForTimeout(650)
  await page.screenshot({ path: new URL(`${check.name}.png`, outputDir).pathname.slice(1), fullPage: true })
  const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
  console.log(JSON.stringify({ page: check.name, elements: await check.inspect(), horizontalOverflow }))
}

await page.setViewportSize({ width: 1280, height: 800 })
await page.goto('http://127.0.0.1:5173/#/music')
await page.waitForSelector('.music-room-grid')
await page.screenshot({ path: new URL('music-room-1280.png', outputDir).pathname.slice(1), fullPage: true })
console.log(JSON.stringify({ page: 'music-room-1280', horizontalOverflow: await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth) }))
const modeButton = page.locator('.play-mode-cycle')
const modeBefore = await modeButton.getAttribute('aria-label')
await modeButton.click()
const modeAfter = await modeButton.getAttribute('aria-label')
console.log(JSON.stringify({ page: 'music-mode-cycle', changed: modeBefore !== modeAfter }))
const miniPlayerToggle = page.locator('.music-mini-toggle')
await miniPlayerToggle.click()
const miniDisabled = await page.evaluate(() => localStorage.getItem('pretends-note-mini-player-enabled') === 'false')
await miniPlayerToggle.click()
const miniEnabled = await page.evaluate(() => localStorage.getItem('pretends-note-mini-player-enabled') === 'true')
console.log(JSON.stringify({ page: 'music-mini-player-toggle', disabled: miniDisabled, enabled: miniEnabled }))
await page.getByRole('button', { name: '打开曲库' }).click()
await page.waitForSelector('.music-collection.open')
await page.waitForTimeout(400)
await page.screenshot({ path: new URL('music-room-library-open.png', outputDir).pathname.slice(1), fullPage: true })
console.log(JSON.stringify({ page: 'music-room-library-open', drawerVisible: await page.locator('.music-collection.open').isVisible() }))
await page.getByRole('button', { name: '新增歌单' }).click()
console.log(JSON.stringify({ page: 'music-playlist-inline-create', inputVisible: await page.getByPlaceholder('输入歌单名称').isVisible() }))

console.log(JSON.stringify({ consoleErrors }))
await browser.close()
