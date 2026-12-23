import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const server = spawn(
  'cmd.exe',
  ['/c', 'npx vite preview --port 4174 --host 127.0.0.1 --strictPort'],
  { cwd: 'e:/Notes', stdio: 'pipe' },
)

await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('vite preview timeout')), 15000)
  server.stdout.on('data', (chunk) => {
    if (chunk.toString().includes('4174')) {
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
  await page.goto('http://127.0.0.1:4174/#/', { waitUntil: 'networkidle' })
  const spotlightVisible = await page.locator('.titlebar-spotlight').isVisible()

  // 1. 皮肤浮层分组与新暗黑皮肤切换
  await page.click('[aria-label="切换主题皮肤"]')
  await page.waitForSelector('.v3-skin-popover')
  const skinCounts = await page.evaluate(() => ({
    total: document.querySelectorAll('.v3-skin-popover .v2-skin-list button').length,
    groupLabels: Array.from(document.querySelectorAll('.v3-skin-group-label')).map((el) => el.textContent),
  }))

  await page.click('.v3-skin-popover button:has-text("暮夜书房")')
  const warmStudyCheck = await page.evaluate(() => ({
    skin: document.documentElement.dataset.themeSkin,
    mode: document.documentElement.dataset.themeMode,
    colorScheme: document.documentElement.style.colorScheme,
  }))

  await page.click('[aria-label="切换主题皮肤"]')
  await page.waitForSelector('.v3-skin-popover')
  await page.click('.v3-skin-popover button:has-text("黑胶霓夜")')
  const cyberNoirCheck = await page.evaluate(() => ({
    skin: document.documentElement.dataset.themeSkin,
    mode: document.documentElement.dataset.themeMode,
    colorScheme: document.documentElement.style.colorScheme,
  }))

  // 2. 控制中心：字体预设 + 侧栏自动隐藏 + Toast
  await page.click('[aria-label="书房控制中心"]')
  await page.waitForSelector('.v3-control-center')
  await page.click('.v3-control-center .v3-font-pills button:has-text("书卷印刷")')
  await page.click('.v3-control-center .v3-cc-tile:has-text("自动隐藏侧栏")')
  await page.waitForSelector('.v3-toast')
  const controlCheck = await page.evaluate(() => ({
    fontPreset: document.documentElement.dataset.fontPreset,
    sidebarAutoHide: document.querySelector('.app')?.getAttribute('data-sidebar-autohide'),
    toastText: document.querySelector('.v3-toast p')?.textContent,
  }))
  await page.click('.v3-control-center .v3-cc-tile:has-text("自动隐藏侧栏")')
  await page.mouse.click(640, 400)

  // 3. 笔记本书架立体书脊结构
  await page.goto('http://127.0.0.1:4174/#/notebooks', { waitUntil: 'networkidle' })
  await page.waitForSelector('.bookshelf-page')
  const bookshelfCheck = await page.evaluate(() => ({
    books: document.querySelectorAll('.notebook-book').length,
    spines: document.querySelectorAll('.book-spine').length,
    edges: document.querySelectorAll('.book-pages-edge').length,
    ribbons: document.querySelectorAll('.book-ribbon').length,
  }))

  // 4. 学习打卡：SVG 环形番茄钟 + 专注全屏 + 年度热力矩阵
  await page.goto('http://127.0.0.1:4174/#/check-in', { waitUntil: 'networkidle' })
  await page.waitForSelector('.v3-year-footprint')
  await page.click('[aria-label="进入专注全屏"]')
  await page.waitForSelector('.v3-pomodoro-zen')
  const checkInCheck = await page.evaluate(() => ({
    hasSvgRing: Boolean(document.querySelector('.v3-svg-dial svg circle.progress')),
    heatmapDays: document.querySelectorAll('.v3-heatmap-col i').length,
    stamps: document.querySelectorAll('.v3-stamp').length,
    zenInBody: document.querySelector('.v3-pomodoro-zen')?.parentElement === document.body,
  }))
  await page.keyboard.press('Escape')

  // 5. Markdown 编辑器选中文本悬浮排版胶囊
  await page.goto('http://127.0.0.1:4174/#/editor/preview-java', { waitUntil: 'networkidle' })
  await page.waitForSelector('.source-pane textarea')
  const box = await page.locator('.source-pane textarea').boundingBox()
  await page.locator('.source-pane textarea').evaluate((el) => {
    el.focus()
    el.setSelectionRange(0, 6)
  })
  await page.mouse.move(box.x + 120, box.y + 80)
  await page.mouse.up()
  await page.waitForSelector('.v3-editor-selection-bar')
  const editorCheck = await page.evaluate(() => ({
    floatingButtons: document.querySelectorAll('.v3-editor-selection-bar button').length,
  }))
  await page.click('.v3-editor-selection-bar button[title="粗体"]')
  const boldApplied = await page.locator('.source-pane textarea').evaluate((el) => el.value.startsWith('**'))

  console.log(
    JSON.stringify(
      {
        spotlightVisible,
        skinCounts,
        warmStudyCheck,
        cyberNoirCheck,
        controlCheck,
        bookshelfCheck,
        checkInCheck,
        editorCheck,
        boldApplied,
        errors,
      },
      null,
      2,
    ),
  )
  if (errors.length) process.exitCode = 1
} finally {
  await browser.close()
  spawn('taskkill', ['/pid', String(server.pid), '/T', '/F'])
}
