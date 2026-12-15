import { useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { apiRequest } from '../lib/api'

const blockedExtensions = new Set(['exe', 'com', 'bat', 'cmd', 'msi', 'scr', 'ps1', 'vbs', 'js', 'jar', 'sh', 'php', 'phtml', 'phar', 'html', 'htm', 'svg'])
const blockedTypes = new Set(['application/x-dosexec', 'application/x-msdownload', 'application/x-msi', 'application/x-executable', 'application/x-pie-executable', 'application/x-sharedlib', 'application/x-shellscript', 'application/x-httpd-php', 'application/java-archive', 'application/javascript', 'text/javascript', 'text/html', 'image/svg+xml'])

function validateFile(file: File | null): string {
  if (!file) return ''
  if (file.size > 1_000_000_000) return 'Le fichier dépasse la limite de 1 Go (1 000 000 000 octets). Choisissez un fichier plus petit.'
  if (file.size === 0) return 'Le fichier est vide. Choisissez un autre fichier.'
  const characters = Array.from(file.name)
  const hasControlCharacters = characters.some((character) => {
    const code = character.codePointAt(0)!
    return code < 32 || code === 127
  })
  if (!file.name || characters.length > 255 || hasControlCharacters) return 'Le nom du fichier est invalide.'
  const name = file.name.replace(/[ .]+$/, '')
  const extension = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : ''
  if (blockedExtensions.has(extension) || blockedTypes.has(file.type.toLowerCase())) return 'Ce format de fichier est interdit. Choisissez un autre fichier.'
  return ''
}

export function UploadPage() {
  const { accessToken } = useAuth()
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [days, setDays] = useState('7')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<{ shareUrl: string; expiresAt: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const validationError = validateFile(file)
  if (!accessToken) return <Navigate to="/connexion" replace />

  async function upload() {
    if (!file || pending || validationError) return
    setPending(true)
    setError('')
    const body = new FormData()
    body.append('file', file)
    body.append('expiresInDays', days)
    try {
      setResult(await apiRequest('/files', { method: 'POST', body }, accessToken ?? undefined))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Le dépôt a échoué.')
    } finally {
      setPending(false)
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(result!.shareUrl)
      setCopied(true)
    } catch {
      setError('Copie impossible. Sélectionnez le lien pour le copier.')
    }
  }

  return (
    <section className="upload-card" aria-labelledby="upload-title">
      <h1 id="upload-title">Ajouter un fichier</h1>
      <input ref={input} className="upload-picker" type="file" aria-label="Choisir un fichier" aria-invalid={Boolean(validationError)} aria-describedby={validationError ? 'upload-validation' : undefined} disabled={pending} onChange={(event) => {
        setFile(event.target.files?.[0] ?? null)
        setError('')
      }} />
      {file ? <div className="upload-selected"><span aria-hidden="true">♧</span><div><strong>{file.name}</strong><small>{file.size < 1000 ? file.size + ' octets' : new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(file.size / 1_000_000) + ' Mo'}</small></div>
        {!result && <button className="upload-outline" disabled={pending} onClick={() => input.current?.click()}>Changer</button>}
      </div> : <button className="button primary" onClick={() => input.current?.click()}>Choisir un fichier</button>}
      {result ? <>
        <p>Félicitations, ton fichier sera conservé chez nous jusqu’au {new Date(result.expiresAt).toLocaleDateString('fr-FR')} !</p>
        <input className="share-link" aria-label="Lien à partager" readOnly value={result.shareUrl} onFocus={(event) => event.target.select()} />
        <button className="upload-outline upload-submit" onClick={copy}>{copied ? 'Lien copié' : 'Copier le lien'}</button>
      </> : <>
        <label className="upload-expiry">Expiration
          <select value={days} disabled={pending} onChange={(event) => setDays(event.target.value)}>
            {[1, 2, 3, 4, 5, 6, 7].map((value) => <option key={value} value={value}>{value === 1 ? 'Une journée' : value + ' jours'}</option>)}
          </select>
        </label>
        <button className="upload-outline upload-submit" disabled={!file || Boolean(validationError) || pending} onClick={upload}>{pending ? 'Envoi en cours…' : 'Téléverser'}</button>
      </>}
      {error && <p role="alert" className="field-error">{error}</p>}
      {validationError && <p id="upload-validation" role="alert" className="field-error">{validationError}</p>}
    </section>
  )
}
