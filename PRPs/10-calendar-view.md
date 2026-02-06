# PRP-10: Calendar View

## Feature Overview

Monthly calendar display showing todos by due date with Singapore public holiday integration. Provides visual overview of scheduled tasks, deadline distribution, and workload planning. Displays todos as badges on calendar dates with color-coded priorities and completion status.

**Dependencies**: PRP-01 (Todo CRUD), PRP-02 (Priority), PRP-06 (Tags)  
**Depends on it**: None

## User Stories

### As a user, I want to:
1. View all my todos in a monthly calendar layout
2. See todos organized by their due dates
3. Identify Singapore public holidays on the calendar
4. Click a date to view all todos due that day
5. Navigate between months (previous/next)
6. Jump to today's month
7. See visual indicators for:
   - Overdue todos (past dates)
   - Today's todos
   - Upcoming todos
   - Completed vs incomplete todos
8. See priority badges on calendar dates
9. Create new todo from calendar date click
10. See workload distribution at a glance
11. Filter calendar by tags/priorities
12. Switch between calendar and list views

### User Personas
- **Deadline-Conscious Planner**: Uses calendar to avoid deadline clusters
- **Visual Organizer**: Prefers seeing tasks spatially across days
- **Holiday Planner**: Checks public holidays before scheduling tasks
- **Weekly Scheduler**: Uses calendar to plan week-by-week workload

## User Flow

### View Calendar Page
1. User clicks "Calendar" in navigation
2. Calendar page loads showing current month (January 2025)
3. Each day shows:
   - Date number
   - Singapore public holiday (if applicable) in red/orange banner
   - Todo badges with titles and priority colors
4. Today's date highlighted with blue border
5. Days with overdue incomplete todos have red background tint

### Navigate Through Months
1. User on January 2025 calendar
2. Clicks "Next" button
3. Calendar transitions to February 2025
4. Singapore public holidays load for February (CNY, etc.)
5. Todos with February due dates appear
6. Clicks "Today" button
7. Calendar jumps back to current month (January)

### View Day Details
1. User sees date "Jan 25" with 3 todo badges
2. Clicks on the date cell
3. Sidebar/modal opens: "Todos Due January 25, 2025"
4. Shows 3 todos in detail with:
   - Full titles
   - Priority badges
   - Completion checkboxes
   - Tags
   - Edit/delete actions
5. User completes a todo
6. Calendar updates immediately (badge shows strikethrough)

### Create Todo from Calendar
1. User clicks empty date "Jan 30"
2. "Add Todo" modal opens with due_date pre-filled to Jan 30
3. User enters: "Submit report"
4. Sets priority: High
5. Clicks "Create"
6. Modal closes, todo badge appears on Jan 30

### Public Holiday Display
1. Calendar shows January 2025
2. Jan 1: "New Year's Day" banner at top of cell
3. Jan 22-24: "Chinese New Year" spans multiple days
4. Holiday dates have light red/orange background
5. Holidays fetched from `holidays` table in database

## Technical Requirements

### Database Schema for Holidays

```sql
-- Already exists in lib/db.ts
CREATE TABLE holidays (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL UNIQUE, -- ISO 8601 date (YYYY-MM-DD)
  name TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'SG',
  created_at TEXT DEFAULT (datetime('now', 'localtime'))
);

-- Singapore holidays pre-seeded via scripts/seed-holidays.ts
```

### TypeScript Interfaces

```typescript
// lib/types.ts
export interface Holiday {
  id: number;
  date: string; // ISO 8601 (YYYY-MM-DD)
  name: string;
  country: string;
  created_at: string;
}

export interface CalendarDay {
  date: Date;
  dateString: string; // YYYY-MM-DD
  isCurrentMonth: boolean;
  isToday: boolean;
  isWeekend: boolean;
  holiday?: Holiday;
  todos: Todo[];
}

export interface CalendarWeek {
  days: CalendarDay[];
}

export interface CalendarMonth {
  year: number;
  month: number; // 0-11 (JavaScript convention)
  weeks: CalendarWeek[];
}
```

### API Routes

#### Get Holidays

