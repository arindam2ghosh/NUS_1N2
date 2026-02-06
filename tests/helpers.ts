// tests/helpers.ts - Test helper functions
import { Page } from '@playwright/test';

/**
 * Helper class for common test operations
 */
export class TestHelpers {
  constructor(private page: Page) {}

  /**
   * Register a new user with WebAuthn using virtual authenticator
   */
  async registerUser(email: string) {
    await this.page.goto('/register');
    await this.page.fill('input[type="email"]', email);
    await this.page.click('button:has-text("Register")');
    
    // Wait for successful registration and redirect
    await this.page.waitForURL('/', { timeout: 10000 });
  }

  /**
   * Login with existing user using virtual authenticator
   */
  async loginUser(email: string) {
    await this.page.goto('/login');
    await this.page.fill('input[type="email"]', email);
    await this.page.click('button:has-text("Login")');
    
    // Wait for successful login and redirect
    await this.page.waitForURL('/', { timeout: 10000 });
  }

  /**
   * Create a new todo
   */
  async createTodo(title: string, priority: 'low' | 'medium' | 'high' = 'medium', dueDate?: string) {
    await this.page.fill('input[placeholder*="What needs to be done"]', title);
    await this.page.selectOption('select', priority);
    
    if (dueDate) {
      await this.page.fill('input[type="date"]', dueDate);
    }
    
    await this.page.click('button:has-text("Add Todo")');
    
    // Wait for todo to appear
    await this.page.waitForSelector(`text="${title}"`, { timeout: 5000 });
  }

  /**
   * Delete a todo by title
   */
  async deleteTodo(title: string) {
    const todoItem = this.page.locator(`text="${title}"`).locator('..');
    await todoItem.locator('button:has-text("Delete")').click();
  }

  /**
   * Toggle todo completion status
   */
  async toggleTodo(title: string) {
    const todoItem = this.page.locator(`text="${title}"`).locator('..');
    const checkbox = todoItem.locator('input[type="checkbox"]');
    await checkbox.click();
  }

  /**
   * Get todo count from stats
   */
  async getTodoCount(): Promise<{ total: number; active: number; completed: number }> {
    const statsText = await this.page.locator('text=/Total:|Active:|Completed:/').allTextContents();
    
    const total = parseInt(statsText.find(t => t.includes('Total'))?.match(/\d+/)?.[0] || '0');
    const active = parseInt(statsText.find(t => t.includes('Active'))?.match(/\d+/)?.[0] || '0');
    const completed = parseInt(statsText.find(t => t.includes('Completed'))?.match(/\d+/)?.[0] || '0');
    
    return { total, active, completed };
  }
}
