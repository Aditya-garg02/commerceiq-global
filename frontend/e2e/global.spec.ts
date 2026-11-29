import { expect, test } from '@playwright/test'
import { join } from 'node:path'
import { signIn } from './session'

test('switches from transactions into official market analytics and compares reported economies', async ({
  page,
}, info) => {
  await signIn(page)
  await page.goto('/')
  await page.getByRole('combobox', { name: 'Dataset', exact: true }).selectOption('unctad')
  await expect(page).toHaveURL(/\/markets\?dataset=unctad/)
  await expect(
    page.getByRole('heading', { name: 'Global intelligence', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('main').getByText('Official statistics', { exact: true }),
  ).toBeVisible()
  await expect(page.locator('.world-map-canvas canvas')).toBeVisible()
  await expect(page.getByText('$12.41T', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Reporting year' })).toHaveValue('2024')
  await page.getByRole('combobox', { name: 'Add an economy' }).selectOption('156')
  await expect(page.getByRole('button', { name: 'Remove China', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /Remove United States/ })).toBeVisible()
  const screenshot = process.env.COMMERCEIQ_VISUAL_QA
  if (screenshot) {
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: join(screenshot, `markets-${info.project.name}.png`) })
  }
  await page.getByRole('button', { name: 'Expand world map' }).click()
  const dialog = page.getByRole('dialog', { name: 'World market map' })
  await dialog.getByRole('button', { name: 'Zoom in' }).click()
  await dialog.getByRole('button', { name: 'Close dialog' }).click()
  const [report] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'PDF', exact: true }).click(),
  ])
  expect(report.suggestedFilename()).toBe('commerceiq-official-market-comparison.pdf')
  expect(await report.failure()).toBeNull()
  await page.getByRole('combobox', { name: 'Continent' }).selectOption('Asia')
  await expect(page.getByRole('button', { name: 'Inspect China', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /Inspect United States/ })).toHaveCount(0)
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export Economy rankings' }).click(),
  ])
  expect(download.suggestedFilename()).toBe('commerceiq-official-economy-rankings.csv')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
})

test('uses actual synthetic country and finance results and remains readable on a tablet', async ({
  page,
  isMobile,
}, info) => {
  await signIn(page)
  if (!isMobile) await page.setViewportSize({ width: 834, height: 1194 })
  await page.goto('/international')
  await expect(
    page.getByRole('heading', { name: 'International sales', exact: true }),
  ).toBeVisible()
  await expect(page.getByText('$58,719,861.14', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Merchandise margin' })).toBeVisible()
  await expect(page.locator('.world-map-canvas canvas')).toBeVisible()
  const screenshot = process.env.COMMERCEIQ_VISUAL_QA
  if (screenshot)
    await page.screenshot({ path: join(screenshot, `international-${info.project.name}.png`) })
  await page.getByRole('combobox', { name: 'Country', exact: true }).selectOption('DE')
  await expect(page).toHaveURL(/country=DE/)
  await expect(page.getByText('7,950', { exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Use light theme' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
})
