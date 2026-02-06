# PRP-08: Search & Filtering

## Feature Overview

Real-time client-side search and advanced multi-criteria filtering system for todos. Includes text search across titles and tags, filtering by completion status, priority, tags, due dates, and recurrence patterns. Designed for performance with large todo lists (1000+ items).

**Dependencies**: PRP-01 (Todo CRUD), PRP-02 (Priority), PRP-03 (Recurring), PRP-06 (Tags)  
**Depends on it**: None

## User Stories

### As a user, I want to:
1. Search todos by title in real-time as I type
2. Search by tag names (e.g., "work" finds all work-tagged todos)
3. Filter todos by completion status (active/completed/all)
4. Filter by single or multiple priorities
5. Filter by one or more tags (AND/OR logic)
6. Filter by due date range (overdue, today, this week, custom)
7. Filter recurring vs non-recurring todos
8. Combine multiple filters (e.g., "high priority work todos due this week")
9. See count of filtered results
10. Clear all filters with one click
11. Save filter presets for quick access

### User Personas
- **Power User**: Uses complex filters like "incomplete high-priority work todos due this week"
- **Quick Searcher**: Types partial titles to find specific todos fast
- **Tag Organizer**: Filters by "project-alpha" tag to focus on one project
- **Overwhelmed Planner**: Uses filters to break down 200 todos into manageable chunks

## User Flow

### Simple Text Search
1. User has 50 todos displayed
2. Types "meeting" in search bar
3. List instantly updates to show 3 todos containing "meeting"
4. Types additional "team" → "team meeting"
5. List narrows to 1 todo: "Prepare team meeting agenda"
6. Clears search → all 50 todos reappear

### Multi-Criteria Filtering
1. User clicks "Filters" button
2. Filter panel opens with options:
   - Status: [All] Active Completed
   - Priority: [] High [] Medium [] Low
   - Tags: [work] [urgent] [personal]
   - Due: [Overdue] [Today] [This Week] [This Month] [Custom Range]
   - Recurrence: [All] Recurring Non-Recurring
3. Selects: Active + High Priority + work tag + This Week
4. List shows: "5 todos match your filters"
5. Todos instantly filter to matching 5 items
6. Clicks "Clear Filters" → back to all todos

### Advanced Search
1. User toggles "Advanced Search"
2. Search options appear:
   - Search in: [x] Titles [x] Tags [ ] Subtask titles
   - Match: (•) Contains ( ) Exact ( ) Starts with
3. Types "deploy" with "Contains" selected
4. Finds todos: "Deploy to production", "Post-deployment review", tag:"deployment"

### Saved Filters
1. User creates complex filter: High priority + work + due this week
2. Clicks "Save Filter"
3. Names it: "This Week's Work Priorities"
4. Filter saved to dropdown
5. Later, selects saved filter from dropdown
6. Complex filter reapplies instantly

## Technical Requirements

### TypeScript Interfaces

```typescript
// lib/types.ts
export type FilterStatus = 'all' | 'active' | 'completed';
export type DateFilter = 'all' | 'overdue' | 'today' | 'this-week' | 'this-month' | 'custom';
export type RecurrenceFilter = 'all' | 'recurring' | 'non-recurring';

export interface TodoFilters {
  searchQuery: string;
  status: FilterStatus;
  priorities: Priority[];
  tagIds: number[];
  tagMode: 'any' | 'all'; // OR vs AND logic
  dateFilter: DateFilter;
  customDateRange?: {
    start: string; // ISO 8601
    end: string;
  };
  recurrenceFilter: RecurrenceFilter;
}

export interface SavedFilter {
  id: string;
  name: string;
  filters: TodoFilters;
  createdAt: string;
}

export interface FilterResult {
  todos: Todo[];
  count: number;
  totalCount: number;
}
```

### Client-Side Filtering Logic

