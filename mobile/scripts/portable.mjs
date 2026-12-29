// Optional, self-contained notes edition for file://. The regular PWA is unchanged.
// Run on the output of build-desktop.mjs, never on a different Vite release.
import {readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
const [folder] = process.argv.slice(2)
if (!folder) throw Error('Se necesita la carpeta de la construcción de escritorio.')
const read = (file,encoding='utf8') => readFile(join(folder,'dist',file),encoding)
const svg = async name => 'data:image/svg+xml;base64,' + await read(name,'base64')
const once = (source,token,value) => {
  if (source.split(token).length !== 2) throw Error('La versión no coincide. Falta un enlace inequívoco para ' + token)
  return source.replace(token, () => value)
}

const wasm = await read('assets/sql-wasm-browser-Bu87Kycj.wasm','base64')
let app = await read('assets/index-DwEMQ3Ll.js')
app = once(app,'locateFile:()=>p',"wasmBinary:Uint8Array.from(atob('" + wasm + "'),c=>c.charCodeAt(0))")
app = once(app,'babylon60-cortex','babylon60-cortex-portable-v1')
app = once(app,'wt(),Ot(),bt(X)',"X('offline').textContent='Edición portátil lista sin conexión · Exporta tus notas antes de cambiar de archivo o de perfil.'")
const bridge = 'export { nt as recentEvents, $e as verifyLedger, tt as appendEvent };'
if (!app.trimEnd().endsWith(bridge) || !app.includes(';export{P as A,')) throw Error('Motor incompatible.')
app = app.slice(0,app.lastIndexOf(';export{P as A,')) + ';return {recentEvents:nt,verifyLedger:$e,appendEvent:tt}'
let studio = await read('studio.js')
studio = once(studio,"import {appendEvent, recentEvents, verifyLedger} from './assets/index-DwEMQ3Ll.js'",'')
studio = once(studio,'export function connectStudio','function connectStudio')
const desktop = once(await read('desktop.js'),"import {connectStudio} from './studio.js'",'')
const script = [
  'const {recentEvents,verifyLedger,appendEvent}=(()=>{',app,'})();',
  'const connectStudio=(()=>{',studio,'return connectStudio})();',
  desktop
].join('\n')
if (/<\/script/i.test(script)) throw Error('No se puede incluir el módulo en HTML.')
const hash = createHash('sha256').update(script).digest('base64')
const policy = "default-src 'none'; script-src 'sha256-" + hash + "' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"
const mark = await svg('mark.svg'), art = await svg('ziggurat.svg')
const styles = await read('assets/index-Bn_tKJwX.css') + '\n' + await read('desktop.css')
const notice = (await read('NOTICE.txt')).replaceAll('&','&amp;').replaceAll('<','&lt;')
let html = await read('index.html')
html = html.slice(0,html.indexOf('  <link rel="icon"')) +
  '<meta http-equiv="Content-Security-Policy" content="' + policy + '">\n' +
  '<link rel="icon" href="' + mark + '">\n<style>' + styles +
  '\n[data-portable] :is(#install,.optional,.launch,#ios,.agent-link,[data-go=tools],[data-go=eridu]){display:none!important}</style>\n' +
  html.slice(html.indexOf('</head>'))
html = html.replace('<html lang="es">','<html lang="es" data-portable>')
  .replace('<title>BABYLON 60</title>','<title>BABYLON 60 · Portátil</title>')
  .replaceAll('./ziggurat.svg',art).replaceAll('./mark.svg',mark)
  .replace('<option value="tools">Herramientas</option>','')
  .replace('Sin cuenta, sin suscripción y con IA opcional.','Sin cuenta ni conexión. El archivo no contiene tus notas.')
  .replace('Datos locales en este perfil · Sin cifrar','Datos sin cifrar en el navegador · Exporta una copia')
  .replace(/<div id="rescue" hidden>\s*<p>.*?<\/p>/,
    '<div id="rescue" hidden><p>Abre el archivo en una ventana normal de Chrome. Si ya tenías notas, conserva el perfil y la ubicación del archivo. Comprueba el espacio disponible.</p>')
  .replace(/<h2 id="helpTitle">[\s\S]*?(?=<form method="dialog">)/,() =>
    '<h2 id="helpTitle">Edición portátil</h2><p>Abre este HTML en Chrome con el almacenamiento del navegador disponible. No hay que instalar nada. Usa siempre el mismo archivo y perfil.</p>' +
    '<p>Esta edición incluye notas, búsqueda, verificación y exportación. La aplicación instalable ofrece además herramientas y modelos opcionales.</p>' +
    '<p>Las notas se quedan en el navegador, sin cifrar. El almacenamiento de archivos locales puede variar. No guardes información sensible. Exporta una copia SQLite antes de mover el archivo o cambiar de navegador.</p>' +
    '<details><summary>Licencias</summary><pre>' + notice + '</pre></details>')
html = once(html,'</body>','<script type="module">' + script + '</script>\n</body>')
await writeFile(join(folder,'BABYLON-60.html'),html,{flag:'wx'})
