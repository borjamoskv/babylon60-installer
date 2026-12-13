import { test as base, expect } from '@playwright/test'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { models } from '../src/storage.js'
import { preview } from 'vite'

// An installed web app has a persistent profile. Incognito OPFS has a much
// smaller quota and does not model writing a 2.5 GB GGUF file to disk.
const test = base.extend({
  context: async ({playwright, browserName}, use) => {
    const path = await mkdtemp(join(tmpdir(), 'b60-mobile-'))
    const context = await playwright[browserName].launchPersistentContext(path, {
      headless:true, viewport:{width:375,height:812}, isMobile:true, hasTouch:true
    })
    try { await use(context) }
    finally {
      await context.close()
      await rm(path, {recursive:true,force:true})
    }
  }
})
test.setTimeout(100000)

let server, origin = process.env.B60_URL
test.beforeAll(async () => {
  if (origin) return
  server = await preview({preview:{host:'127.0.0.1',port:0}})
  origin = server.resolvedUrls.local[0]
})
test.afterAll(async () => { await server?.close() })
test('one click opens each assistant with the selected installation text', async ({page,context}) => {
  // Capture real link navigations without contacting either chat service.
  const chats = {chatgpt:'https://chatgpt.com/', claude:'https://claude.ai/new'}
  const requests = []
  await context.route(/^https:\/\/(chatgpt\.com|claude\.ai)\//, async route => {
    requests.push(route.request().url())
    await route.fulfill({ contentType:'text/html', body:'<title>Captured navigation</title>' })
  })
  await page.addInitScript(() => Object.defineProperty(navigator,'clipboard',{value:{
    writeText: async () => { window.clipboardUsed = true }
  }}))
  await page.goto(new URL('agente/', origin).href)
  const {chatTable} = await import('../scripts/chat-links.mjs')
  const {readFile} = await import('node:fs/promises')
  expect(await readFile('../README.md','utf8')).toContain(await chatTable())
  for (const [device,label] of [['ordenador','Ordenador'],['movil','Móvil o tableta']]) {
    const prompt = (await readFile('public/agente/' + device + '.txt', 'utf8')).trim()
    await page.getByLabel(label).check()
    await expect(page.locator('#instructions')).toHaveValue(prompt)
    await expect(page.locator('#copy')).toBeHidden()
    for (const [id,base] of Object.entries(chats)) {
      const link = page.locator('#' + id)
      await expect(link).toHaveAttribute('href',base + '?q=' + encodeURIComponent(prompt))
      const [tab] = await Promise.all([context.waitForEvent('page'), link.click()])
      await expect(tab).toHaveTitle('Captured navigation')
      const url = new URL(requests.shift())
      expect(url.origin + url.pathname).toBe(base)
      expect([...url.searchParams]).toEqual([['q',prompt]])
      expect(url.hash).toBe('')
      expect(url.href.length).toBeLessThan(2000)
      await tab.close()
    }
  }
  expect(await page.evaluate(() => window.clipboardUsed)).toBeUndefined()
})

