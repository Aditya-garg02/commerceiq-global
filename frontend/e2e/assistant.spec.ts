import { expect, test } from '@playwright/test'
import { join } from 'node:path'
import { signIn } from './session'

test('answers actual source questions, inspects SQL and persists personal history', async ({
  page,
  isMobile,
}) => {
  await signIn(page)
  await page.goto('/assistant')
  await expect(page.getByRole('heading', { name: 'AI Business Assistant' })).toBeVisible()
  const input = page.getByRole('textbox', { name: 'Ask a business question' })
  await input.fill('Which products have the highest profit margin?')
  await page.getByRole('button', { name: 'Ask assistant' }).click()
  await expect(
    page.getByText('Product margin ranking is unavailable for this source.'),
  ).toBeVisible()
  const dataset = page.getByRole('banner').getByRole('combobox', { name: 'Dataset', exact: true })
  await dataset.selectOption('analytics-engineering')
  await expect(page).toHaveURL(/\/assistant\?dataset=analytics-engineering$/)
  await expect(page.getByText('Available for Analytics Engineering', { exact: true })).toBeVisible()
  await input.fill(
    isMobile
      ? 'Which products have the highest profit margin in 2024?'
      : 'Which products have the highest profit margin?',
  )
  await page.getByRole('button', { name: 'Ask assistant' }).click()
  await expect(page.getByRole('heading', { name: 'Product margin ranking' })).toBeVisible()
  await expect(page.getByText('Template analysis · Analytics Engineering')).toBeVisible()
  if (isMobile) {
    const disclosure = page.locator('.assistant-inspect-mobile')
    await disclosure.getByText('Inspect SQL', { exact: true }).tap()
    await expect(disclosure.getByText(/FROM ae_orders/)).toBeVisible()
  } else {
    await page.getByRole('button', { name: 'Inspect SQL' }).click()
    const query = page.getByRole('dialog', { name: 'Inspect SQL' })
    await expect(query.getByText(/FROM ae_orders/)).toBeVisible()
    await query.getByRole('button', { name: 'Close dialog' }).click()
  }
  await page.getByRole('button', { name: 'Save question' }).click()
  await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeDisabled()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Product margin ranking' })).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: 'CSV', exact: true }).click()
  expect((await download).suggestedFilename()).toContain('commerceiq-synthetic')
  await dataset.selectOption('unctad')
  await expect(
    page.getByText('Available for UNCTAD Market Intelligence', { exact: true }),
  ).toBeVisible()
  await input.fill('Which country has the highest revenue?')
  await page.getByRole('button', { name: 'Ask assistant' }).click()
  await expect(page.getByRole('heading', { name: 'Sales by geography' })).toBeVisible()
  await expect(page.getByText('$12.41T', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('img', { name: 'Sales by geography chart' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const screenshot = process.env.COMMERCEIQ_ASSISTANT_QA
  if (screenshot && !isMobile) {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({
      path: join(screenshot, 'business-assistant-1440x900.png'),
      animations: 'disabled',
    })
  }
})
