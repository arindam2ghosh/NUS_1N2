# PRP-05: Subtasks & Progress Tracking

## Feature Overview

Checklist functionality allowing todos to contain multiple subtasks with completion tracking, visual progress bars, position management, and CASCADE delete behavior. Subtasks provide granular task breakdown and motivate completion through visual progress indicators.

**Dependencies**: PRP-01 (Todo CRUD)  
**Depends on it**: PRP-03 (Recurring - subtask copying), PRP-07 (Templates - subtask serialization)

## User Stories

### As a user, I want to:
1. Add multiple subtasks to a todo to break down complex tasks
2. Check off individual subtasks as I complete them
3. See a progress bar showing percentage of completed subtasks
4. Reorder subtasks by dragging or using position controls
5. Edit subtask titles inline
6. Delete individual subtasks
7. Have subtasks automatically deleted when parent todo is deleted
8. See subtask count (e.g., "3/5 completed") at a glance

### User Personas
- **Project Manager**: Breaks down projects into actionable subtasks
- **Detailed Planner**: Uses subtasks for step-by-step processes
- **Visual Tracker**: Motivated by seeing progress bars fill up
- **Checklist Enthusiast**: Enjoys checking off items one by one

## User Flow

### Adding Subtasks
1. User creates todo: "Launch new website"
2. Clicks "Add Subtask" button
3. Enters first subtask: "Design homepage"
4. Presses Enter
5. Enters second subtask: "Write copy"
6. Adds third: "Deploy to production"
7. Three subtasks appear as checklist items
8. Progress bar shows "0/3 (0%)"

### Completing Subtasks
1. User checks off "Design homepage"
2. Progress bar updates to "1/3 (33%)"
3. Visual bar fills 33%
4. Checks off "Write copy"
5. Progress bar: "2/3 (67%)"
6. Checks off "Deploy to production"
7. Progress bar: "3/3 (100%)" with green color
8. Parent todo doesn't auto-complete (user decides when overall task is done)

### Reordering Subtasks
1. User sees subtasks in wrong order
2. Clicks drag handle on "Deploy to production"
3. Drags to bottom position
4. Other subtasks shift up
5. Position values updated in database

### Deleting Parent Todo
1. User deletes "Launch new website" todo
2. Confirmation: "Delete this todo and all 3 subtasks?"
3. User confirms
4. Todo and all subtasks CASCADE deleted
5. No orphaned subtasks remain

## Technical Requirements

### Database Schema

```sql
CREATE TABLE subtasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  todo_id INTEGER NOT NULL,
  title TEXT NOT NULL CHECK(length(title) >= 1 AND length(title) <= 200),
  completed INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (todo_id) REFERENCES todos(id) ON DELETE CASCADE
);

CREATE INDEX idx_subtasks_todo_id ON subtasks(todo_id);
CREATE INDEX idx_subtasks_position ON subtasks(todo_id, position);
```

### TypeScript Interfaces

```typescript
// lib/db.ts
export interface Subtask {
  id: number;
  todo_id: number;
  title: string;
  completed: number; // SQLite boolean: 0 or 1
  position: number;
  created_at: string;
  updated_at: string;
}

export interface CreateSubtaskInput {
  todo_id: number;
  title: string;
  position?: number;
}

export interface UpdateSubtaskInput {
  title?: string;
  completed?: boolean;
  position?: number;
}

export interface SubtaskProgress {
  total: number;
  completed: number;
  percentage: number;
}
```

### API Endpoints

#### GET /api/todos/[id]/subtasks

**Purpose**: Get all subtasks for a todo  
**Auth**: Required  

**Response 200**:
```json
{
  "subtasks": [
    {
      "id": 1,
      "todo_id": 1,
      "title": "Design homepage",
      "completed": 1,
      "position": 0,
      "created_at": "2026-02-06T10:00:00+08:00",
      "updated_at": "2026-02-06T11:00:00+08:00"
    },
    {
      "id": 2,
      "todo_id": 1,
      "title": "Write copy",
      "completed": 0,
      "position": 1,
      "created_at": "2026-02-06T10:01:00+08:00",
      "updated_at": "2026-02-06T10:01:00+08:00"
    }
  ]
}
```

