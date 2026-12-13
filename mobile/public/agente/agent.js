const get = id => document.getElementById(id)
const radios = document.querySelectorAll('input[name=device]')
const details = document.querySelector('details')
const cached = new Map()
let selection

// Real anchors keep the navigation on the user's click, including on mobile.
function prepareChats(text) {
  for (const [id, base] of [['chatgpt', 'https://chatgpt.com/?q='], ['claude', 'https://claude.ai/new?q=']]) {
    const link = get(id)
    if (text) {
      link.href = base + encodeURIComponent(text)
      link.removeAttribute('aria-disabled')
    } else {
      link.removeAttribute('href')
      link.setAttribute('aria-disabled', 'true')
    }
  }
}

function status(message) {
  get('status').textContent = message
  get('status').hidden = !message
}

async function select(device) {
  selection = device
  get('desktop').hidden = device !== 'ordenador'
  get('mobile').hidden = device !== 'movil'
  prepareChats(null)
  get('copy').disabled = true
  get('instructions').value = ''
  get('label').textContent = 'Copiar texto'
  status('Preparando el mensaje…')
  const download = get('download')
  download.href = './' + device + '.txt'
  download.download = 'BABYLON-60-' + device + '.txt'
  try {
    if (!cached.has(device)) {
      const response = await fetch(download.href)
      if (!response.ok) throw Error()
      const text = (await response.text()).trim()
      if (!text.includes('BABYLON 60') || text.startsWith('<')) throw Error()
      cached.set(device, text)
    }
    if (selection !== device) return
    get('instructions').value = cached.get(device)
    prepareChats(get('instructions').value)
    get('copy').disabled = false
    status('')
  } catch {
    if (selection !== device) return
    details.open = true
    status('No se pudo cargar el mensaje. Prueba a descargar el archivo de instrucciones.')
  }
}

get('copy').onclick = async () => {
  const device = selection
  const area = get('instructions')
  try {
    await navigator.clipboard.writeText(area.value)
    if (selection !== device) return
    get('label').textContent = 'Instrucciones copiadas'
    status('Texto copiado.')
  } catch {
    if (selection !== device) return
    details.open = true
    area.focus()
    area.select()
    status('El navegador no pudo copiar. Usa Copiar en el texto seleccionado o descarga el archivo.')
  }
}

for (const radio of radios) radio.onchange = () => select(radio.value)
if (/Android|iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
  document.querySelector('input[value=movil]').checked = true
}
select(document.querySelector('input[name=device]:checked').value)
