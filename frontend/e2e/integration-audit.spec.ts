import { expect, test } from '@playwright/test'
import { signIn } from './session'

test('switches all three imported sources from the header and resets the active scope', async ({
  page,
  isMobile,
}) => {
  await signIn(page)
  await page.goto('/customers/overview?start=2018-01-01&end=2018-03-31')
  const picker = page.getByRole('banner').getByRole('combobox', { name: 'Dataset', exact: true })
  await expect(picker).toBeVisible()
  await expect(picker).toHaveValue('olist')
  await expect(picker.locator('option[value="analytics-engineering"]')).toHaveText(
    'Analytics Engineering',
  )
  await expect(picker.locator('option[value="unctad"]')).toHaveText('UNCTAD Market Intelligence')

  if (!isMobile) await page.getByRole('button', { name: 'Collapse sidebar' }).click()
  await expect(picker).toBeVisible()
  await picker.selectOption(':browse')
  const details = page.getByRole('dialog', { name: 'Switch dataset' })
  await expect(
    details.getByRole('button', { name: 'Switch to Olist Historical · Real data' }),
  ).toBeVisible()
  await expect(
    details.getByRole('button', { name: 'Switch to Analytics Engineering · Synthetic data' }),
  ).toBeVisible()
  await expect(
    details.getByRole('button', {
      name: 'Switch to UNCTAD Market Intelligence · Official statistics',
    }),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(details).toBeHidden()
  await picker.selectOption('analytics-engineering')
  await expect(page).toHaveURL(/\/international\?dataset=analytics-engineering$/)
  await expect(
    page.getByRole('heading', { name: 'International sales', exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('main').getByText('Synthetic data', { exact: true })).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Change international sales dates' }),
  ).toContainText('Jan 1, 2023 – Dec 31, 2025')
  await expect(page.getByText('$58,719,861.14', { exact: true }).first()).toBeVisible()
  await expect(
    page.getByRole('img', { name: 'Merchandise sales and profit over time' }),
  ).toBeVisible()
  await page.getByRole('combobox', { name: 'Country', exact: true }).selectOption('DE')
  await expect(page).toHaveURL(/country=DE/)
  await expect(page.getByText('7,950', { exact: true }).first()).toBeVisible()

  await picker.selectOption('unctad')
  await expect(page).toHaveURL(/\/markets\?dataset=unctad$/)
  await expect(
    page.getByRole('main').getByText('Official statistics', { exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Reporting year' })).toHaveValue('2024')
  await expect(page.getByText('$12.41T', { exact: true }).first()).toBeVisible()
  await expect(page.locator('nav a[href^="/customers/"]')).toHaveCount(0)
  if (isMobile) await page.getByRole('button', { name: 'Toggle navigation' }).click()
  await page.getByRole('link', { name: 'Dataset manager' }).click()
  await expect(page).toHaveURL(/\/datasets\?dataset=unctad$/)
  await expect(picker).toHaveValue('unctad')
  if (isMobile) await page.getByRole('button', { name: 'Toggle navigation' }).click()
  await page.getByRole('link', { name: 'CommerceIQ home' }).click()
  await expect(page).toHaveURL(/\/markets\?dataset=unctad$/)
  await page.goto('/customers/overview?dataset=unctad&start=2018-01-01&end=2018-03-31')
  await expect(page).toHaveURL(/\/markets\?dataset=unctad$/)
  await page.getByRole('combobox', { name: 'Reporting year' }).selectOption('2021')
  await expect(page).toHaveURL(/year=2021/)

  await picker.selectOption('olist')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('main').getByText('Real data', { exact: true })).toBeVisible()
  await expect(page.getByText('99,441', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('R$ 13,221,498.11', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Change date range' })).toHaveText(
    'Full date range',
  )
  await page.getByRole('button', { name: 'Data source', exact: true }).click()
  await expect(page.getByRole('dialog').getByText('Sep 4, 2016 – Oct 17, 2018')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.scrollTo(0, 700))
  await expect(picker).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
})

test('returns source-specific records from the authenticated catalog and APIs', async ({
  page,
}) => {
  await signIn(page)
  const response = await page.request.get('/api/datasets')
  expect(response.ok()).toBeTruthy()
  const sources = await response.json()
  for (const [id, provenance, record_count] of [
    ['olist', 'real', 99441],
    ['modern', 'synthetic', 500000],
    ['analytics-engineering', 'synthetic', 100000],
    ['unctad', 'official', 102726],
  ] as const) {
    expect(sources).toContainEqual(
      expect.objectContaining({ id, provenance, record_count, ready: true }),
    )
  }
  const checks = await Promise.all([
    page.request.get('/api/dashboard'),
    page.request.get('/api/dashboard?dataset=modern'),
    page.request.get('/api/international'),
    page.request.get('/api/markets'),
    page.request.get('/api/customer/overview?dataset=unctad'),
  ])
  expect(checks.map((entry) => entry.status())).toEqual([200, 200, 200, 200, 404])
  const [olist, modern, international, market] = await Promise.all(
    checks.slice(0, 4).map((entry) => entry.json()),
  )
  expect(olist.current.orders).toBe(99441)
  expect(modern.current.orders).toBe(500000)
  expect(international.summary.orders).toBe(100000)
  expect(international.period).toEqual({ start: '2023-01-01', end: '2025-12-31' })
  expect(market.economies).toHaveLength(47)
  expect(market.observations).toHaveLength(800)
  expect(
    market.observations.filter(
      (item: { metric: string; year: number }) =>
        item.metric === 'total_sales' && item.year === 2024,
    ),
  ).toHaveLength(38)
})
