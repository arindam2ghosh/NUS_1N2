# PRP-06: Tag System

## Feature Overview

Color-coded tag/label system with many-to-many relationships allowing todos to have multiple tags for organization and filtering. Tags provide visual categorization and enable powerful filtering capabilities across the todo list.

**Dependencies**: PRP-01 (Todo CRUD)  
**Depends on it**: PRP-03 (Recurring - tag copying), PRP-07 (Templates), PRP-08 (Filtering), PRP-09 (Export/Import)

## User Stories

### As a user, I want to:
1. Create custom tags with names and colors
2. Assign multiple tags to a single todo
3. See color-coded tag badges on todos for quick scanning
4. Filter todos by one or more tags
5. Rename and recolor tags (updates all tagged todos)
6. Delete unused tags
7. View tag statistics (how many todos per tag)
8. Have tags preserved when completing recurring todos

### User Personas
- **Category Organizer**: Uses tags like "work", "personal", "urgent"
- **Project Manager**: Tags todos by project: "website-redesign", "q1-goals"
- **Context Switcher**: Filters by tag to focus on specific contexts
- **Visual Learner**: Relies on color coding to identify categories quickly

## User Flow

### Creating Tags
1. User clicks "Manage Tags" button
2. Modal opens showing existing tags
3. Enters tag name: "work"
4. Selects color: Blue
5. Clicks "Create Tag"
6. Tag appears in list: [work - blue badge]

### Tagging a Todo
1. User creates/edits todo: "Prepare presentation"
2. Clicks "Add Tag" button
3. Multi-select dropdown shows: work, urgent, personal
4. Selects "work" and "urgent"
5. Todo displays two badges: [work] [urgent]

### Filtering by Tags
1. User clicks tag filter dropdown
2. Selects "work" tag
3. Todo list shows only work-tagged todos
4. Select count shows: "Showing 12 work todos"
5. Clicks "urgent" tag (adds to filter)
6. List shows todos tagged with BOTH work AND urgent
7. Clicks "Clear filters" to reset

### Editing a Tag
1. User opens "Manage Tags"
2. Clicks edit on "urgent" tag
3. Changes color from red to orange
4. All todos with "urgent" tag update to show orange badge
5. Changes name to "high-priority"
6. All references update throughout app

## Technical Requirements

### Database Schema

```sql
CREATE TABLE tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL CHECK(length(name) >= 1 AND length(name) <= 50),
  color TEXT NOT NULL CHECK(length(color) >= 1 AND length(color) <= 20),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE(user_id, name) -- User can't have duplicate tag names
);

CREATE TABLE todo_tags (
  todo_id INTEGER NOT NULL,
  tag_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (todo_id, tag_id),
  FOREIGN KEY (todo_id) REFERENCES todos(id) ON DELETE CASCADE,
  FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);

CREATE INDEX idx_tags_user_id ON tags(user_id);
CREATE INDEX idx_todo_tags_todo_id ON todo_tags(todo_id);
CREATE INDEX idx_todo_tags_tag_id ON todo_tags(tag_id);
```

### TypeScript Interfaces

```typescript
// lib/db.ts
export interface Tag {
  id: number;
  user_id: number;
  name: string;
  color: string;
  created_at: string;
  updated_at: string;
}

export interface CreateTagInput {
  user_id: number;
  name: string;
  color: string;
}

export interface UpdateTagInput {
  name?: string;
  color?: string;
}

export interface TagWithCount extends Tag {
  todo_count: number;
}

export const TAG_COLORS = [
  { name: 'Red', value: 'red', bg: 'bg-red-100', text: 'text-red-800' },
  { name: 'Orange', value: 'orange', bg: 'bg-orange-100', text: 'text-orange-800' },
  { name: 'Yellow', value: 'yellow', bg: 'bg-yellow-100', text: 'text-yellow-800' },
  { name: 'Green', value: 'green', bg: 'bg-green-100', text: 'text-green-800' },
  { name: 'Blue', value: 'blue', bg: 'bg-blue-100', text: 'text-blue-800' },
  { name: 'Indigo', value: 'indigo', bg: 'bg-indigo-100', text: 'text-indigo-800' },
  { name: 'Purple', value: 'purple', bg: 'bg-purple-100', text: 'text-purple-800' },
  { name: 'Pink', value: 'pink', bg: 'bg-pink-100', text: 'text-pink-800' },
  { name: 'Gray', value: 'gray', bg: 'bg-gray-100', text: 'text-gray-800' },
];
```

