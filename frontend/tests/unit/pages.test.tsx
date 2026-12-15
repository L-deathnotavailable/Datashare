import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthContext } from '../../src/auth/useAuth'
import { FilesPage } from '../../src/pages/FilesPage'
import { UploadPage } from '../../src/pages/UploadPage'
import { SharePage } from '../../src/pages/SharePage'
import { AuthPage } from '../../src/pages/AuthPage'
import { apiRequest, ApiError } from '../../src/lib/api'

vi.mock('../../src/lib/api', async (original) => ({ ...await original<object>(), apiRequest: vi.fn() }))
const request = vi.mocked(apiRequest)
const auth = { user: { id: 'owner', email: 'owner@example.test', createdAt: '2026-01-01' }, accessToken: 'jwt', login: vi.fn(), logout: vi.fn() }
const files = [
  { id: 'active', originalName: 'actif.txt', sizeBytes: 123, mimeType: 'text/plain', createdAt: '2026-01-01', expiresAt: '2099-01-01', sharePath: '/s/token', contentDeleted: false },
  { id: 'expired', originalName: 'expire.txt', sizeBytes: 456, mimeType: 'text/plain', createdAt: '2020-01-01', expiresAt: '2020-01-02', sharePath: '/s/old', contentDeleted: true },
]
function show(element: React.ReactNode, path = '/') {
  return render(<MemoryRouter initialEntries={[path]}><AuthContext.Provider value={auth}>{element}</AuthContext.Provider></MemoryRouter>)
}
beforeEach(() => {
  request.mockReset()
  auth.login.mockReset()
  auth.logout.mockReset()
})