```typescript
// lib/filterUtils.ts
import { getSingaporeNow } from './timezone';
import type { Todo, Tag } from './db';
import type { TodoFilters } from './types';

export function filterTodos(
  todos: Todo[],
  filters: TodoFilters,
  todoTags: Map<number, Tag[]> // Map of todoId → tags
): Todo[] {
  let filtered = todos;

  // Status filter
  if (filters.status === 'active') {
    filtered = filtered.filter(todo => !todo.completed);
  } else if (filters.status === 'completed') {
    filtered = filtered.filter(todo => todo.completed);
  }

  // Search query (case-insensitive, matches title and tag names)
  if (filters.searchQuery.trim()) {
    const query = filters.searchQuery.toLowerCase();
    filtered = filtered.filter(todo => {
      // Search in title
      if (todo.title.toLowerCase().includes(query)) {
        return true;
      }
      
      // Search in tag names
      const tags = todoTags.get(todo.id) || [];
      return tags.some(tag => tag.name.toLowerCase().includes(query));
    });
  }

  // Priority filter
  if (filters.priorities.length > 0) {
    filtered = filtered.filter(todo => filters.priorities.includes(todo.priority));
  }

  // Tag filter
  if (filters.tagIds.length > 0) {
    filtered = filtered.filter(todo => {
      const todoTagIds = (todoTags.get(todo.id) || []).map(t => t.id);
      
      if (filters.tagMode === 'any') {
        // OR logic: todo has at least one of the selected tags
        return filters.tagIds.some(tagId => todoTagIds.includes(tagId));
      } else {
        // AND logic: todo has all selected tags
        return filters.tagIds.every(tagId => todoTagIds.includes(tagId));
      }
    });
  }

  // Date filter
  if (filters.dateFilter !== 'all') {
    const now = getSingaporeNow();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    
    filtered = filtered.filter(todo => {
      if (!todo.due_date) return false; // No due date = excluded from date filters
      
      const dueDate = new Date(todo.due_date);
      const dueDay = new Date(dueDate.getFullYear(), dueDate.getMonth(), dueDate.getDate());
      
      switch (filters.dateFilter) {
        case 'overdue':
          return dueDay < today && !todo.completed;
        
        case 'today':
          return dueDay.getTime() === today.getTime();
        
        case 'this-week': {
          const weekEnd = new Date(today);
          weekEnd.setDate(weekEnd.getDate() + 7);
          return dueDay >= today && dueDay < weekEnd;
        }
        
        case 'this-month': {
          const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);
          return dueDay >= today && dueDay <= monthEnd;
        }
        
        case 'custom':
          if (!filters.customDateRange) return false;
          const start = new Date(filters.customDateRange.start);
          const end = new Date(filters.customDateRange.end);
          return dueDate >= start && dueDate <= end;
        
        default:
          return true;
      }
    });
  }

  // Recurrence filter
  if (filters.recurrenceFilter !== 'all') {
    if (filters.recurrenceFilter === 'recurring') {
      filtered = filtered.filter(todo => !!todo.recurrence_pattern);
    } else {
      filtered = filtered.filter(todo => !todo.recurrence_pattern);
    }
  }

  return filtered;
}

export function getDefaultFilters(): TodoFilters {
  return {
    searchQuery: '',
    status: 'active',
    priorities: [],
    tagIds: [],
    tagMode: 'any',
    dateFilter: 'all',
    recurrenceFilter: 'all',
  };
}

export function isFilterActive(filters: TodoFilters): boolean {
  return (
    filters.searchQuery.trim() !== '' ||
    filters.status !== 'all' ||
    filters.priorities.length > 0 ||
    filters.tagIds.length > 0 ||
    filters.dateFilter !== 'all' ||
    filters.recurrenceFilter !== 'all'
  );
}

export function getFilterSummary(filters: TodoFilters, tags: Tag[]): string {
  const parts: string[] = [];

  if (filters.status !== 'all') {
    parts.push(filters.status);
  }

  if (filters.priorities.length > 0) {
    parts.push(filters.priorities.join(', ') + ' priority');
  }

  if (filters.tagIds.length > 0) {
    const tagNames = filters.tagIds
      .map(id => tags.find(t => t.id === id)?.name)
      .filter(Boolean)
      .join(', ');
    parts.push(`tagged: ${tagNames}`);
  }

  if (filters.dateFilter !== 'all') {
    parts.push(filters.dateFilter.replace('-', ' '));
  }

  if (filters.recurrenceFilter !== 'all') {
    parts.push(filters.recurrenceFilter);
  }

  return parts.length > 0 ? parts.join(' • ') : 'No filters';
}
```

### UI Components

#### Search Bar Component

