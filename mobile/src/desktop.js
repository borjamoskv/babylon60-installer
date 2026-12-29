// Desktop is a presentation layer. The existing app owns IndexedDB, receipt
// verification, model downloads, install events and the service worker.
import {connectStudio} from './studio.js'

const el = id => document.getElementById(id)
const portable = document.documentElement.hasAttribute('data-portable')
const wide = matchMedia('(min-width: 860px)')
// A narrow app window on a computer should keep its desktop preferences.
const desktop = () => portable || wide.matches || matchMedia('(pointer: fine)').matches
const standalone = matchMedia('(display-mode: standalone)')
const key = portable ? 'babylon60:portable:v1' : 'babylon60:desktop:v1'
const initial = portable ? ['home','ledger'] : ['home','ledger','tools']
const setup = el('setup')
const sections = ['accessStep', 'prefsStep', 'checkStep']
const titles = ['Instalar en el escritorio', 'Tu espacio de trabajo', 'Preparando tu espacio']
const steps = [...el('steps').children]
let installing = false, page = 0, promptEvent, installed = false, started = false, config, snapshot
let timedOut = false, skipped = false, blocked = false

function read() {
  try {
    snapshot = localStorage.getItem(key)
    if (snapshot === null) return
    const saved = JSON.parse(snapshot)
    if (typeof saved?.name === 'string' && saved.name.trim() && saved.name.length <= 48 &&
        initial.includes(saved.start) && typeof saved.ai === 'boolean') return saved
  } catch { /* Continue without overwriting a blocked or unknown settings format. */ }
  blocked = true
}
config = read()

const appWindow = () => standalone.matches || !!navigator.standalone
function installOptions() {
  const running = appWindow()
  const cover = page === 0 && !installing
  setup.classList.toggle('cover',cover)
  el('installInfo').hidden = !installing
  el('localInfo').hidden = installing
  el('promptInstall').hidden = !promptEvent || running || installed
  el('instant').hidden = !cover
  el('addApp').hidden = portable || !cover || running || installed
  el('accessLead').hidden = installing
  if (page === 0) {
    el('advance').firstElementChild.textContent = cover ? 'Personalizar' : 'Seguir en el navegador'
    el('backStep').hidden = cover
    if (cover) {
      const phrase = document.createElement('em')
      phrase.textContent = 'en tu equipo.'
      el('stepTitle').replaceChildren('Tu memoria, ',phrase)
      el('eyebrow').textContent = portable ? 'CORTEX · Edición portátil' : running ? 'Aplicación web · CORTEX' : 'CORTEX · Memoria local'
    }
    checks()
  }
  if (!installing && !running) return
  const mac = /Mac/.test(navigator.platform) && navigator.maxTouchPoints < 2
  const safari = mac && /Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Edg\//.test(navigator.userAgent)
  el('installTitle').textContent = running ? 'Estás en la aplicación web' : installed ? 'Instalación confirmada' :
    promptEvent ? 'Instala desde este navegador' : safari ? 'Safari · macOS 14 o posterior' : 'Instalación desde el menú'
  const note = 'Ábrela desde su icono antes de crear notas. La app puede tener un registro independiente.'
  el('installText').textContent = running ? 'Puedes continuar aquí. Tus notas se guardan en este espacio.' :
    installed ? note : promptEvent ? 'El navegador te pedirá confirmación. ' + note : (safari ?
    'Elige Archivo → Añadir al Dock y confirma con Añadir. ' :
    'En Chrome o Edge, busca «Instalar» en el menú o en la barra de direcciones. Si no aparece, puedes usar esta pestaña. ' +
    (mac ? 'En Safari con macOS 14 o posterior, usa Archivo → Añadir al Dock. ' : '')) + note
}
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault()
  promptEvent = event
  installOptions()
})
window.addEventListener('appinstalled', () => {
  installed = true
  promptEvent = null
  el('install').hidden = true
  el('installResult').textContent = ''
  installOptions()
})
standalone.addEventListener('change', installOptions)
el('addApp').onclick = () => { installing = true; display(0) }

async function askInstall() {
  const event = promptEvent
  if (!event) return
  promptEvent = null
  el('promptInstall').disabled = true
  let message
  try {
    await event.prompt()
    const {outcome} = await event.userChoice
    message = outcome === 'accepted' ? 'Solicitud enviada. Espera la confirmación del navegador.' :
      'Cancelaste la instalación. Puedes seguir aquí o volver a intentarlo desde el menú.'
  } catch {
    message = 'No se pudo abrir la solicitud. Prueba desde el menú del navegador.'
  } finally {
    el('promptInstall').disabled = false
    el('installResult').textContent = installed ? '' : message
    installOptions()
    if (!setup.open && !installed) show(0, true)
  }
}
el('promptInstall').onclick = askInstall
// Keep the original handler on phones. A prompt can only be used once.
el('install').addEventListener('click', event => {
  if (!desktop()) return
  event.stopImmediatePropagation()
  if (promptEvent) askInstall()
  else show(0, true)
}, true)

