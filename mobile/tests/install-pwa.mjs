// Run only on a disposable GitHub-hosted Linux runner. Installing a PWA can
// register shortcuts with the operating system even in a fresh Chrome profile.
import assert from 'node:assert/strict'
import {chromium} from '@playwright/test'
import {preview} from 'vite'
import {setTimeout as delay} from 'node:timers/promises'

assert.equal(process.platform,'linux')
assert.equal(process.env.GITHUB_ACTIONS,'true')
assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted')
const published = process.argv[2] === '--pages'
const server = published ? null : await preview({preview:{host:'127.0.0.1',port:0}})
const url = published ? 'https://borjamoskv.github.io/babylon60-installer/' : server.resolvedUrls.local[0]
const context = await chromium.launchPersistentContext('',{channel:'chrome',headless:true})
context.setDefaultTimeout(30000)
const page = context.pages()[0] || await context.newPage()
const session = await context.newCDPSession(page)

async function launch(manifestId) {
  // Chrome returns the ID of a tab target. Playwright exposes the page
  // inside that tab, which can have a different target ID.
  const prior = new Set(context.pages())
  const {targetId} = await session.send('PWA.launch',{manifestId})
  assert.ok(targetId)
  const deadline = Date.now() + 20000
  while (Date.now() < deadline) {
    for (const candidate of context.pages()) {
      if (prior.has(candidate) || candidate.isClosed() || candidate.url() !== url) continue
      await candidate.waitForLoadState('domcontentloaded')
      const mode = await candidate.evaluate(() =>
        ['standalone','browser','minimal-ui','fullscreen'].find(m => matchMedia('(display-mode: ' + m + ')').matches))
      console.log('Launched window',candidate.url(),'mode',mode)
      assert.equal(mode,'standalone')
      return candidate
    }
    await delay(250)
  }
  console.log('Pages',context.pages().map(p => [p.url(),prior.has(p)]))
  throw Error('Chrome did not expose a new application page at ' + url)
}

try {
  console.log('Testing',url,(await session.send('Browser.getVersion')).product)
  // After deployment Pages edges may still serve the prior release briefly.
  for (let attempt=1; ; attempt++) {
    const response = await page.goto(url)
    if (response.ok() && await page.locator('#instant').count()) break
    if (!published || attempt>=10) throw Error('Desktop edition unavailable at ' + url)
    await delay(6000)
  }
  await page.waitForSelector('#scan[data-state=ok]')
  await page.waitForFunction(() => navigator.serviceWorker.controller &&
    document.querySelector('#offline').textContent.includes('lista sin conexión'),null,{timeout:75000})
  const manifest = await session.send('Page.getAppManifest')
  assert.equal(manifest.url,new URL('manifest.webmanifest',url).href)
  const metadata = JSON.parse(manifest.data)
  // A relative manifest ID resolves against the start URL's origin, unlike
  // start_url and scope, which resolve against the manifest URL on Pages.
  const manifestId = manifest.manifest.id
  assert.equal(manifestId,new URL(metadata.id,new URL(url).origin).href)
  assert.equal(new URL(manifestId).origin,new URL(url).origin)
  assert.equal(manifest.manifest.startUrl,url)
  assert.equal(manifest.manifest.scope,url)
  console.log('Chrome manifest ID',manifestId,'start URL and scope',url)
  assert.equal(new URL(metadata.start_url,manifest.url).href,url)
  assert.equal(metadata.display,'standalone')
  assert.deepEqual((await session.send('Page.getInstallabilityErrors')).installabilityErrors,[])
  const fingerprint = await page.locator('#fingerprint').textContent()
  assert.ok(fingerprint)
  console.log('PASS manifest, offline cache, installability and initial Genesis')
  // Use the active page's validated manifest. Supplying installUrlOrBundleUrl
  // would start a separate, out-of-page fetch instead of installing this tab.
  await session.send('PWA.install',{manifestId})
  await session.send('PWA.getOsAppState',{manifestId})
  console.log('PASS installed in isolated Chrome profile')
  // CDP installs default to a tab because they skip the interactive install
  // dialog. Select the app-window preference in this disposable profile only.
  await session.send('PWA.changeAppUserSettings',{manifestId,displayMode:'standalone'})
  console.log('Selected app-window launch preference for the test profile')
  const app = await launch(manifestId)
  await app.locator('#instant').click()
  assert.equal(await app.locator('#fingerprint').textContent(),fingerprint)
  await app.locator('#thought').fill('PWA offline test')
  await app.locator('#saveThought').click()
  await app.waitForFunction(() => document.querySelector('#count').textContent === '2 eventos →')
  console.log('PASS standalone launch, same Genesis and saved note')
  await app.close()
  await context.setOffline(true)
  const reopened = await launch(manifestId)
  await reopened.waitForSelector('#recent .activity')
  assert.equal(await reopened.locator('#fingerprint').textContent(),fingerprint)
  assert.equal(await reopened.locator('#count').textContent(),'2 eventos →')
  assert.equal(await reopened.locator('#recent .activity span').first().textContent(),'PWA offline test')
  console.log('PASS offline standalone relaunch, one Genesis and one note')
} finally {
  await context.close()
  await server?.close()
}
