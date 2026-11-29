import { expect, test } from '@playwright/test'
import { join } from 'node:path'
import { signIn } from './session'

test('models changes using selected source, saves and exports the same estimates', async ({
  page,
  isMobile,
}) => {
  await signIn(page)
  await page.goto('/scenarios')
  await expect(page.getByRole('heading', { name: 'What-If Business Simulator' })).toBeVisible()
  await expect(page.getByText('recorded merchandise sales')).toContainText('13,221,498.11')
  await expect(page.getByText('Enter a unit product cost', { exact: false }).first()).toBeVisible()
  const dataset = page.getByRole('banner').getByRole('combobox', { name: 'Dataset', exact: true })
  await dataset.selectOption('analytics-engineering')
  await expect(page).toHaveURL(/\/scenarios\?dataset=analytics-engineering$/)
  await expect(page.getByText('recorded merchandise sales')).toContainText('58,719,861.14')
  await page.getByLabel('Selling price / unit', { exact: true }).fill('100')
  await page.getByLabel('Product cost / unit', { exact: true }).fill('40')
  await page.getByLabel('Shipping cost / unit', { exact: true }).fill('10')
  await page.getByLabel('Discount', { exact: true }).fill('0')
  await page.getByLabel('Refund share of sales', { exact: true }).fill('0')
  await page.getByLabel('Demand', { exact: true }).fill('100')
  await page.getByLabel('Fixed overhead', { exact: true }).fill('500')
  await expect(page.getByTestId('scenario-net')).toHaveText('$10,000.00')
  await expect(page.getByTestId('scenario-operating_profit')).toHaveText('$4,500.00')
  await expect(page.getByTestId('scenario-break_even')).toHaveText('10')
  const range = page.getByRole('slider', { name: 'Downside / upside demand range slider' })
  await range.press('ArrowRight')
  await expect(page.getByLabel('Downside / upside demand range', { exact: true })).toHaveValue('16')
  await expect(page.getByRole('img', { name: 'Scenario comparison chart' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Sensitivity heatmap' })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Profit waterfall chart' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  const screenshots = process.env.COMMERCEIQ_SCENARIO_QA
  if (screenshots) {
    const demand = page.getByLabel('Demand', { exact: true })
    await demand.fill('325000')
    await expect(page.getByTestId('scenario-net')).toHaveText('$32,500,000.00')
    if (!isMobile) await page.setViewportSize({ width: 1440, height: 900 })
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({
      path: join(screenshots, isMobile ? 'simulator-mobile.png' : 'simulator-1440x900.png'),
      animations: 'disabled',
      scale: 'css',
    })
    await demand.fill('100')
    await expect(page.getByTestId('scenario-net')).toHaveText('$10,000.00')
  }

  const name = isMobile ? 'Pricing test · phone' : 'Pricing test · desktop'
  await page.getByLabel('Scenario name').fill(name)
  await page.getByRole('button', { name: 'Save scenario' }).click()
  await expect(page.getByText('Scenario saved.')).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: new RegExp('^' + name) }).click()
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
  await expect(page.getByTestId('scenario-operating_profit')).toHaveText('$4,500.00')
  const csv = page.waitForEvent('download')
  await page.getByRole('link', { name: 'CSV', exact: true }).click()
  expect((await csv).suggestedFilename()).toContain('commerceiq-synthetic-what-if')
  const pdf = page.waitForEvent('download')
  await page.getByRole('link', { name: 'PDF', exact: true }).click()
  expect((await pdf).suggestedFilename()).toMatch(/\.pdf$/)
  if (!isMobile) {
    const library = await page.request.get('/api/scenarios?dataset=analytics-engineering')
    const scenario = (await library.json()).find((entry: { name: string }) => entry.name === name)
    const other = {
      name: 'Other analyst',
      email: 'simulator-other@example.invalid',
      password: 'scenario-qa-2026-password',
    }
    const created = await page.request.post('/api/auth/users', {
      data: { ...other, role: 'analyst' },
    })
    expect(created.ok()).toBeTruthy()
    const browser = page.context().browser()!
    const context = await browser.newContext({ baseURL: new URL(page.url()).origin })
    try {
      const login = await context.request.post('/api/auth/login', {
        data: { email: other.email, password: other.password },
      })
      expect(login.ok()).toBeTruthy()
      expect((await context.request.get('/api/scenarios/' + scenario.id)).status()).toBe(404)
      expect(
        (await context.request.get('/api/scenarios/' + scenario.id + '/export/csv')).status(),
      ).toBe(404)
      expect((await context.request.delete('/api/scenarios/' + scenario.id)).status()).toBe(404)
    } finally {
      await context.close()
    }
  }
  await page.getByRole('button', { name: 'Edit as draft' }).click()
  await expect(page.getByLabel('Demand', { exact: true })).toHaveValue('100')
  await page.getByRole('button', { name: 'Reset assumptions' }).click()
  await expect(page.getByLabel('Demand', { exact: true })).toHaveValue('')
  await dataset.selectOption('unctad')
  await expect(page).toHaveURL(/\/scenarios\?dataset=unctad$/)
  await expect(page.getByRole('heading', { name: 'Choose a transaction dataset' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Sensitivity heatmap' })).toHaveCount(0)
})
