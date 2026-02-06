# PRP-03: Recurring Todos

## Feature Overview

Automated recurring todo system with daily, weekly, monthly, and yearly patterns. When a recurring todo is completed, the system automatically creates the next instance with the same properties (priority, tags, reminder, subtasks), calculating the next due date based on the recurrence pattern.

**Dependencies**: PRP-01 (Todo CRUD), PRP-02 (Priority)  
**Depends on it**: PRP-04 (Reminders), PRP-05 (Subtasks), PRP-06 (Tags)

## User Stories

### As a user, I want to:
1. Mark a todo as recurring when creating it (daily/weekly/monthly/yearly)
2. Have the next instance automatically created when I complete a recurring todo
3. See the recurrence pattern indicated on the todo (icon or badge)
4. Edit the recurrence pattern of an existing todo
5. Break the recurrence chain by completing without creating next instance
6. Have all metadata (priority, tags, reminders, subtasks) carry over to the next instance

### User Personas
- **Habit Tracker**: Uses daily recurring todos for morning routines, exercise, etc.
- **Weekly Planner**: Sets up weekly meetings, reports, and review sessions
- **Monthly Administrator**: Manages monthly bills, reports, and recurring appointments
- **Annual Organizer**: Tracks yearly events like birthdays, renewals, and reviews

## User Flow

### Creating a Recurring Todo
1. User enters todo title: "Weekly team standup"
2. Sets due date: Monday, Feb 10, 2026, 10:00 AM
3. Selects recurrence pattern: "Weekly"
4. Sets priority: "High"
5. Adds tags: "work", "meetings"
6. Clicks "Add"
7. Todo displays with recurring icon (🔄)

### Completing a Recurring Todo
1. User checks off "Weekly team standup" on Feb 10
2. System immediately:
   - Marks current instance as complete
   - Creates new instance with:
     - Due date: Feb 17, 2026, 10:00 AM (+7 days)
     - Same title: "Weekly team standup"
     - Same priority: "High"
     - Same tags: "work", "meetings"
     - Same reminder offset (if set)
     - Uncompleted subtasks copied over
3. Completed todo moves to bottom (if sorted by completion)
4. New instance appears in active todo list

### Breaking the Recurrence
1. User right-clicks on recurring todo
2. Selects "Complete without repeating"
3. Confirmation: "This will not create the next instance. Continue?"
4. Todo marks complete, no new instance created

### Editing Recurrence Pattern
1. User clicks edit on recurring todo
2. Changes pattern from "Weekly" to "Monthly"
3. Saves changes
4. Next instance (when completed) will be +1 month instead of +1 week

## Technical Requirements

### Database Schema

Recurrence pattern already exists in `todos` table from PRP-01:

```sql
CREATE TABLE todos (
  -- ... other fields
  recurrence_pattern TEXT CHECK(recurrence_pattern IN ('daily', 'weekly', 'monthly', 'yearly')),
  -- ... other fields
);

CREATE INDEX idx_todos_recurrence ON todos(recurrence_pattern);
```

### TypeScript Interfaces

```typescript
// lib/db.ts
export type RecurrencePattern = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface RecurrenceConfig {
  value: RecurrencePattern;
  label: string;
  icon: string;
  description: string;
  calculateNextDate: (currentDate: Date) => Date;
}

export const RECURRENCE_CONFIGS: Record<RecurrencePattern, RecurrenceConfig> = {
  daily: {
    value: 'daily',
    label: 'Daily',
    icon: '📅',
    description: 'Repeats every day',
    calculateNextDate: (date) => {
      const next = new Date(date);
      next.setDate(next.getDate() + 1);
      return next;
    },
  },
  weekly: {
    value: 'weekly',
    label: 'Weekly',
    icon: '🔄',
    description: 'Repeats every week',
    calculateNextDate: (date) => {
      const next = new Date(date);
      next.setDate(next.getDate() + 7);
      return next;
    },
  },
  monthly: {
    value: 'monthly',
    label: 'Monthly',
    icon: '📆',
    description: 'Repeats every month',
    calculateNextDate: (date) => {
      const next = new Date(date);
      next.setMonth(next.getMonth() + 1);
      return next;
    },
  },
  yearly: {
    value: 'yearly',
    label: 'Yearly',
    icon: '🎂',
    description: 'Repeats every year',
    calculateNextDate: (date) => {
      const next = new Date(date);
      next.setFullYear(next.getFullYear() + 1);
      return next;
    },
  },
};
```