```typescript
// components/SearchBar.tsx
'use client';

interface SearchBarProps {
  value: string;
  onChange: (query: string) => void;
  placeholder?: string;
  onClear?: () => void;
}

export function SearchBar({ value, onChange, placeholder, onClear }: SearchBarProps) {
  return (
    <div className="relative">
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder || 'Search todos...'}
        className="w-full px-4 py-2 pl-10 pr-10 border rounded-lg focus:ring-2 focus:ring-blue-500"
      />
      
      {/* Search Icon */}
      <svg
        className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
        />
      </svg>

      {/* Clear Button */}
      {value && (
        <button
          onClick={() => {
            onChange('');
            onClear?.();
          }}
          className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
        >
          ×
        </button>
      )}
    </div>
  );
}
```

#### Filter Panel Component

```typescript
// components/FilterPanel.tsx
'use client';

import { useState } from 'react';
import type { TodoFilters, FilterStatus, DateFilter, RecurrenceFilter } from '@/lib/types';
import type { Tag, Priority } from '@/lib/db';
import { TagBadge } from './TagBadge';

interface FilterPanelProps {
  filters: TodoFilters;
  availableTags: Tag[];
  onFiltersChange: (filters: TodoFilters) => void;
}

export function FilterPanel({ filters, availableTags, onFiltersChange }: FilterPanelProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  const updateFilters = (updates: Partial<TodoFilters>) => {
    onFiltersChange({ ...filters, ...updates });
  };

  const togglePriority = (priority: Priority) => {
    const priorities = filters.priorities.includes(priority)
      ? filters.priorities.filter(p => p !== priority)
      : [...filters.priorities, priority];
    updateFilters({ priorities });
  };

  const toggleTag = (tagId: number) => {
    const tagIds = filters.tagIds.includes(tagId)
      ? filters.tagIds.filter(id => id !== tagId)
      : [...filters.tagIds, tagId];
    updateFilters({ tagIds });
  };

  return (
    <div className="bg-white border rounded-lg p-4">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold">Filters</h3>
        <button
          onClick={() => setIsExpanded(!isExpanded)}
          className="text-blue-600 hover:text-blue-800 text-sm"
        >
          {isExpanded ? 'Collapse' : 'Expand'}
        </button>
      </div>

      {/* Status Filter */}
      <div className="mb-4">
        <label className="block text-sm font-medium mb-2">Status</label>
        <div className="flex gap-2">
          {(['all', 'active', 'completed'] as FilterStatus[]).map(status => (
            <button
              key={status}
              onClick={() => updateFilters({ status })}
              className={`px-3 py-1 rounded text-sm ${
                filters.status === status
                  ? 'bg-blue-600 text-white'
                  : 'bg-gray-200 hover:bg-gray-300'
              }`}
            >
              {status.charAt(0).toUpperCase() + status.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Priority Filter */}
      <div className="mb-4">
        <label className="block text-sm font-medium mb-2">Priority</label>
        <div className="flex gap-2">
          {(['high', 'medium', 'low'] as Priority[]).map(priority => (
            <label key={priority} className="inline-flex items-center">
              <input
                type="checkbox"
                checked={filters.priorities.includes(priority)}
                onChange={() => togglePriority(priority)}
                className="mr-1"
              />
              <span className="text-sm capitalize">{priority}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Tag Filter */}
      {availableTags.length > 0 && (
        <div className="mb-4">
          <div className="flex items-center justify-between mb-2">
            <label className="block text-sm font-medium">Tags</label>
            <select
              value={filters.tagMode}
              onChange={(e) => updateFilters({ tagMode: e.target.value as 'any' | 'all' })}
              className="text-xs border rounded px-2 py-1"
            >
              <option value="any">Any (OR)</option>
              <option value="all">All (AND)</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            {availableTags.map(tag => (
              <button
                key={tag.id}
                onClick={() => toggleTag(tag.id)}
                className={`inline-block ${
                  filters.tagIds.includes(tag.id) ? 'ring-2 ring-blue-500' : ''
                }`}
              >
                <TagBadge tag={tag} size="sm" />
              </button>
            ))}
          </div>
        </div>
      )}

      {isExpanded && (
        <>
          {/* Date Filter */}
          <div className="mb-4">
            <label className="block text-sm font-medium mb-2">Due Date</label>
            <select
              value={filters.dateFilter}
              onChange={(e) => updateFilters({ dateFilter: e.target.value as DateFilter })}
              className="w-full border rounded px-3 py-2"
            >
              <option value="all">All</option>
              <option value="overdue">Overdue</option>
              <option value="today">Today</option>
              <option value="this-week">This Week</option>
              <option value="this-month">This Month</option>
              <option value="custom">Custom Range</option>
            </select>

            {filters.dateFilter === 'custom' && (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={filters.customDateRange?.start || ''}
                  onChange={(e) => updateFilters({
                    customDateRange: {
                      start: e.target.value,
                      end: filters.customDateRange?.end || e.target.value,
                    }
                  })}
                  className="border rounded px-2 py-1 text-sm"
                />
                <input
                  type="date"
                  value={filters.customDateRange?.end || ''}
                  onChange={(e) => updateFilters({
                    customDateRange: {
                      start: filters.customDateRange?.start || e.target.value,
                      end: e.target.value,
                    }
                  })}
                  className="border rounded px-2 py-1 text-sm"
                />
              </div>
            )}
          </div>

          {/* Recurrence Filter */}
          <div className="mb-4">
            <label className="block text-sm font-medium mb-2">Recurrence</label>
            <div className="flex gap-2">
              {(['all', 'recurring', 'non-recurring'] as RecurrenceFilter[]).map(filter => (
                <button
                  key={filter}
                  onClick={() => updateFilters({ recurrenceFilter: filter })}
                  className={`px-3 py-1 rounded text-sm ${
                    filters.recurrenceFilter === filter
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-200 hover:bg-gray-300'
                  }`}
                >
                  {filter === 'all' ? 'All' : filter.replace('-', ' ')}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Clear Filters */}
      <button
        onClick={() => onFiltersChange(getDefaultFilters())}
        className="w-full py-2 text-sm text-blue-600 hover:text-blue-800"
      >
        Clear All Filters
      </button>
    </div>
  );
}
```

