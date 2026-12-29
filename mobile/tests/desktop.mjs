// Run against a static build. No npm downloads, installed profiles, or model requests.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createServer} from 'node:http'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {resolve,extname,join,sep} from 'node:path'
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const [distPath,originalPath,resultsPath] = process.argv.slice(2)
if (!resultsPath) throw Error('Usage: node tests/desktop.mjs dist original-site results')
const dist=resolve(distPath), previous=resolve(originalPath), out=resolve(resultsPath)
await mkdir(out,{recursive:true})
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.wasm':'application/wasm',
  '.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.png':'image/png'}
let root=dist, calls=0
const prefix='/babylon60-installer/'
const http = createServer(async (req,res)=>{
  const path = new URL(req.url,'http://127.0.0.1/').pathname
  if(path==='/waiting.html'){
    res.writeHead(200,{'Content-Type':'text/html'})
    return res.end('<title>Waiting outside the app scope</title>')
  }
  const file=resolve(root,path.slice(prefix.length)+(path.endsWith('/')?'index.html':''))
  try {
    assert.ok(path.startsWith(prefix) && file.startsWith(root+sep))
    const data=await readFile(file)
    calls++
    res.writeHead(200,{'Content-Type':types[extname(file)]||'text/plain','Cache-Control':'no-store'})
    res.end(data)
  } catch { res.writeHead(404);res.end() }
})
await new Promise(r=>http.listen(0,'127.0.0.1',r))
const url='http://127.0.0.1:'+http.address().port+prefix
let browser, passed=0
const issues=[], external=[]
async function test(label,fn,opts={}) {
  if(process.env.ONLY && !label.includes(process.env.ONLY))return
  root=dist
  const ctx=await browser.newContext({viewport:{width:1366,height:840},reducedMotion:'reduce',locale:'es-ES',...opts})
  const page=await ctx.newPage()
  page.setDefaultTimeout(7500)
  page.on('pageerror',err=>issues.push(err.message))
  ctx.on('request',req=>{
    if (/^https?:/.test(req.url()) && (new URL(req.url()).origin!==new URL(url).origin || /\.gguf/.test(req.url()))) external.push(req.url().split('?')[0])
  })
  const shot=name=>page.screenshot({path:join(out,name+'.png'),animations:'disabled'})
  try {
    await fn(page,ctx,shot)
    assert.deepEqual(issues,[])
    assert.deepEqual(external,[])
    console.log('PASS',++passed,label)
  } catch(err) {
    await shot('failure-'+(passed+1)).catch(()=>{})
    console.error('FAIL',label,err.message,issues,external)
    throw err
  } finally { await ctx.close() }
}
const ready=p=>p.waitForFunction(()=>document.querySelector('#count')?.textContent.includes('evento'))
const cached=p=>p.waitForFunction(()=>navigator.serviceWorker.controller &&
  document.querySelector('#offline').textContent.includes('lista sin conexión'),null,{timeout:25000})
