# PRP-01: Todo CRUD Operations

## Feature Overview

Core todo create, read, update, and delete operations with Singapore timezone handling, optimistic UI updates, and comprehensive validation. This is the foundation feature that all other todo features depend on.

**Dependencies**: None (foundation feature)  
**Depends on it**: All other todo features (02-11)

## User Stories

### As a user, I want to:
1. Create a new todo with a title and optional due date
2. View all my todos in a clean, organized list
3. Edit the title and due date of existing todos
4. Mark todos as complete/incomplete with visual feedback
5. Delete todos I no longer need
6. See confirmation for destructive actions

### User Personas
- **Busy Professional**: Needs quick todo creation without complex forms
- **Detail-Oriented Planner**: Wants to set specific due dates for tasks
- **Visual Learner**: Appreciates immediate UI feedback on actions

## User Flow

### Creating a Todo
1. User clicks "Add Todo" button or presses Enter in the input field
2. Enters todo title (required, 1-500 characters)
3. Optionally sets a due date using date picker
4. Clicks "Add" or presses Enter
5. Todo appears instantly at the top of the list (optimistic update)
6. Server confirms creation or reverts on error

### Completing a Todo
1. User clicks checkbox next to todo
2. Todo is immediately marked complete with strikethrough
3. Server updates database
4. If recurring, new instance is created (see PRP-03)

### Editing a Todo
1. User clicks edit icon on todo item
2. Title becomes editable inline or opens edit modal
3. User modifies title and/or due date
4. Clicks save or presses Enter
5. Changes apply immediately with optimistic update

### Deleting a Todo
1. User clicks delete icon
2. Confirmation modal appears: "Delete this todo?"
3. User confirms deletion
4. Todo fades out and is removed from list
5. Server deletes from database (CASCADE deletes subtasks)

## Technical Requirements

### Database Schema

```sql
CREATE TABLE todos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  title TEXT NOT NULL CHECK(length(title) >= 1 AND length(title) <= 500),
  completed INTEGER NOT NULL DEFAULT 0,
  due_date TEXT, -- ISO 8601 format in Singapore timezone
  priority TEXT DEFAULT 'medium' CHECK(priority IN ('low', 'medium', 'high')),
  recurrence_pattern TEXT CHECK(recurrence_pattern IN ('daily', 'weekly', 'monthly', 'yearly')),
  reminder_minutes INTEGER CHECK(reminder_minutes IN (15, 30, 60, 120, 1440, 2880, 10080)),
  last_notification_sent TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX idx_todos_user_id ON todos(user_id);
CREATE INDEX idx_todos_due_date ON todos(due_date);
CREATE INDEX idx_todos_completed ON todos(completed);
```

### TypeScript Interfaces

```typescript
// lib/db.ts
export type Priority = 'low' | 'medium' | 'high';
export type RecurrencePattern = 'daily' | 'weekly' | 'monthly' | 'yearly';
export type ReminderMinutes = 15 | 30 | 60 | 120 | 1440 | 2880 | 10080;

export interface Todo {
  id: number;
  user_id: number;
  title: string;
  completed: number; // SQLite boolean: 0 or 1
  due_date: string | null; // ISO 8601 string
  priority: Priority;
  recurrence_pattern: RecurrencePattern | null;
  reminder_minutes: ReminderMinutes | null;
  last_notification_sent: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateTodoInput {
  title: string;
  due_date?: string | null;
  priority?: Priority;
  recurrence_pattern?: RecurrencePattern | null;
  reminder_minutes?: ReminderMinutes | null;
}

export interface UpdateTodoInput {
  title?: string;
  completed?: boolean;
  due_date?: string | null;
  priority?: Priority;
  recurrence_pattern?: RecurrencePattern | null;
  reminder_minutes?: ReminderMinutes | null;
}
```

### API Endpoints

#### GET /api/todos
**Purpose**: Fetch all todos for authenticated user  
**Auth**: Required (JWT session)  
**Query Params**: None (filtering handled client-side for performance)  