### API Endpoints

#### PUT /api/todos/[id] - Enhanced for Recurring Logic

**Request Body** (completing a recurring todo):
```json
{
  "completed": true
}
```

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

  const { id } = await params;
  const todoId = parseInt(id);
  const body = await request.json();

  const existing = todoDB.getById(todoId);
  if (!existing) {
    return NextResponse.json({ error: 'Todo not found' }, { status: 404 });
  }
  if (existing.user_id !== session.userId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  // Handle recurring todo completion
  if (
    body.completed &&
    !existing.completed &&
    existing.recurrence_pattern &&
    !body.skipRecurrence // Optional flag to break recurrence
  ) {
    await createNextRecurringInstance(existing, session.userId);
  }

  const updated = todoDB.update(todoId, body);
  return NextResponse.json(updated);
}

async function createNextRecurringInstance(
  completedTodo: Todo,
  userId: number
): Promise<Todo> {
  const config = RECURRENCE_CONFIGS[completedTodo.recurrence_pattern!];
  
  // Calculate next due date
  let nextDueDate: string | null = null;
  if (completedTodo.due_date) {
    const currentDue = new Date(completedTodo.due_date);
    const nextDue = config.calculateNextDate(currentDue);
    nextDueDate = nextDue.toISOString();
  }

  // Create new todo instance
  const newTodo = todoDB.create({
    user_id: userId,
    title: completedTodo.title,
    due_date: nextDueDate,
    priority: completedTodo.priority,
    recurrence_pattern: completedTodo.recurrence_pattern,
    reminder_minutes: completedTodo.reminder_minutes,
  });

  // Copy tags (many-to-many relationship)
  const tags = tagDB.getByTodoId(completedTodo.id);
  for (const tag of tags) {
    tagDB.addToTodo(newTodo.id, tag.id);
  }

  // Copy incomplete subtasks
  const subtasks = subtaskDB.getByTodoId(completedTodo.id);
  for (const subtask of subtasks) {
    if (!subtask.completed) {
      subtaskDB.create({
        todo_id: newTodo.id,
        title: subtask.title,
        position: subtask.position,
      });
    }
  }

  return newTodo;
}
```

#### POST /api/todos/[id]/complete-without-recurrence

**Purpose**: Complete a recurring todo without creating next instance  
**Auth**: Required  

**Response 200**:
```json
{
  "id": 1,
  "completed": 1,
  "recurrence_pattern": "weekly"
}
```

**Implementation**:
```typescript
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const { id } = await params;
  const todoId = parseInt(id);

  const todo = todoDB.getById(todoId);
  if (!todo) {
    return NextResponse.json({ error: 'Todo not found' }, { status: 404 });
  }
  if (todo.user_id !== session.userId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  // Mark complete without triggering recurrence logic
  const updated = todoDB.update(todoId, { completed: true });
  
  return NextResponse.json(updated);
}
```

### Database Utility Functions

```typescript
// lib/recurrence.ts
import { getSingaporeNow } from './timezone';
import type { Todo, RecurrencePattern } from './db';

export function calculateNextDueDate(
  currentDueDate: string,
  pattern: RecurrencePattern
): string {
  const current = new Date(currentDueDate);
  const config = RECURRENCE_CONFIGS[pattern];
  const next = config.calculateNextDate(current);
  return next.toISOString();
}

export function getRecurrenceDescription(pattern: RecurrencePattern): string {
  return RECURRENCE_CONFIGS[pattern].description;
}

export function isRecurring(todo: Todo): boolean {
  return !!todo.recurrence_pattern;
}

