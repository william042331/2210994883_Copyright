import { test, expect } from '@playwright/test';

const BASE_URL = 'http://localhost:5173';

async function waitForAppReady(page: any) {
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });

  // Wait until AuthContext loading finishes
  const loading = page.getByText('Loading...');
  if (await loading.count()) {
    await expect(loading).toHaveCount(0, { timeout: 60_000 });
  }

  await page.waitForLoadState('networkidle').catch(() => {});
}

test('User can register successfully', async ({ page }) => {
  test.setTimeout(120_000);

  await waitForAppReady(page);

  // ✅ Use testid instead of role
  await expect(page.getByTestId('open-register')).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('open-register').click();

  await expect(page.getByTestId('reg-first-name')).toBeVisible();

  const email = `test${Date.now()}@mail.com`;
  const phone = `9${Math.floor(100000000 + Math.random() * 900000000)}`;

  await page.getByTestId('reg-first-name').fill('Test');
  await page.getByTestId('reg-last-name').fill('User');
  await page.getByTestId('reg-phone').fill(phone);
  await page.getByTestId('reg-email').fill(email);
  await page.getByTestId('reg-password').fill('123456');

  await page.getByTestId('reg-submit').click();

  // No backend error
  await expect(page.getByText(/an error occurred/i)).toHaveCount(0);

  // Modal should close
  await expect(page.getByText(/register your account/i)).toBeHidden({ timeout: 60_000 });
});

test('User can login successfully', async ({ page }) => {
  test.setTimeout(60_000);

  await waitForAppReady(page);

  // ✅ Use testid instead of role
  await expect(page.getByTestId('open-login')).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('open-login').click();

  await expect(page.getByTestId('login-email')).toBeVisible();

  await page.getByTestId('login-email').fill('sanpreetsingh836@gmail.com');
  await page.getByTestId('login-password').fill('123456789');

  await page.getByTestId('login-submit').click();

  // No login error
  await expect(page.getByText(/invalid credentials/i)).toHaveCount(0);

  // Login modal closes
  await expect(page.getByText(/login to your account/i)).toBeHidden({ timeout: 60_000 });

  // Navbar should now show user greeting
  await expect(page.getByText(/Hi,/i)).toBeVisible({ timeout: 60_000 });
});