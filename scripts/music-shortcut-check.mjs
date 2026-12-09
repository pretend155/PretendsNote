import { chromium } from 'playwright-core'

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const errors = []
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
page.on('pageerror', error => errors.push(error.message))

async function checkRoute(hash, key) {
  await page.goto(`http://127.0.0.1:5173/${hash}`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.app')
  await page.evaluate(() => {
    window.__musicShortcutEvents = []
    window.addEventListener('keydown', event => {
      if (event.ctrlKey && event.altKey && (event.key === ' ' || event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        queueMicrotask(() => window.__musicShortcutEvents.push({ key: event.key, prevented: event.defaultPrevented }))
      }
    })
  })
  await page.keyboard.press(key)
  await page.waitForTimeout(30)
  return page.evaluate(() => window.__musicShortcutEvents.at(-1))
}

const homeNext = await checkRoute('#/', 'Control+Alt+ArrowRight')
const homeToggle = await checkRoute('#/', 'Control+Alt+Space')
const notesPrevious = await checkRoute('#/notes', 'Control+Alt+ArrowLeft')
const editorNext = await checkRoute('#/editor/preview-java', 'Control+Alt+ArrowRight')

await page.goto('http://127.0.0.1:5173/#/settings/shortcuts', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.shortcut-settings-page')
const shortcutRows = await page.locator('.shortcut-group').first().locator('article').evaluateAll(rows => rows
  .filter(row => row.textContent?.includes('播放 / 暂停') || row.textContent?.includes('播放上一首') || row.textContent?.includes('播放下一首'))
  .map(row => ({ name: row.querySelector('strong')?.textContent, chord: row.querySelector('button')?.textContent })))

const nextRow = page.locator('.shortcut-group').first().locator('article', { hasText: '播放下一首' })
await nextRow.locator('button').click()
await page.keyboard.press('Control+Alt+PageDown')
const customChord = await nextRow.locator('button').textContent()
const previousRow = page.locator('.shortcut-group').first().locator('article', { hasText: '播放上一首' })
await previousRow.locator('button').click()
await page.keyboard.press('Control+Alt+PageDown')
const conflictMessage = await page.locator('.shortcut-error').textContent()
await page.keyboard.press('Escape')
await page.locator('.shortcut-savebar .primary-button').click()
await page.locator('.nav-item[href="#/"]').click()
await page.waitForSelector('.home')
await page.evaluate(() => {
  window.__customMusicShortcut = null
  window.addEventListener('keydown', event => {
    if (event.key === 'PageDown' && event.ctrlKey && event.altKey) {
      queueMicrotask(() => { window.__customMusicShortcut = { prevented: event.defaultPrevented } })
    }
  })
})
await page.keyboard.press('Control+Alt+PageDown')
await page.waitForTimeout(30)
const customTrigger = await page.evaluate(() => window.__customMusicShortcut)

await page.keyboard.press('Control+Shift+P')
await page.waitForSelector('.index-drawer')
await page.locator('.index-drawer-search input').fill('播放 / 暂停')
const paletteResult = await page.locator('.index-drawer-results [role="option"]').first().textContent()

console.log(JSON.stringify({ homeToggle, homeNext, notesPrevious, editorNext, shortcutRows, customChord, conflictMessage, customTrigger, paletteResult, errors }))
await browser.close()
