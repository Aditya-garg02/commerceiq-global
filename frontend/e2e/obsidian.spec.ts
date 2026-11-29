import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { signIn } from './session'

const screenshotDirectory = process.env.COMMERCEIQ_OBSIDIAN_QA
const sizes = [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
  { width: 834, height: 1194 },
  { width: 412, height: 915 },
]

async function noPageOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
}

async function capture(page: Page, name: string) {
  if (!screenshotDirectory) return
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({
    path: join(screenshotDirectory, 'obsidian-' + name + '.png'),
    animations: 'disabled',
  })
}

test('inspects reporting history, chart legends and theme in the market command center', async ({
  page,
  isMobile,
}) => {
  await signIn(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/markets?dataset=unctad')
  await expect(page.locator('.market-command-grid .world-map-canvas canvas')).toBeVisible()
  const marker = page.locator('.market-command-grid .world-map-markers [data-selected="true"]')
  await expect(marker).toBeVisible()
  const markerLeft = await marker.evaluate((element) => (element as HTMLElement).style.left)
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect
    .poll(() => marker.evaluate((element) => (element as HTMLElement).style.left))
    .not.toBe(markerLeft)
  await page.getByRole('button', { name: 'Reset map' }).click()
  await expect(page.locator('.markets-page .global-metric')).toHaveCount(6)
  await expect(page.getByText('$12.41T', { exact: true }).first()).toBeVisible()
  const scope = page.locator('.market-focus')
  const legend = scope.getByRole('button', { name: 'United States of America', exact: true })
  await expect(legend).toHaveAttribute('aria-pressed', 'true')
  await legend.click()
  await expect(legend).toHaveAttribute('aria-pressed', 'false')
  await legend.click()
  await scope.getByRole('button', { name: 'Expand Selected economy trend' }).click()
  await expect(page.getByRole('dialog', { name: 'Selected economy trend' })).toBeVisible()
  await page.keyboard.press('Escape')

  const history = page.getByLabel('Market reporting history')
  await history.getByRole('button', { name: '$12.41T', exact: true }).click()
  await expect(page).toHaveURL(/year=2024/)
  await expect(page.getByRole('heading', { name: 'Sales contribution' })).toBeVisible()
  await noPageOverflow(page)

  if (!isMobile && screenshotDirectory) {
    for (const size of sizes) {
      await page.setViewportSize(size)
      await noPageOverflow(page)
      await expect(page.getByRole('combobox', { name: 'Dataset', exact: true })).toBeInViewport()
      await capture(page, 'markets-' + size.width + 'x' + size.height)
    }
    await page.setViewportSize(sizes[1])
  }
  await page.getByRole('button', { name: 'Use light theme' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await noPageOverflow(page)
  if (!isMobile) await capture(page, 'markets-light-1440x900')
})

test('shows source-backed executive, customer segment and cohort visuals', async ({
  page,
  isMobile,
}) => {
  await signIn(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  if (!isMobile) await page.setViewportSize(sizes[1])
  await page.goto('/')
  await expect(page.getByText('R$ 13,221,498.11', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('img', { name: 'Category contribution' })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Leading products by delivered sales' })).toBeVisible()
  await noPageOverflow(page)
  if (!isMobile) await capture(page, 'executive-1440x900')
  await page.goto('/customers/segments?start=2018-01-01&end=2018-06-30')
  await expect(page.getByRole('img', { name: 'RFM segment distribution' })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Segment revenue contribution' })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Sampled buyer spending distribution' })).toBeVisible()
  await noPageOverflow(page)
  if (!isMobile) await capture(page, 'rfm-1440x900')
  await page.goto('/customers/retention')
  await expect(page.locator('.retention-matrix .retention-observed').first()).toBeVisible()
  await expect(page.locator('.retention-matrix .retention-unavailable').first()).toBeVisible()
  await page.getByRole('button', { name: 'Expand heatmap' }).click()
  await expect(page.getByRole('dialog', { name: 'Cohort heatmap' })).toBeVisible()
  await page.keyboard.press('Escape')
  await noPageOverflow(page)
  if (!isMobile) await capture(page, 'cohort-1440x900')
  await page.goto('/international?dataset=analytics-engineering')
  await expect(page.getByText('$58,719,861.14', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('img', { name: 'Gross merchandise margin over time' })).toBeVisible()
  await expect(
    page.getByRole('img', { name: 'Category discount share and gross margin' }),
  ).toBeVisible()
  const column = page.getByRole('columnheader', { name: 'Gross profit', exact: true })
  await column.getByRole('button').click()
  await expect(column).toHaveAttribute('aria-sort', 'ascending')
  const profitability = page.locator('.workspace-table').filter({
    has: page.getByRole('heading', { name: 'Category profitability' }),
  })
  await profitability.getByText('Columns', { exact: true }).click()
  const cost = profitability.getByRole('checkbox', { name: 'Standard cost', exact: true })
  await cost.uncheck()
  await expect(profitability.getByRole('columnheader', { name: 'Standard cost' })).toHaveCount(0)
  await cost.check()
  await profitability.getByText('Columns', { exact: true }).click()
  await expect(profitability.getByRole('columnheader', { name: 'Standard cost' })).toBeVisible()
  await noPageOverflow(page)
  if (!isMobile) await capture(page, 'finance-1440x900')
})
