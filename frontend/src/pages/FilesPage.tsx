import { useEffect, useRef, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { apiRequest } from '../lib/api'
import './FilesPage.css'

type StoredFile = {
  id: string
  originalName: string
  mimeType: string
  sizeBytes: number
  createdAt: string
  expiresAt: string
  sharePath: string
  contentDeleted: boolean
}

const filters = ['Tous', 'Actifs', 'Expirés'] as const
const date = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })
const size = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })

export function FilesPage() {
  const { accessToken, logout } = useAuth()
  const [files, setFiles] = useState<StoredFile[] | null>(null)
  const [filter, setFilter] = useState<(typeof filters)[number]>('Tous')
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [now, setNow] = useState(Date.now)
  const [selected, setSelected] = useState<StoredFile | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [message, setMessage] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (selected) dialog.current?.showModal()
    else dialog.current?.close()
  }, [selected])

  async function deleteFile() {
    if (!selected || deleting) return
    setDeleting(true)
    setError('')
    try {
      await apiRequest('/files/' + selected.id, { method: 'DELETE' }, accessToken ?? undefined)
      setFiles((current) => current?.filter((file) => file.id !== selected.id) ?? null)
      setMessage('Le fichier a été supprimé.')
      setSelected(null)
      setRevision((value) => value + 1)
    } catch (reason) {
      setSelected(null)
      setError(reason instanceof Error ? reason.message : 'La suppression a échoué.')
    } finally {
      setDeleting(false)
    }
  }

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now())
      setRevision((value) => value + 1)
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!accessToken) return
    const controller = new AbortController()
    apiRequest<StoredFile[]>('/files', { signal: controller.signal }, accessToken)
      .then((result) => { setFiles(result); setError('') })
      .catch((reason: Error) => {
        if (!controller.signal.aborted) setError(reason.message)
      })
    return () => controller.abort()
  }, [accessToken, revision])

  if (!accessToken) return <Navigate to="/connexion" replace />

  const visible = files?.filter((file) => {
    const expired = Date.parse(file.expiresAt) <= now
    return filter === 'Tous' || (filter === 'Expirés' ? expired : !expired)
  })

  return (
    <div className="files-layout">
      <aside className="files-sidebar">
        <span className="files-brand">DataShare</span>
        <a href="#files-title" aria-current="page">Mes fichiers</a>
        <small>Copyright DataShare® 2025</small>
      </aside>
      <section className="files-main" aria-labelledby="files-title">
        <header className="files-toolbar">
          <Link className="files-add" to="/ajouter">Ajouter des fichiers</Link>
          <button className="files-logout" onClick={logout}>Déconnexion</button>
        </header>
        <div className="files-content">
          <h1 id="files-title">Mes fichiers</h1>
          <div className="files-filters" role="group" aria-label="Filtrer les fichiers">
            {filters.map((value) => <button key={value} aria-pressed={filter === value} onClick={() => { setNow(Date.now()); setFilter(value) }}>{value}</button>)}
          </div>
          {error && <p className="notice error" role="alert">{error} <button onClick={() => { setError(''); setRevision((value) => value + 1) }}>Actualiser la liste</button></p>}
          {message && <p className="notice success" role="status">{message}</p>}
          {!visible && !error && <p role="status">Chargement des fichiers…</p>}
          {visible?.length === 0 && <p>{filter === 'Tous' ? 'Aucun fichier envoyé pour le moment.' : 'Aucun fichier dans cette catégorie.'}</p>}
          <ul className="files-list">
            {visible?.map((file) => {
              const expired = Date.parse(file.expiresAt) <= now
              return (
                <li key={file.id} className="files-row">
                  <svg width="20" height="24" viewBox="0 0 20 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M4 3h8l4 4v14H4zM12 3v5h4M7 12h6m-6 4h6" /></svg>
                  <div>
                    <strong>{file.originalName}</strong>
                    <div className={expired ? 'files-expired' : undefined}>{expired ? 'Expiré' : 'Expire le ' + date.format(new Date(file.expiresAt))}</div>
                  </div>
                  <div className="files-actions">
                    {expired && <span className="files-details">{file.contentDeleted ? 'Ce fichier a expiré, il n’est plus stocké chez nous.' : 'Ce fichier a expiré, sa suppression est en cours.'}</span>}
                    {!expired && <span className="files-details">{file.sizeBytes < 1000 ? file.sizeBytes + ' octets' : size.format(file.sizeBytes / 1000) + ' ko'}</span>}
                    {!expired && <button className="upload-outline" onClick={() => { setMessage(''); setSelected(file) }}>Supprimer<span className="visually-hidden"> {file.originalName}</span></button>}
                    {!expired && <Link className="upload-outline file-access" to={file.sharePath} state={{ fileId: file.id }}>Accéder <span aria-hidden="true">→</span><span className="visually-hidden"> à {file.originalName}</span></Link>}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      </section>
      <dialog ref={dialog} className="delete-dialog" aria-labelledby="delete-title" aria-describedby="delete-description" onCancel={(event) => {
        if (deleting) event.preventDefault()
        else setSelected(null)
      }}>
        <h2 id="delete-title">Supprimer le fichier ?</h2>
        <p id="delete-description">Êtes-vous sûr de vouloir supprimer ce fichier ? Vous ne pourrez plus le retrouver ni le partager de nouveau.</p>
        <p className="delete-filename">{selected?.originalName}</p>
        <div className="files-actions">
          <button className="upload-outline" autoFocus disabled={deleting} onClick={() => setSelected(null)}>Annuler</button>
          <button className="delete-confirm" disabled={deleting} onClick={deleteFile}>{deleting ? 'Suppression…' : 'Supprimer'}</button>
        </div>
      </dialog>
    </div>
  )
}
