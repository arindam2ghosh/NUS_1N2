// tests/01-authentication.spec.ts - WebAuthn authentication tests
import { test, expect } from '@playwright/test';
import { TestHelpers } from './helpers';

test.describe('Authentication with WebAuthn', () => {
  test.beforeEach(async ({ page, context }) => {
    // Create virtual authenticator for WebAuthn
    const client = await context.newCDPSession(page);
    await client.send('WebAuthn.enable');
    await client.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
      },
    });
  });

  test('should register a new user', async ({ page }) => {
    const helpers = new TestHelpers(page);
    const testEmail = `test-${Date.now()}@example.com`;

    await helpers.registerUser(testEmail);

    // Should be on homepage after registration
    await expect(page).toHaveURL('/');
    await expect(page.locator('h1')).toContainText('My Todos');
  });

  test('should login an existing user', async ({ page }) => {
    const helpers = new TestHelpers(page);
    const testEmail = `test-${Date.now()}@example.com`;

    // First register
    await helpers.registerUser(testEmail);

    // Logout
    await page.click('button:has-text("Logout")');
    await page.waitForURL('/login');

    // Login again
    await helpers.loginUser(testEmail);

    // Should be on homepage
    await expect(page).toHaveURL('/');
    await expect(page.locator('h1')).toContainText('My Todos');
  });

  test('should show error for non-existent user login', async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[type="email"]', 'nonexistent@example.com');
    await page.click('button:has-text("Login")');

    // Should show error message
    await expect(page.locator('text=/not found|register first/i')).toBeVisible({ timeout: 5000 });
  });

  test('should protect authenticated routes', async ({ page }) => {
    // Try to access homepage without auth
    await page.goto('/');

    // Should redirect to login
    await page.waitForURL(/\/login/, { timeout: 5000 });
    expect(page.url()).toContain('/login');
  });
});
