import {appendEvent, recentEvents, verifyLedger} from './ledger.js'

const el = id => document.getElementById(id)
const text = (tag, content) => {
  const node = document.createElement(tag)
  node.textContent = content
  return node
}
const normalize = value => value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim()
const date = row => new Date(row.timestamp).toLocaleString('es-ES',{dateStyle:'short',timeStyle:'short'})
const number = row => '#' + String(row.seq).padStart(6,'0')
const title = row => row.seq === 1 ? 'Génesis' : row.event_type === 'local.note' ? 'Nota' : row.event_type
const body = row => row.seq === 1 ? 'Se creó el registro de este espacio.' :
  typeof row.payload?.text === 'string' ? row.payload.text : row.payload_json
const total = count => count + (count === 1 ? ' evento' : ' eventos')
const recovery = 'No se pudo verificar el registro. Conserva los datos de este perfil y vuelve a comprobarlos.'

export function connectStudio({go, desktop, appWindow, openOK, portable}) {
  const modifier = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'
  el('searchKey').textContent = modifier + ' K'
  el('saveKey').textContent = modifier + ' ↵'
  el('seeHistory').onclick = () => go('ledger')

  function detail(row) {
    el('recordTitle').textContent = title(row) + ' ' + number(row)
    el('recordMeta').textContent = date(row) + ' · CORTEX'
    el('recordBody').textContent = body(row)
    el('recordProof').open = false
    el('recordHash').textContent = row.entry_hash
    el('recordStatus').textContent = ''
    el('record').showModal()
  }
  el('copyText').onclick = async () => {
    try {
      await navigator.clipboard.writeText(el('recordBody').textContent)
      el('recordStatus').textContent = 'Texto copiado.'
    } catch { el('recordStatus').textContent = 'Selecciona el texto y cópialo desde el menú.' }
  }

  // Keep the original history renderer and put each proof behind a disclosure.
  new MutationObserver(() => {
    if (!desktop()) return
    for (const hash of el('events').querySelectorAll('li > code')) {
      const proof = document.createElement('details')
      hash.replaceWith(proof)
      proof.append(text('summary','Ver huella'),hash)
    }
  }).observe(el('events'),{childList:true})

  let version = 0
  function report(valid) {
    el('chainStatus').textContent = valid ? 'Cadena verificada' : 'Sin verificar'
    el('chainStatus').parentElement.classList.toggle('failed',!valid)
  }
  async function refresh() {
    if (!desktop() || !openOK() || el('home').hidden) return
    const request = ++version
    try {
      const rows = await recentEvents(5)
      if (request !== version) return
      report(true)
      el('feedStatus').textContent = ''
      el('recent').replaceChildren(...rows.map(row => {
        const button = document.createElement('button')
        button.className = 'activity'
        button.append(text('small',number(row)),text('span',row.seq === 1 ? 'Génesis · Registro creado' : body(row)),
          text('time',date(row)),text('b','›'))
        button.onclick = () => detail(row)
        return button
      }))
      const count = total(rows[0].seq) + ' →'
      if (count !== el('count').textContent) el('count').textContent = count
    } catch {
      if (request !== version) return
      report(false)
      el('recent').replaceChildren()
      el('feedStatus').textContent = recovery
    }
  }
  new MutationObserver(refresh).observe(el('home'),{attributes:true,attributeFilter:['hidden']})
  document.addEventListener('visibilitychange',() => {
    if (!document.hidden) refresh()
  })
  refresh()

  let draft
  const editor = el('thought')
  editor.oninput = () => {
    el('saveMessage').textContent = editor.value.length ? editor.value.length + ' / 4000' : 'Sin edición posterior'
  }
  editor.onkeydown = event => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && !event.isComposing) {
      event.preventDefault()
      el('capture').requestSubmit()
    }
  }
  el('capture').onsubmit = async event => {
    event.preventDefault()
    if (editor.readOnly) return
    const value = editor.value.trim()
    if (!value) {
      el('saveMessage').textContent = 'Escribe una nota.'
      editor.focus()
      return
    }
    editor.readOnly = el('saveThought').disabled = true
    el('saveMessage').textContent = 'Guardando…'
    try {
      // A retry after a failed read-back must address the same CORTEX event.
      if (draft?.text !== value) draft = {text:value,id:crypto.randomUUID()}
      const receipt = await appendEvent('local.note',draft)
      draft = undefined
      editor.value = ''
      el('count').textContent = total(receipt.count) + ' →'
      el('saveMessage').textContent = 'Nota guardada · ' + number({seq:receipt.count})
      refresh()
    } catch {
      el('saveMessage').textContent = 'No se pudo confirmar. Revisa el historial antes de reintentar.'
      report(false)
    } finally { editor.readOnly = el('saveThought').disabled = false }
  }

  async function diagnose() {
    if (el('runCheck').disabled) return
    el('runCheck').disabled = el('exportCheck').disabled = true
    el('checkedAt').textContent = 'En curso'
    el('healthLine').textContent = 'Verificando todos los eventos de CORTEX…'
    el('cacheState').textContent = el('offline').textContent
    el('where').textContent = portable ? 'Archivo HTML portátil' : appWindow() ? 'Aplicación web' : 'Navegador'
    el('capacity').textContent = 'Estimación no disponible'
    try {
      const {count} = await verifyLedger()
      el('healthLine').textContent = 'Cadena verificada · ' + total(count)
      el('checkedAt').textContent = new Date().toLocaleString('es-ES')
      el('exportCheck').disabled = false
      report(true)
      refresh()
    } catch {
      el('healthLine').textContent = recovery
      el('checkedAt').textContent = 'No completada'
      report(false)
    } finally { el('runCheck').disabled = false }
    try {
      const {usage} = await navigator.storage.estimate()
      if (Number.isFinite(usage)) el('capacity').textContent = (usage / 1048576).toLocaleString('es-ES',{maximumFractionDigits:1}) + ' MB usados aprox.'
    } catch { /* Optional estimate, independent of the verification result. */ }
  }
  el('diagnose').onclick = () => { el('health').showModal(); diagnose() }
  el('runCheck').onclick = diagnose
  el('exportCheck').onclick = () => { el('health').close(); el('backup').click() }

  const palette = el('palette'), query = el('query'), matches = el('matches')
  const actions = [
    ['Nueva nota','escribir crear guardar',() => { go('home'); editor.focus() }],
    ['Mis notas','historial registro ledger',() => go('ledger')],
    ['Comprobar el registro','diagnostico verificar estado cortex espacio',() => el('diagnose').click()],
    ['Exportar copia SQLite','descargar backup guardar',() => el('backup').click()],
    ['Configuración','ajustes preferencias ia personalizar',() => el('options').click()],
    ['Instalar como aplicación','dock escritorio',() => el('install').click()],
    ['Herramientas','laboratorio',() => go('tools')],
    ['ERIDU','ia modelo local',() => go('eridu')]
  ]
  let selection, entries, index, state, generation = 0
  function select(i) {
    if (!entries.length) return
    matches.children[selection]?.setAttribute('aria-selected','false')
    selection = (i + entries.length) % entries.length
    const item = matches.children[selection]
    item.setAttribute('aria-selected','true')
    query.setAttribute('aria-activedescendant',item.id)
    item.scrollIntoView({block:'nearest'})
  }
  function choose(i) {
    const option = entries[i]
    if (!option) return
    palette.close()
    option.run()
  }
  function results() {
    const term = normalize(query.value)
    const commands = actions.filter(([name,keywords]) =>
      !(portable && ['ERIDU','Instalar como aplicación','Herramientas'].includes(name)) &&
      !(name === 'ERIDU' && document.body.classList.contains('local-only')) &&
      !(name.startsWith('Instalar') && el('install').hidden) && normalize(name + ' ' + keywords).includes(term))
    const found = index.filter(row => row.search.includes(term))
    entries = commands.map(([label,,run]) => ({label,meta:'Acción',run}))
    for (const {row} of found.slice(0,50)) entries.push({label:body(row),meta:number(row),run:() => detail(row)})
    matches.replaceChildren(...entries.map(({label,meta},i) => {
      const item = document.createElement('div')
      item.id = 'match-' + i
      item.setAttribute('role','option')
      item.append(text('span',label),text('small',meta))
      item.onclick = () => choose(i)
      return item
    }))
    query.removeAttribute('aria-activedescendant')
    select(0)
    el('queryState').textContent = state || (found.length > 50 ? '50 de ' + found.length + ' notas. Escribe algo más para filtrar.' :
      !entries.length ? 'Sin resultados. Prueba otra palabra.' : found.length + (found.length === 1 ? ' nota' : ' notas'))
  }
  async function search() {
    if (!openOK() || !desktop() || document.querySelector('dialog[open]')) return
    const request = ++generation
    query.value = ''
    state = 'Leyendo el registro…'
    index = []
    palette.showModal()
    results()
    query.focus()
    try {
      const rows = await recentEvents(2147483647)
      if (request !== generation) return
      index = rows.filter(row => row.event_type === 'local.note')
        .map(row => ({row,search:normalize(body(row) + ' ' + number(row))}))
      state = ''
    } catch { if (request === generation) { state = recovery; report(false) } }
    if (request === generation) results()
  }
  palette.onclose = () => {
    if (palette.open) return
    generation++
    index = entries = []
    matches.replaceChildren()
    query.value = ''
  }
  query.oninput = results
  query.onkeydown = event => {
    if (event.isComposing || !['ArrowUp','ArrowDown','Enter'].includes(event.key)) return
    event.preventDefault()
    if (event.key === 'Enter') choose(selection)
    else select(selection + (event.key === 'ArrowUp' ? -1 : 1))
  }
  el('find').onclick = el('lookup').onclick = el('assistant').onclick = search
  document.addEventListener('keydown',event => {
    if (desktop() && openOK() && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' &&
        !document.querySelector('dialog[open]')) {
      event.preventDefault()
      search()
    }
  })
}