test('agent instructions work before installation, without creating a ledger', async ({page}) => {
  // Avoid changing a user's real clipboard during local tests.
  await page.addInitScript(() => Object.defineProperty(navigator,'clipboard',{value:{
    writeText: async text => { if (window.deny) throw Error(); window.copied = text }
  }}))
  await page.goto(new URL('agente/', origin).href)
  await expect(page.getByRole('heading', {level:1})).toContainText('Instala BABYLON 60')
  await page.getByLabel('Ordenador').check()
  await page.locator('summary').click()
  await page.locator('#copy').click()
  const desktop = await page.evaluate(() => window.copied)
  expect(desktop).toContain('bash install.sh --install')
  expect(desktop).toContain('install.ps1 -Install')
  for (const name of ['install.sh', 'install.ps1']) {
    const {createHash} = await import('node:crypto')
    const {readFile} = await import('node:fs/promises')
    const digest = createHash('sha256').update(await readFile('../agent/' + name)).digest('hex')
    expect(desktop).toContain('agent/' + name + '\nSHA-256 ' + digest)
  }
  await expect(page.locator('#download')).toHaveAttribute('download','BABYLON-60-ordenador.txt')
  await page.getByLabel('Móvil o tableta').check()
  await page.locator('#copy').click()
  const mobile = await page.evaluate(() => window.copied)
  expect(mobile).toContain('Añadir a pantalla de inicio')
  expect(mobile).not.toContain('install.sh')
  await expect(page.locator('#download')).toHaveAttribute('download','BABYLON-60-movil.txt')
  await page.evaluate(() => {window.deny = true})
  await page.locator('#copy').click()
  await expect(page.locator('#instructions')).toBeVisible()
  await expect(page.locator('#instructions')).toHaveValue(mobile)
  expect(await page.evaluate(async () => (await indexedDB.databases()).length)).toBe(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test.describe('installed app', () => {
test.beforeEach(async ({page}) => {
  page.on('pageerror', e => console.error(e.message))
  await page.goto(origin)
  await expect(page.locator('#count')).toHaveText('1 evento →', {timeout:30000})
  await expect(page.locator('#offline')).toContainText('lista sin conexión', {timeout:60000})
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, {timeout:15000})
  const quota = await page.evaluate(async () => (await navigator.storage.estimate()).quota)
  console.log('Storage quota', quota, await page.locator('#state').textContent())
})
test('open the agent guide offline and return to the same ledger', async ({page,context}) => {
  const hash = await page.locator('#fingerprint').textContent()
  await context.setOffline(true)
  await page.locator('#home .agent-link a').click()
  await expect(page.locator('#copy')).toBeEnabled()
  await page.getByLabel('Móvil o tableta').check()
  await expect(page.locator('#instructions')).toHaveValue(/Añadir a pantalla de inicio/)
  await page.locator('.brand').click()
  await expect(page.locator('#fingerprint')).toHaveText(hash)
  await expect(page.locator('#count')).toHaveText('1 evento →')
})

test('Genesis, note, reopen offline, verify and run the compiled tools', async ({page,context}) => {
  const hash = await page.locator('#fingerprint').textContent()
  await page.locator('#install').click()
  if (await page.locator('dialog').isVisible()) await page.locator('dialog button').click()
  await page.locator('#count').click()
  await page.locator('#text').fill('<b>Primer recuerdo</b>')
  await page.locator('#note button').click()
  await expect(page.locator('#events li')).toHaveCount(2)
  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('#count')).toHaveText('2 eventos →')
  await expect(page.locator('#fingerprint')).toHaveText(hash)
  await page.locator('#count').click()
  await expect(page.locator('#events p')).toHaveText('<b>Primer recuerdo</b>')
  await page.locator('#verify').click()
  await expect(page.locator('#toast')).toContainText('verificada')
  await page.locator('[data-go="tools"]').click()
  await page.locator('#run').click()
  await expect(page.locator('#result')).toContainText('UnitType')
  await page.locator('#tool').selectOption('anvil')
  await page.locator('#run').click()
  await expect(page.locator('#result')).toContainText('add')
  await page.locator('#tool').selectOption('sharur')
  await page.locator('#files').setInputFiles({name:'index.txt',mimeType:'text/plain',buffer:Buffer.from('local')})
  await page.locator('#run').click()
  await expect(page.locator('#result')).toContainText('Selecciona una carpeta')
  for (const section of ['home','ledger','eridu','tools']) {
    await page.locator('nav [data-go="' + section + '"]').click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})

test('incomplete model cannot become ready', async ({page, browserName}) => {
  await page.locator('#start').click()
  if (browserName === 'webkit') {
    // WebKit does not intercept fetch inside a dedicated worker via page.route.
    await page.locator('#manual summary').click()
    await page.locator('#local').setInputFiles({name:'partial.gguf',mimeType:'application/octet-stream',buffer:Buffer.from('GGUF')})
    await expect(page.locator('#state')).toContainText('tamaño original')
  } else {
    await page.context().route('https://huggingface.co/**', route => route.fulfill({
      headers:{'Access-Control-Allow-Origin':'*'},body:'GGUF'
    }))
    await page.locator('#prepare').click()
    await expect(page.locator('#state')).toContainText('SHA-256 del archivo', {timeout:15000})
  }
  await expect(page.locator('#chat')).toBeHidden()
})

for (const key of (process.env.B60_MODELS || '').split(',').filter(Boolean)) {
  test('download, reopen offline and infer with ' + key, async ({page,context,browserName},info) => {
    test.setTimeout(1200000)
    page.on('console', m => { if (m.type() === 'error') console.log(m.text().split('?')[0].slice(0,200)) })
    await page.locator('#start').click()
    await page.locator('#model').selectOption(key)
    await expect(page.locator('#prepare')).toBeVisible({timeout:10000})
    const manual = key === 'vision' && browserName === 'webkit'
    if (manual) {
      // The WebKit test profile has a 1 GB OPFS quota. Pick the two GGUF
      // files from disk in reverse order to exercise the mobile file picker.
      const paths = []
      await mkdir(info.outputDir,{recursive:true})
      for (const file of models[key].files) {
        const path = info.outputPath(file.url.split('/').pop())
        await promisify(execFile)('curl',['-fsSL','--retry','2','--output',path,file.url])
        paths.unshift(path)
      }
      await context.setOffline(true)
      await page.reload()
      await page.locator('#start').click()
      await page.locator('#manual summary').click()
      await page.locator('#local').setInputFiles(paths)
    } else {
      await page.locator('#prepare').click()
    }
    const report = setInterval(async () => {
      console.log(key, await page.locator('#state').textContent().catch(() => 'closed'))
    }, 30000)
    try { await expect(page.locator('#progress')).toBeHidden({timeout:600000}) }
    finally { clearInterval(report) }
    console.log(key, await page.locator('#state').textContent())
    await expect(page.locator('#chat')).toBeVisible()
    if (!manual) {
      await context.setOffline(true)
      await page.reload()
      await page.locator('#start').click()
    }
    await expect(page.locator('#model')).toHaveValue(key)
    if (key === 'vision') await page.locator('#image').setInputFiles('public/icon192.png')
    await page.locator('#prompt').fill(key === 'vision' ? 'Describe el icono en una frase.' : 'Responde solo con el resultado de 2+2.')
    await page.locator('#submit').click()
    await expect(page.locator('#submit')).toBeEnabled({timeout:420000})
    const response = await page.locator('#thread div').last().textContent()
    console.log(key, response.slice(0,140))
    expect(response).not.toMatch(/no pudo completar|Cargando el modelo/)
    if (key === 'embedding') {
      const vector = JSON.parse(response.split('\n')[1])
      expect(vector).toHaveLength(1024)
      expect(vector.every(Number.isFinite) && vector.some(x => x !== 0)).toBe(true)
    } else {
      expect(response.trim().length).toBeGreaterThan(0)
    }
    page.on('dialog', d => d.accept())
    await page.locator('#remove').click()
    await expect(page.locator('#prepare')).toBeVisible({timeout:30000})
  })
}
})