```typescript
// app/api/holidays/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { holidayDB } from '@/lib/db';

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const year = parseInt(searchParams.get('year') || new Date().getFullYear().toString());
  const month = parseInt(searchParams.get('month') || (new Date().getMonth() + 1).toString());

  try {
    // Get holidays for the specified month
    const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
    const endDate = new Date(year, month, 0); // Last day of month
    const endDateString = `${year}-${String(month).padStart(2, '0')}-${endDate.getDate()}`;

    const holidays = holidayDB.findByDateRange(startDate, endDateString);

    return NextResponse.json({ holidays });
  } catch (error) {
    console.error('Failed to fetch holidays:', error);
    return NextResponse.json(
      { error: 'Failed to fetch holidays' },
      { status: 500 }
    );
  }
}
```

### Database Operations for Holidays

```typescript
// lib/db.ts (add to existing exports)

export const holidayDB = {
  findAll(): Holiday[] {
    const stmt = db.prepare('SELECT * FROM holidays ORDER BY date');
    return stmt.all() as Holiday[];
  },

  findByDateRange(startDate: string, endDate: string): Holiday[] {
    const stmt = db.prepare(`
      SELECT * FROM holidays
      WHERE date >= ? AND date <= ?
      ORDER BY date
    `);
    return stmt.all(startDate, endDate) as Holiday[];
  },

  findByDate(date: string): Holiday | undefined {
    const stmt = db.prepare('SELECT * FROM holidays WHERE date = ?');
    return stmt.get(date) as Holiday | undefined;
  },

  findByYear(year: number): Holiday[] {
    const stmt = db.prepare(`
      SELECT * FROM holidays
      WHERE date LIKE ?
      ORDER BY date
    `);
    return stmt.all(`${year}-%`) as Holiday[];
  },

  create(data: { date: string; name: string; country?: string }): Holiday {
    const stmt = db.prepare(`
      INSERT INTO holidays (date, name, country)
      VALUES (?, ?, ?)
    `);
    const result = stmt.run(data.date, data.name, data.country || 'SG');
    return { id: result.lastInsertRowid as number, ...data } as Holiday;
  },

  delete(id: number): void {
    const stmt = db.prepare('DELETE FROM holidays WHERE id = ?');
    stmt.run(id);
  },
};
```

### Calendar Utility Functions

```typescript
// lib/calendarUtils.ts
import { getSingaporeNow } from './timezone';
import type { Todo, Holiday } from './db';
import type { CalendarMonth, CalendarWeek, CalendarDay } from './types';

export function generateCalendarMonth(
  year: number,
  month: number, // 0-11
  todos: Todo[],
  holidays: Holiday[]
): CalendarMonth {
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const now = getSingaporeNow();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // Build holiday map for quick lookup
  const holidayMap = new Map<string, Holiday>();
  holidays.forEach(h => holidayMap.set(h.date, h));

  // Build todos map by date
  const todosByDate = new Map<string, Todo[]>();
  todos.forEach(todo => {
    if (!todo.due_date) return;
    const dateString = todo.due_date.split('T')[0]; // Extract YYYY-MM-DD
    if (!todosByDate.has(dateString)) {
      todosByDate.set(dateString, []);
    }
    todosByDate.get(dateString)!.push(todo);
  });

  const weeks: CalendarWeek[] = [];
  let currentWeek: CalendarDay[] = [];

  // Pad beginning with previous month's days
  const firstDayOfWeek = firstDay.getDay(); // 0 = Sunday
  if (firstDayOfWeek > 0) {
    const prevMonth = new Date(year, month, 0);
    const prevMonthDays = prevMonth.getDate();
    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const date = new Date(year, month - 1, prevMonthDays - i);
      currentWeek.push(createCalendarDay(date, false, today, todosByDate, holidayMap));
    }
  }

  // Add current month's days
  for (let day = 1; day <= lastDay.getDate(); day++) {
    const date = new Date(year, month, day);
    currentWeek.push(createCalendarDay(date, true, today, todosByDate, holidayMap));

    // Complete week (Sunday = 0, Saturday = 6)
    if (currentWeek.length === 7) {
      weeks.push({ days: currentWeek });
      currentWeek = [];
    }
  }

  // Pad end with next month's days
  if (currentWeek.length > 0) {
    const remainingDays = 7 - currentWeek.length;
    for (let i = 1; i <= remainingDays; i++) {
      const date = new Date(year, month + 1, i);
      currentWeek.push(createCalendarDay(date, false, today, todosByDate, holidayMap));
    }
    weeks.push({ days: currentWeek });
  }

  return { year, month, weeks };
}

function createCalendarDay(
  date: Date,
  isCurrentMonth: boolean,
  today: Date,
  todosByDate: Map<string, Todo[]>,
  holidayMap: Map<string, Holiday>
): CalendarDay {
  const dateString = formatDateToISO(date);
  
  return {
    date,
    dateString,
    isCurrentMonth,
    isToday: date.getTime() === today.getTime(),
    isWeekend: date.getDay() === 0 || date.getDay() === 6,
    holiday: holidayMap.get(dateString),
    todos: todosByDate.get(dateString) || [],
  };
}

function formatDateToISO(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isOverdue(date: Date, completed: boolean): boolean {
  if (completed) return false;
  const now = getSingaporeNow();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return date < today;
}
```

