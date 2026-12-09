import { chromium } from 'playwright-core'

const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const browser = await chromium.launch({ executablePath: edgePath, headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const errors = []
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
page.on('pageerror', error => errors.push(error.message))
page.setDefaultTimeout(10_000)

await page.goto('http://127.0.0.1:5173/#/editor/preview-java', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.editor-page textarea')
await page.locator('.editor-page textarea').focus()
const editorFocusedBefore = await page.evaluate(() => document.activeElement?.tagName)
await page.locator('.nav-item[href="#/notes"]').click()
await page.waitForSelector('.notes-page .note-card')
const editorReleased = await page.evaluate(() => ({
  activeTag: document.activeElement?.tagName,
  selectedText: getSelection()?.toString() ?? '',
}))

const firstCard = page.locator('.note-card').first()
const firstBox = await firstCard.boundingBox()
await page.locator('.search-box input').focus()
await page.evaluate(() => {
  const target = document.querySelector('.page-heading h1')?.firstChild
  if (!target) return
  const range = document.createRange()
  range.selectNodeContents(target)
  const selection = getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
})
await page.mouse.move(firstBox.x + firstBox.width / 2, firstBox.y + firstBox.height / 2)
await page.mouse.down()
const cardPointerDownReleased = await page.evaluate(() => ({
  activeTag: document.activeElement?.tagName,
  selectedText: getSelection()?.toString() ?? '',
}))
await page.mouse.up()
await page.waitForSelector('.note-reader-page')
const firstImmediateNavigation = locationHash(await page.evaluate(() => location.hash))

const readerSelectable = await page.locator('.reader-paper p').first().evaluate(element => {
  const range = document.createRange()
  range.selectNodeContents(element)
  const selection = getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
  return {
    selectedLength: selection?.toString().length ?? 0,
    userSelect: getComputedStyle(element).userSelect,
  }
})
await page.locator('.reader-back').click()
await page.waitForSelector('.notes-page .note-card')
const readerReleased = await page.evaluate(() => ({
  activeTag: document.activeElement?.tagName,
  selectedText: getSelection()?.toString() ?? '',
}))
await page.locator('.note-card').nth(1).click()
await page.waitForSelector('.note-reader-page')
const secondImmediateNavigation = locationHash(await page.evaluate(() => location.hash))

await page.locator('.nav-item[href="#/notebooks"]').click()
await page.waitForSelector('.bookshelf-page')
const navMetrics = await page.locator('.nav-item[href="#/galgames"]').evaluate(element => ({
  userSelect: getComputedStyle(element).userSelect,
  cursor: getComputedStyle(element).cursor,
  draggable: element.getAttribute('draggable'),
  childPointerEvents: getComputedStyle(element.querySelector('span')).pointerEvents,
}))

console.log(JSON.stringify({
  editorFocusedBefore,
  editorReleased,
  cardPointerDownReleased,
  firstImmediateNavigation,
  readerSelectable,
  readerReleased,
  secondImmediateNavigation,
  navMetrics,
  errors,
}))
await browser.close()

function locationHash(hash) {
  return hash.startsWith('#/note/') ? hash : `unexpected:${hash}`
}
