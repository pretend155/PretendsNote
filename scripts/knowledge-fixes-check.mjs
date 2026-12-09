import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'

const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const output = 'E:\\Notes\\artifacts\\knowledge-fixes-check'
await mkdir(output, { recursive: true })

const browser = await chromium.launch({ executablePath: edgePath, headless: true })
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
const errors = []
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
page.on('pageerror', error => errors.push(error.message))

await page.goto('http://127.0.0.1:5173/#/knowledge-maps', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.knowledge-map-card')
await page.locator('[title="编辑地图资料"]').click()
await page.waitForSelector('.knowledge-edit-dialog')
const dialog = await page.locator('.knowledge-edit-dialog').boundingBox()
const footer = await page.locator('.knowledge-edit-dialog > footer').boundingBox()
await page.screenshot({ path: `${output}\\edit-dialog.png` })

await page.locator('.knowledge-dialog-close').click()
await page.goto('http://127.0.0.1:5173/#/bookmarks', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.bookmarks-page')
await page.locator('.bookmarks-page').evaluate(element => {
  element.classList.add('tunable-scene-background')
  element.style.setProperty('--scene-image', 'url("/assets/welcome-hero-default.png")')
  element.style.setProperty('--scene-fit', 'cover')
  element.style.setProperty('--scene-opacity', '1')
  element.style.setProperty('--scene-blur', '0px')
  element.style.setProperty('--scene-brightness', '1')
  element.style.setProperty('--scene-mask', '255,255,255')
  element.style.setProperty('--scene-mask-strength', '.18')
})
await page.locator('.sidebar-top-collapse').click()
await page.waitForTimeout(300)
const sidebarBoundary = await page.evaluate(() => {
  const sidebar = document.querySelector('.sidebar')
  const style = getComputedStyle(sidebar)
  return { borderRightColor: style.borderRightColor, boxShadow: style.boxShadow, width: sidebar.getBoundingClientRect().width }
})
await page.screenshot({ path: `${output}\\bookmark-collapsed.png` })

await page.evaluate(() => {
  window.__loadingInsertions = 0
  window.__loadingObserver = new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) {
      if (node.nodeType === 1 && (node.matches?.('.knowledge-loading') || node.querySelector?.('.knowledge-loading'))) window.__loadingInsertions++
    }
  })
  window.__loadingObserver.observe(document.querySelector('.page'), { childList: true, subtree: true })
})
await page.locator('.nav-item[href="#/knowledge-maps"]').click()
await page.waitForSelector('.knowledge-map-card')
await page.locator('.knowledge-map-card').first().click()
await page.waitForSelector('.knowledge-editor')
await page.waitForTimeout(800)
const loadingInsertions = await page.evaluate(() => { window.__loadingObserver.disconnect(); return window.__loadingInsertions })
const photoToolVisible = await page.getByRole('button', { name: '照片' }).isVisible()
const initialNodeCount = await page.locator('.react-flow__node').count()
await page.locator('.react-flow__node-knowledge').first().click()
await page.keyboard.press('Tab')
await page.waitForTimeout(100)
const afterTabNodeCount = await page.locator('.react-flow__node').count()
await page.keyboard.press('Control+z')
await page.waitForTimeout(100)
const afterUndoNodeCount = await page.locator('.react-flow__node').count()
await page.screenshot({ path: `${output}\\editor-reliability.png` })

console.log(JSON.stringify({ dialog, footer, sidebarBoundary, loadingInsertions, photoToolVisible, initialNodeCount, afterTabNodeCount, afterUndoNodeCount, errors }, null, 2))
await browser.close()