**Implementation**:
```typescript
// app/api/todos/[todoId]/subtasks/route.ts
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ todoId: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const { todoId } = await params;
  const todo = todoDB.getById(parseInt(todoId));
  
  if (!todo) {
    return NextResponse.json({ error: 'Todo not found' }, { status: 404 });
  }
  
  if (todo.user_id !== session.userId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const subtasks = subtaskDB.getByTodoId(parseInt(todoId));
  return NextResponse.json({ subtasks });
}
```

#### POST /api/todos/[todoId]/subtasks

**Purpose**: Create a new subtask  
**Auth**: Required  

**Request Body**:
```json
{
  "title": "Design homepage",
  "position": 0
}
```

**Response 201**: Created subtask object

**Implementation**:
```typescript
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ todoId: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const { todoId } = await params;
  const todo = todoDB.getById(parseInt(todoId));
  
  if (!todo || todo.user_id !== session.userId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await request.json();
  const { title, position } = body;

  if (!title || typeof title !== 'string') {
    return NextResponse.json({ error: 'Title is required' }, { status: 400 });
  }

  const trimmedTitle = title.trim();
  if (trimmedTitle.length === 0 || trimmedTitle.length > 200) {
    return NextResponse.json(
      { error: 'Title must be between 1 and 200 characters' },
      { status: 400 }
    );
  }

  // If no position specified, add to end
  const maxPosition = subtaskDB.getMaxPosition(parseInt(todoId)) || -1;
  const subtask = subtaskDB.create({
    todo_id: parseInt(todoId),
    title: trimmedTitle,
    position: position !== undefined ? position : maxPosition + 1,
  });

  return NextResponse.json(subtask, { status: 201 });
}
```

#### PUT /api/subtasks/[id]

**Purpose**: Update a subtask  
**Auth**: Required  

**Request Body**:
```json
{
  "title": "Updated title",
  "completed": true,
  "position": 2
}
```

**Response 200**: Updated subtask object

**Implementation**:
```typescript
// app/api/subtasks/[id]/route.ts
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const { id } = await params;
  const subtaskId = parseInt(id);

  const subtask = subtaskDB.getById(subtaskId);
  if (!subtask) {
    return NextResponse.json({ error: 'Subtask not found' }, { status: 404 });
  }

  // Verify ownership via parent todo
  const todo = todoDB.getById(subtask.todo_id);
  if (!todo || todo.user_id !== session.userId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await request.json();
  const updated = subtaskDB.update(subtaskId, body);
  
  return NextResponse.json(updated);
}
```

#### DELETE /api/subtasks/[id]

**Purpose**: Delete a subtask  
**Auth**: Required  

