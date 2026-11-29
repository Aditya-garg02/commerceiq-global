import { expect, test } from '@playwright/test'
import { signIn } from './session'

test.beforeEach(async ({ page }) => signIn(page))

test('switches data sources without carrying date filters or losing provenance', async ({
  page,
}) => {
  await page.goto('/?start=2018-07-20')
  const picker = page.getByRole('combobox', { name: 'Dataset', exact: true })
  await picker.selectOption('modern')
  await expect(page).toHaveURL(/\?dataset=modern$/)
  await expect(page.getByText('500,000', { exact: true })).toBeVisible({ timeout: 32_000 })
  await expect(page.getByText('Synthetic data', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Data source', exact: true }).click()
  const source = page.getByRole('dialog')
  await expect(source.getByText('These transactions are simulated.')).toBeVisible()
  await expect(source.getByText('20261128', { exact: true })).toBeVisible()
  await source.getByRole('button', { name: 'Close dialog' }).click()

  await page.getByRole('button', { name: 'Change date range' }).click()
  await expect(page.getByRole('button', { name: 'Last 12 months' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Year to date' })).toBeVisible()
  await page.getByRole('button', { name: 'Last 7 days' }).click()
  await page.getByRole('button', { name: 'Apply date range' }).click()
  await expect(page).toHaveURL(/dataset=modern&start=2026-11-24/)
  await expect(page.getByText('Nov 24, 2026 – Nov 30, 2026', { exact: true }).first()).toBeVisible()

  await picker.selectOption('olist')
  await expect(page).not.toHaveURL(/dataset=|start=/)
  await expect(page.getByText('R$ 13,221,498.11', { exact: true })).toBeVisible()
})

test('validates a mapped CSV through the dataset UI', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('combobox', { name: 'Dataset', exact: true }).selectOption(':upload')
  await expect(page).toHaveURL(/\/datasets#custom-upload$/)
  await page.getByLabel('Source file', { exact: true }).setInputFiles({
    name: 'verify-orders.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'order number,customer_id,order_date,order_status,product_id,price,quantity\n' +
        'p1,x1,2026-04-10,delivered,z1,12.15,1\n' +
        'p2,x1,2026-04-20,canceled,z2,6.00,2\n',
    ),
  })
  await expect(page.getByRole('heading', { name: 'Source preview' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Validate mapping' })).toBeDisabled()
  await page.getByRole('combobox', { name: 'Order ID', exact: true }).selectOption('order number')
  await page.getByRole('button', { name: 'Validate mapping' }).click()
  await expect(page.getByText('Validation passed', { exact: true })).toBeVisible()
  await expect(page.getByText(/2 source rows · 2 orders/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Import dataset' })).toBeEnabled()
})

test('shows dataset-scoped cohorts, forecast, and simulated economics', async ({ page }) => {
  await page.goto('/analytics?dataset=modern&start=2026-01-01')
  await expect(page.getByRole('heading', { name: 'Customer segmentation' })).toBeVisible()
  await expect(page.getByText('Synthetic data', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Cohort retention' }).click()
  await expect(
    page.getByRole('heading', { name: 'Monthly acquisition and retention' }),
  ).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'M0', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Forecast', exact: true }).click()
  await expect(page.getByText(/Rolling backtest MAE/)).toBeVisible()
  await page.getByRole('button', { name: 'Statistics', exact: true }).click()
  await expect(page.getByRole('columnheader', { name: '90th percentile' })).toBeVisible()
  await page.getByRole('button', { name: 'Profit & marketing' }).click()
  await expect(page.getByRole('columnheader', { name: 'Gross margin' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Marketing channels' })).toBeVisible()
})
