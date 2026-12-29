import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const [file,out] = process.argv.slice(2)
await mkdir(out,{recursive:true})
const url = pathToFileURL(file).href
const browser = await chromium.launch({executablePath:process.env.CHROME || undefined,headless:true,
  args:['--disable-background-networking','--disable-component-update','--no-first-run']})
const ctx=await browser.newContext({offline:true,viewport:{width:1366,height:840},reducedMotion:'reduce'})
ctx.setDefaultTimeout(5000)
const issues=[],requests=[]
ctx.on('request',req=>{if(req.url()!==url && !req.url().startsWith('data:'))requests.push(req.url().slice(0,100))})
ctx.on('page',p=>{
  p.on('pageerror',err=>issues.push(err.message))
  p.on('console',msg=>{if(msg.type()==='error')issues.push(msg.text().slice(0,260))})
})
let page=await ctx.newPage()
const shot=name=>page.screenshot({path:join(out,name+'.png')})
try {
  console.log('Chrome',browser.version(),'offline, file://')
  await page.goto(url)
  await page.waitForSelector('#scan[data-state=ok]')
  await shot('portatil')
  assert.ok(!await page.isVisible('#addApp'))
  await page.click('#askHelp');await page.click('#setupHelp button')
  await page.click('#instant')
  assert.ok(!await page.isVisible('#install'))
  assert.ok(!await page.isVisible('nav [data-go=tools]'))
  await page.click('#options')
  assert.ok(!await page.isVisible('#enableAI'))
  await page.fill('#spaceName','Cuaderno de viaje')
  await page.click('#advance');await page.click('#advance')
  const fingerprint=await page.textContent('#fingerprint')
  await page.fill('#thought','Anotar las ideas del viaje')
  await page.click('#saveThought')
  await page.waitForFunction(()=>document.querySelector('#count').textContent==='2 eventos →')
  await page.close()
  page=await ctx.newPage()
  await page.goto(url)
  await page.waitForSelector('#recent button')
  assert.equal(await page.textContent('#count'),'2 eventos →')
  assert.equal(await page.textContent('#fingerprint'),fingerprint)
  assert.equal(await page.textContent('#spaceTitle'),'Cuaderno de viaje')
  await page.click('#assistant')
  await page.fill('#query','viaje')
  await page.waitForSelector('#matches [role=option]')
  await page.keyboard.press('Enter')
  assert.equal(await page.textContent('#recordBody'),'Anotar las ideas del viaje')
  await page.keyboard.press('Escape')
  await page.click('#diagnose')
  await page.waitForSelector('#exportCheck:enabled')
  assert.match(await page.textContent('#healthLine'),/2 eventos/)
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#exportCheck')])
  const db=join(out,'copia-prueba.sqlite')
  await download.saveAs(db)
  assert.equal((await readFile(db)).subarray(0,15).toString(),'SQLite format 3')
  const head=await page.evaluate(()=>new Promise((resolve,reject)=>{
    const req=indexedDB.open('babylon60-cortex-portable-v1')
    req.onerror=()=>reject(req.error)
    req.onsuccess=()=>{
      const db=req.result
      const get=db.transaction('ledger').objectStore('ledger').get('current')
      get.onsuccess=()=>{resolve(get.result.headHash);db.close()}
      get.onerror=()=>reject(get.error)
    }
  }))
  await writeFile(join(out,'checkpoint.txt'),head+'\n')
  await shot('cuaderno')
  assert.deepEqual(requests,[])
  assert.deepEqual(issues,[])
  console.log('PASS portable HTML: first open, settings, save, reopen tab, same genesis, search, verify and export. Extra requests 0. Errors 0.')
} catch(error){
  console.log(issues,requests)
  await shot('error').catch(()=>{})
  throw error
} finally { await browser.close() }
