// Render the same two public messages in GitHub's non-JavaScript Markdown.
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const devices = {ordenador:'Ordenador', movil:'Móvil o tableta'}
const providers = {ChatGPT:'https://chatgpt.com/?q=', Claude:'https://claude.ai/new?q='}
const start = '<!-- babylon-chat-links -->'
const end = '<!-- /babylon-chat-links -->'

export async function chatTable() {
  const rows = [start, '| Dispositivo | ChatGPT | Claude |', '| --- | --- | --- |']
  for (const [id,label] of Object.entries(devices)) {
    const path = new URL('../public/agente/' + id + '.txt',import.meta.url)
    const prompt = (await readFile(path,'utf8')).trim()
    const links = Object.entries(providers).map(([name,base]) => {
      const url = base + encodeURIComponent(prompt)
      if (url.length >= 2000) throw Error('Acorta el mensaje para ' + id)
      return '[**' + name + ' ↗**](<' + url + '>)'
    })
    rows.push('| ' + [label,...links].join(' | ') + ' |')
  }
  return [...rows,end].join('\n')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const table = await chatTable()
  if (!process.argv[2]) console.log(table)
  for (const path of process.argv.slice(2)) {
    const source = await readFile(path,'utf8')
    const from = source.indexOf(start)
    const to = source.indexOf(end,from)
    if (from < 0 || to < from) throw Error('Falta el bloque de enlaces en ' + path)
    await writeFile(path,source.slice(0,from) + table + source.slice(to + end.length))
  }
}
