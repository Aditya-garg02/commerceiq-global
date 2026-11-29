import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { signIn } from './session'

async function capture(
  page: Page,
  directory: string,
  name: string,
  width?: number,
  height?: number,
) {
  if (width && height) await page.setViewportSize({ width, height })
  await page.evaluate(() => {
    window.scrollTo(0, 0)
    document
      .querySelectorAll('.lineage-inspector-body, .lineage-groups')
      .forEach((panel) => panel.scrollTo(0, 0))
  })
  await page.screenshot({ path: join(directory, name), animations: 'disabled', scale: 'css' })
}

test('traces real dependencies and exports the graph across datasets', async ({
  page,
  isMobile,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await signIn(page)
  await page.goto('/lineage')
  await expect(page.getByRole('heading', { name: 'Interactive Data Lineage' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Total revenue', exact: true })).toBeVisible()
  const graph = page.getByRole('img', { name: 'Interactive lineage dependency graph' })
  await expect(graph.locator('canvas').first()).toBeVisible()
  const details = page.getByRole('complementary', { name: 'Node details' })
  await expect(details.getByText('GET /api/dashboard', { exact: true })).toBeVisible()
  await details.getByText('Inspect SQL', { exact: true }).click()
  await expect(details.getByText(/SELECT period, bucket_start, sum\(sales\)/)).toBeVisible()
  await details.getByText('Inspect SQL', { exact: true }).click()
  const screenshots = process.env.COMMERCEIQ_LINEAGE_QA
  if (screenshots) {
    if (isMobile) await capture(page, screenshots, 'lineage-mobile.png')
    else {
      await capture(page, screenshots, 'lineage-1920x1080.png', 1920, 1080)
      await capture(page, screenshots, 'lineage-1440x900.png', 1440, 900)
      await capture(page, screenshots, 'lineage-tablet.png', 834, 1194)
      await page.setViewportSize({ width: 1440, height: 900 })
    }
  }

  await page.getByLabel('Import steps', { exact: true }).check()
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await page.getByRole('button', { name: 'Fit graph' }).click()
  const png = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download graph PNG' }).click()
  expect((await png).suggestedFilename()).toBe('commerceiq-lineage-real-olist.png')
  const json = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export JSON' }).click()
  expect((await json).suggestedFilename()).toBe('commerceiq-lineage-real-olist.json')
  const fullscreen = page.getByRole('button', { name: 'Fullscreen graph' })
  if (isMobile) await fullscreen.tap()
  else await fullscreen.click()
  const viewport = page.getByRole('dialog', { name: 'Lineage graph' })
  await expect(viewport.getByRole('img')).toBeVisible()
  await viewport.getByRole('button', { name: 'Close dialog' }).click()

  const search = page.getByRole('searchbox', { name: 'Search lineage nodes' })
  await search.fill('olist_order_items_dataset.csv')
  await page.getByRole('button', { name: 'olist_order_items_dataset.csv', exact: true }).click()
  const preview = details.getByRole('button', { name: 'Preview source CSV' })
  if (isMobile) await preview.tap()
  else await preview.click()
  const csv = page.getByRole('dialog', { name: 'olist_order_items_dataset.csv' })
  await expect(csv.getByRole('columnheader', { name: 'price', exact: true })).toBeVisible()
  await expect(csv.getByRole('row')).toHaveCount(9)
  await csv.getByRole('button', { name: 'Close dialog' }).click()
  await search.fill('order_items.price')
  await page.getByRole('button', { name: 'price', exact: true }).click()
  await page.getByRole('button', { name: 'Impact', exact: true }).click()
  await expect(details.getByRole('button', { name: 'Total revenue', exact: true })).toBeVisible()
  await expect(details.getByRole('button', { name: 'Unique customers', exact: true })).toHaveCount(
    0,
  )

  const selector = page.getByRole('banner').getByRole('combobox', { name: 'Dataset', exact: true })
  await selector.selectOption('unctad')
  await expect(page).toHaveURL(/\/lineage\?dataset=unctad$/)
  await expect(details.getByText('GET /api/markets', { exact: true })).toBeVisible()
  await expect(page.getByText('Official statistics', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Use light theme' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  if (screenshots && !isMobile) await capture(page, screenshots, 'lineage-light.png')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(errors).toEqual([])
})

test('keeps a private upload lineage scoped to its owner', async ({ page, browser, isMobile }) => {
  test.skip(isMobile, 'API permission check is independent of viewport')
  await signIn(page)
  const upload = await page.request.post('/api/datasets/upload/commit', {
    multipart: {
      file: {
        name: 'lineage-test.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(
          'order,buyer,date,status,product,price\nexample,one,2025-03-12,delivered,book,12.50\n',
        ),
      },
      plan: JSON.stringify({
        name: 'Lineage test import',
        currency: 'USD',
        mapping: {
          order_id: 'order',
          customer_id: 'buyer',
          purchased_at: 'date',
          status: 'status',
          product_id: 'product',
          unit_price: 'price',
        },
      }),
    },
  })
  expect(upload.status(), await upload.text()).toBe(200)
  const imported = await upload.json()
  const scope = '?dataset=' + imported.dataset_id
  const result = await page.request.get('/api/lineage' + scope)
  expect(result.status()).toBe(200)
  const graph = await result.json()
  expect(graph.edges).toContainEqual({
    source: 'source:upload.unit_price',
    target: 'column:order_items.price',
    relation: 'maps to',
  })
  expect((await page.request.get('/api/lineage/preview/upload' + scope)).status()).toBe(404)
  const other = {
    name: 'Lineage analyst',
    email: 'lineage-qa@example.invalid',
    password: 'lineage-qa-example-password',
  }
  const created = await page.request.post('/api/auth/users', {
    data: { ...other, role: 'analyst' },
  })
  expect(created.status()).toBe(201)
  const context = await browser.newContext({ baseURL: process.env.COMMERCEIQ_E2E_URL })
  try {
    expect((await context.request.get('/api/lineage' + scope)).status()).toBe(401)
    const login = await context.request.post('/api/auth/login', {
      data: { email: other.email, password: other.password },
    })
    expect(login.status()).toBe(200)
    expect((await context.request.get('/api/lineage' + scope)).status()).toBe(404)
    expect((await context.request.get('/api/lineage/preview/upload' + scope)).status()).toBe(404)
  } finally {
    await context.close()
  }
})
