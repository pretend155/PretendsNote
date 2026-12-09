import { chromium } from 'playwright-core'

const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
page.on('pageerror', error => errors.push(error.message))
await page.addInitScript(() => {
  localStorage.setItem('pretends-note-music-effects', JSON.stringify({ enabled: true, vinylGlow: true, lyricGlow: true, playPulse: true }))
})

await page.goto('http://127.0.0.1:5173/#/music', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.music-page')
const started = await page.evaluate(async () => {
  const audio = document.querySelector('.global-music-audio')
  if (!audio) return false
  const sampleRate = 8000
  const samples = sampleRate * 2
  const buffer = new ArrayBuffer(44 + samples * 2)
  const view = new DataView(buffer)
  const write = (offset, value) => [...value].forEach((character, index) => view.setUint8(offset + index, character.charCodeAt(0)))
  write(0, 'RIFF'); view.setUint32(4, 36 + samples * 2, true); write(8, 'WAVE'); write(12, 'fmt ')
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true)
  write(36, 'data'); view.setUint32(40, samples * 2, true)
  for (let index = 0; index < samples; index += 1) view.setInt16(44 + index * 2, Math.sin(index / sampleRate * Math.PI * 330) * 1800, true)
  audio.src = URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }))
  audio.loop = true
  window.__unexpectedPauseCount = 0
  audio.addEventListener('pause', () => { window.__unexpectedPauseCount += 1 })
  await audio.play()
  return !audio.paused
})

for (let cycle = 0; cycle < 10; cycle += 1) {
  await page.locator('.music-library-toggle').click()
  await page.setViewportSize(cycle % 3 === 0 ? { width: 1280, height: 800 } : { width: 1440, height: 900 })
  if (cycle === 3 || cycle === 7) {
    await page.locator('.nav-item[href="#/"]').click()
    await page.waitForSelector('.home')
    await page.waitForTimeout(500)
    await page.locator('.nav-item[href="#/music"]').click()
    await page.waitForSelector('.music-page')
  }
  await page.waitForTimeout(3000)
}

const result = await page.evaluate(() => {
  const audio = document.querySelector('.global-music-audio')
  const root = document.querySelector('#root')
  return {
    stillPlaying: Boolean(audio && !audio.paused),
    unexpectedPauseCount: window.__unexpectedPauseCount || 0,
    fullScreenEffectRemoved: !document.querySelector('.music-particle-field'),
    localEffectsReady: Boolean(document.querySelector('.vinyl-glow-enabled') && document.querySelector('.play-pulse-enabled')),
    rootVisible: Boolean(root && root.getBoundingClientRect().width > 0 && root.getBoundingClientRect().height > 0),
    bodyColor: getComputedStyle(document.body).backgroundColor,
  }
})
console.log(JSON.stringify({ started, durationSeconds: 30, result, errors }))
await browser.close()