#### Filter Result Summary

```typescript
// components/FilterSummary.tsx
interface FilterSummaryProps {
  filteredCount: number;
  totalCount: number;
  filterSummary: string;
}

export function FilterSummary({ filteredCount, totalCount, filterSummary }: FilterSummaryProps) {
  return (
    <div className="flex items-center justify-between py-2 px-4 bg-gray-50 rounded">
      <span className="text-sm text-gray-700">
        Showing <strong>{filteredCount}</strong> of <strong>{totalCount}</strong> todos
      </span>
      <span className="text-sm text-gray-600">{filterSummary}</span>
    </div>
  );
}
```

#### Main Page Integration

```typescript
// app/page.tsx (relevant sections)
'use client';

import { useState, useMemo } from 'react';
import { filterTodos, getDefaultFilters, isFilterActive, getFilterSummary } from '@/lib/filterUtils';
import { SearchBar } from '@/components/SearchBar';
import { FilterPanel } from '@/components/FilterPanel';
import { FilterSummary } from '@/components/FilterSummary';

export default function TodoPage() {
  const [todos, setTodos] = useState<Todo[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [todoTags, setTodoTags] = useState<Map<number, Tag[]>>(new Map());
  const [filters, setFilters] = useState<TodoFilters>(getDefaultFilters());

  // Filter todos client-side
  const filteredTodos = useMemo(() => {
    return filterTodos(todos, filters, todoTags);
  }, [todos, filters, todoTags]);

  const filterSummary = useMemo(() => {
    return getFilterSummary(filters, tags);
  }, [filters, tags]);

  return (
    <div className="max-w-6xl mx-auto p-6">
      <h1 className="text-3xl font-bold mb-6">My Todos</h1>

      <div className="grid grid-cols-3 gap-6">
        {/* Main Content */}
        <div className="col-span-2 space-y-4">
          {/* Search Bar */}
          <SearchBar
            value={filters.searchQuery}
            onChange={(query) => setFilters({ ...filters, searchQuery: query })}
          />

          {/* Filter Summary */}
          {isFilterActive(filters) && (
            <FilterSummary
              filteredCount={filteredTodos.length}
              totalCount={todos.length}
              filterSummary={filterSummary}
            />
          )}

          {/* Todo List */}
          <div className="space-y-2">
            {filteredTodos.map(todo => (
              <TodoItem key={todo.id} todo={todo} />
            ))}
          </div>

          {filteredTodos.length === 0 && (
            <div className="text-center text-gray-500 py-12">
              No todos match your filters
            </div>
          )}
        </div>

        {/* Sidebar with Filters */}
        <div className="col-span-1">
          <FilterPanel
            filters={filters}
            availableTags={tags}
            onFiltersChange={setFilters}
          />
        </div>
      </div>
    </div>
  );
}
```

## Edge Cases

### 1. Search with No Results
- **Scenario**: User searches "xyz123" which matches nothing
- **Handling**: Show "No todos match your filters" message
- **Test**: Verify empty state appears with clear filters option