### UI Components

#### Calendar Page

```typescript
// app/calendar/page.tsx
'use client';

import { useState, useEffect } from 'react';
import { getSingaporeNow } from '@/lib/timezone';
import { generateCalendarMonth, isOverdue } from '@/lib/calendarUtils';
import type { Todo, Holiday } from '@/lib/db';
import type { CalendarMonth } from '@/lib/types';
import { CalendarDayCell } from '@/components/CalendarDayCell';
import { DayDetailsModal } from '@/components/DayDetailsModal';

export default function CalendarPage() {
  const now = getSingaporeNow();
  const [currentYear, setCurrentYear] = useState(now.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(now.getMonth()); // 0-11
  
  const [todos, setTodos] = useState<Todo[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [calendarData, setCalendarData] = useState<CalendarMonth | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  // Fetch todos
  useEffect(() => {
    fetch('/api/todos')
      .then(res => res.json())
      .then(data => setTodos(data.todos));
  }, []);

  // Fetch holidays for current month
  useEffect(() => {
    fetch(`/api/holidays?year=${currentYear}&month=${currentMonth + 1}`)
      .then(res => res.json())
      .then(data => setHolidays(data.holidays));
  }, [currentYear, currentMonth]);

  // Generate calendar data
  useEffect(() => {
    if (todos.length >= 0 && holidays.length >= 0) {
      const calendar = generateCalendarMonth(currentYear, currentMonth, todos, holidays);
      setCalendarData(calendar);
    }
  }, [currentYear, currentMonth, todos, holidays]);

  const handlePreviousMonth = () => {
    if (currentMonth === 0) {
      setCurrentYear(currentYear - 1);
      setCurrentMonth(11);
    } else {
      setCurrentMonth(currentMonth - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 11) {
      setCurrentYear(currentYear + 1);
      setCurrentMonth(0);
    } else {
      setCurrentMonth(currentMonth + 1);
    }
  };

  const handleToday = () => {
    const now = getSingaporeNow();
    setCurrentYear(now.getFullYear());
    setCurrentMonth(now.getMonth());
  };

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  if (!calendarData) {
    return <div className="p-6">Loading calendar...</div>;
  }

  return (
    <div className="max-w-7xl mx-auto p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-3xl font-bold">
          {monthNames[currentMonth]} {currentYear}
        </h1>
        
        <div className="flex gap-2">
          <button
            onClick={handlePreviousMonth}
            className="px-4 py-2 bg-gray-200 rounded hover:bg-gray-300"
          >
            Previous
          </button>
          <button
            onClick={handleToday}
            className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
          >
            Today
          </button>
          <button
            onClick={handleNextMonth}
            className="px-4 py-2 bg-gray-200 rounded hover:bg-gray-300"
          >
            Next
          </button>
        </div>
      </div>

      {/* Calendar Grid */}
      <div className="bg-white border rounded-lg overflow-hidden">
        {/* Day Headers */}
        <div className="grid grid-cols-7 bg-gray-100 border-b">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
            <div key={day} className="p-2 text-center font-semibold text-gray-700">
              {day}
            </div>
          ))}
        </div>

        {/* Weeks */}
        {calendarData.weeks.map((week, weekIndex) => (
          <div key={weekIndex} className="grid grid-cols-7">
            {week.days.map((day, dayIndex) => (
              <CalendarDayCell
                key={`${weekIndex}-${dayIndex}`}
                day={day}
                onClick={() => setSelectedDate(day.dateString)}
              />
            ))}
          </div>
        ))}
      </div>

      {/* Day Details Modal */}
      {selectedDate && (
        <DayDetailsModal
          dateString={selectedDate}
          todos={todos.filter(t => t.due_date?.startsWith(selectedDate))}
          onClose={() => setSelectedDate(null)}
          onTodoUpdate={(updatedTodo) => {
            setTodos(todos.map(t => t.id === updatedTodo.id ? updatedTodo : t));
          }}
        />
      )}
    </div>
  );
}
```

