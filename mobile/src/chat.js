import { models, sizeOf, ready, download, remove } from './models.js'

function size(n) {
  return n >= 1e9 ? (n/1e9).toFixed(2).replace('.',',') + ' GB' : Math.ceil(n/1e6) + ' MB'
}

async function photoData(file) {
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 512/Math.max(bitmap.width,bitmap.height))
  canvas.width = Math.max(1, Math.round(bitmap.width*scale))
  canvas.height = Math.max(1, Math.round(bitmap.height*scale))
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height)
  bitmap.close()
  const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',0.9))
  return blob.arrayBuffer()
}

export function setupChat($) {
  const select = $('model')
  const status = text => $('state').textContent = text
  const key = () => select.value
  let controller, history = [], inference, local
  for (const [id, model] of Object.entries(models)) {
    select.add(new Option(model.name + ' · ' + size(sizeOf(id)),id))
  }
  try {
    const saved = localStorage.getItem('babylon60-eridu-model')
    if (Object.hasOwn(models,saved)) select.value = saved
  } catch {}
  function lock(busy) {
    for (const id of ['local','model','submit','clear','prepare','remove','image','prompt']) $(id).disabled = busy
    $('stop').hidden = !busy
  }
  function clear() {
    $('thread').replaceChildren()
    $('prompt').value = $('image').value = ''
    history = []
  }
  function message(text, extra='') {
    const line = document.createElement('div')
    line.className = 'message ' + extra
    line.textContent = text
    $('thread').append(line)
    return line
  }
  async function refresh() {
    const id = key()
    lock(true)
    $('stop').hidden = true
    $('detail').textContent = models[id].description
    $('manual').hidden = false
    $('links').replaceChildren()
    for (const file of models[id].files) {
      const link = document.createElement('a')
      link.href = file.url + '?download=true'
      link.textContent = file.url.split('/').pop() + ' · ' + size(file.size)
      link.rel = 'noreferrer'
      link.target = '_blank'
      $('links').append(link)
    }
    $('photo').hidden = id !== 'vision'
    $('ask').textContent = id === 'embedding' ? 'Texto para vectorizar' : 'Mensaje'
    $('submit').textContent = id === 'embedding' ? 'Generar vector' : 'Enviar'
    $('prepare').hidden = $('chat').hidden = $('remove').hidden = true
    try {
      const installed = !!local || await ready(id)
      $('manual').hidden = installed
      $('remove').textContent = local ? 'Cerrar archivos' : 'Quitar modelo'
      $('chat').hidden = $('remove').hidden = !installed
      $('prepare').hidden = installed
      $('prepare').textContent = 'Descargar · ' + size(sizeOf(id))
      $('start').firstChild.textContent = installed ? 'Abrir ERIDU ' : 'Preparar ERIDU '
      status(local ? 'Archivos verificados · Listos para esta sesión' : installed ? 'Modelo guardado · Listo sin conexión' :
        'Descarga desde Hugging Face con verificación SHA-256. Usa wifi y mantén la app abierta.')
    } catch (e) { status(e.message) }
    finally { lock(false) }
  }
  select.onchange = async () => {
    clear()
    local = undefined
    try { localStorage.setItem('babylon60-eridu-model', key()) } catch {}
    lock(true)
    try { await inference?.unload() }
    finally { await refresh() }
  }
  $('stop').onclick = () => controller?.abort()
  $('clear').onclick = () => {
    clear()
    status('Sesión vacía')
  }
  $('prepare').onclick = () => prepare()
  $('local').onchange = () => {
    const files = Array.from($('local').files)
    $('local').value = ''
    if (files.length) prepare(files)
  }
  async function prepare(files) {
    lock(true)
    controller = new AbortController()
    const total = sizeOf(key())
    const meter = $('progress')
    meter.hidden = false
    meter.max = total
    meter.value = 0
    status(files ? 'Verificando…' : 'Conectando con Hugging Face…')
    try {
      await download(key(), bytes => {
        meter.value = bytes
        status((files ? 'Verificando · ' : 'Descargando y verificando · ') + size(bytes) + ' de ' + size(total))
      },controller.signal, files)
      if (files) local = models[key()].files.map(item => files.find(f => f.size === item.size))
      await refresh()
    } catch (e) {
      status(e.message + ' Puedes volver a intentarlo sin perder tu ledger.')
    } finally {
      meter.hidden = true
      lock(false)
    }
  }
  $('remove').onclick = async () => {
    if (!local && !confirm('¿Quitar ' + models[key()].name + ' del dispositivo y vaciar esta sesión?')) return
    lock(true)
    $('stop').hidden = true
    try {
      await inference?.unload()
      if (!local) await remove(key())
      local = undefined
      clear()
      await refresh()
    } catch (e) { status(e.message) }
    finally { lock(false) }
  }
  $('send').onsubmit = async event => {
    event.preventDefault()
    const text = $('prompt').value.trim()
    if (!text || $('submit').disabled) return
    lock(true)
    controller = new AbortController()
    const {signal} = controller
    const file = $('image').files[0]
    message(text + (file ? ' · ' + file.name : ''),'mine')
    const reply = message('Cargando el modelo…')
    reply.scrollIntoView({block:'nearest'})
    let output = ''
    try {
      const content = file ? [{type:'image',data:await photoData(file)},{type:'text',text}] : text
      const request = [...history.slice(-4), {role:'user', content}]
      inference ||= await import('./eridu.js')
      await inference.answer(key(),request,signal,part => {
        output += part
        reply.textContent = output
      },local)
      if (signal.aborted) {
        reply.textContent = output || 'Detenido'
      } else if (key() === 'embedding') {
        reply.classList.add('vector')
        reply.textContent = JSON.parse(output).length + ' dimensiones\n' + output
      } else {
        if (!output) throw Error('El modelo no devolvió texto.')
        history = [...history.slice(-2),{role:'user',content:text},{role:'assistant',content:output}]
      }
      $('prompt').value = $('image').value = ''
    } catch (e) {
      reply.textContent = signal.aborted ? 'Detenido' :
        'ERIDU no pudo completar la operación. Prueba una entrada corta o el modelo ligero. ' + e.message
    } finally { lock(false) }
  }
  refresh()
}