// Handle edge cases for monthly recurrence
export function calculateNextMonthlyDate(current: Date): Date {
  const next = new Date(current);
  const currentDay = current.getDate();
  
  next.setMonth(next.getMonth() + 1);
  
  // Handle month-end edge cases (e.g., Jan 31 → Feb 28/29)
  if (next.getDate() !== currentDay) {
    // Went into next month, back up to last day of target month
    next.setDate(0);
  }
  
  return next;
}

// Handle leap year for yearly recurrence
export function calculateNextYearlyDate(current: Date): Date {
  const next = new Date(current);
  next.setFullYear(next.getFullYear() + 1);
  
  // Handle Feb 29 leap year edge case
  if (current.getMonth() === 1 && current.getDate() === 29) {
    // If next year is not a leap year, use Feb 28
    if (next.getMonth() !== 1) {
      next.setDate(28);
      next.setMonth(1);
    }
  }
  
  return next;
}
```

### UI Components

#### Recurrence Selector

```typescript
// components/RecurrenceSelector.tsx
import type { RecurrencePattern } from '@/lib/db';
import { RECURRENCE_CONFIGS } from '@/lib/db';

interface RecurrenceSelectorProps {
  value: RecurrencePattern | null;
  onChange: (pattern: RecurrencePattern | null) => void;
}

export function RecurrenceSelector({ value, onChange }: RecurrenceSelectorProps) {
  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium">Recurrence</label>
      <select
        value={value || 'none'}
        onChange={(e) => onChange(e.target.value === 'none' ? null : e.target.value as RecurrencePattern)}
        className="w-full px-3 py-2 border rounded-lg"
      >
        <option value="none">Does not repeat</option>
        {Object.entries(RECURRENCE_CONFIGS).map(([key, config]) => (
          <option key={key} value={key}>
            {config.icon} {config.label} - {config.description}
          </option>
        ))}
      </select>
    </div>
  );
}
```

#### Recurrence Badge

```typescript
// components/RecurrenceBadge.tsx
import type { RecurrencePattern } from '@/lib/db';
import { RECURRENCE_CONFIGS } from '@/lib/db';

interface RecurrenceBadgeProps {
  pattern: RecurrencePattern;
}

export function RecurrenceBadge({ pattern }: RecurrenceBadgeProps) {
  const config = RECURRENCE_CONFIGS[pattern];
  
  return (
    <span className="inline-flex items-center px-2 py-1 text-xs font-medium bg-purple-100 text-purple-800 rounded-full">
      <span className="mr-1">{config.icon}</span>
      {config.label}
    </span>
  );
}
```

#### Enhanced Todo Item with Recurrence

```typescript
// Updated section of app/page.tsx
<div className="flex items-center gap-3 p-4 bg-white border rounded-lg">
  <input
    type="checkbox"
    checked={!!todo.completed}
    onChange={() => handleToggle(todo)}
    className="w-5 h-5"
  />
  
  <span className={todo.completed ? 'line-through text-gray-500' : ''}>
    {todo.title}
  </span>
  
  {todo.recurrence_pattern && (
    <RecurrenceBadge pattern={todo.recurrence_pattern} />
  )}
  
  <PriorityBadge priority={todo.priority} />
  
  {todo.recurrence_pattern && (
    <button
      onClick={() => completeWithoutRecurrence(todo.id)}
      className="ml-auto text-sm text-gray-600 hover:text-gray-800"
      title="Complete without creating next instance"
    >
      Complete Once
    </button>
  )}
</div>

