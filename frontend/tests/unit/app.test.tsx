import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import App from '../../src/App'

it('ouvre l’accueil puis le formulaire de connexion', async () => {
  window.history.replaceState({}, '', '/')
  render(<App />)
  expect(screen.getByRole('heading', { name: 'Tu veux partager un fichier ?' })).toBeVisible()
  await userEvent.click(screen.getByRole('link', { name: 'Partager un fichier', exact: true }))
  expect(await screen.findByRole('heading', { name: 'Connexion', exact: true })).toBeVisible()
})
