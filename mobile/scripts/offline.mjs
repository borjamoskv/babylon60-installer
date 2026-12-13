import {createHash} from 'node:crypto'
import {readFile, readdir, writeFile} from 'node:fs/promises'
const files = (await readdir('dist', {recursive:true, withFileTypes:true}))
  .filter(entry => entry.isFile())
  .map(entry => (entry.parentPath + '/' + entry.name).slice('dist/'.length).replaceAll('\\', '/'))
  .sort()
const template = await readFile('scripts/offline-template.js','utf8')
const hash = createHash('sha256').update(template)
for (const name of files) hash.update(name).update(await readFile('dist/' + name))
await writeFile('dist/sw.js', template.replace('__REVISION__',hash.digest('hex')).replace('__FILES__',JSON.stringify(files)))
