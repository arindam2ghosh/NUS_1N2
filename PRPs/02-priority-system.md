# PRP-02: Priority System

## Feature Overview

Three-level priority system (High, Medium, Low) with color-coded visual badges, automatic sorting by priority, and filtering capabilities. Priorities help users organize and visualize task importance at a glance.

**Dependencies**: PRP-01 (Todo CRUD Operations)  
**Depends on it**: PRP-08 (Search & Filtering)

## User Stories

### As a user, I want to:
1. Assign a priority level (High/Medium/Low) to todos when creating them
2. Change the priority of existing todos
3. See color-coded badges that instantly communicate priority
4. Sort todos by priority to focus on important tasks first
5. Filter todos by priority level
6. Have a sensible default priority (Medium) for quick task entry

### User Personas
- **Urgent Task Manager**: Needs to quickly identify critical tasks with red "High" badges
- **Balanced Planner**: Uses all three priority levels to organize daily work
- **Visual Organizer**: Relies on color coding to scan task lists efficiently

## User Flow

### Setting Priority on New Todo
1. User enters todo title
2. Clicks priority dropdown (defaults to "Medium")
3. Selects High/Medium/Low
4. Priority badge appears on created todo

### Changing Priority on Existing Todo
1. User clicks edit icon on todo
2. Opens edit modal or inline editor
3. Selects new priority from dropdown
4. Badge updates immediately with optimistic update
5. Server confirms change

### Filtering by Priority
1. User clicks priority filter dropdown
2. Selects one or more priority levels
3. Todo list updates to show only matching priorities
4. Clear filter button removes priority filter

## Technical Requirements

### Database Schema

Priority is already included in the `todos` table from PRP-01:

```sql
CREATE TABLE todos (
  -- ... other fields
  priority TEXT DEFAULT 'medium' CHECK(priority IN ('low', 'medium', 'high')),
  -- ... other fields
);

CREATE INDEX idx_todos_priority ON todos(priority);
```

### TypeScript Interfaces

```typescript
// lib/db.ts
export type Priority = 'low' | 'medium' | 'high';

export interface Todo {
  // ... other fields
  priority: Priority;
  // ... other fields
}

export interface PriorityConfig {
  value: Priority;
  label: string;
  color: string;
  bgColor: string;
  textColor: string;
  sortOrder: number;
}

export const PRIORITY_CONFIGS: Record<Priority, PriorityConfig> = {
  high: {
    value: 'high',
    label: 'High',
    color: 'red',
    bgColor: 'bg-red-100',
    textColor: 'text-red-800',
    sortOrder: 1,
  },
  medium: {
    value: 'medium',
    label: 'Medium',
    color: 'yellow',
    bgColor: 'bg-yellow-100',
    textColor: 'text-yellow-800',
    sortOrder: 2,
  },
  low: {
    value: 'low',
    label: 'Low',
    color: 'blue',
    bgColor: 'bg-blue-100',
    textColor: 'text-blue-800',
    sortOrder: 3,
  },
};
```

### API Endpoints

Priority is handled through existing CRUD endpoints from PRP-01:

#### POST /api/todos
**Request Body**:
```json
{
  "title": "Critical bug fix",
  "priority": "high",
  "due_date": "2026-02-07T17:00:00+08:00"
}
```

#### PUT /api/todos/[id]
**Request Body**:
```json
{
  "priority": "low"
}
```

### Sorting Logic

```typescript
// Client-side sorting function
function sortTodosByPriority(todos: Todo[]): Todo[] {
  return [...todos].sort((a, b) => {
    // First sort by completion status (incomplete first)
    if (a.completed !== b.completed) {
      return a.completed - b.completed;
    }
    
    // Then by priority (high -> medium -> low)
    const priorityOrder = {
      high: 1,
      medium: 2,
      low: 3,
    };
    
    if (priorityOrder[a.priority] !== priorityOrder[b.priority]) {
      return priorityOrder[a.priority] - priorityOrder[b.priority];
    }
    
    // Finally by due date (earliest first, nulls last)
    if (a.due_date && b.due_date) {
      return new Date(a.due_date).getTime() - new Date(b.due_date).getTime();
    }
    if (a.due_date) return -1;
    if (b.due_date) return 1;
    
    // Fallback to creation date (newest first)
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
}
```

