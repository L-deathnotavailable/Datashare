import { expect, test } from '@playwright/test'

test('dépôt, téléchargement public et suppression', async ({ page, browser, request, isMobile }, testInfo) => {
  const email = 'fichiers-' + Date.now() + '@example.test'
  const password = 'Parcours-2026!'
  expect((await request.post('/api/auth/register', { data: { email, password } })).status()).toBe(201)
  const login = await request.post('/api/auth/login', { data: { email, password } })
  const { accessToken } = await login.json()
  await page.goto('/connexion')
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Mot de passe', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Connexion', exact: true }).click()
  await page.getByRole('link', { name: 'Ajouter des fichiers' }).click()
  await page.getByLabel('Choisir un fichier').setInputFiles({
    name: 'parcours-partage.txt', mimeType: 'text/plain', buffer: Buffer.from('Contenu du parcours DataShare'),
  })
  const uploadResponse = page.waitForResponse((response) => response.url().endsWith('/api/files') && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Téléverser', exact: true }).click()
  const uploaded = await (await uploadResponse).json()
  const recipient = await browser.newContext({
    viewport: page.viewportSize(),
    isMobile,
    hasTouch: isMobile,
  })
  try {
    const shareUrl = await page.getByLabel('Lien à partager').inputValue()
    const publicPage = await recipient.newPage()
    await publicPage.goto(shareUrl)
    await expect(publicPage.getByText('parcours-partage.txt', { exact: true })).toBeVisible()
    expect(await publicPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await publicPage.screenshot({ path: testInfo.outputPath('partage.png'), fullPage: true })
    const downloadEvent = publicPage.waitForEvent('download')
    await publicPage.getByRole('link', { name: 'Télécharger', exact: true }).click()
    const download = await downloadEvent
    expect(download.suggestedFilename()).toBe('parcours-partage.txt')
    const stream = await download.createReadStream()
    const parts: Buffer[] = []
    for await (const part of stream!) parts.push(Buffer.from(part))
    expect(Buffer.concat(parts).toString()).toBe('Contenu du parcours DataShare')
    await page.getByRole('link', { name: 'Mon espace', exact: true }).click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await page.getByRole('button', { name: 'Supprimer parcours-partage.txt', exact: true }).click()
    await page.screenshot({ path: testInfo.outputPath('confirmation-suppression.png'), fullPage: true })
    await page.getByRole('button', { name: 'Annuler', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Supprimer parcours-partage.txt', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Supprimer parcours-partage.txt', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Supprimer', exact: true }).click()
    await expect(page.getByText('Le fichier a été supprimé.', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Supprimer parcours-partage.txt', exact: true })).toHaveCount(0)
    await publicPage.reload()
    await expect(publicPage.getByRole('alert')).toContainText('introuvable')
  } finally {
    await recipient.close()
    await request.delete('/api/files/' + uploaded.id, { headers: { Authorization: 'Bearer ' + accessToken } })
  }
})