### API Endpoints

#### GET /api/tags

**Purpose**: Get all tags for authenticated user  
**Auth**: Required  

**Response 200**:
```json
{
  "tags": [
    {
      "id": 1,
      "user_id": 1,
      "name": "work",
      "color": "blue",
      "created_at": "2026-02-06T10:00:00+08:00",
      "updated_at": "2026-02-06T10:00:00+08:00"
    }
  ]
}
```

#### POST /api/tags

**Purpose**: Create a new tag  
**Auth**: Required  

**Request Body**:
```json
{
  "name": "work",
  "color": "blue"
}
```

**Validation**:
- `name`: 1-50 characters, unique per user
- `color`: Must be valid color from TAG_COLORS

**Response 201**: Created tag object

**Error Responses**:
- 400: Invalid input or duplicate name
- 401: Not authenticated

**Implementation**:
```typescript
// app/api/tags/route.ts
export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const body = await request.json();
  const { name, color } = body;

  // Validation
  if (!name || typeof name !== 'string') {
    return NextResponse.json({ error: 'Name is required' }, { status: 400 });
  }

  const trimmedName = name.trim().toLowerCase();
  if (trimmedName.length === 0 || trimmedName.length > 50) {
    return NextResponse.json(
      { error: 'Name must be between 1 and 50 characters' },
      { status: 400 }
    );
  }

  // Check for duplicate
  const existing = tagDB.getByUserIdAndName(session.userId, trimmedName);
  if (existing) {
    return NextResponse.json(
      { error: 'Tag with this name already exists' },
      { status: 400 }
    );
  }

  const validColors = TAG_COLORS.map(c => c.value);
  if (!color || !validColors.includes(color)) {
    return NextResponse.json({ error: 'Invalid color' }, { status: 400 });
  }

  const tag = tagDB.create({
    user_id: session.userId,
    name: trimmedName,
    color,
  });

  return NextResponse.json(tag, { status: 201 });
}
```

#### PUT /api/tags/[id]

**Purpose**: Update a tag (name or color)  
**Auth**: Required  

**Request Body**:
```json
{
  "name": "urgent",
  "color": "red"
}
```

**Response 200**: Updated tag object

#### DELETE /api/tags/[id]

**Purpose**: Delete a tag (CASCADE removes from todo_tags)  
**Auth**: Required  

**Response 204**: No content

#### POST /api/todos/[todoId]/tags

**Purpose**: Add a tag to a todo  
**Auth**: Required  

**Request Body**:
```json
{
  "tag_id": 1
}
```

**Response 201**: Success

**Implementation**:
```typescript
// app/api/todos/[todoId]/tags/route.ts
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
  const { tag_id } = body;

  // Verify tag belongs to user
  const tag = tagDB.getById(tag_id);
  if (!tag || tag.user_id !== session.userId) {
    return NextResponse.json({ error: 'Invalid tag' }, { status: 400 });
  }

  // Check if already tagged
  const existing = tagDB.todoHasTag(parseInt(todoId), tag_id);
  if (existing) {
    return NextResponse.json({ error: 'Todo already has this tag' }, { status: 400 });
  }

  tagDB.addToTodo(parseInt(todoId), tag_id);
  
  return NextResponse.json({ success: true }, { status: 201 });
}
```

#### DELETE /api/todos/[todoId]/tags/[tagId]

**Purpose**: Remove a tag from a todo  
**Auth**: Required  

