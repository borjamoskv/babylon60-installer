import { openLedger, verifyLedger, appendEvent, recentEvents, exportLedger } from './ledger.js'
import { icons, seal } from './art.js'
import { runTool, samples } from './tools.js'
import { setupChat } from './chat.js'

const $ = id => document.getElementById(id)
const dom = (name, value) => {
  const node = document.createElement(name)
  node.textContent = value
  return node
}
let timer, installPrompt, limit = 20
function toast(message) {
  clearTimeout(timer)
  $('toast').textContent = message
  $('toast').hidden = false
  timer = setTimeout(() => $('toast').hidden = true, 5000)
}

function action(id, handler, type='click') {
  $(id).addEventListener(type, async event => {
    event.preventDefault()
    const control = $(id).matches('form') ? $(id).querySelector('button') : $(id)
    control.disabled = true
    try { await handler() }
    catch (error) { toast(error.message) }
    finally { control.disabled = false }
  })
}

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault()
  installPrompt = event
})
window.addEventListener('appinstalled', () => $('install').hidden = true)
action('install', async () => {
  if (!installPrompt) return $('guide').showModal()
  await installPrompt.prompt()
  installPrompt = null
})

async function offline() {
  if (import.meta.env.DEV) {
    $('offline').textContent = 'Vista previa de desarrollo'
    return
  }
  try {
    const registration = await navigator.serviceWorker.register('./sw.js')
    const update = () => {
      if (registration.waiting) $('offline').textContent = 'Actualización lista. Cierra y abre la app para aplicarla.'
    }
    const worker = registration.installing
    if (worker) worker.addEventListener('statechange', () => {
      if (worker.state === 'redundant' && !registration.active) $('offline').textContent = 'Conéctate y vuelve a abrir para completar la instalación.'
      update()
    })
    await navigator.serviceWorker.ready
    $('offline').textContent = 'App lista sin conexión · Modelos por separado'
    update()
  } catch {
    $('offline').textContent = 'No se pudo guardar la app sin conexión.'
  }
}

function counter(count) {
  $('count').textContent = count + (count === 1 ? ' evento' : ' eventos') + ' →'
}
async function timeline() {
  const events = await recentEvents(limit + 1)
  $('events').replaceChildren()
  $('more').hidden = events.length <= limit
  for (const row of events.slice(0,limit)) {
    const entry = dom('li', '')
    const title = row.seq === 1 ? 'Génesis' : row.event_type === 'local.note' ? 'Nota' : row.event_type
    entry.append(dom('b', '#' + String(row.seq).padStart(6,'0') + ' · ' + title),
      dom('small', new Date(row.timestamp).toLocaleString('es-ES')))
    if (row.payload.text) entry.append(dom('p',row.payload.text))
    entry.append(dom('code',row.entry_hash))
    $('events').append(entry)
  }
  counter(events[0].seq)
}
function navigate(id) {
  for (const section of document.querySelectorAll('main section')) section.hidden = section.id !== id
  for (const button of document.querySelectorAll('nav button')) {
    if (button.dataset.go === id) button.setAttribute('aria-current','page')
    else button.removeAttribute('aria-current')
  }
  window.scrollTo(0,0)
  if (id === 'ledger') timeline().catch(error => toast(error.message))
}

function setupTools() {
  const update = () => {
    const sample = samples[$('tool').value]
    $('program').hidden = !sample
    $('picker').hidden = !!sample
    $('source').value = sample || ''
    $('result').textContent = ''
  }
  $('tool').onchange = update
  $('files').onchange = () => $('directory').value = ''
  $('directory').onchange = () => $('files').value = ''
  update()
  action('run', async () => {
    const key = $('tool').value
    $('tool').disabled = true
    $('result').textContent = 'Analizando…'
    try {
      if (samples[key]) $('result').textContent = await runTool(key,$('source').value)
      else {
        const {inspectFiles} = await import('./files.js')
        $('result').textContent = await inspectFiles([...$('directory').files, ...$('files').files],key)
      }
    } catch (error) {
      $('result').textContent = error.message
    } finally { $('tool').disabled = false }
  })
}

async function start() {
  const receipt = await openLedger()
  $('boot').hidden = true
  icons()
  if (!receipt.created) $('welcome').textContent = 'Tu ledger está listo.'
  $('stamp').textContent = new Date(receipt.timestamp).toLocaleString('es-ES', {
    day:'numeric', month:'short', year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'UTC'
  }) + ' UTC'
  $('fingerprint').textContent = receipt.hash.slice(0,10) + ' … ' + receipt.hash.slice(-10)
  action('copy', async () => {
    await navigator.clipboard.writeText(receipt.hash)
    toast('Huella de Génesis copiada')
  })
  action('note', async () => {
    const text = $('text').value.trim()
    if (!text) throw Error('Escribe una nota.')
    await appendEvent('local.note',{text, id:crypto.randomUUID()})
    $('text').value = ''
    await timeline()
    toast('Evento registrado y verificado')
  },'submit')
  action('verify', async () => {
    const receipt = await verifyLedger()
    await timeline()
    toast('Cadena verificada hasta el evento #' + receipt.count)
  })
  action('more', () => { limit += 20; return timeline() })
  action('export', async () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([await exportLedger()],{type:'application/vnd.sqlite3'}))
    link.download = 'mcp_ledger.db'
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href),60000)
  })
  counter(receipt.count)
  for (const button of document.querySelectorAll('[data-go]')) button.onclick = () => navigate(button.dataset.go)
  document.querySelector('nav').hidden = false
  const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches
  $('install').hidden = !!installed
  $('ios').hidden = installed || !(/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))
  navigate('home')
  seal($('seal'),receipt.hash)
  offline()
  setupTools()
  setupChat($)
}

start().catch(error => {
  $('boot').hidden = false
  $('boot').textContent = 'No se pudo abrir o verificar el ledger. Conserva los datos de este navegador. ' + error.message
})