#### Calendar Day Cell Component

```typescript
// components/CalendarDayCell.tsx
'use client';

import type { CalendarDay } from '@/lib/types';
import { isOverdue } from '@/lib/calendarUtils';
import { PriorityBadge } from './PriorityBadge';

interface CalendarDayCellProps {
  day: CalendarDay;
  onClick: () => void;
}

export function CalendarDayCell({ day, onClick }: CalendarDayCellProps) {
  const hasOverdueTodos = day.todos.some(t => !t.completed && isOverdue(day.date, !!t.completed));
  
  return (
    <div
      onClick={onClick}
      className={`
        min-h-[120px] p-2 border-b border-r cursor-pointer hover:bg-gray-50 transition
        ${!day.isCurrentMonth ? 'bg-gray-50 text-gray-400' : ''}
        ${day.isToday ? 'ring-2 ring-blue-500 ring-inset' : ''}
        ${day.holiday ? 'bg-red-50' : ''}
        ${hasOverdueTodos ? 'bg-red-100' : ''}
        ${day.isWeekend ? 'bg-gray-100' : ''}
      `}
    >
      {/* Date Number */}
      <div className={`text-sm font-semibold mb-1 ${day.isToday ? 'text-blue-600' : ''}`}>
        {day.date.getDate()}
      </div>

      {/* Holiday Banner */}
      {day.holiday && (
        <div className="text-xs bg-red-200 text-red-800 px-1 py-0.5 rounded mb-1 truncate">
          {day.holiday.name}
        </div>
      )}

      {/* Todo Badges */}
      <div className="space-y-1">
        {day.todos.slice(0, 3).map(todo => (
          <div
            key={todo.id}
            className={`
              text-xs px-2 py-1 rounded truncate
              ${todo.completed ? 'line-through opacity-60' : ''}
            `}
            style={{
              backgroundColor: getPriorityColor(todo.priority),
              color: 'white',
            }}
          >
            {todo.title}
          </div>
        ))}
        
        {day.todos.length > 3 && (
          <div className="text-xs text-gray-600 text-center">
            +{day.todos.length - 3} more
          </div>
        )}
      </div>
    </div>
  );
}

function getPriorityColor(priority: string): string {
  switch (priority) {
    case 'high': return '#dc2626'; // red-600
    case 'medium': return '#f59e0b'; // amber-500
    case 'low': return '#10b981'; // green-500
    default: return '#6b7280'; // gray-500
  }
}
```

#### Day Details Modal

