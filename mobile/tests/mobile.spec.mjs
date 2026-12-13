import { test, expect } from '@playwright/test'
import { preview } from 'vite'

let server, origin = process.env.B60_URL
test.beforeAll(async () => {
  if (origin) return
  server = await preview({preview:{host:'127.0.0.1',port:0}})
  origin = server.resolvedUrls.local[0]
})
test.afterAll(async () => { await server?.close() })
test.use({viewport:{width:375,height:812}, isMobile:true, hasTouch:true})
test.beforeEach(async ({page}) => {
  page.on('pageerror', e => console.error(e.message))
  await page.goto(origin)
  await expect(page.locator('#count')).toHaveText('1 evento →', {timeout:30000})
  await expect(page.locator('#offline')).toContainText('lista sin conexión', {timeout:60000})
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
})
test('Genesis, note, reopen offline, verify and run the compiled tools', async ({page,context}) => {
  test.setTimeout(100000)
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

test('incomplete model cannot become ready', async ({page}) => {
  await page.route('https://huggingface.co/**', route => route.fulfill({
    headers:{'Access-Control-Allow-Origin':'*'},body:'GGUF'
  }))
  await page.locator('#start').click()
  await page.locator('#prepare').click()
  await expect(page.locator('#state')).toContainText('SHA-256 del archivo', {timeout:15000})
  await expect(page.locator('#chat')).toBeHidden()
})

for (const key of (process.env.B60_MODELS || '').split(',').filter(Boolean)) {
  test('download, reopen offline and infer with ' + key, async ({page,context}) => {
    test.setTimeout(1200000)
    page.on('console', m => { if (m.type() === 'error') console.log(m.text().split('?')[0].slice(0,200)) })
    await page.locator('#start').click()
    await page.locator('#model').selectOption(key)
    await page.locator('#prepare').click()
    await expect(page.locator('#progress')).toBeHidden({timeout:900000})
    console.log(key, await page.locator('#state').textContent())
    await expect(page.locator('#chat')).toBeVisible()
    await context.setOffline(true)
    await page.reload()
    await page.locator('#start').click()
    await expect(page.locator('#model')).toHaveValue(key)
    if (key === 'vision') await page.locator('#image').setInputFiles('public/icon192.png')
    await page.locator('#prompt').fill(key === 'vision' ? 'Describe el icono en una frase.' : '¿Cuánto es 2 + 2? Responde solo el número.')
    await page.locator('#submit').click()
    await expect(page.locator('#submit')).toBeEnabled({timeout:260000})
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
