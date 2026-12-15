import { randomBytes, randomUUID, createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const base = process.env.PERF_BASE_URL ?? 'http://localhost:8088'
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base)) {
  throw new Error('PERF_BASE_URL doit cibler une instance locale dédiée au développement.')
}
const output = resolve(process.env.PERF_OUTPUT ?? 'doc/quality/performance.json')
const payload = randomBytes(1024 * 1024)
const checksum = (data) => createHash('sha256').update(data).digest('hex')
const expectedHash = checksum(payload)
const account = { email: 'performance-' + randomUUID() + '@example.test', password: randomBytes(24).toString('hex') }
async function json(path, options = {}) {
  const response = await fetch(base + '/api' + path, { ...options, signal: AbortSignal.timeout(60_000) })
  if (!response.ok) throw new Error('Requête ' + path + ' refusée (HTTP ' + response.status + ').')
  return response.status === 204 ? null : response.json()
}
const jsonOptions = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(account) }
await json('/auth/register', jsonOptions)
const login = await json('/auth/login', jsonOptions)
const headers = { Authorization: 'Bearer ' + login.accessToken }
const body = new FormData()
body.append('file', new Blob([payload], { type: 'application/octet-stream' }), 'performance.bin')
body.append('expiresInDays', '1')
const uploadStarted = performance.now()
const file = await json('/files', { method: 'POST', body, headers })
const uploadMs = performance.now() - uploadStarted
const downloadUrl = file.shareUrl.replace('/s/', '/api/shares/') + '/download'
async function download() {
  const start = performance.now()
  const response = await fetch(downloadUrl, { signal: AbortSignal.timeout(30_000) })
  const received = Buffer.from(await response.arrayBuffer())
  return {
    durationMs: performance.now() - start,
    ok: response.status === 200 && received.length === payload.length && checksum(received) === expectedHash,
    status: response.status,
    bytes: received.length,
    requestId: response.headers.get('x-request-id'),
  }
}
const rounds = []
try {
  for (let warmup = 0; warmup < 3; warmup++) {
    if (!(await download()).ok) throw new Error('Échauffement échoué.')
  }
  for (const concurrency of [1, 5]) {
    const results = []
    let remaining = 30
    const start = performance.now()
    await Promise.all(Array.from({ length: concurrency }, async () => {
      while (remaining > 0) {
        remaining--
        try {
          results.push(await download())
        } catch {
          results.push({ ok: false, status: 0, bytes: 0, durationMs: 30_000 })
        }
      }
    }))
    const elapsedSeconds = (performance.now() - start) / 1000
    const times = results.map((item) => item.durationMs).sort((a, b) => a - b)
    const percentile = (fraction) => times[Math.ceil(times.length * fraction) - 1]
    rounds.push({
      concurrency, requests: results.length, failures: results.filter((item) => !item.ok).length,
      elapsedSeconds, requestsPerSecond: results.length / elapsedSeconds,
      medianMs: percentile(0.5), p95Ms: percentile(0.95), maxMs: times.at(-1),
      meanMs: times.reduce((a, b) => a + b, 0) / times.length,
      mebibytesPerSecond: results.reduce((sum, item) => sum + item.bytes, 0) / 1024 ** 2 / elapsedSeconds,
      samples: results,
    })
  }
} finally {
  await json('/files/' + file.id, { method: 'DELETE', headers })
}
const report = {
  measuredAt: new Date().toISOString(), baseUrl: base, payloadBytes: payload.length,
  endpoint: 'GET /api/shares/{token}/download', uploadMs, warmupRequests: 3, rounds,
  budgets: { maxFailureRate: 0, p95Ms: 2000 },
}
await mkdir(resolve(output, '..'), { recursive: true })
await writeFile(output, JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify({ uploadMs, rounds: rounds.map(({ samples, ...summary }) => summary) }, null, 2))
if (rounds.some((round) => round.failures > 0 || round.p95Ms > 2000)) process.exitCode = 1