// Handler function
const completeWithoutRecurrence = async (todoId: number) => {
  if (!confirm('Complete this todo without creating the next instance?')) return;
  
  try {
    const response = await fetch(`/api/todos/${todoId}/complete-without-recurrence`, {
      method: 'POST',
    });
    
    if (!response.ok) throw new Error('Failed to complete');
    
    // Refresh todo list
    fetchTodos();
  } catch (err) {
    setError('Failed to complete todo');
  }
};
```

## Edge Cases

### 1. Month-End Dates (Monthly Recurrence)
- **Scenario**: Todo due on Jan 31, pattern = monthly
- **Handling**: Next due is Feb 28/29 (last day of February)
- **Implementation**: Use `calculateNextMonthlyDate()` with day-of-month capping
- **Test**: Verify Jan 31 → Feb 28/29 → Mar 31 sequence

### 2. Leap Year (Feb 29, Yearly Recurrence)
- **Scenario**: Todo due on Feb 29, 2024 (leap year), pattern = yearly
- **Handling**: Next due is Feb 28, 2025 (non-leap year)
- **Implementation**: Check if next year has Feb 29, fallback to Feb 28
- **Test**: Verify Feb 29, 2024 → Feb 28, 2025 → Feb 28, 2026 → Feb 29, 2028

### 3. No Due Date
- **Scenario**: Recurring todo created without due date
- **Handling**: Allow creation, but next instance also has no due date
- **Warning**: Show UI warning: "Recurring todos work best with due dates"
- **Test**: Verify recurring todo without due_date creates next instance without due_date

### 4. Daylight Saving Time
- **Scenario**: Weekly todo due at 10:00 AM crosses DST boundary
- **Handling**: Singapore has no DST, but preserve time component exactly
- **Test**: Verify time remains consistent regardless of date

### 5. Completing Future Instance First
- **Scenario**: User has weekly todo for Feb 10 and Feb 17, completes Feb 17 first
- **Handling**: Creates next instance for Feb 24 (from Feb 17)
- **Note**: Feb 10 instance remains independent
- **Test**: Verify each instance creates its own next instance

### 6. Rapid Repeated Completion
- **Scenario**: User completes recurring todo multiple times quickly
- **Handling**: Each completion creates exactly one next instance
- **Protection**: Use database transaction to prevent race conditions
- **Test**: Simulate rapid clicks, verify only one next instance created

### 7. Editing Recurrence Pattern
- **Scenario**: User changes weekly todo to monthly
- **Handling**: Change applies immediately, next completion uses monthly pattern
- **Note**: Does not affect already-created future instances
- **Test**: Verify pattern change affects next completion calculation

### 8. Deleting Recurring Todo
- **Scenario**: User deletes one instance of recurring todo
- **Handling**: Deletes only that instance, other instances unaffected
- **Note**: There's no "chain" relationship between instances
- **Test**: Verify deleting one instance doesn't affect others

## Acceptance Criteria

### Must Have
- [ ] User can set recurrence pattern when creating todo (4 options + none)
- [ ] Completing recurring todo creates next instance automatically
- [ ] Next instance has same: title, priority, recurrence_pattern, reminder_minutes
- [ ] Next instance due date calculated correctly for all patterns:
  - Daily: +1 day
  - Weekly: +7 days
  - Monthly: Same day next month (handle month-end)
  - Yearly: Same date next year (handle leap year)
- [ ] Tags copied to next instance (many-to-many preserved)
- [ ] Incomplete subtasks copied to next instance
- [ ] Completed subtasks NOT copied to next instance
- [ ] Recurrence badge displays on todo items
- [ ] User can complete recurring todo without creating next instance
- [ ] Confirmation prompt for "complete without recurrence"
- [ ] User can edit recurrence pattern of existing todo
- [ ] Removing recurrence pattern prevents future instances

### Should Have
- [ ] Recurrence icon in todo list for quick identification
- [ ] Tooltip showing "Next due: [date]" on hover
- [ ] Visual indicator if recurring todo is overdue
- [ ] Warning when creating recurring todo without due date
- [ ] Batch operations respect recurrence (bulk complete creates next instances)

### Nice to Have
- [ ] Custom recurrence intervals (every 2 weeks, every 3 months)
- [ ] End date for recurrence ("repeat until...")
- [ ] Skip next occurrence without breaking chain
- [ ] View all instances of a recurring todo
- [ ] Recurrence history/audit log

## Testing Requirements

### E2E Tests (Playwright)

**Test File**: `tests/04-recurring-todos.spec.ts`

```typescript
import { test, expect } from '@playwright/test';
import { authenticateUser, createTodo } from './helpers';