**Response 200**:
```json
{
  "todos": [
    {
      "id": 1,
      "user_id": 1,
      "title": "Complete project proposal",
      "completed": 0,
      "due_date": "2026-02-10T09:00:00+08:00",
      "priority": "high",
      "recurrence_pattern": null,
      "reminder_minutes": 1440,
      "last_notification_sent": null,
      "created_at": "2026-02-06T14:30:00+08:00",
      "updated_at": "2026-02-06T14:30:00+08:00"
    }
  ]
}
```

**Implementation**:
```typescript
// app/api/todos/route.ts
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const todos = todoDB.getByUserId(session.userId);
  return NextResponse.json({ todos });
}
```

#### POST /api/todos
**Purpose**: Create a new todo  
**Auth**: Required  

**Request Body**:
```json
{
  "title": "Complete project proposal",
  "due_date": "2026-02-10T09:00:00+08:00",
  "priority": "high",
  "reminder_minutes": 1440
}
```

**Validation Rules**:
- `title`: Required, 1-500 characters, trimmed
- `due_date`: Optional, must be valid ISO 8601 string in Singapore timezone
- `priority`: Optional, must be 'low' | 'medium' | 'high', defaults to 'medium'
- `reminder_minutes`: Optional, must be one of [15, 30, 60, 120, 1440, 2880, 10080]

**Response 201**:
```json
{
  "id": 1,
  "user_id": 1,
  "title": "Complete project proposal",
  "completed": 0,
  "due_date": "2026-02-10T09:00:00+08:00",
  "priority": "high",
  "recurrence_pattern": null,
  "reminder_minutes": 1440,
  "last_notification_sent": null,
  "created_at": "2026-02-06T14:30:00+08:00",
  "updated_at": "2026-02-06T14:30:00+08:00"
}
```

**Error Responses**:
- 400: Invalid input (title too long, invalid priority, etc.)
- 401: Not authenticated
- 500: Database error

**Implementation**:
```typescript
export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const body = await request.json();
  const { title, due_date, priority, reminder_minutes } = body;

  // Validation
  if (!title || typeof title !== 'string') {
    return NextResponse.json({ error: 'Title is required' }, { status: 400 });
  }

  const trimmedTitle = title.trim();
  if (trimmedTitle.length === 0 || trimmedTitle.length > 500) {
    return NextResponse.json(
      { error: 'Title must be between 1 and 500 characters' },
      { status: 400 }
    );
  }

  // Create todo
  const todo = todoDB.create({
    user_id: session.userId,
    title: trimmedTitle,
    due_date: due_date || null,
    priority: priority || 'medium',
    reminder_minutes: reminder_minutes || null,
  });

  return NextResponse.json(todo, { status: 201 });
}
```

#### PUT /api/todos/[id]
**Purpose**: Update an existing todo  
**Auth**: Required  

**Request Body**:
```json
{
  "title": "Updated title",
  "completed": true,
  "due_date": "2026-02-11T10:00:00+08:00",
  "priority": "medium"
}
```

**Response 200**: Updated todo object  
**Error Responses**:
- 400: Invalid input
- 401: Not authenticated
- 403: Todo belongs to different user
- 404: Todo not found

**Implementation**:
```typescript
// app/api/todos/[id]/route.ts
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const { id } = await params; // params is async in Next.js 16
  const todoId = parseInt(id);

  // Verify ownership
  const existing = todoDB.getById(todoId);
  if (!existing) {
    return NextResponse.json({ error: 'Todo not found' }, { status: 404 });
  }
  if (existing.user_id !== session.userId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await request.json();
  
  // Handle completion of recurring todos (create next instance)
  if (body.completed && !existing.completed && existing.recurrence_pattern) {
    // See PRP-03 for recurring logic
    createNextRecurringInstance(existing);
  }

  const updated = todoDB.update(todoId, body);
  return NextResponse.json(updated);
}
```

#### DELETE /api/todos/[id]
**Purpose**: Delete a todo (CASCADE deletes subtasks)  
**Auth**: Required  

**Response 204**: No content  
**Error Responses**:
- 401: Not authenticated
- 403: Todo belongs to different user
- 404: Todo not found

**Implementation**:
```typescript
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const { id } = await params;
  const todoId = parseInt(id);

  const existing = todoDB.getById(todoId);
  if (!existing) {
    return NextResponse.json({ error: 'Todo not found' }, { status: 404 });
  }
  if (existing.user_id !== session.userId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  todoDB.delete(todoId); // CASCADE deletes subtasks
  return new NextResponse(null, { status: 204 });
}
```