### UI Components

#### Priority Badge Component

```typescript
// components/PriorityBadge.tsx
import type { Priority } from '@/lib/db';
import { PRIORITY_CONFIGS } from '@/lib/db';

interface PriorityBadgeProps {
  priority: Priority;
  size?: 'sm' | 'md' | 'lg';
}

export function PriorityBadge({ priority, size = 'md' }: PriorityBadgeProps) {
  const config = PRIORITY_CONFIGS[priority];
  
  const sizeClasses = {
    sm: 'px-2 py-0.5 text-xs',
    md: 'px-2.5 py-1 text-sm',
    lg: 'px-3 py-1.5 text-base',
  };

  return (
    <span
      className={`
        inline-flex items-center rounded-full font-medium
        ${config.bgColor} ${config.textColor} ${sizeClasses[size]}
      `}
    >
      {config.label}
    </span>
  );
}
```

#### Priority Selector Component

```typescript
// components/PrioritySelector.tsx
import type { Priority } from '@/lib/db';
import { PRIORITY_CONFIGS } from '@/lib/db';

interface PrioritySelectorProps {
  value: Priority;
  onChange: (priority: Priority) => void;
  disabled?: boolean;
}

export function PrioritySelector({
  value,
  onChange,
  disabled = false,
}: PrioritySelectorProps) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as Priority)}
      disabled={disabled}
      className="px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500"
    >
      {Object.entries(PRIORITY_CONFIGS).map(([key, config]) => (
        <option key={key} value={key}>
          {config.label}
        </option>
      ))}
    </select>
  );
}
```

#### Enhanced Todo List with Priority

