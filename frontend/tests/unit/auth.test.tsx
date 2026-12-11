import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../src/auth/AuthContext'
import { useAuth } from '../../src/auth/useAuth'
import { apiRequest } from '../../src/lib/api'

vi.mock('../../src/lib/api', () => ({ apiRequest: vi.fn() }))
const user = { id: 'user-id', email: 'personne@example.test', createdAt: '2026-01-01' }
function SessionView() {
  const auth = useAuth()
  return <><p>{auth.user?.email ?? 'Anonyme'}</p><button onClick={() => auth.login('personne@example.test', 'Password-2026')}>Connexion</button><button onClick={auth.logout}>Déconnexion</button></>
}
afterEach(() => {
  vi.useRealTimers()
  vi.mocked(apiRequest).mockReset()
})

it('connecte, restaure après remontage et déconnecte le compte', async () => {
  vi.mocked(apiRequest).mockResolvedValueOnce({ accessToken: 'jwt', expiresIn: 28800 }).mockResolvedValueOnce(user)
  const first = render(<AuthProvider><SessionView /></AuthProvider>)
  await userEvent.click(screen.getByRole('button', { name: 'Connexion' }))
  await screen.findByText(user.email)
  await waitFor(() => expect(sessionStorage.getItem('datashare.session')).toContain('jwt'))
  first.unmount()
  render(<AuthProvider><SessionView /></AuthProvider>)
  expect(screen.getByText(user.email)).toBeVisible()
  await userEvent.click(screen.getByRole('button', { name: 'Déconnexion' }))
  expect(screen.getByText('Anonyme')).toBeVisible()
  expect(sessionStorage.getItem('datashare.session')).toBeNull()
})

it('efface la session à l’échéance du jeton', () => {
  vi.useFakeTimers()
  sessionStorage.setItem('datashare.session', JSON.stringify({ user, accessToken: 'jwt', expiresAt: Date.now() + 1000 }))
  render(<AuthProvider><SessionView /></AuthProvider>)
  expect(screen.getByText(user.email)).toBeVisible()
  act(() => vi.advanceTimersByTime(1001))
  expect(screen.getByText('Anonyme')).toBeVisible()
  expect(sessionStorage.getItem('datashare.session')).toBeNull()
})

it.each(['{invalid', JSON.stringify({ user, accessToken: 'jwt', expiresAt: 1 })])('ignore une session corrompue ou expirée (%s)', (stored) => {
  sessionStorage.setItem('datashare.session', stored)
  render(<AuthProvider><SessionView /></AuthProvider>)
  expect(screen.getByText('Anonyme')).toBeVisible()
})
