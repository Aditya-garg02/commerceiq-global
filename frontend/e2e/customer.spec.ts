import { expect, test } from '@playwright/test'
import { signIn } from './session'

test('explores observed customer value, RFM, and inactivity from Olist', async ({ page }) => {
  await signIn(page)
  const dates = '?start=2018-01-01&end=2018-03-31'
  await page.goto('/customers/overview' + dates)
  await expect(page.getByRole('heading', { name: 'Buyer geography' })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Buyer acquisition over time' })).toBeVisible()
  await page.goto('/customers/value' + dates)
  const ranking = page.getByLabel('Observed customer value ranking', { exact: true })
  await expect(ranking.getByRole('row')).toHaveCount(26)
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.getByText(/^Page 2 of/)).toBeVisible()
  await page.getByRole('button', { name: 'Validate estimate' }).click()
  await expect(
    page.getByText('Select at least 360 days and a source with recorded delivery dates.'),
  ).toBeVisible()
  await page.goto('/customers/segments' + dates)
  await expect(
    page.getByRole('img', { name: 'Customer recency and observed value by segment' }),
  ).toBeVisible()
  await page.goto('/customers/risk' + dates)
  await page.getByLabel('Inactivity threshold (days)').fill('30')
  await page.getByRole('button', { name: 'Apply customer filters' }).click()
  await expect(page.getByText(/Above threshold means 30 days/)).toBeVisible()
})

test('switches cohort grain and metric, expands the heatmap, and exports selected observations', async ({
  page,
}) => {
  await signIn(page)
  await page.goto('/customers/retention?dataset=modern&start=2026-09-01&end=2026-11-30')
  await expect(page.getByText('Synthetic data', { exact: true })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'M0', exact: true })).toBeVisible()
  await expect(page.getByLabel('Period outside complete coverage').first()).toBeVisible()
  await page.getByLabel('Acquisition interval').selectOption('week')
  await expect(page.getByRole('columnheader', { name: 'W0', exact: true })).toBeVisible()
  await page.getByLabel('Heatmap metric').selectOption('revenue_retention')
  await page.getByRole('button', { name: 'Expand heatmap' }).click()
  const dialog = page.getByRole('dialog', { name: 'Cohort heatmap', exact: true })
  await expect(dialog.getByRole('columnheader', { name: 'W0', exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Close dialog' }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export cohort heatmap' }).click(),
  ])
  expect(download.suggestedFilename()).toBe('commerceiq-synthetic-cohort-heatmap.csv')
  expect(await download.failure()).toBeNull()
})