### Database Operations (lib/db.ts)

```typescript
export const todoDB = {
  getAll: (): Todo[] => {
    return db.prepare('SELECT * FROM todos ORDER BY created_at DESC').all() as Todo[];
  },

  getByUserId: (userId: number): Todo[] => {
    return db.prepare('SELECT * FROM todos WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId) as Todo[];
  },

  getById: (id: number): Todo | undefined => {
    return db.prepare('SELECT * FROM todos WHERE id = ?').get(id) as Todo | undefined;
  },

  create: (input: CreateTodoInput & { user_id: number }): Todo => {
    const now = getSingaporeNow().toISOString();
    const stmt = db.prepare(`
      INSERT INTO todos (
        user_id, title, due_date, priority,
        recurrence_pattern, reminder_minutes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    
    const result = stmt.run(
      input.user_id,
      input.title,
      input.due_date || null,
      input.priority || 'medium',
      input.recurrence_pattern || null,
      input.reminder_minutes || null,
      now,
      now
    );

    return todoDB.getById(result.lastInsertRowid as number)!;
  },

  update: (id: number, input: UpdateTodoInput): Todo => {
    const now = getSingaporeNow().toISOString();
    const fields: string[] = [];
    const values: any[] = [];

    if (input.title !== undefined) {
      fields.push('title = ?');
      values.push(input.title);
    }
    if (input.completed !== undefined) {
      fields.push('completed = ?');
      values.push(input.completed ? 1 : 0);
    }
    if (input.due_date !== undefined) {
      fields.push('due_date = ?');
      values.push(input.due_date);
    }
    if (input.priority !== undefined) {
      fields.push('priority = ?');
      values.push(input.priority);
    }
    if (input.recurrence_pattern !== undefined) {
      fields.push('recurrence_pattern = ?');
      values.push(input.recurrence_pattern);
    }
    if (input.reminder_minutes !== undefined) {
      fields.push('reminder_minutes = ?');
      values.push(input.reminder_minutes);
    }

    fields.push('updated_at = ?');
    values.push(now);
    values.push(id);

    const stmt = db.prepare(`UPDATE todos SET ${fields.join(', ')} WHERE id = ?`);
    stmt.run(...values);

    return todoDB.getById(id)!;
  },

  delete: (id: number): void => {
    db.prepare('DELETE FROM todos WHERE id = ?').run(id);
    // CASCADE will delete related subtasks and todo_tags
  },
};
```

### UI Components

#### TodoList Component (app/page.tsx)

```typescript
'use client';

import { useState, useEffect } from 'react';
import { getSingaporeNow } from '@/lib/timezone';
import type { Todo } from '@/lib/db';