### 2. Filter Combination Excludes Everything
- **Scenario**: User filters for "completed + overdue" (impossible combination)
- **Handling**: Show 0 results, don't prevent the filter
- **Test**: Verify no crash with impossible filter combinations

### 3. Very Long Search Query
- **Scenario**: User pastes 1000-character string into search
- **Handling**: No character limit, but search still performant
- **Test**: Verify search with long query returns in < 100ms

### 4. Special Characters in Search
- **Scenario**: User searches for "todo (urgent) [high]"
- **Handling**: Literal string match, no regex interpretation
- **Test**: Verify special chars treated as literals

### 5. Case Sensitivity Edge Cases
- **Scenario**: Todo "Meeting" vs search "meeting"
- **Handling**: Case-insensitive search (convert both to lowercase)
- **Test**: Verify "MEETING", "meeting", "Meeting" all match

### 6. Tag Filter with Deleted Tag
- **Scenario**: User has filter active for tag that was just deleted
- **Handling**: Filter gracefully ignores non-existent tag ID
- **Test**: Verify no crash when filtered tag deleted

### 7. Overdue Filter on Todos Without Due Dates
- **Scenario**: User filters for "overdue", todo has no due_date
- **Handling**: Exclude todos without due dates from date filters
- **Test**: Verify todos without due_date not shown in date filters

### 8. Rapid Filter Changes
- **Scenario**: User rapidly toggles filters 10 times per second
- **Handling**: Debounce not needed (client-side filtering fast enough)
- **Test**: Verify no performance issues with rapid changes

## Acceptance Criteria

### Must Have
- [ ] Real-time search by todo title (case-insensitive)
- [ ] Search includes tag names
- [ ] Filter by status (all/active/completed)
- [ ] Filter by one or more priorities (checkbox multi-select)
- [ ] Filter by one or more tags (checkbox multi-select)
- [ ] Tag filter has AND/OR mode toggle
- [ ] Filter by due date (overdue, today, this week, this month)
- [ ] Filter by recurrence status (all/recurring/non-recurring)
- [ ] Filters combine using AND logic across categories
- [ ] Result count displayed (X of Y todos)
- [ ] Filter summary shows active filters
- [ ] Clear all filters button
- [ ] No API calls (full client-side filtering)
- [ ] Performance: filters 1000 todos in < 100ms

### Should Have
- [ ] Search highlights matching text
- [ ] Custom date range picker
- [ ] Saved filter presets
- [ ] Filter presets dropdown
- [ ] URL parameter support (shareable filtered views)
- [ ] Keyboard shortcuts for common filters
- [ ] Filter history (back/forward through filter states)

### Nice to Have
- [ ] Advanced search (regex, exact match, starts with)
- [ ] Search in subtask titles
- [ ] Fuzzy search (typo tolerance)
- [ ] Search suggestions/autocomplete
- [ ] Filter by creation date
- [ ] Filter by last modified date
- [ ] Bulk actions on filtered results

## Testing Requirements

### E2E Tests (Playwright)

**Test File**: `tests/09-search-filtering.spec.ts`