**Response 204**: No content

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
  const subtaskId = parseInt(id);

  const subtask = subtaskDB.getById(subtaskId);
  if (!subtask) {
    return NextResponse.json({ error: 'Subtask not found' }, { status: 404 });
  }

  const todo = todoDB.getById(subtask.todo_id);
  if (!todo || todo.user_id !== session.userId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  subtaskDB.delete(subtaskId);
  return new NextResponse(null, { status: 204 });
}
```

#### POST /api/subtasks/reorder

**Purpose**: Batch update subtask positions  
**Auth**: Required  

**Request Body**:
```json
{
  "subtasks": [
    { "id": 1, "position": 2 },
    { "id": 2, "position": 0 },
    { "id": 3, "position": 1 }
  ]
}
```

**Response 200**: Updated subtasks

### Database Operations

```typescript
// lib/db.ts
export const subtaskDB = {
  getById: (id: number): Subtask | undefined => {
    return db.prepare('SELECT * FROM subtasks WHERE id = ?').get(id) as Subtask | undefined;
  },

  getByTodoId: (todoId: number): Subtask[] => {
    return db.prepare('SELECT * FROM subtasks WHERE todo_id = ? ORDER BY position ASC')
      .all(todoId) as Subtask[];
  },

  getMaxPosition: (todoId: number): number | null => {
    const result = db.prepare('SELECT MAX(position) as max FROM subtasks WHERE todo_id = ?')
      .get(todoId) as { max: number | null };
    return result.max;
  },

  create: (input: CreateSubtaskInput): Subtask => {
    const now = getSingaporeNow().toISOString();
    const stmt = db.prepare(`
      INSERT INTO subtasks (todo_id, title, position, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
    `);
    
    const result = stmt.run(
      input.todo_id,
      input.title,
      input.position || 0,
      now,
      now
    );

    return subtaskDB.getById(result.lastInsertRowid as number)!;
  },

  update: (id: number, input: UpdateSubtaskInput): Subtask => {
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
    if (input.position !== undefined) {
      fields.push('position = ?');
      values.push(input.position);
    }

    fields.push('updated_at = ?');
    values.push(now);
    values.push(id);

    const stmt = db.prepare(`UPDATE subtasks SET ${fields.join(', ')} WHERE id = ?`);
    stmt.run(...values);

    return subtaskDB.getById(id)!;
  },

  delete: (id: number): void => {
    db.prepare('DELETE FROM subtasks WHERE id = ?').run(id);
  },

  deleteByTodoId: (todoId: number): void => {
    db.prepare('DELETE FROM subtasks WHERE todo_id = ?').run(todoId);
  },

  getProgress: (todoId: number): SubtaskProgress => {
    const subtasks = subtaskDB.getByTodoId(todoId);
    const total = subtasks.length;
    const completed = subtasks.filter(s => s.completed).length;
    const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;

    return { total, completed, percentage };
  },
};
```

### UI Components

#### Progress Bar Component

```typescript
// components/SubtaskProgress.tsx
interface SubtaskProgressProps {
  total: number;
  completed: number;
}

export function SubtaskProgress({ total, completed }: SubtaskProgressProps) {
  if (total === 0) return null;

  const percentage = Math.round((completed / total) * 100);
  const isComplete = percentage === 100;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-sm">
        <span className="text-gray-600">
          {completed}/{total} subtasks
        </span>
        <span className={`font-medium ${isComplete ? 'text-green-600' : 'text-gray-600'}`}>
          {percentage}%
        </span>
      </div>
      <div className="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
        <div
          className={`h-full transition-all duration-300 ${
            isComplete ? 'bg-green-500' : 'bg-blue-500'
          }`}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}
```

#### Subtask List Component

```typescript
// components/SubtaskList.tsx
'use client';

import { useState } from 'react';
import type { Subtask } from '@/lib/db';
import { SubtaskProgress } from './SubtaskProgress';

interface SubtaskListProps {
  todoId: number;
  subtasks: Subtask[];
  onUpdate: () => void;
}