export default function TodoPage() {
  const [todos, setTodos] = useState<Todo[]>([]);
  const [newTitle, setNewTitle] = useState('');
  const [newDueDate, setNewDueDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Fetch todos on mount
  useEffect(() => {
    fetchTodos();
  }, []);

  const fetchTodos = async () => {
    try {
      const response = await fetch('/api/todos');
      if (!response.ok) throw new Error('Failed to fetch todos');
      const data = await response.json();
      setTodos(data.todos);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    // Optimistic update
    const optimisticTodo: Todo = {
      id: Date.now(), // Temporary ID
      user_id: 0,
      title: newTitle.trim(),
      completed: 0,
      due_date: newDueDate || null,
      priority: 'medium',
      recurrence_pattern: null,
      reminder_minutes: null,
      last_notification_sent: null,
      created_at: getSingaporeNow().toISOString(),
      updated_at: getSingaporeNow().toISOString(),
    };

    setTodos([optimisticTodo, ...todos]);
    setNewTitle('');
    setNewDueDate('');

    try {
      const response = await fetch('/api/todos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTitle.trim(),
          due_date: newDueDate || null,
        }),
      });

      if (!response.ok) throw new Error('Failed to create todo');
      const created = await response.json();

      // Replace optimistic todo with real one
      setTodos((prev) =>
        prev.map((t) => (t.id === optimisticTodo.id ? created : t))
      );
    } catch (err) {
      // Revert optimistic update
      setTodos((prev) => prev.filter((t) => t.id !== optimisticTodo.id));
      setError(err instanceof Error ? err.message : 'Failed to create todo');
    }
  };

  const handleToggle = async (todo: Todo) => {
    const newCompleted = !todo.completed;

    // Optimistic update
    setTodos((prev) =>
      prev.map((t) => (t.id === todo.id ? { ...t, completed: newCompleted ? 1 : 0 } : t))
    );

    try {
      const response = await fetch(`/api/todos/${todo.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ completed: newCompleted }),
      });

      if (!response.ok) throw new Error('Failed to update todo');
    } catch (err) {
      // Revert on error
      setTodos((prev) =>
        prev.map((t) => (t.id === todo.id ? { ...t, completed: todo.completed } : t))
      );
      setError(err instanceof Error ? err.message : 'Failed to update todo');
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Delete this todo?')) return;

    // Optimistic delete
    const backup = todos.find((t) => t.id === id);
    setTodos((prev) => prev.filter((t) => t.id !== id));

    try {
      const response = await fetch(`/api/todos/${id}`, { method: 'DELETE' });
      if (!response.ok) throw new Error('Failed to delete todo');
    } catch (err) {
      // Revert on error
      if (backup) setTodos((prev) => [...prev, backup]);
      setError(err instanceof Error ? err.message : 'Failed to delete todo');
    }
  };

  if (loading) return <div>Loading...</div>;

  return (
    <div className="max-w-4xl mx-auto p-6">
      <h1 className="text-3xl font-bold mb-6">My Todos</h1>

      {/* Create Form */}
      <form onSubmit={handleCreate} className="mb-8">
        <div className="flex gap-2">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Add a new todo..."
            className="flex-1 px-4 py-2 border rounded-lg"
            maxLength={500}
          />
          <input
            type="datetime-local"
            value={newDueDate}
            onChange={(e) => setNewDueDate(e.target.value)}
            className="px-4 py-2 border rounded-lg"
          />
          <button
            type="submit"
            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            Add
          </button>
        </div>
      </form>

      {/* Error Display */}
      {error && (
        <div className="mb-4 p-4 bg-red-100 text-red-700 rounded-lg">
          {error}
        </div>
      )}

      {/* Todo List */}
      <div className="space-y-2">
        {todos.map((todo) => (
          <div
            key={todo.id}
            className="flex items-center gap-3 p-4 bg-white border rounded-lg hover:shadow-md transition-shadow"
          >
            <input
              type="checkbox"
              checked={!!todo.completed}
              onChange={() => handleToggle(todo)}
              className="w-5 h-5"
            />
            <span className={todo.completed ? 'line-through text-gray-500' : ''}>
              {todo.title}
            </span>
            {todo.due_date && (
              <span className="text-sm text-gray-500">
                Due: {new Date(todo.due_date).toLocaleString('en-SG')}
              </span>
            )}
            <button
              onClick={() => handleDelete(todo.id)}
              className="ml-auto text-red-600 hover:text-red-800"
            >
              Delete
            </button>
          </div>
        ))}
      </div>

      {todos.length === 0 && (
        <div className="text-center text-gray-500 py-12">
          No todos yet. Add one above to get started!
        </div>
      )}
    </div>
  );
}
```

## Edge Cases

### 1. Very Long Titles
- **Scenario**: User tries to create todo with 1000+ character title
- **Handling**: Frontend limits to 500 chars, backend validates and returns 400 error
- **Test**: `expect(response.status).toBe(400)` when title.length > 500

### 2. Empty or Whitespace-Only Title
- **Scenario**: User submits "   " or empty string
- **Handling**: `.trim()` on frontend and backend, reject if empty
- **Test**: Verify button disabled when input is empty/whitespace

### 3. Invalid Due Date
- **Scenario**: User sends malformed date string via API
- **Handling**: SQLite will reject invalid ISO 8601 strings
- **Test**: POST with `due_date: "invalid"` returns 400 error

### 4. Concurrent Edits
- **Scenario**: User edits same todo in two browser tabs
- **Handling**: Last write wins (standard optimistic locking), updated_at timestamp tracks changes
- **Test**: Verify updated_at changes on each update

### 5. Deleting Todo with Subtasks
- **Scenario**: User deletes todo that has 10 subtasks
- **Handling**: CASCADE delete automatically removes all subtasks
- **Test**: Verify subtask count goes to 0 after parent deletion

### 6. Network Failure During Create
- **Scenario**: Network drops after optimistic update
- **Handling**: Catch error, revert optimistic update, show error message
- **Test**: Mock network error, verify UI reverts

### 7. Unauthorized Access
- **Scenario**: User tries to update another user's todo
- **Handling**: API checks `todo.user_id === session.userId`, returns 403
- **Test**: Mock different user_id, expect 403 Forbidden

### 8. Timezone Edge Cases
- **Scenario**: User creates todo at 11:59 PM SGT
- **Handling**: `getSingaporeNow()` ensures correct timezone, no midnight bugs
- **Test**: Verify timestamps are in Asia/Singapore timezone

## Acceptance Criteria

### Must Have
- [ ] User can create a todo with title only (no due date)
- [ ] User can create a todo with title and due date
- [ ] Title validation: 1-500 characters, trimmed
- [ ] Todos appear in reverse chronological order (newest first)
- [ ] User can toggle todo completion with checkbox
- [ ] Completed todos show strikethrough styling
- [ ] User can delete todo with confirmation prompt
- [ ] Optimistic updates for create, update, delete operations
- [ ] Error states revert optimistic updates
- [ ] All timestamps in Singapore timezone
- [ ] API endpoints require authentication
- [ ] User can only access their own todos (403 for others)

### Should Have
- [ ] Loading states during API calls
- [ ] Error messages displayed to user
- [ ] Smooth animations for todo add/remove
- [ ] Keyboard shortcuts (Enter to submit form)
- [ ] Empty state message when no todos exist

### Nice to Have
- [ ] Undo delete functionality (5-second window)
- [ ] Bulk delete selected todos
- [ ] Keyboard navigation (arrow keys, space to toggle)

## Testing Requirements

### E2E Tests (Playwright)

**Test File**: `tests/02-todo-crud.spec.ts`

```typescript
import { test, expect } from '@playwright/test';
import { authenticateUser } from './helpers';

test.describe('Todo CRUD Operations', () => {
  test.beforeEach(async ({ page }) => {
    await authenticateUser(page); // Helper from tests/helpers.ts
  });

  test('should create a new todo', async ({ page }) => {
    await page.goto('/');
    
    await page.fill('input[placeholder*="Add a new todo"]', 'Buy groceries');
    await page.click('button:has-text("Add")');

    await expect(page.locator('text=Buy groceries')).toBeVisible();
  });

  test('should toggle todo completion', async ({ page }) => {
    await page.goto('/');
    
    // Create todo first
    await page.fill('input[placeholder*="Add a new todo"]', 'Test task');
    await page.click('button:has-text("Add")');

    // Toggle completion
    const checkbox = page.locator('input[type="checkbox"]').first();
    await checkbox.check();
    
    await expect(page.locator('text=Test task')).toHaveClass(/line-through/);
  });

  test('should delete a todo with confirmation', async ({ page }) => {
    await page.goto('/');
    
    await page.fill('input[placeholder*="Add a new todo"]', 'To be deleted');
    await page.click('button:has-text("Add")');

    // Handle confirmation dialog
    page.on('dialog', dialog => dialog.accept());
    await page.click('button:has-text("Delete")');

    await expect(page.locator('text=To be deleted')).not.toBeVisible();
  });

  test('should validate title length', async ({ page }) => {
    await page.goto('/');
    
    const longTitle = 'a'.repeat(501);
    await page.fill('input[placeholder*="Add a new todo"]', longTitle);
    
    // Input should be limited to 500 chars
    const inputValue = await page.inputValue('input[placeholder*="Add a new todo"]');
    expect(inputValue.length).toBeLessThanOrEqual(500);
  });

  test('should display empty state', async ({ page }) => {
    await page.goto('/');
    
    await expect(page.locator('text=No todos yet')).toBeVisible();
  });
});
```

### Unit Tests (vitest/jest)

**Test File**: `lib/db.test.ts`

```typescript
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { todoDB } from '@/lib/db';
import Database from 'better-sqlite3';

describe('todoDB', () => {
  let testDb: Database.Database;

  beforeEach(() => {
    // Setup test database
    testDb = new Database(':memory:');
    // Run migrations
  });

  afterEach(() => {
    testDb.close();
  });

  it('should create a todo', () => {
    const todo = todoDB.create({
      user_id: 1,
      title: 'Test todo',
      due_date: null,
    });

    expect(todo.id).toBeDefined();
    expect(todo.title).toBe('Test todo');
    expect(todo.completed).toBe(0);
  });

  it('should get todos by user ID', () => {
    todoDB.create({ user_id: 1, title: 'User 1 todo', due_date: null });
    todoDB.create({ user_id: 2, title: 'User 2 todo', due_date: null });

    const user1Todos = todoDB.getByUserId(1);
    expect(user1Todos).toHaveLength(1);
    expect(user1Todos[0].title).toBe('User 1 todo');
  });

  it('should update a todo', () => {
    const todo = todoDB.create({ user_id: 1, title: 'Original', due_date: null });
    
    const updated = todoDB.update(todo.id, { title: 'Updated', completed: true });
    
    expect(updated.title).toBe('Updated');
    expect(updated.completed).toBe(1);
  });

  it('should delete a todo', () => {
    const todo = todoDB.create({ user_id: 1, title: 'To delete', due_date: null });
    
    todoDB.delete(todo.id);
    
    const result = todoDB.getById(todo.id);
    expect(result).toBeUndefined();
  });
});
```

### API Tests

**Test File**: `app/api/todos/route.test.ts`

```typescript
import { describe, it, expect } from 'vitest';
import { POST, GET } from './route';

describe('POST /api/todos', () => {
  it('should return 401 without session', async () => {
    const request = new Request('http://localhost/api/todos', {
      method: 'POST',
      body: JSON.stringify({ title: 'Test' }),
    });

    const response = await POST(request);
    expect(response.status).toBe(401);
  });

  it('should return 400 for empty title', async () => {
    // Mock session
    const request = new Request('http://localhost/api/todos', {
      method: 'POST',
      body: JSON.stringify({ title: '   ' }),
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
  });

  it('should create todo with valid data', async () => {
    // Mock authenticated session
    const request = new Request('http://localhost/api/todos', {
      method: 'POST',
      body: JSON.stringify({ title: 'Valid todo' }),
    });

    const response = await POST(request);
    expect(response.status).toBe(201);
    
    const data = await response.json();
    expect(data.title).toBe('Valid todo');
  });
});
```

## Out of Scope

### Explicitly NOT Included
- Bulk operations (select multiple, bulk delete) - Future enhancement
- Undo/redo functionality - Future enhancement
- Real-time collaborative editing - Not planned
- Offline support with sync - Future enhancement
- Todo archiving (soft delete) - Using hard delete only
- Todo history/audit log - Not included in MVP
- Rich text formatting in titles - Plain text only
- File attachments - Future enhancement
- Comments on todos - Future enhancement

### Deferred to Other PRPs
- Priority system → PRP-02
- Recurring todos → PRP-03
- Reminders → PRP-04
- Subtasks → PRP-05
- Tags → PRP-06
- Templates → PRP-07
- Search/filtering → PRP-08
- Export/import → PRP-09
- Calendar view → PRP-10
- Authentication → PRP-11

## Success Metrics

### Performance Targets
- Todo list loads in < 200ms for 1000 todos
- Optimistic update feels instant (< 50ms perceived delay)
- API response time < 100ms for CRUD operations

### User Experience
- 95% of todos created successfully on first attempt
- < 5% error rate on create/update/delete operations
- Zero data loss from optimistic updates (proper error handling)

### Code Quality
- 80%+ test coverage for database operations
- 100% of API endpoints covered by E2E tests
- Zero TypeScript errors
- All ESLint rules passing

### Reliability
- All database constraints enforced (CHECK clauses)
- Foreign key relationships maintained
- CASCADE deletes work correctly 100% of the time
- Singapore timezone used in 100% of date operations
