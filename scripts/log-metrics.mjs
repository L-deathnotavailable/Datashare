import { writeFile, mkdir } from 'node:fs/promises'

let input = ''
for await (const chunk of process.stdin) input += chunk
const entries = input.split(/\r?\n/).flatMap((line) => {
  try {
    const entry = JSON.parse(line)
    return typeof entry.route === 'string' && typeof entry.duration_seconds === 'number' ? [entry] : []
  } catch {
    return []
  }
})
const routes = [...new Set(entries.map((entry) => entry.route))].map((route) => {
  const rows = entries.filter((entry) => entry.route === route)
  const durations = rows.map((entry) => entry.duration_seconds * 1000).sort((a, b) => a - b)
  return {
    route, requests: rows.length, serverErrors: rows.filter((entry) => entry.status >= 500).length,
    clientErrors: rows.filter((entry) => entry.status >= 400 && entry.status < 500).length,
    bytes: rows.reduce((sum, entry) => sum + entry.bytes, 0),
    meanMs: durations.reduce((sum, value) => sum + value, 0) / rows.length,
    p95Ms: durations[Math.ceil(rows.length * 0.95) - 1],
  }
})
if (entries.length === 0) throw new Error('Aucun log JSON de requête disponible.')
const report = { analyzedAt: new Date().toISOString(), count: entries.length, routes, samples: entries.slice(-3) }
await mkdir('doc/quality', { recursive: true })
await writeFile('doc/quality/log-metrics.json', JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify(report, null, 2))
