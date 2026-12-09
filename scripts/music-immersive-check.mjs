import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const output = 'E:\\Notes\\artifacts\\music-immersive-review'
await mkdir(output, { recursive: true })
const errors = []

for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 800 }, { width: 1024, height: 720 }]) {
  const page = await browser.newPage({ viewport })
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('http://127.0.0.1:5173/#/music', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.record-visual')
  await page.waitForTimeout(1100)

  const layout = await page.evaluate(() => {
    const rect = selector => document.querySelector(selector)?.getBoundingClientRect()
    const record = rect('.record-visual')
    const lyrics = rect('.lyrics-panel')
    const dock = rect('.player-dock')
    const overlap = (a, b) => Boolean(a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)
    return {
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      recordVisible: Boolean(record && record.width > 140 && record.height > 150),
      lyricsVisible: Boolean(lyrics && lyrics.width > 230 && lyrics.height > 200),
      dockInsideViewport: Boolean(dock && dock.left >= 0 && dock.right <= innerWidth && dock.bottom <= innerHeight),
      recordLyricsOverlap: overlap(record, lyrics),
      fullScreenEffectCanvas: Boolean(document.querySelector('.music-particle-field')),
      toneArmVisible: Boolean(rect('.turntable-needle')?.width),
    }
  })

  await page.screenshot({ path: `${output}\\music-${viewport.width}x${viewport.height}.png`, fullPage: true })
  console.log(JSON.stringify({ viewport, layout }))

  if (viewport.width === 1440) {
    await page.waitForTimeout(3300)
    const idleBeforeWake = await page.locator('.player-dock').evaluate(node => ({ idle: node.classList.contains('is-idle'), opacity: getComputedStyle(node).opacity, extraProgress: getComputedStyle(node, '::before').display }))
    await page.mouse.move(viewport.width / 2, viewport.height / 2)
    const idleAfterWake = await page.locator('.player-dock').evaluate(node => node.classList.contains('is-idle'))
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('pretend:music-shortcut-feedback', { detail: { action: 'next', label: '切换到下一首', title: '交互检查' } })))
    const shortcutFeedback = await page.locator('.music-shortcut-feedback').isVisible()
    const mode = page.locator('.play-mode-cycle')
    const before = await mode.getAttribute('aria-label')
    await mode.click()
    const after = await mode.getAttribute('aria-label')
    await page.getByRole('button', { name: '打开曲库' }).click()
    await page.waitForSelector('.music-collection.open')
    const drawerVisible = await page.locator('.music-collection.open').isVisible()
    await page.locator('.app').evaluate(node => node.classList.add('reduce-motion'))
    const reducedAnimations = await page.evaluate(() => ({
      record: getComputedStyle(document.querySelector('.record-visual')).animationName,
      playButton: getComputedStyle(document.querySelector('.play-main')).animationName,
    }))
    console.log(JSON.stringify({ controls: { modeChanged: before !== after, drawerVisible, idleBeforeWake, idleAfterWake, shortcutFeedback }, reducedAnimations }))
  }
  await page.close()
}

console.log(JSON.stringify({ errors }))
await browser.close()
