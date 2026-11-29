import { expect, test } from '@playwright/test'
import { join } from 'node:path'
import { signIn } from './session'

test('renders the digital map and command grid, then changes source from fullscreen', async ({
  page,
  isMobile,
}) => {
  await signIn(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  if (!isMobile) await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/markets?dataset=unctad')
  const grid = page.locator('.market-command-grid')
  const map = grid.locator('.digital-world-map')
  await expect(map.locator('canvas').first()).toBeVisible()
  const mesh = map.locator('.digital-world-mesh')
  await expect
    .poll(() =>
      mesh.evaluate((element) => {
        const canvas = element as HTMLCanvasElement
        const pixels = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data
        if (!pixels) return false
        for (let index = 3; index < pixels.length; index += 4) if (pixels[index] > 0) return true
        return false
      }),
    )
    .toBe(true)
  await expect(grid.locator('.market-heatmap')).toBeVisible()
  await expect(page.locator('.markets-page .global-metric')).toHaveCount(6)
  await expect(page.getByRole('heading', { name: 'Official country statistics' })).toBeVisible()
  const heatmap = page.getByLabel('Market reporting history')
  await expect(heatmap.getByRole('columnheader', { name: '2012' })).toHaveCount(0)
  await page.getByRole('button', { name: 'All years' }).click()
  await expect(heatmap.getByRole('columnheader', { name: '2012' })).toBeVisible()
  await page.getByRole('button', { name: 'Compact view' }).click()

  const marker = map.locator('[data-economy="156"]')
  await expect(marker).toBeVisible()
  await marker.evaluate((node) => node.scrollIntoView({ block: 'center', inline: 'nearest' }))
  const box = await marker.boundingBox()
  if (!box) throw new Error('The published China observation has no map position.')
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  if (isMobile) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
  await expect(page).toHaveURL(/countries=156/)
  await expect(map.locator('[data-economy="156"]')).toHaveAttribute('data-selected', 'true')

  const year = page.getByRole('banner').getByRole('combobox', { name: 'Reporting year' })
  await year.selectOption('2023')
  await expect(page).toHaveURL(/year=2023/)
  await page.getByRole('combobox', { name: 'Measure' }).selectOption('turnover_share')
  await expect(page.getByRole('heading', { name: 'Turnover distribution' })).toBeVisible()
  await page.getByRole('combobox', { name: 'Continent' }).selectOption('Europe')
  await expect(page).toHaveURL(/region=Europe/)
  await expect(page.getByRole('button', { name: 'Inspect China', exact: true })).toHaveCount(0)
  await page.goto('/markets?dataset=unctad')

  const fullscreen = page.getByRole('button', { name: 'Command center fullscreen' })
  await fullscreen.click()
  await expect(fullscreen).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeHidden()
  await expect(map.locator('canvas').first()).toBeVisible()

  const screenshotDirectory = process.env.COMMERCEIQ_COMMAND_QA
  if (screenshotDirectory && !isMobile) {
    for (const [width, height] of [
      [1920, 1080],
      [1440, 900],
    ]) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => window.scrollTo(0, 0))
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      const gridBox = await grid.boundingBox()
      const centralBox = await grid.locator('.command-center').boundingBox()
      if (!gridBox || !centralBox) throw new Error('The command grid is unavailable.')
      expect(centralBox.width / gridBox.width).toBeGreaterThan(0.48)
      expect(centralBox.width / gridBox.width).toBeLessThan(0.52)
      await page.screenshot({
        path: join(screenshotDirectory, `command-center-${width}x${height}.png`),
        animations: 'disabled',
      })
    }
  }

  await page.getByRole('button', { name: 'Expand world map' }).click()
  const dialog = page.getByRole('dialog', { name: 'World market map' })
  await expect(dialog.locator('.digital-world-map canvas').first()).toBeVisible()
  await dialog.getByRole('button', { name: 'Zoom in' }).click()
  await dialog.getByRole('button', { name: 'Close dialog' }).click()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  const picker = page.getByRole('banner').getByRole('combobox', { name: 'Dataset', exact: true })
  await picker.selectOption('analytics-engineering')
  await expect(page).toHaveURL(/\/international\?dataset=analytics-engineering$/)
  await expect(page.locator('.app-shell')).not.toHaveClass(/command-focus/)
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false)
  await expect(page.getByText('$58,719,861.14', { exact: true }).first()).toBeVisible()
  await picker.selectOption('olist')
  await expect(page.getByText('R$ 13,221,498.11', { exact: true }).first()).toBeVisible()
})