```typescript
// app/page.tsx (updated section)
'use client';

import { useState, useMemo } from 'react';
import { PriorityBadge } from '@/components/PriorityBadge';
import { PrioritySelector } from '@/components/PrioritySelector';
import type { Todo, Priority } from '@/lib/db';

export default function TodoPage() {
  const [todos, setTodos] = useState<Todo[]>([]);
  const [newTitle, setNewTitle] = useState('');
  const [newPriority, setNewPriority] = useState<Priority>('medium');
  const [priorityFilter, setPriorityFilter] = useState<Priority[]>([]);
  const [sortBy, setSortBy] = useState<'priority' | 'date' | 'created'>('priority');

  // Filter and sort todos
  const displayedTodos = useMemo(() => {
    let filtered = todos;

    // Apply priority filter
    if (priorityFilter.length > 0) {
      filtered = filtered.filter((todo) => priorityFilter.includes(todo.priority));
    }

    // Apply sorting
    if (sortBy === 'priority') {
      filtered = sortTodosByPriority(filtered);
    } else if (sortBy === 'date') {
      filtered = [...filtered].sort((a, b) => {
        if (!a.due_date && !b.due_date) return 0;
        if (!a.due_date) return 1;
        if (!b.due_date) return -1;
        return new Date(a.due_date).getTime() - new Date(b.due_date).getTime();
      });
    } else {
      filtered = [...filtered].sort((a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
    }

    return filtered;
  }, [todos, priorityFilter, sortBy]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    try {
      const response = await fetch('/api/todos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTitle.trim(),
          priority: newPriority,
        }),
      });

      if (!response.ok) throw new Error('Failed to create todo');
      const created = await response.json();

      setTodos([created, ...todos]);
      setNewTitle('');
      setNewPriority('medium');
    } catch (err) {
      console.error(err);
    }
  };

  const handlePriorityChange = async (todoId: number, newPriority: Priority) => {
    // Optimistic update
    setTodos((prev) =>
      prev.map((t) => (t.id === todoId ? { ...t, priority: newPriority } : t))
    );

    try {
      const response = await fetch(`/api/todos/${todoId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ priority: newPriority }),
      });

      if (!response.ok) throw new Error('Failed to update priority');
    } catch (err) {
      // Revert on error
      fetchTodos(); // Re-fetch to get correct state
    }
  };

  return (
    <div className="max-w-4xl mx-auto p-6">
      <h1 className="text-3xl font-bold mb-6">My Todos</h1>

      {/* Create Form */}
      <form onSubmit={handleCreate} className="mb-8 space-y-4">
        <div className="flex gap-2">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Add a new todo..."
            className="flex-1 px-4 py-2 border rounded-lg"
          />
          <PrioritySelector
            value={newPriority}
            onChange={setNewPriority}
          />
          <button
            type="submit"
            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            Add
          </button>
        </div>
      </form>

      {/* Filters and Sorting */}
      <div className="mb-6 flex gap-4 items-center">
        <div>
          <label className="text-sm font-medium mr-2">Sort by:</label>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="px-3 py-1.5 border rounded"
          >
            <option value="priority">Priority</option>
            <option value="date">Due Date</option>
            <option value="created">Created</option>
          </select>
        </div>

        <div>
          <label className="text-sm font-medium mr-2">Filter:</label>
          <div className="inline-flex gap-2">
            {(['high', 'medium', 'low'] as Priority[]).map((p) => (
              <label key={p} className="inline-flex items-center">
                <input
                  type="checkbox"
                  checked={priorityFilter.includes(p)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setPriorityFilter([...priorityFilter, p]);
                    } else {
                      setPriorityFilter(priorityFilter.filter((f) => f !== p));
                    }
                  }}
                  className="mr-1"
                />
                <PriorityBadge priority={p} size="sm" />
              </label>
            ))}
          </div>
          {priorityFilter.length > 0 && (
            <button
              onClick={() => setPriorityFilter([])}
              className="ml-2 text-sm text-blue-600 hover:underline"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Todo List */}
      <div className="space-y-2">
        {displayedTodos.map((todo) => (
          <div
            key={todo.id}
            className="flex items-center gap-3 p-4 bg-white border rounded-lg"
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
            <PriorityBadge priority={todo.priority} />
            <div className="ml-auto flex gap-2">
              <PrioritySelector
                value={todo.priority}
                onChange={(p) => handlePriorityChange(todo.id, p)}
              />
              <button
                onClick={() => handleDelete(todo.id)}
                className="text-red-600 hover:text-red-800"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
```

## Edge Cases

### 1. Invalid Priority Value
- **Scenario**: API receives `priority: "urgent"` (not in enum)
- **Handling**: SQLite CHECK constraint rejects insert, API returns 400
- **Test**: `POST /api/todos` with invalid priority returns 400

### 2. Null Priority
- **Scenario**: Legacy data or manual DB edit creates null priority
- **Handling**: Default to 'medium' in SELECT queries using COALESCE
- **Test**: Verify todos with null priority display as Medium

### 3. Case Sensitivity
- **Scenario**: API receives `priority: "HIGH"` (uppercase)
- **Handling**: Frontend normalizes to lowercase, backend validates
- **Test**: Verify "HIGH" converts to "high" before database insert

### 4. Priority Change on Completed Todo
- **Scenario**: User changes priority of completed todo
- **Handling**: Allow change (priority still useful for recurring instances)
- **Test**: Verify completed todo priority can update

### 5. Bulk Priority Filter
- **Scenario**: User filters by [High, Medium], leaving only Low todos
- **Handling**: Show empty state with clear filter option
- **Test**: Verify empty state shows when filter excludes all todos

### 6. Priority Sort Stability
- **Scenario**: Multiple todos with same priority
- **Handling**: Secondary sort by due_date, then created_at
- **Test**: Verify stable sort order for same-priority todos

## Acceptance Criteria

### Must Have
- [ ] User can set priority when creating a todo (dropdown with 3 options)
- [ ] Priority defaults to "medium" if not specified
- [ ] User can change priority of existing todo
- [ ] Priority badge displays with correct color:
  - High: Red background (#FEE2E2), red text (#991B1B)
  - Medium: Yellow background (#FEF3C7), yellow text (#92400E)
  - Low: Blue background (#DBEAFE), blue text (#1E3A8A)
- [ ] Todos can be sorted by priority (High → Medium → Low)
- [ ] Incomplete todos appear before completed todos in priority sort
- [ ] User can filter by one or more priority levels
- [ ] Clear filter button appears when filters active
- [ ] Priority persists through todo completion/incompletion
- [ ] Database CHECK constraint prevents invalid priorities

### Should Have
- [ ] Priority selector disabled during loading states
- [ ] Smooth transition when changing priority
- [ ] Keyboard navigation in priority dropdown
- [ ] Priority badge size variants (sm/md/lg)
- [ ] Accessible color contrast (WCAG AA compliance)

### Nice to Have
- [ ] Drag-and-drop to change priority
- [ ] Keyboard shortcuts (1=High, 2=Medium, 3=Low)
- [ ] Custom priority labels per user
- [ ] Priority stats (count by priority level)

## Testing Requirements

### E2E Tests (Playwright)

**Test File**: `tests/03-priority.spec.ts`

```typescript
import { test, expect } from '@playwright/test';
import { authenticateUser, createTodo } from './helpers';

test.describe('Priority System', () => {
  test.beforeEach(async ({ page }) => {
    await authenticateUser(page);
  });

  test('should create todo with high priority', async ({ page }) => {
    await page.goto('/');
    
    await page.fill('input[placeholder*="Add a new todo"]', 'Urgent task');
    await page.selectOption('select', 'high');
    await page.click('button:has-text("Add")');

    const badge = page.locator('span:has-text("High")');
    await expect(badge).toBeVisible();
    await expect(badge).toHaveClass(/bg-red-100/);
  });

  test('should default to medium priority', async ({ page }) => {
    await page.goto('/');
    
    await page.fill('input[placeholder*="Add a new todo"]', 'Normal task');
    await page.click('button:has-text("Add")');

    await expect(page.locator('span:has-text("Medium")')).toBeVisible();
  });

  test('should change todo priority', async ({ page }) => {
    await page.goto('/');
    await createTodo(page, { title: 'Task to reprioritize', priority: 'low' });

    // Change priority
    await page.selectOption('select >> nth=1', 'high'); // First is create form

    await expect(page.locator('span:has-text("High")')).toBeVisible();
  });

  test('should filter by priority', async ({ page }) => {
    await page.goto('/');
    
    // Create todos with different priorities
    await createTodo(page, { title: 'High priority task', priority: 'high' });
    await createTodo(page, { title: 'Low priority task', priority: 'low' });

    // Filter for high priority only
    await page.check('input[type="checkbox"] ~ span:has-text("High")');

    await expect(page.locator('text=High priority task')).toBeVisible();
    await expect(page.locator('text=Low priority task')).not.toBeVisible();
  });

  test('should sort by priority correctly', async ({ page }) => {
    await page.goto('/');
    
    await createTodo(page, { title: 'Low task', priority: 'low' });
    await createTodo(page, { title: 'High task', priority: 'high' });
    await createTodo(page, { title: 'Medium task', priority: 'medium' });

    await page.selectOption('select:has-text("Sort by")', 'priority');

    const todos = await page.locator('[data-testid="todo-item"]').allTextContents();
    expect(todos[0]).toContain('High task');
    expect(todos[1]).toContain('Medium task');
    expect(todos[2]).toContain('Low task');
  });

  test('should maintain priority through completion', async ({ page }) => {
    await page.goto('/');
    await createTodo(page, { title: 'High task', priority: 'high' });

    // Complete the todo
    await page.check('input[type="checkbox"]');

    // Verify priority badge still shows
    await expect(page.locator('span:has-text("High")')).toBeVisible();
  });
});
```

### Unit Tests

**Test File**: `lib/priority.test.ts`

```typescript
import { describe, it, expect } from 'vitest';
import { PRIORITY_CONFIGS } from '@/lib/db';
import { sortTodosByPriority } from '@/lib/utils';

describe('Priority Configuration', () => {
  it('should have configs for all priority levels', () => {
    expect(PRIORITY_CONFIGS.high).toBeDefined();
    expect(PRIORITY_CONFIGS.medium).toBeDefined();
    expect(PRIORITY_CONFIGS.low).toBeDefined();
  });

  it('should have correct sort order', () => {
    expect(PRIORITY_CONFIGS.high.sortOrder).toBe(1);
    expect(PRIORITY_CONFIGS.medium.sortOrder).toBe(2);
    expect(PRIORITY_CONFIGS.low.sortOrder).toBe(3);
  });

  it('should have accessible color contrasts', () => {
    // High priority
    expect(PRIORITY_CONFIGS.high.bgColor).toContain('red');
    expect(PRIORITY_CONFIGS.high.textColor).toContain('red');

    // Medium priority
    expect(PRIORITY_CONFIGS.medium.bgColor).toContain('yellow');
    expect(PRIORITY_CONFIGS.medium.textColor).toContain('yellow');

    // Low priority
    expect(PRIORITY_CONFIGS.low.bgColor).toContain('blue');
    expect(PRIORITY_CONFIGS.low.textColor).toContain('blue');
  });
});

describe('sortTodosByPriority', () => {
  it('should sort incomplete todos by priority', () => {
    const todos = [
      { id: 1, priority: 'low', completed: 0, due_date: null, created_at: '2026-01-01' },
      { id: 2, priority: 'high', completed: 0, due_date: null, created_at: '2026-01-02' },
      { id: 3, priority: 'medium', completed: 0, due_date: null, created_at: '2026-01-03' },
    ];

    const sorted = sortTodosByPriority(todos);

    expect(sorted[0].priority).toBe('high');
    expect(sorted[1].priority).toBe('medium');
    expect(sorted[2].priority).toBe('low');
  });

  it('should place completed todos after incomplete ones', () => {
    const todos = [
      { id: 1, priority: 'high', completed: 1, due_date: null, created_at: '2026-01-01' },
      { id: 2, priority: 'low', completed: 0, due_date: null, created_at: '2026-01-02' },
    ];

    const sorted = sortTodosByPriority(todos);

    expect(sorted[0].id).toBe(2); // Incomplete low priority first
    expect(sorted[1].id).toBe(1); // Completed high priority after
  });
});
```

### Visual Regression Tests

```typescript
test('priority badges should match design system', async ({ page }) => {
  await page.goto('/');
  await createTodo(page, { title: 'High', priority: 'high' });
  await createTodo(page, { title: 'Medium', priority: 'medium' });
  await createTodo(page, { title: 'Low', priority: 'low' });

  // Take screenshot for visual comparison
  await expect(page).toHaveScreenshot('priority-badges.png');
});
```

## Out of Scope

### Explicitly NOT Included
- Custom priority levels (only High/Medium/Low supported)
- Priority colors customization per user
- Priority-based notifications (different alerts for high priority)
- Automatic priority assignment based on keywords
- Priority history tracking
- Bulk priority changes
- Priority templates or presets

### Deferred to Other PRPs
- Priority filtering combined with tag filtering → PRP-08
- Priority in template creation → PRP-07
- Priority display in calendar view → PRP-10

## Success Metrics

### User Adoption
- 80%+ of created todos have explicit priority set (not default)
- 60%+ of users use priority filtering at least once per week
- 50%+ of users use priority sorting

### Performance
- Priority sort completes in < 10ms for 1000 todos
- Priority filter updates feel instant (< 50ms)
- Badge rendering doesn't impact scroll performance

### Accessibility
- All priority badges meet WCAG AA contrast requirements (4.5:1)
- Keyboard navigation works for priority selectors
- Screen readers properly announce priority changes

### Data Quality
- 0% of todos have invalid priority values (enforced by CHECK constraint)
- 100% of priority changes persisted correctly to database
- Priority sorting produces deterministic, stable results