describe('Mes fichiers', () => {
  it('filtre tous, actifs et expirés et préserve les traces sans actions', async () => {
    request.mockResolvedValue(files)
    show(<FilesPage />)
    await screen.findByText('actif.txt', { selector: 'strong' })
    expect(screen.getByText('123 octets')).toBeVisible()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Expirés' }))
    expect(screen.queryByText('actif.txt', { selector: 'strong' })).not.toBeInTheDocument()
    expect(screen.getByText('expire.txt')).toBeVisible()
    expect(screen.queryByRole('button', { name: /Supprimer expire/ })).not.toBeInTheDocument()
    expect(screen.getByText(/il n’est plus stocké/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Actifs' }))
    expect(screen.queryByText('expire.txt')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tous' }))
    expect(screen.getByText('expire.txt')).toBeVisible()
  })

  it('annule sans supprimer puis confirme et retire la ligne', async () => {
    request.mockResolvedValueOnce([files[0]])
    show(<FilesPage />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /Supprimer.*actif.txt/ }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Annuler' }))
    expect(request).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: /Supprimer.*actif.txt/ }))
    request.mockResolvedValueOnce(null).mockResolvedValueOnce([])
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Supprimer', exact: true }))
    await screen.findByText('Le fichier a été supprimé.')
    await waitFor(() => expect(screen.queryByText('actif.txt', { selector: 'strong' })).not.toBeInTheDocument())
    expect(request).toHaveBeenCalledWith('/files/active', { method: 'DELETE' }, 'jwt')
  })

  it('affiche une panne de liste puis permet de réessayer', async () => {
    request.mockRejectedValueOnce(new Error('Stockage indisponible')).mockResolvedValueOnce([])
    show(<FilesPage />)
    await screen.findByRole('alert')
    await userEvent.click(screen.getByRole('button', { name: 'Actualiser la liste' }))
    await screen.findByText('Aucun fichier envoyé pour le moment.')
  })

  it('conserve la ligne si la suppression échoue', async () => {
    request.mockResolvedValueOnce([files[0]]).mockRejectedValueOnce(new Error('Suppression impossible'))
    show(<FilesPage />)
    await userEvent.click(await screen.findByRole('button', { name: /Supprimer.*actif.txt/ }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Supprimer', exact: true }))
    await screen.findByRole('alert')
    expect(screen.getByText('actif.txt', { selector: 'strong' })).toBeVisible()
  })
})

describe('Dépôt', () => {
  it('envoie le fichier et la durée puis permet de copier le lien', async () => {
    request.mockResolvedValue({ shareUrl: 'http://localhost/s/test', expiresAt: '2099-01-01' })
    const user = userEvent.setup()
    show(<UploadPage />)
    expect(screen.getByRole('button', { name: 'Téléverser' })).toBeDisabled()
    await user.upload(screen.getByLabelText('Choisir un fichier'), new File(['texte'], 'document.txt', { type: 'text/plain' }))
    await user.selectOptions(screen.getByLabelText('Expiration'), '2')
    await user.click(screen.getByRole('button', { name: 'Téléverser' }))
    await screen.findByLabelText('Lien à partager')
    const body = request.mock.calls[0][1]?.body as FormData
    expect(body.get('expiresInDays')).toBe('2')
    expect((body.get('file') as File).name).toBe('document.txt')
    await user.click(screen.getByRole('button', { name: 'Copier le lien' }))
    await screen.findByRole('button', { name: 'Lien copié' })
  })

  it('refuse un fichier trop volumineux avant la requête', async () => {
    show(<UploadPage />)
    const file = new File(['x'], 'grand.bin')
    Object.defineProperty(file, 'size', { value: 1_000_000_001 })
    await userEvent.upload(screen.getByLabelText('Choisir un fichier'), file)
    expect(await screen.findByRole('alert')).toHaveTextContent('1 Go')
    expect(screen.getByRole('button', { name: 'Téléverser' })).toBeDisabled()
    expect(request).not.toHaveBeenCalled()
  })

  it('affiche le refus serveur', async () => {
    request.mockRejectedValue(new Error('Format interdit'))
    show(<UploadPage />)
    await userEvent.upload(screen.getByLabelText('Choisir un fichier'), new File(['x'], 'test.txt'))
    await userEvent.click(screen.getByRole('button', { name: 'Téléverser' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Format interdit')
  })

  it.each([
    ['programme.EXE', 'text/plain', 'texte'],
    ['image.svg', 'image/svg+xml', '<svg/>'],
    ['document.txt', 'text/html', '<html/>'],
    ['vide.txt', 'text/plain', ''],
  ])('refuse dès la sélection %s (%s)', async (name, type, content) => {
    show(<UploadPage />)
    await userEvent.upload(screen.getByLabelText('Choisir un fichier'), new File([content], name, { type }))
    expect(await screen.findByRole('alert')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Téléverser' })).toBeDisabled()
    expect(request).not.toHaveBeenCalled()
  })

  it('accepte exactement 1 Go et permet de remplacer un fichier refusé', async () => {
    show(<UploadPage />)
    const user = userEvent.setup()
    await user.upload(screen.getByLabelText('Choisir un fichier'), new File(['x'], 'refuse.exe'))
    expect(await screen.findByRole('alert')).toBeVisible()
    const file = new File(['x'], 'limite.bin', { type: 'application/octet-stream' })
    Object.defineProperty(file, 'size', { value: 1_000_000_000 })
    await user.upload(screen.getByLabelText('Choisir un fichier'), file)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Téléverser' })).toBeEnabled()
    expect(request).not.toHaveBeenCalled()
  })
})

describe('Partage', () => {
  const token = 'a'.repeat(43)
  function showShare(owner = false) {
    render(<MemoryRouter initialEntries={[{ pathname: '/s/' + token, state: owner ? { fileId: 'active' } : undefined }]}><AuthContext.Provider value={auth}><Routes><Route path="/s/:token" element={<SharePage />} /></Routes></AuthContext.Provider></MemoryRouter>)
  }
  it('affiche les métadonnées sans télécharger automatiquement', async () => {
    request.mockResolvedValue(files[0])
    showShare()
    await screen.findByText('actif.txt', { selector: 'strong' })
    expect(screen.getByRole('link', { name: 'Télécharger' })).toHaveAttribute('href', '/api/shares/' + token + '/download')
    expect(screen.queryByRole('button', { name: 'Prolonger' })).not.toBeInTheDocument()
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('prolonge avec un nombre de jours et actualise l’échéance', async () => {
    request.mockResolvedValueOnce(files[0]).mockResolvedValueOnce({ expiresAt: '2099-01-03' })
    showShare(true)
    await screen.findByText('actif.txt', { selector: 'strong' })
    await userEvent.selectOptions(screen.getByLabelText('Prolonger de'), '2')
    await userEvent.click(screen.getByRole('button', { name: 'Prolonger', exact: true }))
    await screen.findByText('La date d’expiration a été modifiée.')
    expect(request).toHaveBeenLastCalledWith('/files/active/expiration', { method: 'PATCH', body: '{"extendByDays":2}' }, 'jwt')
  })

  it('explique un lien expiré', async () => {
    request.mockRejectedValue(new ApiError(410, 'Ce lien a expiré.'))
    showShare()
    expect(await screen.findByRole('alert')).toHaveTextContent('Ce lien a expiré.')
    expect(screen.queryByRole('link', { name: 'Télécharger' })).not.toBeInTheDocument()
  })

  it('réévalue un lien expiré depuis l’ouverture de la page avant de télécharger', async () => {
    request.mockResolvedValueOnce(files[0]).mockRejectedValueOnce(new ApiError(410, 'Ce lien a expiré.'))
    showShare()
    await screen.findByText('actif.txt', { selector: 'strong' })
    await userEvent.click(screen.getByRole('link', { name: 'Télécharger', exact: true }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ce lien a expiré.')
    expect(screen.queryByRole('link', { name: 'Télécharger' })).not.toBeInTheDocument()
  })
})

describe('Formulaires de compte', () => {
  it('refuse une confirmation différente avant de contacter le serveur', async () => {
    render(<MemoryRouter><AuthContext.Provider value={{ ...auth, user: null, accessToken: null }}><AuthPage mode="register" /></AuthContext.Provider></MemoryRouter>)
    await userEvent.type(screen.getByLabelText('Email', { exact: true }), 'test@example.test')
    await userEvent.type(screen.getByLabelText('Mot de passe', { exact: true }), 'Password-2026')
    await userEvent.type(screen.getByLabelText('Verification du mot de passe'), 'Different-2026')
    await userEvent.click(screen.getByRole('button', { name: 'Créer mon compte' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('identiques')
    expect(request).not.toHaveBeenCalled()
  })
})