**Response 204**: No content

#### GET /api/tags/stats

**Purpose**: Get tag statistics (todo count per tag)  
**Auth**: Required  

**Response 200**:
```json
{
  "tags": [
    {
      "id": 1,
      "name": "work",
      "color": "blue",
      "todo_count": 12
    }
  ]
}
```

### Database Operations

```typescript
// lib/db.ts
export const tagDB = {
  getById: (id: number): Tag | undefined => {
    return db.prepare('SELECT * FROM tags WHERE id = ?').get(id) as Tag | undefined;
  },

  getByUserId: (userId: number): Tag[] => {
    return db.prepare('SELECT * FROM tags WHERE user_id = ? ORDER BY name ASC')
      .all(userId) as Tag[];
  },

  getByUserIdAndName: (userId: number, name: string): Tag | undefined => {
    return db.prepare('SELECT * FROM tags WHERE user_id = ? AND name = ?')
      .get(userId, name.toLowerCase()) as Tag | undefined;
  },

  getByTodoId: (todoId: number): Tag[] => {
    return db.prepare(`
      SELECT tags.* FROM tags
      JOIN todo_tags ON tags.id = todo_tags.tag_id
      WHERE todo_tags.todo_id = ?
      ORDER BY tags.name ASC
    `).all(todoId) as Tag[];
  },

  getWithStats: (userId: number): TagWithCount[] => {
    return db.prepare(`
      SELECT 
        tags.*,
        COUNT(todo_tags.todo_id) as todo_count
      FROM tags
      LEFT JOIN todo_tags ON tags.id = todo_tags.tag_id
      WHERE tags.user_id = ?
      GROUP BY tags.id
      ORDER BY tags.name ASC
    `).all(userId) as TagWithCount[];
  },

  create: (input: CreateTagInput): Tag => {
    const now = getSingaporeNow().toISOString();
    const stmt = db.prepare(`
      INSERT INTO tags (user_id, name, color, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
    `);
    
    const result = stmt.run(
      input.user_id,
      input.name.toLowerCase(),
      input.color,
      now,
      now
    );

    return tagDB.getById(result.lastInsertRowid as number)!;
  },

  update: (id: number, input: UpdateTagInput): Tag => {
    const now = getSingaporeNow().toISOString();
    const fields: string[] = [];
    const values: any[] = [];

    if (input.name !== undefined) {
      fields.push('name = ?');
      values.push(input.name.toLowerCase());
    }
    if (input.color !== undefined) {
      fields.push('color = ?');
      values.push(input.color);
    }

    fields.push('updated_at = ?');
    values.push(now);
    values.push(id);

    const stmt = db.prepare(`UPDATE tags SET ${fields.join(', ')} WHERE id = ?`);
    stmt.run(...values);

    return tagDB.getById(id)!;
  },

  delete: (id: number): void => {
    db.prepare('DELETE FROM tags WHERE id = ?').run(id);
    // CASCADE will delete todo_tags entries
  },

  addToTodo: (todoId: number, tagId: number): void => {
    const now = getSingaporeNow().toISOString();
    db.prepare('INSERT INTO todo_tags (todo_id, tag_id, created_at) VALUES (?, ?, ?)')
      .run(todoId, tagId, now);
  },

  removeFromTodo: (todoId: number, tagId: number): void => {
    db.prepare('DELETE FROM todo_tags WHERE todo_id = ? AND tag_id = ?')
      .run(todoId, tagId);
  },

  todoHasTag: (todoId: number, tagId: number): boolean => {
    const result = db.prepare('SELECT 1 FROM todo_tags WHERE todo_id = ? AND tag_id = ?')
      .get(todoId, tagId);
    return !!result;
  },

  getTodoIdsForTag: (tagId: number): number[] => {
    const rows = db.prepare('SELECT todo_id FROM todo_tags WHERE tag_id = ?')
      .all(tagId) as { todo_id: number }[];
    return rows.map(r => r.todo_id);
  },
};
```

### UI Components

#### Tag Badge Component

```typescript
// components/TagBadge.tsx
import type { Tag } from '@/lib/db';
import { TAG_COLORS } from '@/lib/db';

interface TagBadgeProps {
  tag: Tag;
  onRemove?: () => void;
  size?: 'sm' | 'md';
}

export function TagBadge({ tag, onRemove, size = 'md' }: TagBadgeProps) {
  const colorConfig = TAG_COLORS.find(c => c.value === tag.color) || TAG_COLORS[0];
  
  const sizeClasses = {
    sm: 'px-2 py-0.5 text-xs',
    md: 'px-2.5 py-1 text-sm',
  };

  return (
    <span
      className={`
        inline-flex items-center gap-1 rounded-full font-medium
        ${colorConfig.bg} ${colorConfig.text} ${sizeClasses[size]}
      `}
    >
      {tag.name}
      {onRemove && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="hover:opacity-70"
        >
          ×
        </button>
      )}
    </span>
  );
}
```

#### Tag Manager Modal

```typescript
// components/TagManager.tsx
'use client';

import { useState } from 'react';
import type { Tag, TagWithCount } from '@/lib/db';
import { TAG_COLORS } from '@/lib/db';

interface TagManagerProps {
  isOpen: boolean;
  onClose: () => void;
  onUpdate: () => void;
}

export function TagManager({ isOpen, onClose, onUpdate }: TagManagerProps) {
  const [tags, setTags] = useState<TagWithCount[]>([]);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState('blue');
  const [editingId, setEditingId] = useState<number | null>(null);

  const fetchTags = async () => {
    const response = await fetch('/api/tags/stats');
    const data = await response.json();
    setTags(data.tags);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;

    try {
      const response = await fetch('/api/tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName.trim(), color: newColor }),
      });

      if (!response.ok) {
        const error = await response.json();
        alert(error.error);
        return;
      }

      setNewName('');
      setNewColor('blue');
      fetchTags();
      onUpdate();
    } catch (err) {
      console.error(err);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Delete this tag? It will be removed from all todos.')) return;

    try {
      const response = await fetch(`/api/tags/${id}`, { method: 'DELETE' });
      if (!response.ok) throw new Error('Failed to delete tag');

      fetchTags();
      onUpdate();
    } catch (err) {
      console.error(err);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg p-6 max-w-2xl w-full max-h-[80vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-2xl font-bold">Manage Tags</h2>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-700 text-2xl">
            ×
          </button>
        </div>

        {/* Create Form */}
        <form onSubmit={handleCreate} className="mb-6 flex gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Tag name..."
            className="flex-1 px-3 py-2 border rounded"
            maxLength={50}
          />
          <select
            value={newColor}
            onChange={(e) => setNewColor(e.target.value)}
            className="px-3 py-2 border rounded"
          >
            {TAG_COLORS.map((color) => (
              <option key={color.value} value={color.value}>
                {color.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
          >
            Create
          </button>
        </form>

        {/* Tag List */}
        <div className="space-y-2">
          {tags.map((tag) => (
            <div
              key={tag.id}
              className="flex items-center justify-between p-3 border rounded hover:bg-gray-50"
            >
              <div className="flex items-center gap-3">
                <TagBadge tag={tag} />
                <span className="text-sm text-gray-600">
                  {tag.todo_count} todo{tag.todo_count !== 1 ? 's' : ''}
                </span>
              </div>
              <button
                onClick={() => handleDelete(tag.id)}
                className="text-red-600 hover:text-red-800 text-sm"
              >
                Delete
              </button>
            </div>
          ))}
        </div>

        {tags.length === 0 && (
          <div className="text-center text-gray-500 py-8">
            No tags yet. Create one above!
          </div>
        )}
      </div>
    </div>
  );
}
```

#### Tag Selector for Todo

```typescript
// components/TagSelector.tsx
'use client';

import { useState, useEffect } from 'react';
import type { Tag } from '@/lib/db';
import { TagBadge } from './TagBadge';

interface TagSelectorProps {
  todoId: number;
  selectedTags: Tag[];
  onUpdate: () => void;
}

export function TagSelector({ todoId, selectedTags, onUpdate }: TagSelectorProps) {
  const [availableTags, setAvailableTags] = useState<Tag[]>([]);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    fetchAvailableTags();
  }, []);

  const fetchAvailableTags = async () => {
    const response = await fetch('/api/tags');
    const data = await response.json();
    setAvailableTags(data.tags);
  };

  const handleAdd = async (tagId: number) => {
    try {
      const response = await fetch(`/api/todos/${todoId}/tags`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tag_id: tagId }),
      });

      if (!response.ok) throw new Error('Failed to add tag');

      onUpdate();
      setIsOpen(false);
    } catch (err) {
      console.error(err);
    }
  };

  const handleRemove = async (tagId: number) => {
    try {
      const response = await fetch(`/api/todos/${todoId}/tags/${tagId}`, {
        method: 'DELETE',
      });

      if (!response.ok) throw new Error('Failed to remove tag');

      onUpdate();
    } catch (err) {
      console.error(err);
    }
  };

  const unselectedTags = availableTags.filter(
    (tag) => !selectedTags.find((st) => st.id === tag.id)
  );

  return (
    <div className="relative">
      <div className="flex flex-wrap gap-1 items-center">
        {selectedTags.map((tag) => (
          <TagBadge
            key={tag.id}
            tag={tag}
            onRemove={() => handleRemove(tag.id)}
            size="sm"
          />
        ))}
        
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="px-2 py-1 text-sm text-blue-600 hover:text-blue-800"
        >
          + Tag
        </button>
      </div>

      {isOpen && unselectedTags.length > 0 && (
        <div className="absolute mt-1 bg-white border rounded-lg shadow-lg p-2 z-10">
          {unselectedTags.map((tag) => (
            <button
              key={tag.id}
              onClick={() => handleAdd(tag.id)}
              className="block w-full text-left px-3 py-2 hover:bg-gray-100 rounded"
            >
              <TagBadge tag={tag} size="sm" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
```

## Edge Cases

### 1. Duplicate Tag Names
- **Scenario**: User tries to create tag "work" when it already exists
- **Handling**: UNIQUE constraint prevents duplicate, API returns 400 error
- **Test**: Verify error message: "Tag with this name already exists"

### 2. Case Sensitivity
- **Scenario**: User creates "Work" and "work" tags
- **Handling**: Names converted to lowercase, treated as duplicate
- **Test**: Verify "Work" and "work" are considered the same

### 3. Very Long Tag Names
- **Scenario**: User enters 100-character tag name
- **Handling**: Frontend limits to 50, backend validates
- **Test**: Expect 400 error when name.length > 50

### 4. Invalid Color
- **Scenario**: API receives `color: "neon-green"` (not in TAG_COLORS)
- **Handling**: Validation rejects, returns 400 error
- **Test**: Verify only predefined colors accepted

### 5. Deleting Tag Used by Many Todos
- **Scenario**: User deletes "work" tag used by 50 todos
- **Handling**: CASCADE delete removes all todo_tags entries, todos remain
- **Test**: Verify todos exist but no longer have the tag

### 6. Tagging Completed Todo
- **Scenario**: User adds tag to completed todo
- **Handling**: Allow (tags independent of completion status)
- **Test**: Verify completed todos can have tags added/removed

### 7. Filtering by Non-Existent Tag
- **Scenario**: User has filter for deleted tag in URL
- **Handling**: Gracefully show no results or clear invalid filter
- **Test**: Verify no crash when tag ID invalid

### 8. Renaming Tag
- **Scenario**: User renames "urgent" to "important"
- **Handling**: UPDATE tags SET name = 'important' WHERE id = X
- **Note**: All todo_tags relationships unchanged (use tag_id)
- **Test**: Verify all tagged todos show new name

## Acceptance Criteria

### Must Have
- [ ] User can create tags with name and color
- [ ] Tag names are unique per user (case-insensitive)
- [ ] 9 preset colors available for tags
- [ ] User can assign multiple tags to a todo
- [ ] User can remove tags from todos
- [ ] Tag badges display next to todos with correct colors
- [ ] User can edit tag name and color (updates all todos)
- [ ] User can delete tags (CASCADE removes from todos)
- [ ] Tag manager shows count of todos per tag
- [ ] Tags preserved when completing recurring todos
- [ ] Many-to-many relationship (todo can have multiple tags, tag can be on multiple todos)

### Should Have
- [ ] Tag autocomplete when typing
- [ ] Recently used tags appear first
- [ ] Drag-and-drop tags to todos
- [ ] Keyboard shortcuts for common tags
- [ ] Tag color picker (beyond presets)
- [ ] Tag descriptions/notes

### Nice to Have
- [ ] Tag hierarchies (parent-child tags)
- [ ] Tag synonyms/aliases
- [ ] Tag suggestions based on todo content
- [ ] Tag usage analytics
- [ ] Bulk tag operations

## Testing Requirements

### E2E Tests (Playwright)

**Test File**: `tests/07-tags.spec.ts`

```typescript
import { test, expect } from '@playwright/test';
import { authenticateUser, createTodo, createTag } from './helpers';

test.describe('Tag System', () => {
  test.beforeEach(async ({ page }) => {
    await authenticateUser(page);
  });

  test('should create a tag', async ({ page }) => {
    await page.goto('/');
    
    await page.click('button:has-text("Manage Tags")');
    await page.fill('input[placeholder*="Tag name"]', 'work');
    await page.selectOption('select', 'blue');
    await page.click('button:has-text("Create")');

    await expect(page.locator('text=work')).toBeVisible();
  });

  test('should prevent duplicate tag names', async ({ page }) => {
    await page.goto('/');
    
    await createTag(page, { name: 'work', color: 'blue' });
    
    // Try to create again
    page.on('dialog', dialog => dialog.accept()); // Handle alert
    await createTag(page, { name: 'work', color: 'red' });

    // Should show error
    await expect(page.locator('text=already exists')).toBeVisible();
  });

  test('should add tags to todo', async ({ page }) => {
    await page.goto('/');
    
    await createTag(page, { name: 'urgent', color: 'red' });
    await createTodo(page, { title: 'Important task' });

    await page.click('button:has-text("+ Tag")');
    await page.click('text=urgent');

    await expect(page.locator('span:has-text("urgent")')).toBeVisible();
  });

  test('should remove tag from todo', async ({ page }) => {
    await page.goto('/');
    
    await createTag(page, { name: 'work', color: 'blue' });
    const todo = await createTodo(page, { title: 'Task', tags: ['work'] });

    // Remove tag
    await page.click(`[data-todo-id="${todo.id}"] span:has-text("work") button`);

    await expect(page.locator('span:has-text("work")')).not.toBeVisible();
  });

  test('should delete tag and remove from all todos', async ({ page }) => {
    await page.goto('/');
    
    await createTag(page, { name: 'temp', color: 'gray' });
    await createTodo(page, { title: 'Task 1', tags: ['temp'] });
    await createTodo(page, { title: 'Task 2', tags: ['temp'] });

    // Delete tag
    await page.click('button:has-text("Manage Tags")');
    page.on('dialog', dialog => dialog.accept());
    await page.click('button:has-text("Delete") >> nth=0');

    // Tag should be gone from todos
    await page.click('button:has-text("Close")');
    await expect(page.locator('span:has-text("temp")')).not.toBeVisible();
  });

  test('should show tag statistics', async ({ page }) => {
    await page.goto('/');
    
    await createTag(page, { name: 'project', color: 'green' });
    await createTodo(page, { title: 'Task 1', tags: ['project'] });
    await createTodo(page, { title: 'Task 2', tags: ['project'] });

    await page.click('button:has-text("Manage Tags")');

    await expect(page.locator('text=2 todos')).toBeVisible();
  });
});
```

### Unit Tests

**Test File**: `lib/db.tags.test.ts`

```typescript
import { describe, it, expect } from 'vitest';
import { tagDB, todoDB } from '@/lib/db';

describe('tagDB', () => {
  it('should create a tag', () => {
    const tag = tagDB.create({
      user_id: 1,
      name: 'work',
      color: 'blue',
    });

    expect(tag.id).toBeDefined();
    expect(tag.name).toBe('work');
    expect(tag.color).toBe('blue');
  });

  it('should prevent duplicate tag names per user', () => {
    tagDB.create({ user_id: 1, name: 'work', color: 'blue' });

    expect(() => {
      tagDB.create({ user_id: 1, name: 'work', color: 'red' });
    }).toThrow();
  });

  it('should allow same tag name for different users', () => {
    tagDB.create({ user_id: 1, name: 'work', color: 'blue' });
    const tag2 = tagDB.create({ user_id: 2, name: 'work', color: 'red' });

    expect(tag2.id).toBeDefined();
  });

  it('should manage many-to-many relationship', () => {
    const tag1 = tagDB.create({ user_id: 1, name: 'work', color: 'blue' });
    const tag2 = tagDB.create({ user_id: 1, name: 'urgent', color: 'red' });
    const todo = todoDB.create({ user_id: 1, title: 'Task', due_date: null });

    tagDB.addToTodo(todo.id, tag1.id);
    tagDB.addToTodo(todo.id, tag2.id);

    const tags = tagDB.getByTodoId(todo.id);
    expect(tags).toHaveLength(2);
  });

  it('should CASCADE delete todo_tags when tag deleted', () => {
    const tag = tagDB.create({ user_id: 1, name: 'temp', color: 'gray' });
    const todo = todoDB.create({ user_id: 1, title: 'Task', due_date: null });
    
    tagDB.addToTodo(todo.id, tag.id);
    
    tagDB.delete(tag.id);
    
    const tags = tagDB.getByTodoId(todo.id);
    expect(tags).toHaveLength(0);
  });

  it('should get tags with todo counts', () => {
    const tag = tagDB.create({ user_id: 1, name: 'project', color: 'green' });
    const todo1 = todoDB.create({ user_id: 1, title: 'Task 1', due_date: null });
    const todo2 = todoDB.create({ user_id: 1, title: 'Task 2', due_date: null });

    tagDB.addToTodo(todo1.id, tag.id);
    tagDB.addToTodo(todo2.id, tag.id);

    const stats = tagDB.getWithStats(1);
    const projectTag = stats.find(t => t.name === 'project');
    
    expect(projectTag?.todo_count).toBe(2);
  });
});
```

## Out of Scope

### Explicitly NOT Included
- Hierarchical tags (parent-child relationships)
- Tag aliases/synonyms
- Custom colors (hex codes, beyond presets)
- Tag descriptions or metadata
- Private vs public tags
- Tag templates
- AI-suggested tags based on content

### Deferred to Other PRPs
- Tag filtering UI → PRP-08
- Tag preservation in templates → PRP-07
- Tag export/import → PRP-09
- Tag copying in recurring todos → PRP-03

## Success Metrics

### User Adoption
- 70%+ of todos have at least one tag
- Average 2.3 tags per tagged todo
- Users create 5-8 tags on average

### Data Integrity
- 100% of tag names unique per user
- 0% orphaned todo_tags entries
- CASCADE deletes work correctly 100% of time

### Performance
- Tag filter applies in < 50ms
- Tag badge rendering doesn't impact scroll
- Many-to-many queries optimized with indexes

### User Experience
- Users find tags "very helpful" for organization
- Tag colors improve task scanning speed (user study)
- < 3% error rate on tag operations