function error(message = '') {
  el('setupError').hidden = !message
  el('setupError').textContent = message
}
function go(id) {
  document.querySelector('nav [data-go="' + id + '"]').click()
}
function apply(settings) {
  document.body.classList.toggle('local-only', !settings.ai)
  el('spaceTitle').textContent = settings.name
  el('spaceTitle').title = settings.name
  el('welcome').textContent = settings.name
  go(settings.start)
  const title = el(settings.start).querySelector('h1')
  title.tabIndex = -1
  title.focus({preventScroll:true})
}
function show(index, install = false) {
  el('spaceName').removeAttribute('aria-invalid')
  el('spaceName').value = config?.name || 'Mi espacio'
  el('initialView').value = config?.start || 'home'
  let existing = false
  try { existing = !portable && !!localStorage.getItem('babylon60-eridu-model') } catch {}
  el('enableAI').checked = !portable && (config?.ai ?? existing)
  installing = install
  if (!setup.open) setup.showModal()
  display(index)
}
function display(index) {
  page = index
  if (index !== 0) installing = false
  setup.classList.toggle('cover',index === 0 && !installing)
  setup.dataset.page = String(index)
  el('addApp').hidden = true
  el('instant').hidden = true
  error()
  setup.scrollTop = 0
  sections.forEach((id, i) => { el(id).hidden = i !== index })
  steps.forEach((step, i) => {
    step.classList.toggle('done', i < index)
    step.firstElementChild.textContent = i < index ? '✓' : i + 1
    if (index === i) step.setAttribute('aria-current','step')
    else step.removeAttribute('aria-current')
  })
  el('stepTitle').textContent = titles[index]
  el('eyebrow').textContent = config ? 'Configuración' : 'Primer acceso'
  el('backStep').hidden = index === 0
  el('cancelSetup').hidden = !config && !skipped
  el('advance').disabled = false
  el('advance').firstElementChild.textContent = index === 1 ? 'Comprobar' : 'Continuar'
  if (index === 0) installOptions()
  if (index === 2) {
    el('review').textContent = el('spaceName').value.trim() + ' · ' +
      el('initialView').selectedOptions[0].textContent + (el('enableAI').checked ? ' · ERIDU visible' : ' · Sin IA')
    checks()
    if (blocked) error('No podemos guardar las preferencias en este perfil. Puedes usar la sesión sin cambiar las preferencias anteriores.')
  }
  el('stepTitle').focus({preventScroll:true})
}
function openOK() {
  return el('boot').hidden && !document.querySelector('nav').hidden && !!el('fingerprint').textContent
}
const originalBoot = 'Abriendo tu ledger y verificando Génesis…'
function checks() {
  const ready = openOK()
  const failed = !ready && (timedOut || el('boot').textContent !== originalBoot)
  el('rescue').hidden = !failed
  if (ready && !started) {
    started = true
    if (config && desktop() && !setup.open) apply(config)
    if (portable || installed) el('install').hidden = true
  }
  if (!setup.open) return
  const status = el('offline').textContent
  const cached = /lista sin conexión|Actualización lista/.test(status)
  const missed = !cached && (timedOut || /No se pudo|Conéctate|Vista previa/.test(status))
  if (page === 0) {
    el('scan').dataset.state = ready ? 'ok' : failed ? 'error' : 'wait'
    el('scanInfo').textContent = ready ? 'Registro verificado' +
      (cached ? ' · Listo sin conexión' : missed ? ' · Requiere conexión' : ' · Preparando acceso sin conexión…') :
      failed ? 'No se pudo verificar el registro. Revisa el almacenamiento.' : 'Comprobando CORTEX…'
    el('instant').disabled = !ready && !failed
    el('instant').firstElementChild.textContent = failed ? 'Ver cómo resolverlo' : 'Abrir mi espacio'
  }
  if (page !== 2) return
  const row = (id, state, info) => {
    el(id).dataset.state = state
    el(id).lastElementChild.textContent = info
  }
  row('ledgerCheck', ready ? 'ok' : failed ? 'error' : 'wait',
    ready ? el('count').textContent.replace(' →','') + ' · Génesis verificado' : failed ?
      'No se pudo abrir o validar el registro. Revisa el almacenamiento y los permisos del sitio. Conserva los datos de este perfil.' :
      'Abriendo y verificando los datos locales…')
  row('offlineCheck', cached ? 'ok' : missed || failed ? 'error' : 'wait',
    failed ? 'Pendiente hasta que se abra el registro.' : cached ? status : missed ?
    'Sin confirmar. Puedes usar la web con conexión. Reintenta con red y espacio disponible.' : 'Preparando los archivos de la aplicación…')
  el('stepTitle').textContent = failed ? 'Revisa el almacenamiento' : ready ?
    (missed ? 'Disponible con conexión' : cached ? 'Tu espacio está listo' : 'CORTEX está listo') : titles[2]
  el('retryCheck').hidden = !failed && !missed
  el('advance').disabled = !ready
  el('advance').firstElementChild.textContent = blocked ? 'Usar en esta sesión' : config ? 'Guardar cambios' : 'Entrar en BABYLON'
}

