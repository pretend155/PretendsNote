import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'

const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true })
const output = 'E:\\Notes\\artifacts\\music-library-review'
await mkdir(output, { recursive: true })
const errors = []

for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 800 }, { width: 1024, height: 720 }]) {
  const page = await browser.newPage({ viewport })
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('http://127.0.0.1:5173/#/music', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: '打开曲库' }).click()
  await page.waitForSelector('.music-collection.open')
  await page.waitForTimeout(450)
  const layout = await page.evaluate(() => {
    const box = selector => document.querySelector(selector)?.getBoundingClientRect()
    const collection = box('.music-collection')
    const header = box('.music-collection-header')
    const sidebar = box('.music-library-panel')
    const tracks = box('.music-track-drawer')
    return {
      insideViewport: Boolean(collection && collection.left >= 0 && collection.top >= 0 && collection.right <= innerWidth && collection.bottom <= innerHeight),
      headerSpansPanel: Boolean(header && collection && header.width > collection.width * .9),
      columnsSeparated: Boolean(sidebar && tracks && sidebar.right <= tracks.left + 1),
      noDocumentOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      closeVisible: Boolean(document.querySelector('.music-drawer-close')?.getBoundingClientRect().width),
    }
  })
  if (viewport.width === 1440) {
    await page.evaluate(() => {
      const playlists = document.querySelector('.playlist-list')
      if (playlists) playlists.innerHTML = ['夜晚电台', 'Galgame', '学习用', '周杰伦'].map((name, index) => `<div class="playlist-row ${index === 1 ? 'active' : ''}"><button><span>▣</span><span>${name}</span><small>${[12, 8, 24, 14][index]}</small></button><button aria-label="重命名">✎</button><button aria-label="删除">×</button></div>`).join('')
      const tracks = document.querySelector('.track-list')
      if (tracks) tracks.innerHTML = Array.from({ length: 10 }, (_, index) => `<article class="music-track ${index === 2 ? 'active' : ''}"><button class="track-main"><span class="track-number">${index === 2 ? '<i class="track-playing-mark"><b></b><b></b><b></b></i>' : String(index + 1).padStart(2, '0')}</span><span><strong>${['你是对的人', '还是分开', '想想念念', '星空叙事', '愿いごと', '银海与星光'][index % 6]}</strong><small>${['戚薇', '张叶蕾', '颜人中', '周杰伦'][index % 4]} · 私人收藏</small></span><span class="track-play-state">▷</span></button><div class="track-playlist-wrap"><button class="track-playlist-trigger">＋</button></div><div class="track-more-wrap"><button class="track-more">•••</button></div></article>`).join('')
    })
  }
  await page.screenshot({ path: `${output}\\library-${viewport.width}x${viewport.height}.png`, fullPage: true })
  console.log(JSON.stringify({ viewport, layout }))
  await page.close()
}

console.log(JSON.stringify({ errors }))
await browser.close()
