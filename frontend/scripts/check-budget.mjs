import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'

const assets = await readdir('dist/assets')
const measures = []
for (const name of assets.filter((file) => /\.(js|css)$/.test(file))) {
  const content = await readFile('dist/assets/' + name)
  measures.push({ name, bytes: content.length, gzipBytes: gzipSync(content).length })
}
const js = measures.filter((file) => file.name.endsWith('.js')).reduce((sum, file) => sum + file.gzipBytes, 0)
const css = measures.filter((file) => file.name.endsWith('.css')).reduce((sum, file) => sum + file.gzipBytes, 0)
const passed = js <= 100 * 1024 && css <= 10 * 1024
const report = { measuredAt: new Date().toISOString(), assets: measures, jsGzipBytes: js, cssGzipBytes: css, budgets: { jsGzipBytes: 102400, cssGzipBytes: 10240 }, passed }
await mkdir('coverage', { recursive: true })
await writeFile('coverage/bundle-budget.json', JSON.stringify(report, null, 2) + '\n')
console.log('JavaScript gzip : ' + js + '/102400 octets ; CSS gzip : ' + css + '/10240 octets.')
if (!passed) process.exitCode = 1