const observer = new MutationObserver(checks)
for (const node of [el('boot'), el('offline'), el('count'), document.querySelector('nav')]) {
  observer.observe(node, {childList:true, characterData:true, subtree:true, attributes:true, attributeFilter:['hidden']})
}
setTimeout(() => { timedOut = true; checks() }, 20000)
function openOnDesktop() {
  document.body.classList.toggle('desktop-mode',desktop())
  if (!desktop() || setup.open) return
  if (!config && !skipped) show(0)
  else if (config && openOK() && !el('spaceTitle').textContent) apply(config)
}
el('spaceName').addEventListener('input', () => {
  if (el('spaceName').value.trim()) {
    error()
    el('spaceName').removeAttribute('aria-invalid')
  }
})
el('instant').onclick = () => {
  if (config) return setup.close()
  display(2)
  if (openOK() && !blocked) el('advance').click()
}
el('advance').onclick = () => {
  if (page === 0) return display(1)
  if (page === 1) {
    if (!el('spaceName').value.trim()) {
      el('spaceName').setAttribute('aria-invalid','true')
      error('Escribe un nombre para tu espacio.')
      el('spaceName').focus()
      return
    }
    return display(2)
  }
  if (!openOK()) return checks()
  const next = {name:el('spaceName').value.trim(),start:el('initialView').value,ai:el('enableAI').checked}
  if (!blocked) {
    try {
      if (localStorage.getItem(key) !== snapshot) throw Error()
      const json = JSON.stringify(next)
      localStorage.setItem(key,json)
      snapshot = json
    } catch {
      blocked = true
      checks()
      error('No se guardaron los cambios. Otra pestaña pudo cambiar tus preferencias o el navegador limitó el almacenamiento. Puedes seguir solo en esta sesión.')
      return
    }
  }
  config = next
  setup.close()
  apply(config)
}
el('backStep').onclick = () => {
  installing = false
  display(Math.max(page-1,0))
}
el('cancelSetup').onclick = () => setup.close()
setup.addEventListener('cancel', () => { skipped = true })
el('options').onclick = () => show(1)
el('askHelp').onclick = () => el('setupHelp').showModal()
el('rescueReload').onclick = () => location.reload()
// A one-use draft belongs to this tab, never to the ledger. A failed
// storage check must not force a previous configuration to be overwritten.
const draftKey = key + ':retry'
el('retryCheck').onclick = () => {
  if (el('thought').value.trim() || el('text').value.trim() || el('prompt').value.trim()) {
    error('Tienes texto sin guardar. Vuelve a tu espacio y guárdalo antes de recargar.')
    return
  }
  try {
    sessionStorage.setItem(draftKey, JSON.stringify({
      name:el('spaceName').value, start:el('initialView').value, ai:el('enableAI').checked
    }))
  } catch { /* Retry can still restore access if session storage is denied. */ }
  location.reload()
}
function restoreDraft() {
  let draft
  try {
    const raw = sessionStorage.getItem(draftKey)
    if (!raw) return
    sessionStorage.removeItem(draftKey)
    draft = JSON.parse(raw)
  } catch { return }
  if (!desktop() || typeof draft?.name !== 'string' || !draft.name.trim() ||
      draft.name.length > 48 || !initial.includes(draft.start) || typeof draft.ai !== 'boolean') return
  show(1)
  el('spaceName').value = draft.name
  el('initialView').value = draft.start
  el('enableAI').checked = !portable && draft.ai
  display(2)
}
el('newNote').onclick = () => { go('ledger'); el('text').focus() }
connectStudio({go, desktop, appWindow, openOK, portable})
el('backup').onclick = () => el('export').click()
wide.addEventListener('change', openOnDesktop)
openOnDesktop()
restoreDraft()
checks()
