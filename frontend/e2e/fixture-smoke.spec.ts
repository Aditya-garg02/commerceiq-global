import { expect, test } from '@playwright/test'
import { signIn } from './session'

test('opens a generated transaction snapshot without external datasets', async ({ page }) => {
  test.skip(process.env.COMMERCEIQ_E2E_FIXTURE !== '1', 'Requires the generated CI dataset')
  await signIn(page)
  await page.goto('/?dataset=modern')
  await expect(page.getByRole('heading', { name: 'Executive dashboard' })).toBeVisible()
  await expect(page.getByText('Synthetic data', { exact: true })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Category contribution' })).toBeVisible()
  const dashboard = await page.request.get('/api/dashboard?dataset=modern')
  expect(dashboard.ok()).toBeTruthy()
  const data = await dashboard.json()
  expect(data).toMatchObject({
    dataset: 'modern',
    provenance: 'synthetic',
    current: { orders: 200 },
  })

  await page.goto('/lineage?dataset=modern')
  await expect(page.getByRole('heading', { name: 'Interactive Data Lineage' })).toBeVisible()
  await expect(
    page.getByRole('img', { name: 'Interactive lineage dependency graph' }),
  ).toBeVisible()
})
