import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const outputDir = new URL('../artifacts/anime-ui/', import.meta.url)
await mkdir(outputDir, { recursive: true })

const browser = await chromium.launch({ executablePath: edgePath, headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
const consoleErrors = []
page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
page.on('pageerror', error => consoleErrors.push(error.message))
page.setDefaultTimeout(12_000)

async function open(hash, selector) {
  await page.goto(`http://127.0.0.1:5173/${hash}`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector(selector)
  await page.waitForTimeout(350)
}

const pages = [
  ['notes', '#/notes', '.notes-page'],
  ['bookmarks', '#/bookmarks', '.bookmarks-page'],
  ['galgames', '#/galgames', '.galgame-library-page'],
  ['music', '#/music', '.music-page'],
  ['settings', '#/settings', '.settings-hub-page, .settings-page'],
  ['backgrounds', '#/settings/backgrounds', '.background-settings-page'],
]

for (const [name, hash, selector] of pages) {
  await open(hash, selector)
  const metrics = await page.evaluate(() => ({
    nativeSelects: document.querySelectorAll('select').length,
    animeSelects: document.querySelectorAll('.anime-select').length,
    horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  }))
  console.log(JSON.stringify({ page: name, ...metrics }))
}

await open('#/notes', '.notes-page')
const firstSelect = page.locator('.anime-select-trigger').first()
const originalLabel = (await firstSelect.textContent())?.trim()
await firstSelect.click()
await page.waitForSelector('body > .anime-select-popup')
const dropdownMetrics = await page.locator('body > .anime-select-popup').evaluate(element => {
  const box = element.getBoundingClientRect()
  return {
    role: element.getAttribute('role'),
    optionCount: element.querySelectorAll('[role="option"]').length,
    selectedCount: element.querySelectorAll('[role="option"][aria-selected="true"]').length,
    insideViewport: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight,
  }
})
await page.screenshot({ path: fileURLToPath(new URL('notes-dropdown-1440.png', outputDir)), fullPage: false })
await firstSelect.press('ArrowDown')
await firstSelect.press('Enter')
const changedLabel = (await firstSelect.textContent())?.trim()
await firstSelect.click()
await firstSelect.press('Escape')
const escapeClosed = await page.locator('body > .anime-select-popup').count() === 0
console.log(JSON.stringify({ page: 'dropdown-interaction', originalLabel, changedLabel, escapeClosed, ...dropdownMetrics }))

await open('#/galgames', '.galgame-library-page')
if (await page.locator('.galgame-library-card').count() === 0) {
  await page.evaluate(() => {
    document.querySelector('.galgame-empty')?.remove()
    const grid = document.createElement('section')
    grid.className = 'galgame-card-grid'
    grid.innerHTML = `<button class="galgame-library-card" style="--card-order:0">
      <div class="galgame-poster">
        <span class="galgame-poster-media"><span class="galgame-poster-fallback"><strong>SP</strong></span></span>
        <span class="bookmark-status">已通关</span><span class="galgame-poster-shade"></span>
        <span class="galgame-hover-title"><small>Visual archive</small><strong>Summer Pockets</strong></span>
      </div>
      <div class="galgame-ticket"><h2>Summer Pockets</h2><p>サマーポケッツ</p><p class="galgame-publisher-line">Key / Visual Arts</p>
        <div class="galgame-stat-stamps"><span>★ 9.5 / 10</span><span>◷ 32 小时</span><span>2026-08-01</span></div>
        <span class="galgame-open-cue">进入档案 ↗</span>
      </div></button>`
    document.querySelector('.galgame-library-page')?.append(grid)
  })
}
const card = page.locator('.galgame-library-card').first()
const galgameCardCount = await card.count()
let galgameHover = { cardCount: galgameCardCount }
if (galgameCardCount) {
  await card.hover({ position: { x: 70, y: 100 } })
  await page.waitForTimeout(260)
  galgameHover = await card.evaluate(element => {
    const media = element.querySelector('.galgame-poster-media')
    const shade = element.querySelector('.galgame-poster-shade')
    const cue = element.querySelector('.galgame-open-cue')
    return {
      cardCount: 1,
      cardBox: [element.getBoundingClientRect().width, element.getBoundingClientRect().height],
      posterBox: media?.parentElement ? [media.parentElement.getBoundingClientRect().width, media.parentElement.getBoundingClientRect().height] : null,
      ticketBox: element.querySelector('.galgame-ticket') ? [element.querySelector('.galgame-ticket').getBoundingClientRect().width, element.querySelector('.galgame-ticket').getBoundingClientRect().height] : null,
      ticketText: element.querySelector('.galgame-ticket')?.textContent,
      cardTransform: getComputedStyle(element).transform,
      mediaTransform: media ? getComputedStyle(media).transform : null,
      shadeOpacity: shade ? getComputedStyle(shade).opacity : null,
      cueOpacity: cue ? getComputedStyle(cue).opacity : null,
      shiftX: getComputedStyle(element).getPropertyValue('--galgame-shift-x').trim(),
    }
  })
  await page.screenshot({ path: fileURLToPath(new URL('galgame-hover-1440.png', outputDir)), fullPage: false })
}
console.log(JSON.stringify({ page: 'galgame-hover', ...galgameHover }))

await open('#/editor/preview-java', '.editor-page')
await page.locator('.editor-more .icon-button').click()
await page.waitForSelector('.editor-more-menu')
await page.screenshot({ path: fileURLToPath(new URL('editor-menu-1440.png', outputDir)), fullPage: false })
const menuMetrics = await page.locator('.editor-more-menu').evaluate(element => ({
  width: Math.round(element.getBoundingClientRect().width),
  rowBorders: [...element.querySelectorAll('button')].map(button => getComputedStyle(button).borderStyle),
  overflowViewport: element.getBoundingClientRect().right > innerWidth,
}))
console.log(JSON.stringify({ page: 'editor-menu', ...menuMetrics }))

for (const width of [1280, 1100]) {
  await page.setViewportSize({ width, height: 760 })
  await open('#/galgames', '.galgame-library-page')
  const responsive = await page.evaluate(() => ({
    horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    filterWidth: Math.round(document.querySelector('.galgame-filter-panel')?.getBoundingClientRect().width ?? 0),
    filterHeight: Math.round(document.querySelector('.galgame-filter-panel')?.getBoundingClientRect().height ?? 0),
  }))
  console.log(JSON.stringify({ page: `galgames-${width}`, ...responsive }))
}

console.log(JSON.stringify({ consoleErrors }))
await browser.close()
