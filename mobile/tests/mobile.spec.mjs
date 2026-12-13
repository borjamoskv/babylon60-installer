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
test.beforeEach(async ({page}) => {
  page.on('pageerror', e => console.error(e.message))
  await page.goto(origin)
  await expect(page.locator('#count')).toHaveText('1 evento →', {timeout:30000})
  await expect(page.locator('#offline')).toContainText('lista sin conexión', {timeout:60000})
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, {timeout:15000})
  const quota = await page.evaluate(async () => (await navigator.storage.estimate()).quota)
  console.log('Storage quota', quota, await page.locator('#state').textContent())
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
