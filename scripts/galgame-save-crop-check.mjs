import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const server = await createServer({ cacheDir: join(tmpdir(), 'notes-galgame-regression-' + process.pid), server: { host: '127.0.0.1', port: 0, watch: null } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port

  await page.addInitScript(() => {
    const img = (width, height) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="orchid"/><circle cx="45%" cy="55%" r="60" fill="gold"/></svg>`)
    const character = { id: 'c1', name: '测试角色', level: '喜欢', comment: '', avatarPath: img(700, 1000), avatarFocusX: 50, avatarFocusY: 50, avatarZoom: 1 }
    const record = { id: 'test', name: '原档案', originalName: '', publisher: '', status: '想玩', startDate: null, completionDate: null, score: null, playtimeHours: null, relativePath: 'fixture', review: '测试', coverPath: null, backgroundPath: null, coverFocusX: 50, coverFocusY: 50, coverZoom: 1, screenshots: [], characters: [character] }
    const getGalgame = async () => JSON.parse(localStorage.getItem('fixture-record') || JSON.stringify(record))
    const notebook = { name: '裁剪测试笔记本', noteCount: 0, categories: [], coverPath: img(1900, 480), coverFocusX: 50, coverFocusY: 50, coverZoom: 1 }
    const getNotebook = () => ({ ...notebook, ...JSON.parse(localStorage.getItem('fixture-book') || '{}') })
    window.fixture = {
      get organization() { return { notebooks: [getNotebook()], tags: [] } },
      refreshOrganization: async () => {},
      updateNotebookCoverCrop: async (_, coverFocusX, coverFocusY, coverZoom) => {
        localStorage.setItem('fixture-book', JSON.stringify({ coverFocusX, coverFocusY, coverZoom }))
        return getNotebook()
      },
      desktop: true, getGalgame,
      saveGalgame: input => new Promise((resolve, reject) => {
        window.finish = async fail => {
          delete window.finish
          if (fail) { reject('测试写入失败'); return }
          const saved = { ...await getGalgame(), ...input, id: 'test', characters: input.characters.map(item => ({ ...item, avatarPath: character.avatarPath })), screenshots: [] }
          localStorage.setItem('fixture-record', JSON.stringify(saved))
          resolve(saved)
        }
      }),
    }
    window.fixtureInvoke = async (name, args) => {
      if (name === 'read_galgame_draft') return JSON.parse(localStorage.getItem('fixture-draft') || 'null')
      if (name === 'write_galgame_draft') localStorage.setItem('fixture-draft', JSON.stringify(args.draft))
      if (name === 'clear_galgame_draft') localStorage.removeItem('fixture-draft')
    }
    window.fixtureFile = path => path
    window.fixtureWindow = () => ({ onCloseRequested: async () => () => {} })
  })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route(/\/src\/(?:pages\/(?:GalgamePage|NotebooksPage)|components\/GalgameMedia)\.tsx(?:\?.*)?$/, async route => {
    const response = await route.fetch()
    const body = (await response.text())
      .replaceAll('= useLibrary();', '= { ...useLibrary(), ...window.fixture };')
      .replaceAll('invoke(', 'window.fixtureInvoke(')
      .replaceAll('convertFileSrc(', 'window.fixtureFile(')
      .replaceAll('getCurrentWindow(', 'window.fixtureWindow(')
    await route.fulfill({ response, body })
  })
  const completeSave = async fail => {
    await page.waitForFunction(() => typeof window.finish === 'function')
    await page.evaluate(failed => window.finish(failed), fail)
  }
  const title = page.locator('.galgame-form input').first()
  await page.goto(origin + '/#/galgame/test')
  await page.getByRole('button', { name: '编辑档案', exact: true }).click()
  await title.fill('首次提交')
  await page.keyboard.press('Control+s')
  await page.waitForFunction(() => typeof window.finish === 'function')
  await title.fill('保存等待期间续写')
  await completeSave(false)
  await page.getByText('已保存先前内容，仍有未保存修改').waitFor()
  assert.equal(await title.inputValue(), '保存等待期间续写')
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('fixture-draft') || 'null')?.fields.name === '保存等待期间续写')
  await page.reload()
  await page.getByRole('button', { name: '恢复草稿', exact: true }).click()
  assert.equal(await title.inputValue(), '保存等待期间续写')
  await page.getByRole('button', { name: '返回档案列表', exact: true }).click()
  await page.getByRole('button', { name: '保存并离开' }).click()
  await completeSave(true)
  await page.getByRole('alertdialog').getByText('测试写入失败').waitFor()
  await page.getByRole('button', { name: '继续编辑' }).click()
  assert.equal(await title.inputValue(), '保存等待期间续写')
  console.log('PASS: Ctrl+S, edits while saving, reload recovery, blocked navigation, failed save retains draft')

  await page.getByRole('button', { name: '喜爱角色 1', exact: true }).click()
  await page.getByRole('button', { name: '调整裁切', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '调整角色图片' })
  const frame = dialog.locator('.free-crop-frame')
  const image = dialog.getByRole('img', { name: '裁剪预览' })
  await page.waitForFunction(() => document.querySelector('.free-crop-frame img')?.getBoundingClientRect().width > 100)
  const bounds = await frame.boundingBox()
  const before = await image.boundingBox()
  const mx = bounds.x + bounds.width * .6
  const my = bounds.y + bounds.height * .6
  await page.mouse.move(mx, my)
  await page.mouse.wheel(0, -150)
  await page.waitForFunction(initial => document.querySelector('.free-crop-frame img').getBoundingClientRect().width > initial, before.width)
  const zoomed = await image.boundingBox()
  assert.ok(Math.abs((mx - before.x) / before.width - (mx - zoomed.x) / zoomed.width) < .002)
  assert.ok(Math.abs((my - before.y) / before.height - (my - zoomed.y) / zoomed.height) < .002)
  await page.mouse.down()
  await page.mouse.move(mx + 20, my + 10)
  await page.mouse.up()
  const moved = await image.boundingBox()
  assert.ok(Math.abs(moved.x - zoomed.x - 20) < 1)
  assert.ok(Math.abs(moved.y - zoomed.y - 10) < 1)
  await dialog.getByRole('button', { name: '完整显示' }).click()
  const fitted = await image.boundingBox()
  assert.ok(fitted.width <= bounds.width + .5 && fitted.height <= bounds.height + .5)
  await dialog.getByRole('button', { name: '应用裁剪' }).click()
  const objectFit = locator => locator.evaluate(img => getComputedStyle(img).objectFit)
  assert.equal(await objectFit(page.locator('.character-avatar-picker img')), 'contain')
  await page.getByRole('button', { name: '保存档案', exact: true }).click()
  await completeSave(false)
  await page.getByText('已保存', { exact: true }).waitFor()
  assert.equal(await objectFit(page.locator('.character-portrait img')), 'contain')
  await page.reload()
  await page.getByRole('button', { name: '喜爱角色 1', exact: true }).click()
  assert.equal(await objectFit(page.locator('.character-portrait img')), 'contain')
  await page.goto(origin + '/#/notebooks')
  await page.getByRole('button', { name: '裁剪测试笔记本更多操作' }).click()
  await page.getByRole('button', { name: '调整裁切', exact: true }).click()
  const bookFrame = page.locator('.free-crop-frame')
  await bookFrame.waitFor()
  const bookBounds = await bookFrame.boundingBox()
  assert.ok(Math.abs(bookBounds.width / bookBounds.height - .75) < .01)
  await page.getByRole('button', { name: '完整显示' }).click()
  await page.getByRole('button', { name: '应用裁剪' }).click()
  await page.reload()
  assert.equal(await objectFit(page.locator('.book-cover img')), 'contain')
  console.log('PASS: 3:4 bookshelf cover retains a wide image after saving and reloading')
  assert.deepEqual(errors, [])
  console.log('PASS: pointer zoom anchors, pixel pan, contain mode, apply, save and reload')
} finally {
  await browser?.close()
  await server.close()
}
