import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { apiRequest } from '../lib/api'

export function SharePage() {
  const { token } = useParams()
  return <ShareDetails key={token} token={token ?? ''} />
}

function ShareDetails({ token }: { token: string }) {
  const [message, setMessage] = useState('')
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.origin + '/s/' + token)
      setMessage('Lien copié.')
    } catch {
      setMessage('Sélectionnez le lien pour le copier.')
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
      {message && <p role="status">{message}</p>}
      <a className="upload-outline upload-submit share-download" href={'/api/shares/' + token + '/download'}>Télécharger</a>
    </> : <p role="status">Chargement…</p>}
  </section>
}