test.describe('Recurring Todos', () => {
  test.beforeEach(async ({ page }) => {
    await authenticateUser(page);
  });

  test('should create daily recurring todo', async ({ page }) => {
    await page.goto('/');
    
    await createTodo(page, {
      title: 'Daily standup',
      due_date: '2026-02-10T10:00:00+08:00',
      recurrence_pattern: 'daily',
    });

    await expect(page.locator('text=Daily standup')).toBeVisible();
    await expect(page.locator('span:has-text("Daily")')).toBeVisible();
  });

  test('should create next instance when completing recurring todo', async ({ page }) => {
    await page.goto('/');
    
    await createTodo(page, {
      title: 'Weekly meeting',
      due_date: '2026-02-10T14:00:00+08:00',
      recurrence_pattern: 'weekly',
      priority: 'high',
    });

    // Complete the todo
    await page.check('input[type="checkbox"]');
    
    // Wait for next instance to appear
    // Should have 2 instances now: completed one + new one
    const instances = await page.locator('text=Weekly meeting').count();
    expect(instances).toBe(2);
    
    // New instance should be incomplete
    const incomplete = await page.locator('input[type="checkbox"]:not(:checked)').count();
    expect(incomplete).toBeGreaterThan(0);
  });

  test('should calculate next due date correctly for weekly pattern', async ({ page }) => {
    await page.goto('/');
    
    const dueDate = new Date('2026-02-10T10:00:00+08:00');
    await createTodo(page, {
      title: 'Weekly task',
      due_date: dueDate.toISOString(),
      recurrence_pattern: 'weekly',
    });

    // Complete it
    await page.check('input[type="checkbox"]');
    
    // Verify next instance due date (should be +7 days)
    const expectedNext = new Date(dueDate);
    expectedNext.setDate(expectedNext.getDate() + 7);
    
    // Check if date appears in UI (format may vary)
    await expect(page.locator(`text=${expectedNext.toLocaleDateString()}`)).toBeVisible();
  });

  test('should copy tags to next instance', async ({ page }) => {
    await page.goto('/');
    
    // Create tag first
    await page.click('button:has-text("Manage Tags")');
    await page.fill('input[placeholder*="tag name"]', 'work');
    await page.click('button:has-text("Add Tag")');
    
    // Create recurring todo with tag
    await createTodo(page, {
      title: 'Daily report',
      recurrence_pattern: 'daily',
    });
    
    // Add tag to todo
    await page.click('button:has-text("Add Tag")');
    await page.selectOption('select', 'work');
    await page.click('button:has-text("Save")');
    
    // Complete todo
    await page.check('input[type="checkbox"]');
    
    // Verify new instance has the tag
    const tagCount = await page.locator('span:has-text("work")').count();
    expect(tagCount).toBeGreaterThan(0);
  });

  test('should handle "complete without recurrence"', async ({ page }) => {
    await page.goto('/');
    
    await createTodo(page, {
      title: 'One-time completion',
      recurrence_pattern: 'weekly',
    });

    // Complete without recurrence
    page.on('dialog', dialog => dialog.accept());
    await page.click('button:has-text("Complete Once")');
    
    // Should only have one instance (completed)
    const instances = await page.locator('text=One-time completion').count();
    expect(instances).toBe(1);
    
    // And it should be completed
    const completed = await page.locator('input[type="checkbox"]:checked').count();
    expect(completed).toBeGreaterThan(0);
  });

  test('should handle month-end edge case', async ({ page }) => {
    // Create monthly recurring todo on Jan 31
    await page.goto('/');
    
    await createTodo(page, {
      title: 'Monthly report',
      due_date: '2026-01-31T10:00:00+08:00',
      recurrence_pattern: 'monthly',
    });

    // Complete it
    await page.check('input[type="checkbox"]');
    
    // Next instance should be Feb 28 (2026 is not a leap year)
    await expect(page.locator('text=Feb 28')).toBeVisible();
  });
});
```

### Unit Tests

**Test File**: `lib/recurrence.test.ts`

```typescript
import { describe, it, expect } from 'vitest';
import { calculateNextMonthlyDate, calculateNextYearlyDate } from '@/lib/recurrence';

