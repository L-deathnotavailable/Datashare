import { describe, expect, it, vi } from 'vitest'
import { apiRequest, ApiError } from '../../src/lib/api'

describe('Client API', () => {
  it('transmet le JWT et le JSON', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: '1' })))
    vi.stubGlobal('fetch', fetch)
    await expect(apiRequest('/me', { method: 'POST', body: '{}' }, 'token')).resolves.toEqual({ id: '1' })
    expect(fetch).toHaveBeenCalledWith('/api/me', expect.objectContaining({
      headers: expect.objectContaining({ Authorization: 'Bearer token', 'Content-Type': 'application/json' }),
    }))
  })

  it('laisse le navigateur définir la frontière du formulaire de fichier', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('{}'))
    vi.stubGlobal('fetch', fetch)
    await apiRequest('/files', { method: 'POST', body: new FormData() })
    expect(fetch.mock.calls[0][1].headers).not.toHaveProperty('Content-Type')
  })

  it('conserve le statut et les erreurs de validation', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      detail: 'Adresse invalide', errors: { email: 'Invalide' },
    }), { status: 422 })))
    await expect(apiRequest('/auth/register')).rejects.toMatchObject({
      status: 422, message: 'Adresse invalide', errors: { email: 'Invalide' },
    })
  })

  it('gère une réponse sans JSON et une panne réseau', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 503 })))
    await expect(apiRequest('/files')).rejects.toBeInstanceOf(ApiError)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Network')))
    await expect(apiRequest('/files')).rejects.toMatchObject({ status: 0 })
  })

  it('accepte une suppression sans contenu', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })))
    await expect(apiRequest('/files/id', { method: 'DELETE' })).resolves.toBeNull()
  })
})
