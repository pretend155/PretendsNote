import { chromium } from 'playwright-core'
import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { extname } from 'node:path'

const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const outputDir = new URL('../artifacts/visual-refresh/', import.meta.url)
await mkdir(outputDir, { recursive: true })

const browser = await chromium.launch({ executablePath: edgePath, headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
const consoleErrors = []
page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
page.on('pageerror', error => consoleErrors.push(error.message))
page.setDefaultTimeout(12_000)

const checks = [
  ['home', '#/', '.home'],
  ['notes', '#/notes', '.notes-page'],
  ['notebooks', '#/notebooks', '.bookshelf-page'],
  ['bookmarks', '#/bookmarks', '.bookmarks-page'],
  ['reader', '#/note/preview-java', '.note-reader-page'],
  ['editor', '#/editor/preview-java', '.editor-page'],
  ['templates', '#/templates', '.templates-page'],
  ['galgame', '#/galgames', '.galgame-library-page'],
  ['galgame-editor', '#/galgame/new', '.galgame-page'],
  ['music', '#/music', '.music-page'],
  ['check-in', '#/check-in', '.checkin-page'],
  ['settings', '#/settings', '.settings-hub-page, .settings-page'],
  ['backgrounds', '#/settings/backgrounds', '.background-settings-page'],
  ['shortcuts', '#/settings/shortcuts', '.shortcut-settings-page'],
  ['trash', '#/trash', '.trash-page'],
]

for (const [name, hash, selector] of checks) {
  await page.goto(`http://127.0.0.1:5173/${hash}`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector(selector)
  await page.waitForTimeout(450)
  const result = await page.evaluate(() => ({
    viewport: [document.documentElement.clientWidth, document.documentElement.clientHeight],
    document: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
    horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    sceneTransform: getComputedStyle(document.querySelector('.tunable-scene-background') ?? document.body, '::before').transform,
    sceneInset: getComputedStyle(document.querySelector('.tunable-scene-background') ?? document.body, '::before').inset,
  }))
  await page.screenshot({ path: fileURLToPath(new URL(`${name}-1440.png`, outputDir)), fullPage: false })
  console.log(JSON.stringify({ page: name, ...result }))
}

for (const [width, height] of [[1280, 800], [1100, 760]]) {
  await page.setViewportSize({ width, height })
  await page.goto('http://127.0.0.1:5173/#/', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.welcome-panel')
  await page.waitForTimeout(450)
  const result = await page.evaluate(() => {
    const hero = document.querySelector('.welcome-panel')
    const scene = document.querySelector('.welcome-slide-layer.current, .welcome-slide-layer.incoming')
    const heroBox = hero?.getBoundingClientRect()
    return {
      horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      hero: heroBox ? [Math.round(heroBox.width), Math.round(heroBox.height)] : null,
      sceneFilter: scene ? getComputedStyle(scene).filter : null,
    }
  })
  await page.screenshot({ path: fileURLToPath(new URL(`home-${width}.png`, outputDir)), fullPage: false })
  console.log(JSON.stringify({ page: `home-${width}`, ...result }))
}

await page.setViewportSize({ width: 1440, height: 900 })
await page.goto('http://127.0.0.1:5173/#/bookmarks', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.bookmark-filter-toggle')
const bookmarkMetrics = await page.evaluate(() => ({
  ticketHeight: Math.round(document.querySelector('.bookmark-ticket')?.getBoundingClientRect().height ?? 0),
  toolbarHeight: Math.round(document.querySelector('.bookmark-toolbar-lite')?.getBoundingClientRect().height ?? 0),
}))
await page.locator('.bookmark-filter-toggle').click()
const advancedFiltersVisible = await page.locator('.bookmark-advanced-filters').isVisible()
await page.locator('.bookmark-filter-toggle').click()
const advancedFiltersClosed = await page.locator('.bookmark-advanced-filters').count() === 0
console.log(JSON.stringify({ page: 'bookmarks-compact-interaction', ...bookmarkMetrics, advancedFiltersVisible, advancedFiltersClosed }))

await page.goto('http://127.0.0.1:5173/#/check-in', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.calendar-paper')
const checkinMetrics = await page.evaluate(() => ({
  heroHeight: Math.round(document.querySelector('.checkin-hero')?.getBoundingClientRect().height ?? 0),
  statsHeight: Math.round(document.querySelector('.checkin-stats')?.getBoundingClientRect().height ?? 0),
  calendarHeight: Math.round(document.querySelector('.calendar-paper')?.getBoundingClientRect().height ?? 0),
  dayHeight: Math.round(document.querySelector('.calendar-grid>div')?.getBoundingClientRect().height ?? 0),
}))
console.log(JSON.stringify({ page: 'check-in-lightweight-layout', ...checkinMetrics }))

await page.locator('.pomodoro-paper').scrollIntoViewIfNeeded()
await page.locator('.pomodoro-reset').click()
const pomodoroBefore = await page.locator('.pomodoro-dial strong').textContent()
await page.locator('.pomodoro-main-control').click()
await page.waitForTimeout(1_100)
const pomodoroRunning = await page.locator('.pomodoro-dial strong').textContent()
await page.locator('.pomodoro-main-control').click()
const pomodoroPaused = await page.locator('.pomodoro-dial strong').textContent()
await page.waitForTimeout(1_100)
const pomodoroStillPaused = await page.locator('.pomodoro-dial strong').textContent()
await page.locator('.pomodoro-mode-switch button').nth(1).click()
const pomodoroBreak = await page.locator('.pomodoro-dial strong').textContent()
await page.locator('.pomodoro-mode-switch button').first().click()
await page.screenshot({ path: fileURLToPath(new URL('check-in-pomodoro-1440.png', outputDir)), fullPage: false })
console.log(JSON.stringify({
  page: 'check-in-pomodoro-interaction',
  selectedTask: await page.locator('.daily-task-row.selected').count(),
  pomodoroBefore,
  pomodoroRunning,
  pomodoroPaused,
  pomodoroStillPaused,
  pomodoroBreak,
  pauseHeld: pomodoroPaused === pomodoroStillPaused,
}))

await page.evaluate(() => localStorage.removeItem('pretend-reader-progress:preview-java'))
await page.goto('http://127.0.0.1:5173/#/note/preview-java', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.note-reader-page')
await page.waitForTimeout(150)
await page.addStyleTag({ content: '.reader-paper{min-height:2200px!important}' })
await page.evaluate(() => { document.querySelector('.page').scrollTop = 0 })
await page.locator('.reader-paper').hover()
await page.mouse.wheel(0, 180)
await page.waitForTimeout(120)
const downTop = await page.locator('.page').evaluate(element => element.scrollTop)
const backTopShownDown = await page.locator('.reader-back-top').count() === 1
const backTopParent = await page.locator('.reader-back-top').evaluate(element => element.parentElement?.tagName)
const backTopPositionDown = await page.locator('.reader-back-top').boundingBox()
await page.mouse.wheel(0, -140)
await page.waitForTimeout(120)
const upTop = await page.locator('.page').evaluate(element => element.scrollTop)
const backTopHiddenUp = await page.locator('.reader-back-top').count() === 0
await page.mouse.wheel(0, 180)
await page.waitForTimeout(120)
const backTopShownAgain = await page.locator('.reader-back-top').count() === 1
const backTopPositionAgain = await page.locator('.reader-back-top').boundingBox()
const backTopPositionStable = Boolean(
  backTopPositionDown && backTopPositionAgain &&
  Math.abs(backTopPositionDown.x - backTopPositionAgain.x) < 1 &&
  Math.abs(backTopPositionDown.y - backTopPositionAgain.y) < 1
)
await page.evaluate(() => { document.querySelector('.page').scrollTop = 680 })
await page.waitForTimeout(120)
await page.locator('.nav-item[href="#/bookmarks"]').click()
await page.waitForSelector('.note-recall-toast')
const savedReaderProgress = await page.evaluate(() => localStorage.getItem('pretend-reader-progress:preview-java'))
const recallTitle = await page.locator('.note-recall-main strong').textContent()
const recallAnimation = await page.locator('.note-recall-toast>i').evaluate(element => getComputedStyle(element).animationDuration)
await page.screenshot({ path: fileURLToPath(new URL('note-recall-toast-1440.png', outputDir)), fullPage: false })
await page.locator('.note-recall-main').click()
await page.waitForSelector('.note-reader-page')
await page.waitForTimeout(250)
const restoredScrollTop = await page.locator('.page').evaluate(element => element.scrollTop)
await page.locator('.nav-item[href="#/bookmarks"]').click()
await page.waitForSelector('.note-recall-toast')
await page.locator('.note-recall-dismiss').click()
const recallDismissed = await page.locator('.note-recall-toast').count() === 0
await page.evaluate(() => { location.hash = '#/note/preview-java' })
await page.waitForSelector('.note-reader-page')
await page.locator('.nav-item[href="#/bookmarks"]').click()
await page.waitForSelector('.note-recall-toast')
await page.evaluate(() => { location.hash = '#/note/preview-cache' })
await page.waitForSelector('.note-reader-page')
const recallClearedByAnotherNote = await page.locator('.note-recall-toast').count() === 0
console.log(JSON.stringify({
  page: 'reader-direction-and-note-recall',
  backTopShownDown,
  backTopHiddenUp,
  backTopShownAgain,
  backTopParent,
  backTopPositionStable,
  backTopPositionDown,
  backTopPositionAgain,
  downTop: Math.round(downTop),
  upTop: Math.round(upTop),
  savedReaderProgress,
  recallTitle,
  recallAnimation,
  restoredScrollTop: Math.round(restoredScrollTop),
  recallDismissed,
  recallClearedByAnotherNote,
}))

await page.goto('http://127.0.0.1:5173/#/settings/backgrounds', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.scene-home')
await page.locator('.scene-home button', { hasText: '调整裁剪' }).click()
await page.waitForSelector('.image-crop-dialog')
await page.locator('.crop-zoom-control input').fill('1.2')
await page.locator('.image-crop-dialog .primary-button').click()
await page.waitForSelector('.image-crop-dialog', { state: 'detached' })
await page.locator('.back-link').click()
await page.goto('http://127.0.0.1:5173/#/', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.home')
const backgroundCropVariables = await page.locator('.home').evaluate(element => ({
  zoom: element.style.getPropertyValue('--scene-zoom'),
  position: element.style.getPropertyValue('--scene-position'),
  transform: getComputedStyle(element, '::before').transform,
}))
console.log(JSON.stringify({ page: 'background-crop-preview', ...backgroundCropVariables }))

const stabilityCases = [
  ['bookmarks-real-background', '#/bookmarks', '.bookmarks-page', process.env.BOOKMARKS_BACKGROUND_PATH],
  ['bookshelf-real-background', '#/notebooks', '.bookshelf-page', process.env.BOOKSHELF_BACKGROUND_PATH],
].filter(([, , , path]) => path)

for (const [name, hash, selector, path] of stabilityCases) {
  const extension = extname(path).toLowerCase()
  const mime = extension === '.webp' ? 'image/webp' : extension === '.jpg' || extension === '.jpeg' ? 'image/jpeg' : 'image/png'
  const dataUrl = `data:${mime};base64,${(await readFile(path)).toString('base64')}`
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`http://127.0.0.1:5173/${hash}`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector(selector)
  await page.addStyleTag({ content: `${selector}>*{visibility:hidden!important}` })
  await page.evaluate(async ({ selector, dataUrl }) => {
    const image = new Image()
    image.src = dataUrl
    await image.decode()
    const element = document.querySelector(selector)
    element?.classList.add('tunable-scene-background')
    element?.style.setProperty('--scene-image', `url("${dataUrl}")`)
    element?.style.setProperty('--scene-opacity', '1')
    element?.style.setProperty('--scene-blur', '0px')
    element?.style.setProperty('--scene-bleed', '0px')
    element?.style.setProperty('--scene-brightness', '100%')
    element?.style.setProperty('--scene-mask-strength', '0')
    element?.style.setProperty('--scene-fit', 'cover')
  }, { selector, dataUrl })
  const samples = []
  for (const delay of [0, 100, 500]) {
    if (delay) await page.waitForTimeout(delay)
    const geometry = await page.evaluate(selector => {
      const element = document.querySelector(selector)
      const style = getComputedStyle(element, '::before')
      return {
        position: style.position,
        top: style.top,
        right: style.right,
        bottom: style.bottom,
        left: style.left,
        width: style.width,
        height: style.height,
        transform: style.transform,
        backgroundSize: style.backgroundSize,
      }
    }, selector)
    const screenshot = await page.locator('.page').screenshot()
    samples.push({ delay, geometry, sha256: createHash('sha256').update(screenshot).digest('hex') })
  }
  console.log(JSON.stringify({ page: name, samples, pixelsStable: new Set(samples.map(sample => sample.sha256)).size === 1 }))
}

console.log(JSON.stringify({ consoleErrors }))
await browser.close()