describe('calculateNextMonthlyDate', () => {
  it('should handle normal month transition', () => {
    const current = new Date('2026-01-15T10:00:00+08:00');
    const next = calculateNextMonthlyDate(current);
    
    expect(next.getMonth()).toBe(1); // February (0-indexed)
    expect(next.getDate()).toBe(15);
  });

  it('should handle Jan 31 → Feb 28', () => {
    const current = new Date('2026-01-31T10:00:00+08:00');
    const next = calculateNextMonthlyDate(current);
    
    expect(next.getMonth()).toBe(1); // February
    expect(next.getDate()).toBe(28); // 2026 is not a leap year
  });

  it('should handle Jan 31 → Feb 29 in leap year', () => {
    const current = new Date('2024-01-31T10:00:00+08:00');
    const next = calculateNextMonthlyDate(current);
    
    expect(next.getMonth()).toBe(1); // February
    expect(next.getDate()).toBe(29); // 2024 is a leap year
  });
});

describe('calculateNextYearlyDate', () => {
  it('should handle normal year transition', () => {
    const current = new Date('2026-06-15T10:00:00+08:00');
    const next = calculateNextYearlyDate(current);
    
    expect(next.getFullYear()).toBe(2027);
    expect(next.getMonth()).toBe(5); // June
    expect(next.getDate()).toBe(15);
  });

  it('should handle Feb 29 in leap year → Feb 28 in non-leap year', () => {
    const current = new Date('2024-02-29T10:00:00+08:00');
    const next = calculateNextYearlyDate(current);
    
    expect(next.getFullYear()).toBe(2025);
    expect(next.getMonth()).toBe(1); // February
    expect(next.getDate()).toBe(28);
  });

  it('should handle Feb 29 → Feb 29 across leap years', () => {
    const current = new Date('2024-02-29T10:00:00+08:00');
    const next1 = calculateNextYearlyDate(current);
    const next2 = calculateNextYearlyDate(next1);
    const next3 = calculateNextYearlyDate(next2);
    const next4 = calculateNextYearlyDate(next3);
    
    // 2024 (leap) → 2025 (Feb 28) → 2026 (Feb 28) → 2027 (Feb 28) → 2028 (leap, Feb 29)
    expect(next4.getDate()).toBe(29);
  });
});
```

## Out of Scope

### Explicitly NOT Included
- Custom recurrence intervals (every 2 weeks, every 3 days)
- Recurrence end dates ("repeat until Dec 31")
- Complex patterns (first Monday of month, last Friday, etc.)
- Bi-weekly, bi-monthly shortcuts
- Skip next occurrence feature
- Recurrence preview showing next 5 instances
- Link between recurring instances (parent-child relationship)
- Recurrence history tracking

### Deferred to Other PRPs
- Reminder offset preservation → PRP-04
- Subtask copying logic → PRP-05
- Tag relationship preservation → PRP-06
- Template creation from recurring pattern → PRP-07

## Success Metrics

### Functionality
- 100% of recurring completions create next instance correctly
- 0% duplicate instances from race conditions
- All edge cases (month-end, leap year) handled correctly

### User Adoption
- 30%+ of active users create at least one recurring todo
- 50%+ of recurring todos have due dates set
- Daily pattern used 40%, Weekly 35%, Monthly 20%, Yearly 5%

### Performance
- Next instance creation completes in < 100ms
- No performance degradation with 100+ recurring todos
- Database queries for recurrence use indexes efficiently

### Data Integrity
- 100% of recurring todos have valid recurrence_pattern values
- All copied relationships (tags, subtasks) maintain referential integrity
- Zero orphaned records from recurring operations
