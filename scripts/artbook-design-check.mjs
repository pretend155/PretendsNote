import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

// 测试夹具仅通过浏览器请求替换注入；不会编译到正式软件或写入资料库。
const output = 'E:/Notes/artifacts/artbook-design'
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
const errors = []
page.on('pageerror', error => errors.push(error.message))
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
await page.addInitScript(() => {
  const screenshots = [1, 2, 3].map(index => ({ id: `shot-${index}`, path: '/assets/welcome-hero-default.png', favorite: index === 1 }))
  const record = { id: 'artbook-test', name: '樱色的未完待续', originalName: 'A chapter kept in my heart.', publisher: '画册测试夹具', status: '已通关', score: 9.2, playtimeHours: 28, startDate: '2026-08-01', completionDate: '2026-08-31', coverPath: '/assets/welcome-hero-default.png', backgroundPath: '/assets/welcome-hero-default.png', coverFocusX: 70, coverFocusY: 50, coverZoom: 1, characters: [], screenshots, relativePath: '测试档案', review: '## 通关后的几句话\n\n有些故事结束了，却还在心里慢慢生长。' }
  window.__artbookFixture = { desktop: true, getGalgame: async () => record, setGalgameScreenshotFavorite: async (_gameId, screenshotId, favorite) => { record.screenshots.find(item => item.id === screenshotId).favorite = favorite; return record } }
})
await page.route(/\/src\/components\/GalgameMedia\.tsx(?:\?.*)?$/, async route => {
  const response = await route.fetch()
  const source = (await response.text()).replaceAll('= useLibrary();', '= { ...useLibrary(), ...window.__artbookFixture };').replaceAll('convertFileSrc(screenshot.path || "")', '(screenshot.path || "")').replaceAll('convertFileSrc(screenshot.path)', 'screenshot.path')
  await route.fulfill({ response, body: source })
})
await page.route(/\/src\/pages\/GalgamePage\.tsx(?:\?.*)?$/, async route => {
  const response = await route.fetch()
  const source = (await response.text()).replace('= useLibrary();', '= { ...useLibrary(), ...window.__artbookFixture };').replaceAll('convertFileSrc(record.coverPath)', 'record.coverPath').replaceAll('convertFileSrc(record.backgroundPath)', 'record.backgroundPath').replace('preview: ""', 'preview: screenshot.path')
  await route.fulfill({ response, body: source })
})
async function fit(label) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('.page')].some(e => e.scrollWidth > e.clientWidth + 1)), false, `${label}: horizontal overflow`)
}
try {
  await page.goto('http://127.0.0.1:5173/#/')
  await page.locator('.cinematic-home .welcome-panel').waitFor()
  assert.equal(await page.locator('.opening-signature').count(), 0)
  await page.waitForTimeout(900)
  await fit('home')
  await page.screenshot({ path: `${output}/home.png` })
  await page.goto('http://127.0.0.1:5173/#/galgame/artbook-test')
  await page.locator('.galgame-artbook').waitFor({ timeout: 8000 }).catch(async error => { console.log(await page.locator('body').innerText(), errors); throw error })
  await page.waitForTimeout(300)
  assert.equal(await page.locator('.artbook-visual img').evaluate(e => e.naturalWidth > 0), true)
  assert.equal(await page.locator('.artbook-backdrop').count(), 0, '主视觉不应复制图片制作延展背景')
  assert.equal(await page.locator('.artbook-visual>img').evaluate(e => getComputedStyle(e).objectFit), 'cover', '主视觉应等比填满画框')
  assert.equal(await page.locator('.artbook-visual>img').evaluate(e => getComputedStyle(e).backgroundColor), 'rgba(0, 0, 0, 0)')
  await fit('artbook')
  await page.screenshot({ path: `${output}/galgame.png` })
  const foil = page.locator('.artbook-rating')
  await foil.hover({ position: { x: 20, y: 20 } })
  assert.ok(await foil.evaluate(e => e.style.getPropertyValue('--foil-position')))
  await page.getByRole('button', { name: '游戏截图 3', exact: true }).click()
  await page.locator('.screenshot-grid').waitFor({ timeout: 8000 }).catch(async error => { console.log(await page.locator('body').innerText(), errors); throw error })
  assert.equal(await page.locator('.screenshot-item').count(), 3)
  assert.equal(await page.locator('.cg-gallery').count(), 0, '不再显示 CG 鉴赏画廊')
  await page.getByRole('button', { name: '查看截图 1' }).click()
  await page.locator('.screenshot-lightbox').waitFor()
  await page.keyboard.press('ArrowRight')
  assert.equal(await page.locator('.screenshot-lightbox').count(), 1)
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.screenshot-lightbox').count(), 0)
  await page.screenshot({ path: `${output}/screenshot-grid.png` })
  await page.getByRole('button', { name: '感想与长评', exact: true }).click()
  assert.ok(await page.locator('.review-paper').textContent())
  await page.getByRole('button', { name: '编辑档案', exact: true }).click()
  await page.locator('.galgame-form').waitFor()
  assert.equal(await page.locator('.galgame-artbook').count(), 0)
  await page.getByRole('button', { name: '取消', exact: true }).click()
  await page.locator('.galgame-artbook').waitFor()
  for (const width of [1180, 1920]) {
    await page.setViewportSize({ width, height: 900 })
    await fit(`artbook-${width}`)
    await page.goto('http://127.0.0.1:5173/#/')
    await page.locator('.cinematic-home .welcome-panel').waitFor()
    assert.equal(await page.locator('.opening-signature').count(), 0)
    await fit(`home-${width}`)
    await page.goto('http://127.0.0.1:5173/#/galgame/artbook-test')
    await page.locator('.galgame-artbook').waitFor()
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(await foil.evaluate(e => getComputedStyle(e, '::after').display), 'none')
  await page.evaluate(async () => {
    const record = await window.__artbookFixture.getGalgame()
    Object.assign(record, { name: '这是一部有很长很长名字的作品 / A very long visual novel title', originalName: 'LongOriginalNameWithoutSpaces'.repeat(4), coverPath: null, backgroundPath: null, score: null, playtimeHours: null })
  })
  await page.getByRole('button', { name: '返回档案列表', exact: true }).click()
  await page.evaluate(() => { location.hash = '#/galgame/artbook-test' })
  await page.locator('.artbook-empty-art').waitFor()
  await page.setViewportSize({ width: 1180, height: 720 })
  await fit('long-title-no-image')
  assert.equal(await page.locator('.artbook-rating').count(), 0, '未评分时不显示评分徽记')
  assert.deepEqual(errors, [])
  console.log('PASS: 首页无署名标签、B 版主视觉等比填充、原版截图网格与灯箱、长评切换、编辑取消、评分局部镭射、1180/1440/1920 布局、减少动态效果。测试未写入个人数据。')
} finally { await browser.close() }