```typescript
import { test, expect } from '@playwright/test';
import { authenticateUser, createTodo, createTag } from './helpers';

test.describe('Search & Filtering', () => {
  test.beforeEach(async ({ page }) => {
    await authenticateUser(page);
  });

  test('should search todos by title', async ({ page }) => {
    await page.goto('/');
    
    await createTodo(page, { title: 'Team meeting' });
    await createTodo(page, { title: 'Client call' });
    await createTodo(page, { title: 'Team standup' });

    await page.fill('input[placeholder*="Search"]', 'team');

    await expect(page.locator('text=Team meeting')).toBeVisible();
    await expect(page.locator('text=Team standup')).toBeVisible();
    await expect(page.locator('text=Client call')).not.toBeVisible();
  });

  test('should filter by status', async ({ page }) => {
    await page.goto('/');
    
    await createTodo(page, { title: 'Active task' });
    await createTodo(page, { title: 'Completed task', completed: true });

    await page.click('button:has-text("Active")');

    await expect(page.locator('text=Active task')).toBeVisible();
    await expect(page.locator('text=Completed task')).not.toBeVisible();
  });

  test('should filter by priority', async ({ page }) => {
    await page.goto('/');
    
    await createTodo(page, { title: 'High priority', priority: 'high' });
    await createTodo(page, { title: 'Low priority', priority: 'low' });

    await page.check('input[type="checkbox"] ~ span:has-text("High")');

    await expect(page.locator('text=High priority')).toBeVisible();
    await expect(page.locator('text=Low priority')).not.toBeVisible();
  });

  test('should filter by tags', async ({ page }) => {
    await page.goto('/');
    
    await createTag(page, { name: 'work', color: 'blue' });
    await createTag(page, { name: 'personal', color: 'green' });
    
    await createTodo(page, { title: 'Work task', tags: ['work'] });
    await createTodo(page, { title: 'Personal task', tags: ['personal'] });

    await page.click('button:has(span:has-text("work"))');

    await expect(page.locator('text=Work task')).toBeVisible();
    await expect(page.locator('text=Personal task')).not.toBeVisible();
  });

  test('should show result count', async ({ page }) => {
    await page.goto('/');
    
    await createTodo(page, { title: 'Task 1' });
    await createTodo(page, { title: 'Task 2' });
    await createTodo(page, { title: 'Other' });

    await page.fill('input[placeholder*="Search"]', 'Task');

    await expect(page.locator('text=Showing 2 of 3 todos')).toBeVisible();
  });

  test('should clear all filters', async ({ page }) => {
    await page.goto('/');
    
    await createTodo(page, { title: 'High priority task', priority: 'high' });
    
    await page.check('input[type="checkbox"] ~ span:has-text("High")');
    await page.fill('input[placeholder*="Search"]', 'task');

    await page.click('button:has-text("Clear All Filters")');

    // Should show all todos again
    await expect(page.locator('input[placeholder*="Search"]')).toHaveValue('');
  });

  test('should filter by due date', async ({ page }) => {
    await page.goto('/');
    
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    await createTodo(page, { 
      title: 'Due today', 
      due_date: today.toISOString() 
    });
    await createTodo(page, { 
      title: 'Due tomorrow', 
      due_date: tomorrow.toISOString() 
    });

    await page.selectOption('select', 'today');

    await expect(page.locator('text=Due today')).toBeVisible();
    await expect(page.locator('text=Due tomorrow')).not.toBeVisible();
  });
});
```

### Performance Tests

**Test File**: `lib/filterUtils.test.ts`

```typescript
import { describe, it, expect } from 'vitest';
import { filterTodos, getDefaultFilters } from './filterUtils';
import type { Todo } from './db';

describe('filterTodos performance', () => {
  it('should filter 1000 todos in < 100ms', () => {
    // Generate 1000 test todos
    const todos: Todo[] = Array.from({ length: 1000 }, (_, i) => ({
      id: i,
      user_id: 1,
      title: `Todo ${i}`,
      completed: i % 2 === 0 ? 1 : 0,
      priority: ['high', 'medium', 'low'][i % 3] as any,
      due_date: new Date(Date.now() + i * 86400000).toISOString(),
      recurrence_pattern: null,
      reminder_minutes: null,
      last_notification_sent: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }));

    const filters = {
      ...getDefaultFilters(),
      status: 'active' as const,
      priorities: ['high' as const],
    };

    const start = performance.now();
    const filtered = filterTodos(todos, filters, new Map());
    const end = performance.now();

    expect(end - start).toBeLessThan(100);
    expect(filtered.length).toBeGreaterThan(0);
  });
});
```

## Out of Scope

### Explicitly NOT Included
- Server-side search (Elasticsearch, full-text search)
- Search history
- Fuzzy search / typo tolerance
- Search suggestions / autocomplete
- Regular expression search
- Saved searches with notifications
- Search within subtask content
- Filter by assignee (no multi-user support)

### Deferred to Other PRPs
- Export filtered results → PRP-09
- Calendar view filtering → PRP-10

## Success Metrics

### Performance
- Filter 1000 todos in < 100ms on average device
- Search response feels instant (< 50ms perceived delay)
- No UI lag when typing in search box
- Memory usage stable with large filtered datasets

### User Experience
- 80%+ of users use search at least once per week
- 60%+ of users use filters
- Average 2.5 filters combined per session
- Users find specific todo 3x faster with search vs manual scanning

### Accuracy
- 100% of todos matching search query displayed
- 0% false positives in filter results
- Tag AND vs OR logic works correctly 100% of time
- Date range filters respect timezone 100% of time

### Adoption
- Feature discoverability: 70%+ of users discover filters within first week
- Power user satisfaction: Complex filters rated "very useful"
- Search is top 3 most-used features (analytics)
