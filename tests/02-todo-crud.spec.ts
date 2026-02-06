// tests/02-todo-crud.spec.ts - Basic todo CRUD operations
import { test, expect } from '@playwright/test';
import { TestHelpers } from './helpers';

test.describe('Todo CRUD Operations', () => {
  let helpers: TestHelpers;
  const testEmail = `todo-test-${Date.now()}@example.com`;

  test.beforeEach(async ({ page, context }) => {
    helpers = new TestHelpers(page);

    // Setup virtual authenticator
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

    // Register and login
    await helpers.registerUser(testEmail);
  });

  test('should create a new todo', async ({ page }) => {
    const todoTitle = 'Test Todo Item';
    await helpers.createTodo(todoTitle);

    // Verify todo appears in the list
    await expect(page.locator(`text="${todoTitle}"`)).toBeVisible();

    // Verify stats
    const stats = await helpers.getTodoCount();
    expect(stats.active).toBeGreaterThan(0);
  });

  test('should create todo with different priorities', async ({ page }) => {
    await helpers.createTodo('High priority task', 'high');
    await helpers.createTodo('Low priority task', 'low');

    // Verify both todos exist with correct priority badges
    await expect(page.locator('text="High priority task"')).toBeVisible();
    await expect(page.locator('text="Low priority task"')).toBeVisible();
    await expect(page.locator('.bg-red-100.text-red-700')).toBeVisible(); // High priority
    await expect(page.locator('.bg-green-100.text-green-700')).toBeVisible(); // Low priority
  });

  test('should complete a todo', async ({ page }) => {
    const todoTitle = 'Task to complete';
    await helpers.createTodo(todoTitle);

    // Complete the todo
    await helpers.toggleTodo(todoTitle);

    // Wait for update
    await page.waitForTimeout(500);

    // Verify completed state (line-through text)
    const todoText = page.locator(`text="${todoTitle}"`);
    await expect(todoText).toHaveClass(/line-through/);

    // Verify stats updated
    const stats = await helpers.getTodoCount();
    expect(stats.completed).toBeGreaterThan(0);
  });

  test('should uncomplete a todo', async ({ page }) => {
    const todoTitle = 'Task to uncomplete';
    await helpers.createTodo(todoTitle);

    // Complete then uncomplete
    await helpers.toggleTodo(todoTitle);
    await page.waitForTimeout(500);
    await helpers.toggleTodo(todoTitle);
    await page.waitForTimeout(500);

    // Verify active state (no line-through)
    const todoText = page.locator(`text="${todoTitle}"`);
    await expect(todoText).not.toHaveClass(/line-through/);
  });

  test('should delete a todo', async ({ page }) => {
    const todoTitle = 'Task to delete';
    await helpers.createTodo(todoTitle);

    // Accept confirmation dialog
    page.on('dialog', (dialog) => dialog.accept());

    // Delete the todo
    await helpers.deleteTodo(todoTitle);

    // Wait for deletion
    await page.waitForTimeout(500);

    // Verify todo is gone
    await expect(page.locator(`text="${todoTitle}"`)).not.toBeVisible();
  });

  test('should filter todos by status', async ({ page }) => {
    await helpers.createTodo('Active Task 1');
    await helpers.createTodo('Active Task 2');
    await helpers.createTodo('Task to Complete');
    
    await helpers.toggleTodo('Task to Complete');
    await page.waitForTimeout(500);

    // Filter by Active
    await page.click('button:has-text("Active")');
    await expect(page.locator('text="Active Task 1"')).toBeVisible();
    await expect(page.locator('text="Task to Complete"')).not.toBeVisible();

    // Filter by Completed
    await page.click('button:has-text("Completed")');
    await expect(page.locator('text="Task to Complete"')).toBeVisible();
    await expect(page.locator('text="Active Task 1"')).not.toBeVisible();

    // Filter by All
    await page.click('button:has-text("All")');
    await expect(page.locator('text="Active Task 1"')).toBeVisible();
    await expect(page.locator('text="Task to Complete"')).toBeVisible();
  });

  test('should search todos', async ({ page }) => {
    await helpers.createTodo('Frontend Development');
    await helpers.createTodo('Backend API Work');
    await helpers.createTodo('Database Migration');

    // Search for "frontend"
    await page.fill('input[placeholder*="Search"]', 'frontend');
    await page.waitForTimeout(300);

    // Only Frontend Development should be visible
    await expect(page.locator('text="Frontend Development"')).toBeVisible();
    await expect(page.locator('text="Backend API Work"')).not.toBeVisible();

    // Clear search
    await page.fill('input[placeholder*="Search"]', '');
    await page.waitForTimeout(300);

    // All todos should be visible again
    await expect(page.locator('text="Backend API Work"')).toBeVisible();
  });
});
