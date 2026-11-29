import { expect, test } from '@playwright/test'
import { signIn } from './session'

test.beforeEach(async ({ page }) => signIn(page))

test('reads the Olist dashboard, filters, inspects, and exports actual data', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Executive dashboard' })).toBeVisible()
  await expect(page.getByText('R$ 13,221,498.11', { exact: true })).toBeVisible()
  await expect(page.getByText('96,096', { exact: true })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Product sales value over time' })).toBeVisible()
  await page.getByRole('button', { name: 'Change date range' }).click()
  await page.getByRole('button', { name: 'Last 90 days' }).click()
  await page.getByRole('button', { name: 'Apply date range' }).click()
  await expect(page).toHaveURL(/start=2018-07-20/)
  await expect(page.getByRole('checkbox', { name: 'Compare with prior period' })).toBeChecked()
  await page.getByRole('button', { name: 'Filters', exact: true }).click()
  await page.getByRole('combobox', { name: 'Order status', exact: true }).selectOption('canceled')
  await page.getByRole('button', { name: 'Apply filters' }).click()
  await expect(page.getByRole('button', { name: 'Remove order status filter' })).toBeVisible()
  await expect(page.getByText('R$ 0.00', { exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Inspect trend chart' }).click()
  await page.getByRole('button', { name: 'Show data table' }).click()
  await expect(
    page.getByRole('dialog').getByRole('columnheader', { name: 'Selected bucket dates' }),
  ).toBeVisible()
  const incoming = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download trend CSV' }).click()
  const download = await incoming
  expect(download.suggestedFilename()).toBe('commerceiq-trend-2018-07-20-to-2018-10-17.csv')
  const stream = await download.createReadStream()
  const chunks: Buffer[] = []
  for await (const chunk of stream!) chunks.push(chunk)
  expect(Buffer.concat(chunks).toString('utf8')).toMatch(/2018-07-16,0\.00,/)
  expect(errors).toEqual([])
})

test('supports accessible navigation and persistent theme on desktop and mobile', async ({
  page,
  isMobile,
}) => {
  await page.goto('/')
  if (isMobile) {
    await page.getByRole('button', { name: 'Toggle navigation' }).click()
  } else {
    await expect(page.getByRole('button', { name: 'Search workspace' })).toBeVisible()
    await page.keyboard.press('Control+k')
    const search = page.getByRole('searchbox', { name: 'Find a page' })
    await search.fill('dataset')
    await search.press('Enter')
    await expect(page.getByRole('heading', { name: 'Dataset manager' })).toBeVisible()
  }
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Data quality' })
    .click()
  await expect(page.getByText('1,000,163 rows', { exact: true })).toBeVisible()
  await page.getByText('olist_geolocation_dataset.csv', { exact: true }).click()
  await expect(page.getByText('261,831', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Use light theme' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
})

test('inspects aligned comparisons, buyer and delivery metrics, and filtered exports', async ({
  page,
}) => {
  await page.goto('/?start=2018-07-20')
  const comparison = page.getByRole('checkbox', { name: 'Compare with prior period' })
  await expect(comparison).toBeChecked()
  await page.getByRole('button', { name: 'Inspect trend chart' }).click()
  await page.getByRole('button', { name: 'Show data table' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('columnheader', { name: 'Prior bucket dates' })).toBeVisible()
  await expect(dialog.getByRole('columnheader', { name: 'Change' })).toBeVisible()
  await expect(dialog.getByText('Apr 21, 2018 – Apr 23, 2018', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Close dialog' }).click()
  await comparison.uncheck()
  await expect(comparison).not.toBeChecked()

  const acquisition = page.getByRole('region', { name: 'Customer acquisition' })
  await expect(acquisition.getByText('8,896', { exact: true })).toBeVisible()
  await acquisition.getByRole('button', { name: 'Inspect customer acquisition' }).click()
  await expect(dialog.getByRole('heading', { name: 'First-time buyers over time' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Close dialog' }).click()
  const retention = page.getByRole('region', { name: 'Customer retention' })
  await retention.getByRole('button', { name: 'Inspect customer retention' }).click()
  await expect(dialog.getByRole('columnheader', { name: 'Prior buyers' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Close dialog' }).click()
  await expect(
    page.getByRole('region', { name: 'Delivery performance' }).getByText(/499 late of/),
  ).toBeVisible()

  const product = page.getByRole('button', { name: /^Filter by product [a-f0-9]{32}$/ }).first()
  await product.click()
  await expect(page).toHaveURL(/product=[a-f0-9]{32}/)
  await expect(page.getByRole('button', { name: 'Remove product filter' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Filter by product [a-f0-9]{32}$/ })).toHaveCount(
    1,
  )
  await page.getByRole('button', { name: 'Export CSV' }).click()
  const downloadEvent = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Top-selling products' }).click()
  const download = await downloadEvent
  expect(download.suggestedFilename()).toBe('commerceiq-products-2018-07-20-to-2018-10-17.csv')
  const file = await download.createReadStream()
  const chunks: Buffer[] = []
  for await (const chunk of file!) chunks.push(chunk)
  const [header, row, end] = Buffer.concat(chunks).toString('utf8').split('\r\n')
  expect(header).toBe('product_id,category,product_sales_brl,units_sold')
  expect(row).toContain(new URL(page.url()).searchParams.get('product')!)
  expect(end).toBe('')
})
