import { expect, test } from '@playwright/test'
import { credentials, signIn } from './session'

test('signs in, restores a protected page, and revokes the session on sign-out', async ({
  page,
}) => {
  await page.goto('/?start=2018-01-01&end=2018-03-31')
  await expect(page.getByRole('heading', { name: 'Sign in to CommerceIQ' })).toBeVisible()
  const { email, password } = credentials()
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Executive dashboard' })).toBeVisible()
  await page.getByRole('button', { name: 'Workspace profile' }).click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'Sign in to CommerceIQ' })).toBeVisible()
  expect((await page.request.get('/api/datasets')).status()).toBe(401)
})

test('renders each sales view with Olist data', async ({ page }) => {
  await signIn(page)
  const views = [
    ['revenue', 'Revenue by period'],
    ['products', 'Product ranking and ABC analysis'],
    ['geography', 'State performance'],
    ['orders', 'Payment methods'],
    ['sellers', 'Seller ranking'],
  ]
  for (const [view, heading] of views) {
    await page.goto(`/sales/${view}?start=2018-01-01&end=2018-03-31`)
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible()
    await expect(page.getByText('Real data', { exact: true }).first()).toBeVisible()
    if (view === 'geography') {
      await expect(page.getByRole('heading', { name: 'Brazil sales map' })).toBeVisible()
      await expect(page.locator('.brazil-map canvas')).toBeVisible()
    }
  }
})

test('runs a different forecast model and exports a provenance-labeled report', async ({
  page,
}) => {
  await signIn(page)
  await page.goto('/forecast?start=2017-01-01&end=2018-09-30')
  await expect(page.getByRole('heading', { name: 'Naïve forecast', exact: true })).toBeVisible()
  await page.getByLabel('Forecast model').selectOption('moving_average')
  await page.getByLabel('Forecast horizon').fill('4')
  await page.getByRole('button', { name: 'Run forecast' }).click()
  await expect(page.getByRole('heading', { name: 'Moving average forecast' })).toBeVisible()

  await page.goto('/reports?start=2018-01-01&end=2018-03-31')
  await page.getByLabel('Report title').fill('Olist quarter review')
  await page.getByRole('button', { name: 'Preview report' }).click()
  await expect(page.getByRole('heading', { name: 'Preview · Olist quarter review' })).toBeVisible()
  await page.getByRole('button', { name: 'Save configuration' }).click()
  await expect(page.getByText('Configuration saved.')).toBeVisible()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Excel', exact: true }).click(),
  ])
  expect(download.suggestedFilename()).toBe('commerceiq-real-olist-quarter-review.xlsx')
  expect(await download.failure()).toBeNull()
})
