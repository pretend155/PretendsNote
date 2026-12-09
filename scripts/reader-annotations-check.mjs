import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'

const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 620 } })
const output = 'E:\\Notes\\artifacts\\reader-annotations-review'
await mkdir(output, { recursive: true })
const errors = []
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
page.on('pageerror', error => errors.push(error.message))

await page.goto('http://127.0.0.1:5173/#/note/preview-java', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.reader-markdown p')
await page.getByRole('button', { name: '展开批注笔袋' }).click()
await page.waitForSelector('.reader-annotation-tools')
const floatingBeforeScroll = await page.evaluate(() => ({
  scrollTop: document.querySelector('.page')?.scrollTop || 0,
  fabTop: document.querySelector('.reader-annotation-fab')?.getBoundingClientRect().top,
  toolsTop: document.querySelector('.reader-annotation-tools')?.getBoundingClientRect().top,
}))
await page.evaluate(() => document.querySelector('.page')?.scrollTo(0, 220))
await page.waitForTimeout(120)
const floatingAfterScroll = await page.evaluate(() => ({
  scrollTop: document.querySelector('.page')?.scrollTop || 0,
  fabTop: document.querySelector('.reader-annotation-fab')?.getBoundingClientRect().top,
  toolsTop: document.querySelector('.reader-annotation-tools')?.getBoundingClientRect().top,
}))
await page.getByRole('button', { name: /画笔/ }).click()

const paragraph = page.locator('.reader-markdown p').first()
const rect = await paragraph.boundingBox()
if (!rect) throw new Error('Reader paragraph was not measurable')
const heading = page.locator('.reader-markdown h2, .reader-markdown h3').first()
const headingRect = await heading.boundingBox()
if (!headingRect) throw new Error('Reader heading was not measurable')
// Start in the empty gap after the paragraph, then cross into the next content
// block. This deliberately exercises real free-page drawing rather than the old
// block-only hit test that passed synthetic-event checks but failed for users.
await page.mouse.move(rect.x + rect.width * .22, rect.y + rect.height + Math.max(6, (headingRect.y - rect.y - rect.height) * .35))
await page.mouse.down()
await page.mouse.move(rect.x + rect.width * .43, headingRect.y + 4, { steps: 10 })
await page.mouse.move(rect.x + rect.width * .67, headingRect.y + headingRect.height * .65, { steps: 10 })
await page.mouse.up()
await page.waitForTimeout(120)

await page.getByRole('button', { name: /旁注/ }).click()
const commentTarget = page.locator('.reader-markdown li').first()
await commentTarget.evaluate(node => {
  const selection = window.getSelection()
  const range = document.createRange()
  // Browser list selections commonly end on the LI boundary rather than on a
  // text node. This reproduces the real desktop failure reported by the user.
  range.selectNodeContents(node)
  selection?.removeAllRanges()
  selection?.addRange(range)
  node.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
})
await page.waitForSelector('.reader-selection-tools')
await page.getByRole('button', { name: '添加旁注' }).click()
await page.getByPlaceholder('写下理解、疑问或联想…').fill('并发问题的核心，需要结合线程池边界理解。')
await page.getByRole('button', { name: '保存旁注' }).click()
await page.waitForTimeout(120)

await page.waitForSelector('.reader-annotation-pin')
await page.getByRole('button', { name: '查看旁注 1' }).click()
await page.waitForSelector('.reader-annotation-comment-card')
await page.waitForTimeout(260)
await page.screenshot({ path: `${output}\\comment-pin.png`, fullPage: true })

const afterCreate = await page.evaluate(() => {
  const saved = JSON.parse(localStorage.getItem('pretend-reader-annotations:preview-java') || '{}')
  const pinRect = document.querySelector('.reader-annotation-pin')?.getBoundingClientRect()
  const highlightRects = Array.from(document.querySelectorAll('.reader-annotation-layer rect')).map(node => node.getBoundingClientRect())
  const finalHighlightRect = highlightRects.at(-1)
  return {
    count: saved.annotations?.length || 0,
    paths: document.querySelectorAll('.reader-annotation-layer path').length,
    highlights: document.querySelectorAll('.reader-annotation-layer rect').length,
    pins: document.querySelectorAll('.reader-annotation-pin').length,
    commentCard: Boolean(document.querySelector('.reader-annotation-comment-card')),
    pinClearOfText: Boolean(pinRect && finalHighlightRect && pinRect.bottom <= finalHighlightRect.top + 1),
    canvas: Boolean(document.querySelector('canvas')),
  }
})

await page.getByTitle('撤销').click()
const afterUndo = await page.evaluate(() => JSON.parse(localStorage.getItem('pretend-reader-annotations:preview-java') || '{}').annotations?.length || 0)
await page.getByTitle('重做').click()
const afterRedo = await page.evaluate(() => JSON.parse(localStorage.getItem('pretend-reader-annotations:preview-java') || '{}').annotations?.length || 0)
await page.getByTitle('批注目录').click()
await page.waitForSelector('.reader-annotation-list')
await page.waitForTimeout(320)
await page.screenshot({ path: `${output}\\annotations.png`, fullPage: true })

await page.setViewportSize({ width: 1100, height: 760 })
await page.waitForTimeout(250)
const afterResize = await page.evaluate(() => ({
  pathVisible: Boolean(document.querySelector('.reader-annotation-layer path')?.getBoundingClientRect().width),
  highlightVisible: Boolean(document.querySelector('.reader-annotation-layer rect')?.getBoundingClientRect().width),
  horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  fabFixed: getComputedStyle(document.querySelector('.reader-annotation-fab')).position === 'fixed',
}))

await page.reload({ waitUntil: 'domcontentloaded' })
await page.waitForSelector('.reader-markdown')
const afterReload = await page.evaluate(() => ({
  stored: JSON.parse(localStorage.getItem('pretend-reader-annotations:preview-java') || '{}').annotations?.length || 0,
  rendered: document.querySelectorAll('.reader-annotation-layer [data-annotation-id]').length,
}))

if (afterCreate.count !== 2 || afterCreate.paths < 1 || afterCreate.highlights < 1 || afterCreate.pins !== 1 || !afterCreate.commentCard || !afterCreate.pinClearOfText) throw new Error(`Annotations were not created cleanly: ${JSON.stringify(afterCreate)}`)
if (floatingAfterScroll.scrollTop <= floatingBeforeScroll.scrollTop || Math.abs(floatingAfterScroll.fabTop - floatingBeforeScroll.fabTop) > 1 || Math.abs(floatingAfterScroll.toolsTop - floatingBeforeScroll.toolsTop) > 1) throw new Error(`Floating annotation controls moved with the article: ${JSON.stringify({ floatingBeforeScroll, floatingAfterScroll })}`)
if (afterUndo !== 1 || afterRedo !== 2) throw new Error(`Undo/redo failed: ${afterUndo}/${afterRedo}`)
if (!afterResize.pathVisible || !afterResize.highlightVisible || afterResize.horizontalOverflow || !afterResize.fabFixed) throw new Error(`Responsive annotation layout failed: ${JSON.stringify(afterResize)}`)
if (afterReload.stored !== 2 || afterReload.rendered < 2) throw new Error(`Persistence failed: ${JSON.stringify(afterReload)}`)
if (errors.length) throw new Error(`Browser errors: ${errors.join(' | ')}`)

console.log(JSON.stringify({ afterCreate, afterUndo, afterRedo, afterResize, afterReload, errors }))
await browser.close()
