import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const server = spawn(
  'cmd.exe',
  ['/c', 'npx vite preview --port 4173 --host 127.0.0.1 --strictPort'],
  { cwd: 'e:/Notes', stdio: 'pipe' },
)

await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('vite preview timeout')), 15000)
  server.stdout.on('data', (chunk) => {
    if (chunk.toString().includes('4173')) {
      clearTimeout(timer)
      resolve()
    }
  })
})

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
})
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const errors = []
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text())
})
page.on('pageerror', (error) => errors.push(error.message))
page.setDefaultTimeout(10_000)

try {
  await page.goto('http://127.0.0.1:4173/#/', { waitUntil: 'networkidle' })
  const homeCheck = await page.evaluate(() => ({
    bentoCount: document.querySelectorAll('.v2-bento-grid .v2-bento-slot').length,
    canvasPresent: Boolean(document.querySelector('.v2-ambient-canvas')),
    skin: document.documentElement.dataset.themeSkin,
    homeTransform: getComputedStyle(document.querySelector('.home')).transform,
  }))

  await page.click('[aria-label="切换主题皮肤"]')
  await page.waitForSelector('.v2-skin-popover')
  await page.click('.v2-skin-list button:has-text("深夜星穹")')
  const darkCheck = await page.evaluate(() => ({
    skin: document.documentElement.dataset.themeSkin,
    colorScheme: document.documentElement.style.colorScheme,
    hasDarkApp: document.querySelector('.app')?.getAttribute('data-theme-skin'),
  }))

  await page.click('.titlebar-search-pill')
  await page.waitForSelector('.index-drawer')
  const commandMountedInBody = await page.evaluate(
    () => document.querySelector('.index-drawer-backdrop')?.parentElement === document.body,
  )
  await page.keyboard.press('Escape')

  await page.goto('http://127.0.0.1:4173/#/note/preview-java', { waitUntil: 'networkidle' })
  await page.waitForSelector('.note-reader-page')
  await page.click('button:has-text("导出美图")')
  await page.waitForSelector('.v2-share-dialog')
  const shareCheck = await page.evaluate(() => {
    const backdrop = document.querySelector('.v2-share-backdrop')
    const rect = backdrop?.getBoundingClientRect()
    return {
      inBody: backdrop?.parentElement === document.body,
      coversBelowTitlebar:
        rect?.left === 0 && rect?.top === 44 && rect?.width === 1280 && rect?.height === 756,
    }
  })
  await page.click('.v2-share-dialog button:has-text("关闭")')

  await page.goto('http://127.0.0.1:4173/#/galgame/new', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(400)
  const galgameDebug = await page.evaluate(() => ({
    hash: location.hash,
    hasGalgamePage: Boolean(document.querySelector('.galgame-page')),
    hasLoading: Boolean(document.querySelector('.galgame-loading')),
    hasErrorBoundary: Boolean(document.querySelector('.route-error-boundary')),
    bodySnippet: document.body.innerText.slice(0, 300),
  }))
  console.log('GALGAME_DEBUG', JSON.stringify(galgameDebug))
  await page.waitForSelector('.galgame-page')
  const galgameCheck = await page.evaluate(() => ({
    galgameTransform: getComputedStyle(document.querySelector('.galgame-page')).transform,
    galgameAnimation: getComputedStyle(document.querySelector('.galgame-page')).animationName,
  }))

  await page.goto('http://127.0.0.1:4173/#/settings/backgrounds', { waitUntil: 'networkidle' })
  await page.waitForSelector('.v2-skin-console')
  const settingsCheck = await page.evaluate(() => ({
    skinCards: document.querySelectorAll('.v2-skin-card').length,
    ambientToggles: document.querySelectorAll('.v2-ambient-toggles input').length,
  }))

  console.log(
    JSON.stringify(
      { homeCheck, darkCheck, commandMountedInBody, shareCheck, galgameCheck, settingsCheck, errors },
      null,
      2,
    ),
  )
  if (errors.length) process.exitCode = 1
} finally {
  await browser.close()
  spawn('taskkill', ['/pid', String(server.pid), '/T', '/F'])
}
