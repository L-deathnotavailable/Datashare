import { useEffect, useState } from 'react'
import type { MouseEvent } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import { apiRequest } from '../lib/api'
import { useAuth } from '../auth/useAuth'

export function SharePage() {
  const { token } = useParams()
  return <ShareDetails key={token} token={token ?? ''} />
}

function ShareDetails({ token }: { token: string }) {
  const { state } = useLocation()
  const { accessToken } = useAuth()
  const [days, setDays] = useState('1')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const fileId = state?.fileId
  async function saveExpiry() {
    if (saving) return
    setSaving(true)
    setMessage('')
    try {
      const result = await apiRequest<{ expiresAt: string }>('/files/' + fileId + '/expiration', {
        method: 'PATCH',
        body: JSON.stringify({ extendByDays: Number(days) }),
      }, accessToken ?? undefined)
      setFile((current) => current ? { ...current, expiresAt: result.expiresAt } : null)
      setMessage('La date d’expiration a été modifiée.')
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'La modification a échoué.')
    } finally {
      setSaving(false)
    }
  }
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.origin + '/s/' + token)
      setMessage('Lien copié.')
    } catch {
      setMessage('Sélectionnez le lien pour le copier.')
    }
  }
  async function download(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault()
    if (downloading) return
    setDownloading(true)
    try {
      await apiRequest('/shares/' + token)
      window.location.assign('/api/shares/' + token + '/download')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Le téléchargement est indisponible.')
    } finally {
      setDownloading(false)
    }
  }
  const [file, setFile] = useState<{ originalName: string; sizeBytes: number; mimeType: string; expiresAt: string } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
      return
    }
    apiRequest<NonNullable<typeof file>>('/shares/' + token, { signal: controller.signal })
      .then(setFile).catch((reason: Error) => {
        if (!controller.signal.aborted) setError(reason.message)
      })
    return () => controller.abort()
  }, [token])
  return <section className="upload-card">
    <h1>Télécharger un fichier</h1>
    {!/^[A-Za-z0-9_-]{43}$/.test(token) || error ? <p className="notice error" role="alert">{error || 'Ce lien est invalide.'}</p> : file ? <>
      <p><strong>{file.originalName}</strong></p>
      <p>{new Intl.NumberFormat('fr-FR').format(file.sizeBytes)} octets · {file.mimeType}</p>
      <p className="share-expiry">Expire le {new Date(file.expiresAt).toLocaleString('fr-FR')}</p>
      <input className="share-link" aria-label="Lien à partager" readOnly value={window.location.origin + '/s/' + token} onFocus={(event) => event.target.select()} />
      <button className="upload-outline upload-submit" onClick={copyLink}>Copier le lien</button>
      {fileId && accessToken && <div className="upload-expiry">
        <label htmlFor="edit-expiry">Prolonger de</label>
        <select id="edit-expiry" value={days} disabled={saving} onChange={(event) => setDays(event.target.value)}>{[1, 2, 3, 4, 5, 6].map((value) => <option key={value} value={value}>{value} {value === 1 ? 'jour' : 'jours'}</option>)}</select>
        <small>Sept jours maximum à partir du dépôt initial.</small>
        <button className="upload-outline" disabled={saving} onClick={saveExpiry}>{saving ? 'Enregistrement…' : 'Prolonger'}</button>
      </div>}
      {message && <p role="status">{message}</p>}
      <a className="upload-outline upload-submit share-download" href={'/api/shares/' + token + '/download'} onClick={download} aria-busy={downloading}>{downloading ? 'Vérification…' : 'Télécharger'}</a>
    </> : <p role="status">Chargement…</p>}
  </section>
}
