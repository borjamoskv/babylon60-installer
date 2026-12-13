const get = id => document.getElementById(id)
const radios = document.querySelectorAll('input[name=device]')
const details = document.querySelector('details')
const cached = new Map()
let selection

function status(message) {
  get('status').textContent = message
  get('status').hidden = !message
}

async function select(device) {
  selection = device
  get('desktop').hidden = device !== 'ordenador'
  get('mobile').hidden = device !== 'movil'
  get('copy').disabled = true
  get('instructions').value = ''
  get('label').textContent = 'Copiar instrucciones'
  status('')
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
    get('copy').disabled = false
  } catch {
    if (selection === device) status('No se pudo cargar el texto. Prueba el enlace de descarga de abajo.')
  }
}

get('copy').onclick = async () => {
  const device = selection
  const area = get('instructions')
  try {
    await navigator.clipboard.writeText(area.value)
    if (selection !== device) return
    get('label').textContent = 'Instrucciones copiadas'
    status('Abre tu chat, pega el texto y pulsa Enviar.')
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
