import {test, expect} from '@playwright/test'
import {preview} from 'vite'

let server
test.beforeAll(async () => {
  server = await preview({preview:{host:'127.0.0.1',port:0}})
})
test.afterAll(async () => { await server?.close() })

test('desktop starts without an account and keeps a note offline', async ({page,context}) => {
  test.setTimeout(90000)
  const origin = server.resolvedUrls.local[0]
  const errors = [], external = []
  page.on('pageerror', e => errors.push(e.message))
  context.on('request', request => {
    if (/^https?:/.test(request.url()) && !request.url().startsWith(origin)) external.push(request.url())
  })
  await page.goto(origin)
  await expect(page.locator('#scan[data-state=ok]')).toBeVisible({timeout:30000})
  await expect(page.locator('#offline')).toContainText('lista sin conexión',{timeout:45000})
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await page.getByRole('button',{name:'Abrir mi espacio'}).click()
  await expect(page.locator('nav [data-go=eridu]')).toBeHidden()
  const genesis = await page.locator('#fingerprint').textContent()
  await page.locator('#thought').fill('Sesión de prueba')
  await page.locator('#saveThought').click()
  await expect(page.locator('#count')).toHaveText('2 eventos →')
  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('#recent .activity')).toHaveCount(2)
  await expect(page.locator('#fingerprint')).toHaveText(genesis)
  await page.locator('#assistant').click()
  await page.locator('#query').fill('sesion')
  await page.getByRole('option',{name:/Sesión de prueba/}).click()
  await expect(page.locator('#recordBody')).toHaveText('Sesión de prueba')
  expect(errors).toEqual([])
  expect(external).toEqual([])
})
