// Repackage the project's own published web build when the npm toolchain is
// unavailable. The input hash pins the exact module bindings used below.
// Run from mobile with node scripts/build-desktop.mjs <site.zip> <new directory>.
import {createHash} from 'node:crypto'
import {readFile, mkdir, writeFile, copyFile} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {resolve,join} from 'node:path'

const [input,output] = process.argv.slice(2)
if (!input || !output) throw Error('Se necesitan el ZIP de la web v5.1.0-full.4 y una carpeta de salida nueva.')
const archive = resolve(input), folder = resolve(output)
const sha = createHash('sha256').update(await readFile(archive)).digest('hex')
if (sha !== '8ed94897a20a679d1cfa45771f159c1ed728af8885ab54fe3f6148eada48e562')
  throw Error('La huella de la web de origen no coincide.')
await mkdir(folder)
const dist = join(folder,'dist')
execFileSync('unzip',['-q', archive,'-x','sw.js','index.html','-d',dist])
const base = execFileSync('unzip',['-p',archive,'index.html'],{encoding:'utf8'})
const assets = base.match(/<script type="module" crossorigin src="\.\/assets\/index-[^"]+\.js"><\/script>\s+<link rel="stylesheet" crossorigin href="\.\/assets\/index-[^"]+\.css">/)
if (!assets) throw Error('No se encontraron los recursos del sitio base.')
// Reuse the very same SQLite connection and verification code. In a normal
// Vite build studio.js imports the named exports directly from ledger.js.
const entry = 'assets/index-DwEMQ3Ll.js'
const engine = await readFile(join(dist,entry),'utf8')
if (!assets[0].includes(entry) || !['$e=()=>Ze()', 'async function tt(e,t)', 'async function nt(e=20)'].every(s => engine.includes(s)))
  throw Error('La versión del registro de CORTEX no coincide.')
const studio = await readFile('src/studio.js','utf8')
if (!studio.includes("from './ledger.js'")) throw Error('No se encontró el enlace con CORTEX.')
await writeFile(join(dist,entry),engine + '\nexport { nt as recentEvents, $e as verifyLedger, tt as appendEvent };\n')
await writeFile(join(dist,'studio.js'),studio.replace("from './ledger.js'", "from './" + entry + "'"))
const html = (await readFile('index.html','utf8'))
  .replace('<link rel="stylesheet" href="./src/style.css">',assets[0])
  .replace('  <script type="module" src="./src/app.js"></script>\n','')
  .replaceAll('./src/desktop.', './desktop.')
  .replace('src="/ziggurat.svg"', 'src="./ziggurat.svg"')
if (html.includes('./src/')) throw Error('Faltan módulos por empaquetar.')
await writeFile(join(dist,'index.html'),html)
await copyFile('src/desktop.js',join(dist,'desktop.js'))
for (const name of ['ziggurat.svg','mark.svg','manifest.webmanifest','icon180.png','icon192.png','icon512.png','agente/agent.css','agente/index.html'])
  await copyFile(join('public',name),join(dist,name))
await copyFile('src/style.css',join(dist,'assets/index-Bn_tKJwX.css'))
const css = await readFile('src/desktop.css','utf8')
await writeFile(join(dist,'desktop.css'),css.replace("url('/ziggurat.svg')","url('./ziggurat.svg')"))
await mkdir(join(folder,'scripts'))
await copyFile('scripts/offline-template.js',join(folder,'scripts','offline-template.js'))
process.chdir(folder)
await import('./offline.mjs')
console.log(dist)
