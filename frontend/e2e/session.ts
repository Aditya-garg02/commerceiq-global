import { expect, type Page } from '@playwright/test'

export function credentials() {
  const email = process.env.COMMERCEIQ_E2E_EMAIL
  const password = process.env.COMMERCEIQ_E2E_PASSWORD
  if (!email || !password)
    throw new Error(
      'Use the isolated browser_workspace.py runner or provide test account credentials.',
    )
  return { email, password }
}

export async function signIn(page: Page) {
  const response = await page.request.post('/api/auth/login', { data: credentials() })
  expect(response.ok()).toBeTruthy()
}