export function SubtaskList({ todoId, subtasks, onUpdate }: SubtaskListProps) {
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');

  const total = subtasks.length;
  const completed = subtasks.filter(s => s.completed).length;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubtaskTitle.trim()) return;

    try {
      const response = await fetch(`/api/todos/${todoId}/subtasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: newSubtaskTitle.trim() }),
      });

      if (!response.ok) throw new Error('Failed to create subtask');

      setNewSubtaskTitle('');
      onUpdate();
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggle = async (subtask: Subtask) => {
    try {
      const response = await fetch(`/api/subtasks/${subtask.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ completed: !subtask.completed }),
      });

      if (!response.ok) throw new Error('Failed to update subtask');

      onUpdate();
    } catch (err) {
      console.error(err);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Delete this subtask?')) return;

    try {
      const response = await fetch(`/api/subtasks/${id}`, { method: 'DELETE' });
      if (!response.ok) throw new Error('Failed to delete subtask');

      onUpdate();
    } catch (err) {
      console.error(err);
    }
  };

  const startEdit = (subtask: Subtask) => {
    setEditingId(subtask.id);
    setEditTitle(subtask.title);
  };

  const saveEdit = async (id: number) => {
    if (!editTitle.trim()) return;

    try {
      const response = await fetch(`/api/subtasks/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: editTitle.trim() }),
      });

      if (!response.ok) throw new Error('Failed to update subtask');

      setEditingId(null);
      onUpdate();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="space-y-3 mt-4">
      <SubtaskProgress total={total} completed={completed} />

      <div className="space-y-1">
        {subtasks.map((subtask) => (
          <div
            key={subtask.id}
            className="flex items-center gap-2 p-2 hover:bg-gray-50 rounded"
          >
            <input
              type="checkbox"
              checked={!!subtask.completed}
              onChange={() => handleToggle(subtask)}
              className="w-4 h-4"
            />

            {editingId === subtask.id ? (
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                onBlur={() => saveEdit(subtask.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveEdit(subtask.id);
                  if (e.key === 'Escape') setEditingId(null);
                }}
                className="flex-1 px-2 py-1 border rounded"
                autoFocus
              />
            ) : (
              <span
                className={`flex-1 text-sm ${
                  subtask.completed ? 'line-through text-gray-500' : ''
                }`}
                onClick={() => startEdit(subtask)}
              >
                {subtask.title}
              </span>
            )}

            <button
              onClick={() => handleDelete(subtask.id)}
              className="text-red-600 hover:text-red-800 text-sm"
            >
              ×
            </button>
          </div>
        ))}
      </div>

      <form onSubmit={handleAdd} className="flex gap-2">
        <input
          type="text"
          value={newSubtaskTitle}
          onChange={(e) => setNewSubtaskTitle(e.target.value)}
          placeholder="Add a subtask..."
          className="flex-1 px-3 py-1.5 text-sm border rounded"
          maxLength={200}
        />
        <button
          type="submit"
          className="px-3 py-1.5 text-sm bg-gray-200 hover:bg-gray-300 rounded"
        >
          Add
        </button>
      </form>
    </div>
  );
}
```

## Edge Cases

### 1. Deleting Parent Todo
- **Scenario**: User deletes todo with 10 subtasks
- **Handling**: CASCADE delete removes all subtasks automatically
- **Test**: Verify subtask count = 0 after parent deletion

### 2. Very Long Subtask Titles
- **Scenario**: User enters 300-character subtask title
- **Handling**: Frontend limits to 200, backend validates
- **Test**: Expect 400 error when title.length > 200

### 3. Reordering with Same Position
- **Scenario**: Two subtasks have position = 0
- **Handling**: ORDER BY position, created_at provides stable sort
- **Test**: Verify deterministic order when positions equal

### 4. Completing All Subtasks
- **Scenario**: User completes last subtask (100% progress)
- **Handling**: Parent todo does NOT auto-complete, progress bar turns green
- **Test**: Verify parent.completed still = 0

### 5. Empty Subtask Title
- **Scenario**: User submits blank subtask
- **Handling**: `.trim()` and validate, reject if empty
- **Test**: Verify button disabled or 400 error on submission

### 6. Rapid Subtask Creation
- **Scenario**: User adds 5 subtasks quickly
- **Handling**: Position auto-increments correctly
- **Test**: Verify positions are sequential and unique

### 7. Editing During Toggle
- **Scenario**: User toggles subtask while editing title
- **Handling**: Save edit first, then toggle (prevent race)
- **Test**: Verify both title and completed update correctly

### 8. Copying Subtasks (Recurring)
- **Scenario**: Recurring todo completed with 3 subtasks (2 done, 1 pending)
- **Handling**: Only incomplete subtask copied to next instance
- **Test**: Verify next instance has 1 subtask (the incomplete one)

## Acceptance Criteria

### Must Have
- [ ] User can add subtasks to any todo
- [ ] Subtasks display as checkboxes with titles
- [ ] User can toggle subtask completion
- [ ] Progress bar shows X/Y completed and percentage
- [ ] Progress bar fills visually based on percentage
- [ ] Progress bar turns green at 100% completion
- [ ] User can edit subtask titles inline
- [ ] User can delete individual subtasks with confirmation
- [ ] Subtask title validation: 1-200 characters
- [ ] Parent todo deletion CASCADE deletes all subtasks
- [ ] Subtasks ordered by position field
- [ ] Empty state shows "No subtasks yet" when total = 0

### Should Have
- [ ] Drag-and-drop reordering of subtasks
- [ ] Keyboard shortcuts (Enter to add, Escape to cancel edit)
- [ ] Smooth animations for check/uncheck
- [ ] Optimistic updates for subtask operations
- [ ] Error handling with revert on failure
- [ ] Collapsible subtask list (show/hide)

### Nice to Have
- [ ] Bulk add subtasks (paste multi-line text)
- [ ] Duplicate subtask to another todo
- [ ] Subtask templates
- [ ] Nested subtasks (sub-subtasks)
- [ ] Subtask notes/descriptions

## Testing Requirements

### E2E Tests (Playwright)

**Test File**: `tests/06-subtasks.spec.ts`

```typescript
import { test, expect } from '@playwright/test';
import { authenticateUser, createTodo, addSubtask } from './helpers';

test.describe('Subtasks & Progress', () => {
  test.beforeEach(async ({ page }) => {
    await authenticateUser(page);
  });

  test('should add subtasks to todo', async ({ page }) => {
    await page.goto('/');
    
    await createTodo(page, { title: 'Project launch' });
    
    await addSubtask(page, 'Design homepage');
    await addSubtask(page, 'Write copy');
    await addSubtask(page, 'Deploy');

    await expect(page.locator('text=Design homepage')).toBeVisible();
    await expect(page.locator('text=0/3 subtasks')).toBeVisible();
  });

  test('should update progress when completing subtasks', async ({ page }) => {
    await page.goto('/');
    
    await createTodo(page, { title: 'Tasks' });
    await addSubtask(page, 'Task 1');
    await addSubtask(page, 'Task 2');

    // Complete first subtask
    await page.check('input[type="checkbox"] >> nth=0');
    
    await expect(page.locator('text=1/2 subtasks')).toBeVisible();
    await expect(page.locator('text=50%')).toBeVisible();

    // Complete second
    await page.check('input[type="checkbox"] >> nth=1');
    
    await expect(page.locator('text=2/2 subtasks')).toBeVisible();
    await expect(page.locator('text=100%')).toBeVisible();
  });

  test('should delete subtask', async ({ page }) => {
    await page.goto('/');
    
    await createTodo(page, { title: 'Test' });
    await addSubtask(page, 'To delete');

    page.on('dialog', dialog => dialog.accept());
    await page.click('button:has-text("×")');

    await expect(page.locator('text=To delete')).not.toBeVisible();
  });

  test('should CASCADE delete subtasks when parent deleted', async ({ page }) => {
    await page.goto('/');
    
    await createTodo(page, { title: 'Parent' });
    await addSubtask(page, 'Child 1');
    await addSubtask(page, 'Child 2');

    // Delete parent
    page.on('dialog', dialog => dialog.accept());
    await page.click('button:has-text("Delete Todo")');

    // Subtasks should be gone
    await expect(page.locator('text=Child 1')).not.toBeVisible();
    await expect(page.locator('text=Child 2')).not.toBeVisible();
  });

  test('should edit subtask title inline', async ({ page }) => {
    await page.goto('/');
    
    await createTodo(page, { title: 'Test' });
    await addSubtask(page, 'Original title');

    // Click to edit
    await page.click('text=Original title');
    await page.fill('input[value="Original title"]', 'Updated title');
    await page.press('input[value="Updated title"]', 'Enter');

    await expect(page.locator('text=Updated title')).toBeVisible();
  });
});
```

### Unit Tests

**Test File**: `lib/db.subtasks.test.ts`

```typescript
import { describe, it, expect } from 'vitest';
import { subtaskDB, todoDB } from '@/lib/db';

describe('subtaskDB', () => {
  it('should create a subtask', () => {
    const todo = todoDB.create({ user_id: 1, title: 'Test', due_date: null });
    const subtask = subtaskDB.create({
      todo_id: todo.id,
      title: 'Subtask 1',
      position: 0,
    });

    expect(subtask.id).toBeDefined();
    expect(subtask.title).toBe('Subtask 1');
    expect(subtask.position).toBe(0);
  });

  it('should get subtasks by todo ID ordered by position', () => {
    const todo = todoDB.create({ user_id: 1, title: 'Test', due_date: null });
    
    subtaskDB.create({ todo_id: todo.id, title: 'Third', position: 2 });
    subtaskDB.create({ todo_id: todo.id, title: 'First', position: 0 });
    subtaskDB.create({ todo_id: todo.id, title: 'Second', position: 1 });

    const subtasks = subtaskDB.getByTodoId(todo.id);

    expect(subtasks).toHaveLength(3);
    expect(subtasks[0].title).toBe('First');
    expect(subtasks[1].title).toBe('Second');
    expect(subtasks[2].title).toBe('Third');
  });

  it('should calculate progress correctly', () => {
    const todo = todoDB.create({ user_id: 1, title: 'Test', due_date: null });
    
    const s1 = subtaskDB.create({ todo_id: todo.id, title: 'Task 1', position: 0 });
    const s2 = subtaskDB.create({ todo_id: todo.id, title: 'Task 2', position: 1 });
    const s3 = subtaskDB.create({ todo_id: todo.id, title: 'Task 3', position: 2 });

    subtaskDB.update(s1.id, { completed: true });
    subtaskDB.update(s2.id, { completed: true });

    const progress = subtaskDB.getProgress(todo.id);

    expect(progress.total).toBe(3);
    expect(progress.completed).toBe(2);
    expect(progress.percentage).toBe(67); // Rounded
  });

  it('should CASCADE delete subtasks when todo deleted', () => {
    const todo = todoDB.create({ user_id: 1, title: 'Test', due_date: null });
    
    subtaskDB.create({ todo_id: todo.id, title: 'Sub 1', position: 0 });
    subtaskDB.create({ todo_id: todo.id, title: 'Sub 2', position: 1 });

    // Delete parent
    todoDB.delete(todo.id);

    const remaining = subtaskDB.getByTodoId(todo.id);
    expect(remaining).toHaveLength(0);
  });
});
```

## Out of Scope

### Explicitly NOT Included
- Nested subtasks (sub-subtasks)
- Subtask descriptions/notes
- Subtask due dates (separate from parent)
- Subtask priority levels
- Subtask tags
- Subtask reminders
- Bulk import subtasks from CSV
- Subtask templates separate from todo templates

### Deferred to Other PRPs
- Subtask serialization in templates → PRP-07
- Subtask copying in recurring todos → PRP-03
- Subtask data in export/import → PRP-09

## Success Metrics

### User Engagement
- 50%+ of todos have at least one subtask
- Average 3.5 subtasks per todo with subtasks
- 70%+ of created subtasks eventually completed

### Data Integrity
- 100% of subtasks have valid todo_id foreign key
- 0% orphaned subtasks after parent deletion
- CASCADE delete works 100% of the time

### Performance
- Subtask list renders in < 50ms for 50 subtasks
- Progress bar updates feel instant (< 30ms)
- Reordering completes in < 100ms

### User Experience
- Progress bar motivates completion (measured by completion rate increase)
- Users find subtasks "very helpful" (user survey)
- < 5% error rate on subtask operations