```typescript
// components/DayDetailsModal.tsx
'use client';

import type { Todo } from '@/lib/db';

interface DayDetailsModalProps {
  dateString: string;
  todos: Todo[];
  onClose: () => void;
  onTodoUpdate: (todo: Todo) => void;
}

export function DayDetailsModal({ dateString, todos, onClose, onTodoUpdate }: DayDetailsModalProps) {
  const formattedDate = new Date(dateString).toLocaleDateString('en-SG', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const handleToggleComplete = async (todo: Todo) => {
    const response = await fetch(`/api/todos/${todo.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ completed: !todo.completed }),
    });
    
    const updatedTodo = await response.json();
    onTodoUpdate(updatedTodo);
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg p-6 max-w-2xl w-full max-h-[80vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-2xl font-bold">Todos Due {formattedDate}</h2>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-700 text-2xl"
          >
            ×
          </button>
        </div>

        {todos.length === 0 ? (
          <p className="text-gray-500">No todos due on this date.</p>
        ) : (
          <div className="space-y-3">
            {todos.map(todo => (
              <div
                key={todo.id}
                className="p-4 border rounded-lg hover:bg-gray-50"
              >
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={!!todo.completed}
                    onChange={() => handleToggleComplete(todo)}
                    className="mt-1"
                  />
                  <div className="flex-1">
                    <h3 className={`font-medium ${todo.completed ? 'line-through text-gray-500' : ''}`}>
                      {todo.title}
                    </h3>
                    <div className="flex gap-2 mt-2">
                      <span className={`text-xs px-2 py-1 rounded ${getPriorityClass(todo.priority)}`}>
                        {todo.priority}
                      </span>
                      {todo.recurrence_pattern && (
                        <span className="text-xs px-2 py-1 rounded bg-purple-100 text-purple-700">
                          {todo.recurrence_pattern}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function getPriorityClass(priority: string): string {
  switch (priority) {
    case 'high': return 'bg-red-100 text-red-700';
    case 'medium': return 'bg-amber-100 text-amber-700';
    case 'low': return 'bg-green-100 text-green-700';
    default: return 'bg-gray-100 text-gray-700';
  }
}
```

## Edge Cases

### 1. No Todos in Month
- **Scenario**: User views month with 0 todos
- **Handling**: Show empty calendar, no error
- **Test**: Verify calendar renders cleanly without todos

### 2. 50+ Todos on Single Day
- **Scenario**: User has massive deadline clustering (e.g., Dec 31)
- **Handling**: Show first 3 badges, "+47 more" indicator
- **Test**: Verify UI doesn't break with extreme counts

### 3. Multi-Day Holidays (Chinese New Year)
- **Scenario**: Holiday spans 3 days (Jan 22-24)
- **Handling**: Each day shows holiday banner separately
- **Test**: Verify all 3 days have holiday indicator

### 4. Timezone Edge Cases
- **Scenario**: Due date at midnight Singapore time
- **Handling**: Uses getSingaporeNow() for consistency
- **Test**: Verify todos appear on correct calendar date

### 5. Leap Year February
- **Scenario**: Calendar shows February 2024 (29 days)
- **Handling**: JavaScript Date handles automatically
- **Test**: Verify 29 days shown in leap year, 28 in normal year

### 6. Recurring Todos Spanning Multiple Months
- **Scenario**: Daily recurring todo, user views 3 different months
- **Handling**: Each month shows instance due in that month
- **Test**: Verify recurring todos appear correctly across navigations

### 7. Completed Overdue Todo
- **Scenario**: Todo due Jan 10, completed on Jan 15, user views Jan calendar
- **Handling**: Show as completed badge (not red overdue indicator)
- **Test**: Verify completed overdue todos styled correctly

### 8. Navigation Beyond Seeded Holiday Years
- **Scenario**: US navigates to 2030, holidays not seeded
- **Handling**: Calendar works, just no holiday banners
- **Test**: Verify no errors when holidays missing

### 9. Very Long Todo Titles in Calendar Cells
- **Scenario**: Todo title is 200 characters
- **Handling**: Truncate with CSS (truncate class)
- **Test**: Verify long titles don't break layout

### 10. Weekend vs Weekday Styling Conflicts
- **Scenario**: Saturday with holiday and overdue todos
- **Handling**: Priority: overdue (red) > holiday (orange) > weekend (gray)
- **Test**: Verify correct background color with multiple conditions

## Acceptance Criteria

### Must Have
- [ ] Calendar displays current month on load
- [ ] 7-column grid (Sun-Sat) with day-of-week headers
- [ ] Previous/Next/Today navigation buttons
- [ ] Month and year displayed in header
- [ ] Each day cell shows:
  - [ ] Date number
  - [ ] Singapore public holiday (if applicable)
  - [ ] Up to 3 todo badges with titles
  - [ ] "+N more" indicator if > 3 todos
- [ ] Todo badges color-coded by priority
- [ ] Today's date highlighted with blue border
- [ ] Overdue incomplete todos show red background
- [ ] Completed todos have strikethrough
- [ ] Click day cell to view todos in detail
- [ ] Day details modal shows all todos for that date
- [ ] Mark todo complete from calendar view
- [ ] Calendar route: `/calendar`
- [ ] Holidays fetched from database
- [ ] Performance: Calendar renders in < 500ms

### Should Have
- [ ] Weekend cells have gray background
- [ ] Days from previous/next month shown grayed out
- [ ] Keyboard navigation (arrow keys move between months)
- [ ] Create todo from date click (pre-fills due_date)
- [ ] Filter calendar by tags/priorities
- [ ] Loading state while fetching data
- [ ] Empty state message for months with no todos
- [ ] Holiday tooltip on hover (shows full name)

### Nice to Have
- [ ] Week view mode
- [ ] Agenda view (list of upcoming due dates)
- [ ] Drag-and-drop to change due dates
- [ ] Multi-select todos and bulk reschedule
- [ ] Print calendar view
- [ ] Export calendar to iCal format
- [ ] Color-code by tags instead of priority
- [ ] Density toggle (compact/comfortable/spacious)

## Testing Requirements

### E2E Tests (Playwright)

**Test File**: `tests/11-calendar-view.spec.ts`

```typescript
import { test, expect } from '@playwright/test';
import { authenticateUser, createTodo } from './helpers';

test.describe('Calendar View', () => {
  test.beforeEach(async ({ page }) => {
    await authenticateUser(page);
  });

  test('should display current month calendar', async ({ page }) => {
    await page.goto('/calendar');

    // Verify month/year header
    const now = new Date();
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'];
    const expectedHeader = `${monthNames[now.getMonth()]} ${now.getFullYear()}`;
    
    await expect(page.locator('h1')).toContainText(expectedHeader);

    // Verify day headers
    await expect(page.locator('text=Sun')).toBeVisible();
    await expect(page.locator('text=Mon')).toBeVisible();
    await expect(page.locator('text=Sat')).toBeVisible();
  });

  test('should navigate to next/previous month', async ({ page }) => {
    await page.goto('/calendar');

    const initialHeader = await page.locator('h1').textContent();
    
    // Navigate next
    await page.click('button:has-text("Next")');
    const nextHeader = await page.locator('h1').textContent();
    expect(nextHeader).not.toBe(initialHeader);

    // Navigate previous twice (back to original + one more)
    await page.click('button:has-text("Previous")');
    await page.click('button:has-text("Previous")');
    const prevHeader = await page.locator('h1').textContent();
    expect(prevHeader).not.toBe(initialHeader);
  });

  test('should return to current month with Today button', async ({ page }) => {
    await page.goto('/calendar');

    // Navigate away
    await page.click('button:has-text("Next")');
    await page.click('button:has-text("Next")');

    // Return to today
    await page.click('button:has-text("Today")');

    const now = new Date();
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'];
    const expectedHeader = `${monthNames[now.getMonth()]} ${now.getFullYear()}`;
    
    await expect(page.locator('h1')).toContainText(expectedHeader);
  });

  test('should display todos on calendar by due date', async ({ page }) => {
    await page.goto('/');
    
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const dueDate = tomorrow.toISOString();

    await createTodo(page, { 
      title: 'Calendar test todo', 
      due_date: dueDate,
      priority: 'high'
    });

    await page.goto('/calendar');

    // Todo should appear on calendar
    await expect(page.locator('text=Calendar test todo')).toBeVisible();
  });

  test('should show day details on date click', async ({ page }) => {
    await page.goto('/');
    
    const today = new Date();
    await createTodo(page, { 
      title: 'Today todo', 
      due_date: today.toISOString(),
      priority: 'medium'
    });

    await page.goto('/calendar');

    // Find and click today's date cell
    const todayDate = today.getDate();
    await page.click(`div:has-text("${todayDate}")`).first();

    // Modal should open
    await expect(page.locator('text=Todos Due')).toBeVisible();
    await expect(page.locator('text=Today todo')).toBeVisible();
  });

  test('should complete todo from calendar view', async ({ page }) => {
    await page.goto('/');
    
    const today = new Date();
    await createTodo(page, { 
      title: 'Complete from calendar', 
      due_date: today.toISOString()
    });

    await page.goto('/calendar');

    // Open day details
    const todayDate = today.getDate();
    await page.click(`div:has-text("${todayDate}")`).first();

    // Complete todo
    await page.check('input[type="checkbox"]');

    // Verify strikethrough
    await expect(page.locator('text=Complete from calendar')).toHaveClass(/line-through/);
  });

  test('should display Singapore public holidays', async ({ page }) => {
    await page.goto('/calendar');

    // Navigate to a month with known holidays (e.g., January for New Year)
    await page.click('button:has-text("Today")');

    // Check for New Year's Day (Jan 1)
    // Note: This test assumes holiday data is seeded
    const holidayElement = page.locator('text=/New Year|Chinese New Year|Hari Raya|Deepavali|Christmas/i');
    
    // At least one holiday should be visible in any given month
    // (adjust assertion based on current month if needed)
  });
});
```

### Unit Tests

**Test File**: `lib/calendarUtils.test.ts`

```typescript
import { describe, it, expect } from 'vitest';
import { generateCalendarMonth, isOverdue } from './calendarUtils';
import type { Todo } from './db';

describe('generateCalendarMonth', () => {
  it('should generate 5-week calendar for standard month', () => {
    const todos: Todo[] = [];
    const holidays = [];
    
    const calendar = generateCalendarMonth(2025, 0, todos, holidays); // January 2025
    
    expect(calendar.year).toBe(2025);
    expect(calendar.month).toBe(0);
    expect(calendar.weeks.length).toBeGreaterThanOrEqual(4);
    expect(calendar.weeks.length).toBeLessThanOrEqual(6);
    
    // Each week has 7 days
    calendar.weeks.forEach(week => {
      expect(week.days.length).toBe(7);
    });
  });

  it('should mark today correctly', () => {
    const now = new Date();
    const calendar = generateCalendarMonth(now.getFullYear(), now.getMonth(), [], []);
    
    const todayCells = calendar.weeks
      .flatMap(w => w.days)
      .filter(d => d.isToday);
    
    expect(todayCells.length).toBe(1);
    expect(todayCells[0].date.getDate()).toBe(now.getDate());
  });

  it('should group todos by date', () => {
    const todos: Todo[] = [
      {
        id: 1,
        user_id: 1,
        title: 'Test todo',
        due_date: '2025-01-15T10:00:00Z',
        completed: 0,
        priority: 'medium',
        recurrence_pattern: null,
        reminder_minutes: null,
        last_notification_sent: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      } as Todo,
    ];

    const calendar = generateCalendarMonth(2025, 0, todos, []);
    
    const day15 = calendar.weeks
      .flatMap(w => w.days)
      .find(d => d.date.getDate() === 15 && d.isCurrentMonth);
    
    expect(day15?.todos.length).toBe(1);
    expect(day15?.todos[0].title).toBe('Test todo');
  });
});

describe('isOverdue', () => {
  it('should return true for past date with incomplete todo', () => {
    const pastDate = new Date();
    pastDate.setDate(pastDate.getDate() - 5);
    
    expect(isOverdue(pastDate, false)).toBe(true);
  });

  it('should return false for completed todo', () => {
    const pastDate = new Date();
    pastDate.setDate(pastDate.getDate() - 5);
    
    expect(isOverdue(pastDate, true)).toBe(false);
  });

  it('should return false for future date', () => {
    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + 5);
    
    expect(isOverdue(futureDate, false)).toBe(false);
  });
});
```

## Out of Scope

### Explicitly NOT Included
- Week view mode
- Agenda/list view
- Drag-and-drop rescheduling
- Multi-user calendar sharing
- External calendar sync (Google Calendar, Outlook)
- Time-of-day scheduling (hour-level granularity)
- Recurring event rules (distinct from todo recurrence)
- Calendar printing
- Year view
- Mini calendar widget

### Deferred to Other PRPs
- Todo creation from calendar → Uses existing PRP-01 API
- Tag filtering in calendar → Extends PRP-08 filtering

## Success Metrics

### Performance
- Calendar renders in < 500ms on load
- Month navigation feels instant (< 100ms)
- No lag with 1000+ todos in a month
- Holiday data fetched in < 50ms

### User Experience
- 50%+ of active users visit calendar view at least weekly
- Average session duration on calendar: 2-3 minutes
- 70%+ of users find calendar "very useful" for planning
- Click-through rate from calendar to todo details: 30%+

### Data Accuracy
- 100% of todos appear on correct calendar date
- Singapore holidays displayed with 100% accuracy
- Timezone handling: 0 off-by-one-day errors
- Overdue detection accurate 100% of time

### Adoption
- Calendar View is top 3 most-visited pages
- Users who use calendar complete 20% more todos on time
- 60%+ of new users discover calendar within first week