const check=p=>p.waitForSelector('#ledgerCheck[data-state=ok]')
const note=async (p,text)=>{
  await p.fill('#text',text)
  await p.click('#note button')
  await p.waitForFunction(text=>document.querySelector('#events p')?.textContent===text,text)
}
const count=p=>p.locator('#count').textContent()
const hash=p=>p.locator('#fingerprint').textContent()
const next=p=>p.click('#advance')
const setup=async p=>{await next(p);await next(p);await check(p);await next(p)}
async function checkExport(p,out,file){
    // Use the checkpoint of this exact web ledger. The last row's entry_hash
    // is a different field and cannot be used as the expected checkpoint.
    const head=await p.evaluate(()=>new Promise((resolve,reject)=>{
      const open=indexedDB.open('babylon60-cortex')
      open.onerror=()=>reject(open.error)
      open.onsuccess=()=>{
        const db=open.result
        const request=db.transaction('ledger').objectStore('ledger').get('current')
        request.onsuccess=()=>{resolve(request.result.headHash);db.close()}
        request.onerror=()=>reject(request.error)
      }
    }))
    assert.match(head,/^[a-f0-9]{64}$/)
    await writeFile(join(out,'checkpoint.txt'),head+'\n')
    if(process.env.B60_PYTHON)execFileSync(process.env.B60_PYTHON,['-B','-s',new URL('./check_ledger.py',import.meta.url).pathname,file,head],{stdio:'inherit'})
}
const settings='babylon60:desktop:v1'
const noOverflow=async p=>{
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
    [...document.querySelectorAll('#setup[open],.wizard,.setup-shell,main,header')].every(e=>e.scrollWidth<=e.clientWidth+1)))
}
try {
  browser=await chromium.launch({executablePath:process.env.CHROME || undefined,headless:true,
    args:['--disable-background-networking','--disable-component-update','--no-first-run']})
  console.log('Browser',browser.version())
  await test('primer uso, ayuda, validación, preferencias, nota y reapertura sin red',async(p,ctx,shot)=>{
    await p.goto(url);await ready(p);await cached(p)
    assert.equal(await count(p),'1 evento →')
    const fingerprint=await hash(p)
    await shot('01-acceso')
    await noOverflow(p)
    await p.click('#askHelp');await p.click('#setupHelp button')
    await next(p)
    await p.fill('#spaceName','   ');await next(p)
    assert.ok(await p.isVisible('#setupError'))
    await p.fill('#spaceName','Taller de ideas')
    assert.ok(!await p.isVisible('#setupError'))
    await shot('02-preferencias')
    await next(p);await check(p)
    await shot('03-listo')
    await next(p)
    await shot('04-inicio')
    assert.ok(!await p.isVisible('nav [data-go=eridu]'))
    assert.equal(await p.textContent('#welcome'),'Taller de ideas')
    await p.click('#newNote');await note(p,'<b>Nota local</b>')
    await shot('05-ledger')
    assert.equal(await count(p),'2 eventos →')
    assert.equal(await p.locator('#events p b').count(),0)
    assert.ok(!await p.isVisible('#events code'))
    await p.locator('#events summary').first().click()
    assert.match(await p.textContent('#events code'),/^[a-f0-9]{64}$/)
    assert.ok(await p.isVisible('#events code'))
    await ctx.setOffline(true)
    const before=calls
    await p.reload();await ready(p)
    assert.equal(await hash(p),fingerprint)
    assert.equal(await count(p),'2 eventos →')
    assert.ok(!await p.isVisible('#setup'))
    assert.equal(await p.textContent('#spaceTitle'),'Taller de ideas')
    await p.click('#count');assert.equal(await p.textContent('#events p'),'<b>Nota local</b>')
    await p.click('#verify')
    await p.waitForFunction(()=>document.querySelector('#toast').textContent.includes('evento #2'))
    await p.click('nav [data-go=tools]');await p.click('#run')
    await p.waitForFunction(()=>document.querySelector('#result').textContent.includes('UnitType'))
    assert.equal(calls,before)
  })
  await test('actualización desde la web anterior, preferencias y reconfiguración',async(p,ctx,shot)=>{
    root=previous
    await p.goto(url);await ready(p)
    const fingerprint=await hash(p)
    await p.click('#count');await note(p,'Texto anterior')
    await p.evaluate(()=>localStorage.setItem('babylon60-eridu-model','embedding'))
    root=dist
    await p.reload();await ready(p)
    await next(p)
    assert.equal(await p.isChecked('#enableAI'),true)
    await p.fill('#spaceName','Espacio anterior')
    await p.selectOption('#initialView','ledger')
    await next(p);await check(p);await next(p)
    assert.equal(await p.textContent('#events p'),'Texto anterior')
    assert.equal(await p.locator('#events li').count(),2)
    assert.equal(await p.inputValue('#model'),'embedding')
    await p.click('#options');await p.fill('#spaceName','Descartar');await p.click('#cancelSetup')
    await p.reload();await ready(p);await p.waitForSelector('#events p')
    assert.equal(await p.textContent('#spaceTitle'),'Espacio anterior')
    assert.equal(await hash(p),fingerprint)
    await p.click('#options');await p.click('#backStep');await setup(p)
    assert.equal(await count(p),'2 eventos →')
    assert.equal(await p.evaluate(()=>localStorage.getItem('babylon60-eridu-model')),'embedding')
  },{serviceWorkers:'block'})
  await test('IndexedDB bloqueado en una carga y recuperación sin pérdida',async(p,ctx,shot)=>{
    await p.goto(url);await ready(p)
    const fingerprint=await hash(p)
    await p.addInitScript(()=>{
      if (!sessionStorage.getItem('fault-test')) {
        sessionStorage.setItem('fault-test','1')
        Object.defineProperty(window,'indexedDB',{get(){throw new DOMException('Denied','SecurityError')}})
      }
    })
    await p.reload()
    await next(p)
    await p.fill('#spaceName','Mi borrador')
    await next(p)
    await p.waitForSelector('#ledgerCheck[data-state=error]')
    assert.ok(await p.isDisabled('#advance'))
    await shot('06-recuperacion')
    await p.click('#retryCheck');await ready(p)
    await check(p);await next(p)
    assert.equal(await p.textContent('#spaceTitle'),'Mi borrador')
    assert.equal(await hash(p),fingerprint)
    assert.equal(await count(p),'1 evento →')
  })
  await test('cancelación de instalación simulada y continuación en navegador',async(p,ctx,shot)=>{
    await p.goto(url);await ready(p)
    await p.evaluate(()=>{
      const e=new Event('beforeinstallprompt',{cancelable:true})
      e.prompt=async()=>{window.prompted=(window.prompted||0)+1}
      e.userChoice=Promise.resolve({outcome:'dismissed'})
      window.dispatchEvent(e)
    })
    await p.click('#addApp');await p.click('#promptInstall')
    assert.equal(await p.evaluate(()=>window.prompted),1)
    assert.match(await p.textContent('#installResult'),/Cancelaste/)
    assert.equal(await p.isVisible('#promptInstall'),false)
    await setup(p)
    assert.equal(await count(p),'1 evento →')
  })
  await test('preferencias incompatibles conservadas y modo de sesión',async(p)=>{
    await p.addInitScript(k=>localStorage.setItem(k,'{antiguo'),settings)
    await p.goto(url);await ready(p)
    await next(p);await next(p);await check(p)
    assert.ok(await p.isVisible('#setupError'));await next(p)
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),settings),'{antiguo')
    assert.ok(await p.isVisible('#home'))
  })
  await test('diseño adaptable y guía de Safari simulada',async(p,ctx,shot)=>{
    await p.addInitScript(()=>{
      Object.defineProperty(navigator,'platform',{value:'MacIntel'})
      Object.defineProperty(navigator,'userAgent',{value:'Version/18.0 Safari/605.1.15'})
      window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();e.stopImmediatePropagation()})
    })
    await p.goto(url);await ready(p)
    await p.click('#addApp')
    assert.match(await p.textContent('#installText'),/Añadir al Dock/)
    await shot('07-instalar')
    for(const width of [1440,1024,860,720,375,320]){
      await p.setViewportSize({width,height:720})
      await noOverflow(p)
    }
    await p.setViewportSize({width:1024,height:720})
    await p.click('#backStep');await setup(p)
    await noOverflow(p)
    await shot('08-portatil')
  })
  await test('regresión móvil, nota y almacenamiento local',async(p,ctx,shot)=>{
    await p.goto(url);await ready(p)
    assert.equal(await p.isVisible('#setup'),false)
    await noOverflow(p);await shot('09-movil')
    await p.click('#count');await note(p,'Móvil')
    await p.reload();await ready(p);assert.equal(await count(p),'2 eventos →')
    await p.click('nav [data-go=eridu]')
    assert.ok(await p.isVisible('#model'))
  }, {viewport:{width:375,height:812},isMobile:true,hasTouch:true})
  await test('exportación SQLite de un registro con dos eventos',async(p,ctx,shot)=>{
    await p.goto(url);await ready(p);await setup(p)
    await p.click('#newNote');await note(p,'Copia de prueba')
    await p.click('nav [data-go=home]')
    const [download]=await Promise.all([p.waitForEvent('download'),p.click('#backup')])
    assert.equal(download.suggestedFilename(),'mcp_ledger.db')
    const file=join(out,'copia-prueba.sqlite')
    await download.saveAs(file)
    assert.equal((await readFile(file)).subarray(0,15).toString(),'SQLite format 3')
    await checkExport(p,out,file)
  })
  await test('ajustes simultáneos en dos pestañas sin sobreescritura',async(p,ctx)=>{
    await p.goto(url);await ready(p)
    const other=await ctx.newPage()
    await other.goto(url);await ready(other)
    await next(p);await p.fill('#spaceName','Conservar este');await next(p);await check(p);await next(p)
    await setup(other)
    assert.ok(await other.isVisible('#setupError'))
    await next(other)
    const value=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),settings)
    assert.equal(value.name,'Conservar este')
    assert.equal(await count(other),'1 evento →')
  })
  await test('teclado, etiquetas y contraste de la pantalla inicial',async(p,ctx,shot)=>{
    await p.goto(url);await ready(p)
    await p.locator('#askHelp').focus()
    await p.keyboard.press('Tab')
    assert.ok(await p.locator('#instant').evaluate(e=>e===document.activeElement && parseInt(getComputedStyle(e).outlineWidth)>=2))
    await p.keyboard.press('Tab')
    assert.ok(await p.locator('#addApp').evaluate(e=>e===document.activeElement && e.matches(':focus-visible')))
    await p.keyboard.press('Enter')
    assert.ok(await p.isVisible('#installInfo'))
    await p.click('#backStep')
    await p.locator('#addApp').focus()
    await p.keyboard.press('Tab')
    assert.ok(await p.locator('#advance').evaluate(e=>e===document.activeElement && parseInt(getComputedStyle(e).outlineWidth)>=2))
    const ratios=await p.evaluate(()=>{
      const rgb=c=>c.match(/[0-9.]+/g).map(Number)
      function light(c){
        const [r,g,b]=rgb(c).map(n=>n/255).map(x=>x<=0.04045?x/12.92:((x+.055)/1.055)**2.4)
        return .2126*r+.7152*g+.0722*b
      }
      return ['#stepTitle','#eyebrow','#askHelp','#accessStep p','#stepTitle em','#addApp','#instant','#advance'].map(selector=>{
        const item=document.querySelector(selector)
        let parent=item
        while(parent && getComputedStyle(parent).backgroundColor==='rgba(0, 0, 0, 0)')parent=parent.parentElement
        const l1=light(getComputedStyle(item).color),l2=light(getComputedStyle(parent).backgroundColor)
        return Math.round(100*(Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05))/100
      })
    })
    console.log('Contrast samples',ratios)
    assert.ok(Math.min(...ratios)>=7)
    await p.keyboard.press('Enter')
    assert.ok(await p.isVisible('#prefsStep'))
    assert.equal(await p.getByLabel('Nombre de tu espacio').count(),1)
    await p.check('#enableAI')
    await next(p);await check(p);await next(p)
    await p.click('nav [data-go=eridu]')
    assert.ok(await p.isVisible('#model'))
  })
  await test('ventana estrecha, guía de instalación y acceso a ajustes',async(p,ctx,shot)=>{
    await p.goto(url);await ready(p);await noOverflow(p)
    assert.ok(await p.isVisible('#setup'))
    await setup(p);await noOverflow(p)
    assert.ok(await p.isVisible('#options'))
    assert.ok(!await p.isVisible('nav [data-go=eridu]'))
    await p.click('#options');await p.click('#backStep');await p.click('#addApp')
    await noOverflow(p)
  },{viewport:{width:375,height:720}})
  await test('ventana en modo independiente simulado',async(p)=>{
    await p.addInitScript(()=>{
      const match=window.matchMedia.bind(window)
      window.matchMedia=q=>q==='(display-mode: standalone)'?match('(min-width: 1px)'):match(q)
    })
    await p.goto(url);await ready(p)
    assert.ok(!await p.isVisible('#addApp'))
    assert.match(await p.textContent('#installTitle'),/Estás en la aplicación/)
    await setup(p)
    assert.equal(await p.isVisible('#install'),false)
  })
  await test('solicitud aceptada sin confirmar y posterior appinstalled simulados',async(p)=>{
    await p.goto(url);await ready(p)
    await p.evaluate(()=>{
      const e=new Event('beforeinstallprompt',{cancelable:true})
      e.prompt=async()=>{}
      e.userChoice=Promise.resolve({outcome:'accepted'})
      window.dispatchEvent(e)
    })
    await p.click('#addApp');await p.click('#promptInstall')
    assert.match(await p.textContent('#installResult'),/Espera la confirmación/)
    assert.doesNotMatch(await p.textContent('#installTitle'),/confirmada/)
    await p.evaluate(()=>window.dispatchEvent(new Event('appinstalled')))
    assert.match(await p.textContent('#installTitle'),/confirmada/)
    await setup(p)
    assert.equal(await p.isVisible('#install'),false)
  })
  await test('sustitución de la caché antigua sin duplicar Génesis',async(p,ctx)=>{
    root=previous
    await p.goto(url);await ready(p);await cached(p)
    const fingerprint=await hash(p)
    await p.click('#count');await note(p,'Anterior a la actualización')
    root=dist
    // Resolve only when the replacement worker actually reaches the given
    // state. Do not treat a Promise returned from a polling predicate as true.
    const waitForWorker=async ({scope, state})=>{
      const reg=await navigator.serviceWorker.getRegistration(scope)
      if(state==='installed') await reg.update()
      const worker=reg.installing || reg.waiting || reg.active
      return new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(Error('worker stayed '+worker.state)),20000)
        function changed(){
          if(worker.state===state || worker.state==='redundant'){
            clearTimeout(timeout)
            worker.removeEventListener('statechange',changed)
            resolve(worker.state)
          }
        }
        worker.addEventListener('statechange',changed)
        changed()
      })
    }
    assert.equal(await p.evaluate(waitForWorker,{scope:url,state:'installed'}),'installed')
    const after=await ctx.newPage()
    // The existing worker intentionally waits for every client to exit.
    // Wait outside its scope before opening the new app.
    await after.goto(new URL('/waiting.html',url).href)
    await p.close()
    after.setDefaultTimeout(7500)
    assert.equal(await after.evaluate(waitForWorker,{scope:url,state:'activated'}),'activated')
    const activeKeys=await after.evaluate(()=>caches.keys())
    assert.equal(activeKeys.length,1)
    const activeWorker=await readFile(join(dist,'sw.js'),'utf8')
    assert.ok(activeWorker.includes(activeKeys[0].slice(-64)))
    after.on('pageerror',err=>issues.push(err.message))
    await after.goto(url)
    await after.waitForSelector('#setup[open]')
    await ready(after)
    await setup(after)
    assert.equal(await count(after),'2 eventos →')
    assert.equal(await hash(after),fingerprint)
    await after.click('#count')
    assert.equal(await after.textContent('#events p'),'Anterior a la actualización')
  })
  await test('almacenamiento dañado en perfil de prueba, sin reemplazo silencioso',async(p)=>{
    await p.goto(url);await ready(p)
    const fingerprint=await hash(p)
    const fixture=async operation=>new Promise((resolve,reject)=>{
      const open=indexedDB.open('babylon60-cortex')
      open.onerror=()=>reject(open.error)
      open.onsuccess=()=>{
        const db=open.result
        const tx=db.transaction('ledger',operation==='read'?'readonly':'readwrite')
        const store=tx.objectStore('ledger')
        const get=store.get('current')
        let count
        tx.oncomplete=()=>{db.close();resolve(count)}
        tx.onabort=()=>reject(tx.error)
        get.onsuccess=()=>{
          const item=get.result
          if(operation==='damage')item.count+=1
          if(operation==='restore')item.count-=1
          if(operation!=='read')store.put(item,'current')
          count=item.count
        }
      }
    })
    assert.equal(await p.evaluate(fixture,'damage'),2)
    await p.reload();await next(p);await next(p)
    await p.waitForSelector('#ledgerCheck[data-state=error]')
    assert.ok(await p.isDisabled('#advance'))
    assert.equal(await p.evaluate(fixture,'read'),2)
    assert.equal(await p.evaluate(fixture,'restore'),1)
    await p.click('#retryCheck');await ready(p);await check(p);await next(p)
    assert.equal(await hash(p),fingerprint)
    assert.equal(await count(p),'1 evento →')
  })
  await test('sin servicio de caché se permite entrar con conexión',async(p)=>{
    await p.addInitScript(()=>Object.defineProperty(navigator,'serviceWorker',{value:undefined}))
    await p.goto(url);await ready(p)
    await next(p);await next(p)
    await p.waitForSelector('#offlineCheck[data-state=error]')
    assert.match(await p.textContent('#stepTitle'),/con conexión/)
    await next(p)
    await p.click('#newNote');await note(p,'Con conexión')
    assert.equal(await count(p),'2 eventos →')
  })
  await test('portada sin formularios, una pulsación, escritura, búsqueda y copia sin red',async(p,ctx,shot)=>{
    await p.goto(url);await ready(p);await cached(p)
    assert.equal(await p.locator('#setup input:visible,#setup select:visible').count(),0)
    await p.click('#instant')
    assert.equal(await p.isVisible('#setup'),false)
    assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),settings),{name:'Mi espacio',start:'home',ai:false})
    await p.waitForSelector('#recent .activity')
    await ctx.setOffline(true)
    const value='Preparar la sesión de música <b>mañana</b>'
    await p.fill('#thought',value)
    await p.keyboard.press('Meta+Enter')
    await p.waitForFunction(()=>document.querySelector('#recent span')?.textContent.includes('música'))
    assert.equal(await p.inputValue('#thought'),'')
    assert.equal(await count(p),'2 eventos →')
    await p.fill('#thought','Revisar el diseño de la portada')
    await p.click('#saveThought')
    await p.waitForFunction(()=>document.querySelectorAll('#recent button').length===3)
    await p.mouse.move(0,0)
    await shot('10-escritorio')
    await p.keyboard.press('Control+k')
    await p.fill('#query','musica')
    await p.waitForSelector('#matches [role=option]')
    assert.equal(await p.locator('#matches [role=option]').count(),1)
    await p.keyboard.press('Enter')
    assert.equal(await p.textContent('#recordBody'),value)
    assert.equal(await p.locator('#recordBody b').count(),0)
    assert.match(await p.textContent('#recordHash'),/^[a-f0-9]{64}$/)
    await p.keyboard.press('Escape')
    await p.click('#assistant')
    await p.waitForFunction(()=>document.querySelector('#queryState').textContent==='2 notas')
    await p.keyboard.press('ArrowDown')
    assert.equal(await p.getAttribute('#query','aria-activedescendant'),'match-1')
    await shot('11-asistente')
    await p.fill('#query','comprobar')
    await p.keyboard.press('Enter')
    await p.waitForFunction(()=>document.querySelector('#healthLine').textContent.includes('3 eventos'))
    await p.click('#runCheck')
    await p.waitForSelector('#runCheck:enabled')
    await shot('12-estado')
    const [download]=await Promise.all([p.waitForEvent('download'),p.click('#exportCheck')])
    const dir=join(out,'rapida')
    await mkdir(dir,{recursive:true})
    const file=join(dir,'copia-prueba.sqlite')
    await download.saveAs(file)
    await checkExport(p,dir,file)
    await p.reload();await ready(p)
    assert.ok(!await p.isVisible('#setup'))
    await p.waitForFunction(()=>document.querySelectorAll('#recent button').length===3)
    await p.click('#seeHistory')
    await p.waitForSelector('#events p')
    assert.equal(await p.locator('#events p').nth(1).textContent(),value)
    await p.click('#lookup');await p.fill('#query','algo inexistente')
    await p.waitForFunction(()=>document.querySelector('#queryState').textContent.includes('Sin resultados'))
    await p.keyboard.press('Escape')
  })
  await test('fallo de lectura después de guardar y reintento sin duplicados',async(p,ctx,shot)=>{
    await p.goto(url);await ready(p);await p.click('#instant');await p.waitForSelector('#recent button')
    await p.evaluate(()=>{
      const method=IDBDatabase.prototype.transaction
      let writing=false
      IDBDatabase.prototype.transaction=function(store,mode,...args){
        if(writing && mode==='readonly'){
          IDBDatabase.prototype.transaction=method
          throw new DOMException('test read-back','UnknownError')
        }
        if(mode==='readwrite')writing=true
        return method.call(this,store,mode,...args)
      }
    })
    await p.fill('#thought','Conservar el borrador')
    await p.click('#saveThought')
    await p.waitForFunction(()=>document.querySelector('#saveMessage').textContent.includes('No se pudo confirmar'))
    assert.equal(await p.inputValue('#thought'),'Conservar el borrador')
    await shot('13-reintento')
    await p.click('#saveThought')
    await p.waitForFunction(()=>document.querySelector('#thought').value==='')
    await p.reload();await ready(p)
    assert.equal(await count(p),'2 eventos →')
    await p.waitForSelector('#recent button')
    assert.equal(await p.textContent('#recent span'),'Conservar el borrador')
  })
  await test('buscar también fuera de los veinte eventos del historial inicial',async(p)=>{
    await p.goto(url);await ready(p);await p.click('#instant')
    for(let i=0;i<22;i++){
      await p.fill('#thought',i?'Nota '+i:'Árbol de la plaza')
      await p.click('#saveThought')
      await p.waitForFunction(()=>document.querySelector('#thought').value==='')
    }
    await p.click('#find')
    await p.fill('#query','arbol')
    await p.waitForSelector('#matches [role=option]')
    await p.keyboard.press('Enter')
    assert.equal(await p.textContent('#recordBody'),'Árbol de la plaza')
    assert.equal(await p.textContent('#recordTitle'),'Nota #000002')
  })
  await test('portada y espacio en ventana pequeña, portátil y pantalla ancha',async(p,ctx,shot)=>{
    await p.goto(url);await ready(p)
    for(const [width,height] of [[320,640],[390,760],[768,980],[860,720],[1024,710],[1440,900],[1920,1080]]){
      await p.setViewportSize({width,height})
      await noOverflow(p)
      await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))))
      if([390,860,1440].includes(width))await shot('portada-'+width)
      assert.ok(await p.locator('#instant').evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight))
    }
    await p.click('#instant')
    for(const width of [320,375,860,1000,1200,1440]){
      await p.setViewportSize({width,height:760})
      await noOverflow(p)
      await p.click('#find')
      await p.waitForSelector('#query')
      await p.keyboard.press('Escape')
    }
  })
  console.log('PASS all',passed,'external/model requests',external.length,'page errors',issues.length)
} finally { await browser?.close();http.close();http.closeAllConnections() }
