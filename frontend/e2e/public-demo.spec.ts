import { expect, test } from '@playwright/test'

test('starts an isolated guest session and reloads a nested analytics page', async ({ page }) => {
  test.skip(process.env.COMMERCEIQ_PUBLIC_DEMO !== 'true', 'Requires public demo mode')
  await page.goto('/?dataset=modern')
  await expect(page.getByRole('heading', { name: 'Explore the public demo' })).toBeVisible()
  await page.getByRole('button', { name: 'Enter demo' }).click()
  await expect(page.getByRole('heading', { name: 'Executive dashboard' })).toBeVisible()
  await expect(page.getByText('Synthetic data', { exact: true })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Category contribution' })).toBeVisible()
  const session = await page.request.get('/api/auth/session')
  expect(await session.json()).toMatchObject({ user: { role: 'guest' }, demo_available: true })
  await expect(page.getByRole('option', { name: 'Upload CSV or Excel…' })).toHaveCount(0)
  await page.goto('/lineage?dataset=modern')
  await expect(page.getByRole('heading', { name: 'Interactive Data Lineage' })).toBeVisible()
  await page.reload()
  await expect(
    page.getByRole('img', { name: 'Interactive lineage dependency graph' }),
  ).toBeVisible()
})
