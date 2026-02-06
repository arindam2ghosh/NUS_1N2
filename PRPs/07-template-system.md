# PRP-07: Template System

## Feature Overview

Reusable todo pattern system allowing users to save commonly used todo structures (with subtasks, priority, recurrence, reminders) as templates and instantiate them quickly with calculated due dates. Reduces repetitive data entry for recurring workflows.

**Dependencies**: PRP-01 (Todo CRUD), PRP-02 (Priority), PRP-03 (Recurring), PRP-04 (Reminders), PRP-05 (Subtasks)  
**Depends on it**: None

## User Stories

### As a user, I want to:
1. Save a todo with its subtasks as a template for reuse
2. Name and categorize templates ("Meeting Prep", "Project Kickoff")
3. Create a new todo from a template with one click
4. Have template set due date as offset from creation (e.g., "due in 3 days")
5. Edit template structure (title, subtasks, default priority)
6. Delete templates I no longer use
7. See how many times I've used each template
8. Have subtasks automatically created when using template

### User Personas
- **Project Manager**: Has templates for "Sprint Planning", "Quarterly Review"
- **Team Lead**: Uses "New Hire Onboarding" template with 15 subtasks
- **Consultant**: Templates for "Client Discovery", "Proposal Delivery"
- **Recurring Tasks User**: Saves templates for monthly/weekly workflows

## User Flow

### Creating a Template
1. User creates well-structured todo:
   - Title: "Weekly Team Meeting"
   - Priority: High
   - Subtasks: "Prepare agenda", "Send calendar invite", "Document decisions"
   - Reminder: 1 hour before
   - Due date offset: 2 days from now
2. Clicks "Save as Template" button
3. Modal opens: "Template Name: Weekly Team Meeting Prep"
4. Enters due date offset: "2 days"
5. Optionally adds category: "Meetings"
6. Clicks "Save Template"
7. Template saved with JSON-serialized subtasks

### Using a Template
1. User clicks "New from Template" button
2. Dropdown shows: "Weekly Team Meeting Prep", "Project Kickoff", etc.
3. Selects "Weekly Team Meeting Prep"
4. System creates new todo:
   - Title: "Weekly Team Meeting"
   - Due date: Today + 2 days
   - Priority: High
   - 3 subtasks created (incomplete)
   - Reminder: 1 hour before
5. Todo appears in list, ready to customize if needed

### Editing a Template
1. User opens "Manage Templates"
2. Clicks edit on "Project Kickoff"
3. Modal opens with current values:
   - Title: "Project Kickoff"
   - Subtasks list: editable
   - Due offset: "7 days"
   - Priority: "high"
4. User adds new subtask: "Assign project roles"
5. Changes offset to "5 days"
6. Saves template
7. Future uses reflect updated template

### Deleting a Template
1. User opens"Manage Templates"
2. Clicks delete on unused template
3. Confirmation: "Delete this template?"
4. Template removed (existing todos unaffected)

## Technical Requirements

### Database Schema

```sql
CREATE TABLE templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL CHECK(length(name) >= 1 AND length(name) <= 200),
  category TEXT CHECK(length(category) <= 50),
  title TEXT NOT NULL CHECK(length(title) >= 1 AND length(title) <= 500),
  subtasks_json TEXT, -- JSON array: [{ title: string, position: number }]
  priority TEXT DEFAULT 'medium' CHECK(priority IN ('low', 'medium', 'high')),
  recurrence_pattern TEXT CHECK(recurrence_pattern IN ('daily', 'weekly', 'monthly', 'yearly')),
  reminder_minutes INTEGER CHECK(reminder_minutes IN (15, 30, 60, 120, 1440, 2880, 10080)),
  due_date_offset_days INTEGER, -- Days from creation (can be negative for past-dated)
  usage_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX idx_templates_user_id ON templates(user_id);
CREATE INDEX idx_templates_category ON templates(user_id, category);
```

### TypeScript Interfaces

```typescript
// lib/db.ts
export interface Template {
  id: number;
  user_id: number;
  name: string;
  category: string | null;
  title: string;
  subtasks_json: string | null; // JSON string
  priority: Priority;
  recurrence_pattern: RecurrencePattern | null;
  reminder_minutes: ReminderMinutes | null;
  due_date_offset_days: number | null;
  usage_count: number;
  created_at: string;
  updated_at: string;
}

export interface TemplateSubtask {
  title: string;
  position: number;
}

export interface CreateTemplateInput {
  user_id: number;
  name: string;
  category?: string | null;
  title: string;
  subtasks?: TemplateSubtask[];
  priority?: Priority;
  recurrence_pattern?: RecurrencePattern | null;
  reminder_minutes?: ReminderMinutes | null;
  due_date_offset_days?: number | null;
}

export interface UpdateTemplateInput {
  name?: string;
  category?: string | null;
  title?: string;
  subtasks?: TemplateSubtask[];
  priority?: Priority;
  recurrence_pattern?: RecurrencePattern | null;
  reminder_minutes?: ReminderMinutes | null;
  due_date_offset_days?: number | null;
}

export interface UseTemplateResult {
  todo: Todo;
  subtasks: Subtask[];
}
```

### API Endpoints

#### GET /api/templates

**Purpose**: Get all templates for authenticated user  
**Auth**: Required  

**Response 200**:
```json
{
  "templates": [
    {
      "id": 1,
      "user_id": 1,
      "name": "Weekly Meeting Prep",
      "category": "Meetings",
      "title": "Team Weekly Meeting",
      "subtasks_json": "[{\"title\":\"Prepare agenda\",\"position\":0},{\"title\":\"Send invite\",\"position\":1}]",
      "priority": "high",
      "recurrence_pattern": null,
      "reminder_minutes": 60,
      "due_date_offset_days": 2,
      "usage_count": 15,
      "created_at": "2026-01-15T10:00:00+08:00",
      "updated_at": "2026-02-01T14:30:00+08:00"
    }
  ]
}
```

#### POST /api/templates

**Purpose**: Create a new template  
**Auth**: Required  

**Request Body**:
```json
{
  "name": "Project Kickoff",
  "category": "Projects",
  "title": "Project Kickoff Meeting",
  "subtasks": [
    { "title": "Define scope", "position": 0 },
    { "title": "Identify stakeholders", "position": 1 },
    { "title": "Set timeline", "position": 2 }
  ],
  "priority": "high",
  "reminder_minutes": 1440,
  "due_date_offset_days": 7
}
```

**Validation**:
- `name`: Required, 1-200 characters
- `title`: Required, 1-500 characters
- `subtasks`: Optional, each title 1-200 characters
- `category`: Optional, max 50 characters
- `due_date_offset_days`: Optional integer (can be negative)

**Response 201**: Created template object

**Implementation**:
```typescript
// app/api/templates/route.ts
export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const body = await request.json();
  const { name, category, title, subtasks, priority, recurrence_pattern, reminder_minutes, due_date_offset_days } = body;

  // Validation
  if (!name || typeof name !== 'string' || name.trim().length === 0) {
    return NextResponse.json({ error: 'Name is required' }, { status: 400 });
  }

  if (!title || typeof title !== 'string' || title.trim().length === 0) {
    return NextResponse.json({ error: 'Title is required' }, { status: 400 });
  }

  // Serialize subtasks to JSON
  let subtasksJson: string | null = null;
  if (subtasks && Array.isArray(subtasks)) {
    subtasksJson = JSON.stringify(subtasks);
  }

  const template = templateDB.create({
    user_id: session.userId,
    name: name.trim(),
    category: category?.trim() || null,
    title: title.trim(),
    subtasks: subtasks || [],
    priority: priority || 'medium',
    recurrence_pattern: recurrence_pattern || null,
    reminder_minutes: reminder_minutes || null,
    due_date_offset_days: due_date_offset_days ?? null,
  });

  return NextResponse.json(template, { status: 201 });
}
```

#### PUT /api/templates/[id]

**Purpose**: Update a template  
**Auth**: Required  

**Request Body**: Same as POST (all fields optional)

**Response 200**: Updated template object

#### DELETE /api/templates/[id]

**Purpose**: Delete a template  
**Auth**: Required  

**Response 204**: No content

#### POST /api/templates/[id]/use

**Purpose**: Create a todo from a template  
**Auth**: Required  

**Request Body** (optional overrides):
```json
{
  "due_date_offset_days": 5
}
```

**Response 201**:
```json
{
  "todo": {
    "id": 123,
    "title": "Team Weekly Meeting",
    "due_date": "2026-02-12T09:00:00+08:00",
    "priority": "high",
    ...
  },
  "subtasks": [
    { "id": 1, "title": "Prepare agenda", "completed": 0, ... },
    { "id": 2, "title": "Send invite", "completed": 0, ... }
  ]
}
```

**Implementation**:
```typescript
// app/api/templates/[id]/use/route.ts
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const { id } = await params;
  const template = templateDB.getById(parseInt(id));

  if (!template || template.user_id !== session.userId) {
    return NextResponse.json({ error: 'Template not found' }, { status: 404 });
  }

  const body = await request.json().catch(() => ({}));
  const offsetOverride = body.due_date_offset_days;

  // Calculate due date
  let dueDate: string | null = null;
  const offsetDays = offsetOverride ?? template.due_date_offset_days;
  
  if (offsetDays !== null) {
    const now = getSingaporeNow();
    const due = new Date(now);
    due.setDate(due.getDate() + offsetDays);
    dueDate = due.toISOString();
  }

  // Create todo from template
  const todo = todoDB.create({
    user_id: session.userId,
    title: template.title,
    due_date: dueDate,
    priority: template.priority,
    recurrence_pattern: template.recurrence_pattern,
    reminder_minutes: template.reminder_minutes,
  });

  // Create subtasks from JSON
  const subtasks: Subtask[] = [];
  if (template.subtasks_json) {
    const subtaskData: TemplateSubtask[] = JSON.parse(template.subtasks_json);
    
    for (const subtaskTemplate of subtaskData) {
      const subtask = subtaskDB.create({
        todo_id: todo.id,
        title: subtaskTemplate.title,
        position: subtaskTemplate.position,
      });
      subtasks.push(subtask);
    }
  }

  // Increment usage count
  templateDB.incrementUsage(template.id);

  return NextResponse.json({ todo, subtasks }, { status: 201 });
}
```

### Database Operations

```typescript
// lib/db.ts
export const templateDB = {
  getById: (id: number): Template | undefined => {
    return db.prepare('SELECT * FROM templates WHERE id = ?').get(id) as Template | undefined;
  },

  getByUserId: (userId: number): Template[] => {
    return db.prepare('SELECT * FROM templates WHERE user_id = ? ORDER BY name ASC')
      .all(userId) as Template[];
  },

  getByCategory: (userId: number, category: string): Template[] => {
    return db.prepare('SELECT * FROM templates WHERE user_id = ? AND category = ? ORDER BY name ASC')
      .all(userId, category) as Template[];
  },

  create: (input: CreateTemplateInput): Template => {
    const now = getSingaporeNow().toISOString();
    
    // Serialize subtasks to JSON
    const subtasksJson = input.subtasks && input.subtasks.length > 0
      ? JSON.stringify(input.subtasks)
      : null;

    const stmt = db.prepare(`
      INSERT INTO templates (
        user_id, name, category, title, subtasks_json,
        priority, recurrence_pattern, reminder_minutes,
        due_date_offset_days, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    
    const result = stmt.run(
      input.user_id,
      input.name,
      input.category || null,
      input.title,
      subtasksJson,
      input.priority || 'medium',
      input.recurrence_pattern || null,
      input.reminder_minutes || null,
      input.due_date_offset_days ?? null,
      now,
      now
    );

    return templateDB.getById(result.lastInsertRowid as number)!;
  },

  update: (id: number, input: UpdateTemplateInput): Template => {
    const now = getSingaporeNow().toISOString();
    const fields: string[] = [];
    const values: any[] = [];

    if (input.name !== undefined) {
      fields.push('name = ?');
      values.push(input.name);
    }
    if (input.category !== undefined) {
      fields.push('category = ?');
      values.push(input.category);
    }
    if (input.title !== undefined) {
      fields.push('title = ?');
      values.push(input.title);
    }
    if (input.subtasks !== undefined) {
      fields.push('subtasks_json = ?');
      values.push(input.subtasks.length > 0 ? JSON.stringify(input.subtasks) : null);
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
    if (input.due_date_offset_days !== undefined) {
      fields.push('due_date_offset_days = ?');
      values.push(input.due_date_offset_days);
    }

    fields.push('updated_at = ?');
    values.push(now);
    values.push(id);

    const stmt = db.prepare(`UPDATE templates SET ${fields.join(', ')} WHERE id = ?`);
    stmt.run(...values);

    return templateDB.getById(id)!;
  },

  delete: (id: number): void => {
    db.prepare('DELETE FROM templates WHERE id = ?').run(id);
  },

  incrementUsage: (id: number): void => {
    db.prepare('UPDATE templates SET usage_count = usage_count + 1 WHERE id = ?').run(id);
  },

  getCategories: (userId: number): string[] => {
    const rows = db.prepare(`
      SELECT DISTINCT category FROM templates 
      WHERE user_id = ? AND category IS NOT NULL 
      ORDER BY category ASC
    `).all(userId) as { category: string }[];
    
    return rows.map(r => r.category);
  },
};
```

### UI Components

#### Template Manager Component

```typescript
// components/TemplateManager.tsx
'use client';

import { useState, useEffect } from 'react';
import type { Template } from '@/lib/db';

interface TemplateManagerProps {
  isOpen: boolean;
  onClose: () => void;
  onUseTemplate: (templateId: number) => void;
}

export function TemplateManager({ isOpen, onClose, onUseTemplate }: TemplateManagerProps) {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      fetchTemplates();
    }
  }, [isOpen]);

  const fetchTemplates = async () => {
    const response = await fetch('/api/templates');
    const data = await response.json();
    setTemplates(data.templates);
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Delete this template?')) return;

    try {
      const response = await fetch(`/api/templates/${id}`, { method: 'DELETE' });
      if (!response.ok) throw new Error('Failed to delete');

      fetchTemplates();
    } catch (err) {
      console.error(err);
    }
  };

  const handleUse = (templateId: number) => {
    onUseTemplate(templateId);
    onClose();
  };

  const categories = Array.from(new Set(templates.map(t => t.category).filter(Boolean)));
  const filteredTemplates = selectedCategory
    ? templates.filter(t => t.category === selectedCategory)
    : templates;

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg p-6 max-w-3xl w-full max-h-[80vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-2xl font-bold">Templates</h2>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-700 text-2xl">
            ×
          </button>
        </div>

        {/* Category Filter */}
        {categories.length > 0 && (
          <div className="mb-4 flex gap-2">
            <button
              onClick={() => setSelectedCategory(null)}
              className={`px-3 py-1 rounded ${!selectedCategory ? 'bg-blue-600 text-white' : 'bg-gray-200'}`}
            >
              All
            </button>
            {categories.map((category) => (
              <button
                key={category}
                onClick={() => setSelectedCategory(category)}
                className={`px-3 py-1 rounded ${selectedCategory === category ? 'bg-blue-600 text-white' : 'bg-gray-200'}`}
              >
                {category}
              </button>
            ))}
          </div>
        )}

        {/* Template List */}
        <div className="space-y-3">
          {filteredTemplates.map((template) => {
            const subtasks: any[] = template.subtasks_json 
              ? JSON.parse(template.subtasks_json) 
              : [];

            return (
              <div key={template.id} className="border rounded-lg p-4 hover:shadow-md transition">
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <h3 className="font-semibold text-lg">{template.name}</h3>
                    {template.category && (
                      <span className="text-sm text-gray-600">{template.category}</span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleUse(template.id)}
                      className="px-3 py-1 bg-blue-600 text-white rounded hover:bg-blue-700 text-sm"
                    >
                      Use
                    </button>
                    <button
                      onClick={() => handleDelete(template.id)}
                      className="px-3 py-1 text-red-600 hover:text-red-800 text-sm"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                <p className="text-sm text-gray-700 mb-2">→ "{template.title}"</p>

                {subtasks.length > 0 && (
                  <div className="text-sm text-gray-600">
                    <span className="font-medium">{subtasks.length} subtasks:</span>
                    <ul className="ml-4 mt-1 list-disc">
                      {subtasks.slice(0, 3).map((st, idx) => (
                        <li key={idx}>{st.title}</li>
                      ))}
                      {subtasks.length > 3 && <li>... and {subtasks.length - 3} more</li>}
                    </ul>
                  </div>
                )}

                <div className="mt-2 flex gap-2 text-xs text-gray-500">
                  {template.due_date_offset_days !== null && (
                    <span>Due in {template.due_date_offset_days} days</span>
                  )}
                  <span>Used {template.usage_count} times</span>
                </div>
              </div>
            );
          })}
        </div>

        {filteredTemplates.length === 0 && (
          <div className="text-center text-gray-500 py-12">
            No templates yet. Create one from an existing todo!
          </div>
        )}
      </div>
    </div>
  );
}
```

#### Save as Template Button

```typescript
// In todo item component
<button
  onClick={() => handleSaveAsTemplate(todo)}
  className="text-sm text-blue-600 hover:text-blue-800"
>
  Save as Template
</button>

// Handler
const handleSaveAsTemplate = async (todo: Todo) => {
  const name = prompt('Template name:', todo.title);
  if (!name) return;

  const category = prompt('Category (optional):');
  
  // Fetch subtasks
  const subtasksResponse = await fetch(`/api/todos/${todo.id}/subtasks`);
  const { subtasks } = await subtasksResponse.json();

  // Calculate offset from current due date
  let offsetDays: number | null = null;
  if (todo.due_date) {
    const due = new Date(todo.due_date);
    const now = getSingaporeNow();
    offsetDays = Math.ceil((due.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  }

  try {
    const response = await fetch('/api/templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        category: category || null,
        title: todo.title,
        subtasks: subtasks.map((st: Subtask, idx: number) => ({
          title: st.title,
          position: idx,
        })),
        priority: todo.priority,
        recurrence_pattern: todo.recurrence_pattern,
        reminder_minutes: todo.reminder_minutes,
        due_date_offset_days: offsetDays,
      }),
    });

    if (!response.ok) throw new Error('Failed to create template');

    alert('Template saved!');
  } catch (err) {
    alert('Failed to save template');
  }
};
```

## Edge Cases

### 1. Template with No Subtasks
- **Scenario**: User saves template without subtasks
- **Handling**: `subtasks_json` = null, template still valid
- **Test**: Verify template creates todo without subtasks

### 2. Very Large Subtask List
- **Scenario**: Template has 50 subtasks
- **Handling**: JSON serialization handles any size, practical limit in UI
- **Test**: Verify 50 subtasks create correctly from template

### 3. Negative Date Offset
- **Scenario**: Template has `due_date_offset_days: -3` (3 days ago)
- **Handling**: Allow for cases like "invoice should have been sent 3 days ago"
- **Test**: Verify past due dates calculate correctly

### 4. Using Template Multiple Times Rapidly
- **Scenario**: User clicks "Use" 5 times in 2 seconds
- **Handling**: Each click creates separate todo (intentional)
- **Test**: Verify 5 todos created with independent IDs

### 5. Editing Template Doesn't Affect Existing Todos
- **Scenario**: User edits template that was used 20 times
- **Handling**: Existing todos unchanged (no relationship after creation)
- **Test**: Verify editing template doesn't modify past todos

### 6. Invalid JSON in subtasks_json
- **Scenario**: Manual DB edit creates malformed JSON
- **Handling**: Catch JSON.parse error, treat as no subtasks
- **Test**: Verify graceful fallback to empty subtasks array

### 7. Template from Recurring Todo
- **Scenario**: User saves recurring todo as template
- **Handling**: Template includes recurrence_pattern, new todos are also recurring
- **Test**: Verify created todos inherit recurrence pattern

### 8. Deleting Template While Using It
- **Scenario**: Race condition: delete template while another tab uses it
- **Handling**: Use operation references template by ID, fails gracefully if 404
- **Test**: Verify appropriate error message if template deleted

## Acceptance Criteria

### Must Have
- [ ] User can create template from any todo
- [ ] Template captures: title, priority, recurrence, reminder, due_date_offset
- [ ] Template serializes subtasks to JSON
- [ ] User can name template (required, 1-200 chars)
- [ ] User can optionally categorize template
- [ ] User can view all templates in manager UI
- [ ] User can use template to create new todo with one click
- [ ] Due date calculated from offset (days from creation)
- [ ] Subtasks automatically created from template
- [ ] Usage count increments each time template used
- [ ] User can edit template name, title, subtasks, offset
- [ ] User can delete template with confirmation

### Should Have
- [ ] Category filtering in template manager
- [ ] Template preview showing what will be created
- [ ] Recent or most-used templates shown first
- [ ] Quick access to templates from "New Todo" dropdown
- [ ] Override due date offset when using template
- [ ] Duplicate template functionality

### Nice to Have
- [ ] Share templates with other users
- [ ] Import/export templates as JSON
- [ ] Template marketplace (predefined templates)
- [ ] Template versioning (track changes)
- [ ] AI suggestions for template creation

## Testing Requirements

### E2E Tests (Playwright)

**Test File**: `tests/08-templates.spec.ts`

```typescript
import { test, expect } from '@playwright/test';
import { authenticateUser, createTodo, addSubtask } from './helpers';

test.describe('Template System', () => {
  test.beforeEach(async ({ page }) => {
    await authenticateUser(page);
  });

  test('should create template from todo', async ({ page }) => {
    await page.goto('/');
    
    await createTodo(page, { title: 'Project Setup', priority: 'high' });
    await addSubtask(page, 'Create repository');
    await addSubtask(page, 'Setup CI/CD');

    // Save as template
    await page.click('button:has-text("Save as Template")');
    page.on('dialog', dialog => dialog.accept('Project Setup Template'));
    
    await page.click('button:has-text("Manage Templates")');
    await expect(page.locator('text=Project Setup Template')).toBeVisible();
  });

  test('should create todo from template', async ({ page }) => {
    await page.goto('/');
    
    // First create a template (helper function)
    await createTemplate(page, {
      name: 'Meeting Prep',
      title: 'Team Meeting',
      subtasks: ['Send agenda', 'Book room'],
      priority: 'high',
    });

    // Use template
    await page.click('button:has-text("New from Template")');
    await page.click('text=Meeting Prep');

    // Verify todo created
    await expect(page.locator('text=Team Meeting')).toBeVisible();
    await expect(page.locator('text=Send agenda')).toBeVisible();
    await expect(page.locator('text=Book room')).toBeVisible();
  });

  test('should calculate due date from offset', async ({ page }) => {
    await page.goto('/');
    
    await createTemplate(page, {
      name: 'Weekly Report',
      title: 'Submit Weekly Report',
      due_date_offset_days: 7,
    });

    await page.click('button:has-text("New from Template")');
    await page.click('text=Weekly Report');

    // Verify due date is 7 days from now
    const expectedDate = new Date();
    expectedDate.setDate(expectedDate.getDate() + 7);
    
    await expect(page.locator(`text=${expectedDate.toLocaleDateString()}`)).toBeVisible();
  });

  test('should increment usage count', async ({ page }) => {
    await page.goto('/');
    
    await createTemplate(page, { name: 'Test Template' });

    // Use template 3 times
    for (let i = 0; i < 3; i++) {
      await page.click('button:has-text("New from Template")');
      await page.click('text=Test Template');
    }

    // Check usage count
    await page.click('button:has-text("Manage Templates")');
    await expect(page.locator('text=Used 3 times')).toBeVisible();
  });

  test('should delete template', async ({ page }) => {
    await page.goto('/');
    
    await createTemplate(page, { name: 'To Delete' });

    await page.click('button:has-text("Manage Templates")');
    page.on('dialog', dialog => dialog.accept());
    await page.click('button:has-text("Delete") >> nth=0');

    await expect(page.locator('text=To Delete')).not.toBeVisible();
  });
});
```

### Unit Tests

**Test File**: `lib/db.templates.test.ts`

```typescript
import { describe, it, expect } from 'vitest';
import { templateDB } from '@/lib/db';

describe('templateDB', () => {
  it('should create a template', () => {
    const template = templateDB.create({
      user_id: 1,
      name: 'Test Template',
      title: 'Test Todo',
      subtasks: [
        { title: 'Subtask 1', position: 0 },
        { title: 'Subtask 2', position: 1 },
      ],
      priority: 'high',
      due_date_offset_days: 5,
    });

    expect(template.id).toBeDefined();
    expect(template.name).toBe('Test Template');
    expect(template.subtasks_json).toBeDefined();
    
    const subtasks = JSON.parse(template.subtasks_json!);
    expect(subtasks).toHaveLength(2);
  });

  it('should increment usage count', () => {
    const template = templateDB.create({
      user_id: 1,
      name: 'Test',
      title: 'Todo',
      subtasks: [],
    });

    expect(template.usage_count).toBe(0);

    templateDB.incrementUsage(template.id);
    const updated = templateDB.getById(template.id);
    
    expect(updated?.usage_count).toBe(1);
  });

  it('should handle null subtasks', () => {
    const template = templateDB.create({
      user_id: 1,
      name: 'No Subtasks',
      title: 'Simple Todo',
      subtasks: [],
    });

    expect(template.subtasks_json).toBeNull();
  });

  it('should get templates by category', () => {
    templateDB.create({ user_id: 1, name: 'Work1', title: 'T1', category: 'Work', subtasks: [] });
    templateDB.create({ user_id: 1, name: 'Work2', title: 'T2', category: 'Work', subtasks: [] });
    templateDB.create({ user_id: 1, name: 'Personal1', title: 'T3', category: 'Personal', subtasks: [] });

    const workTemplates = templateDB.getByCategory(1, 'Work');
    expect(workTemplates).toHaveLength(2);
  });
});
```

## Out of Scope

### Explicitly NOT Included
- Shared/public templates
- Template marketplace or library
- Template versioning/history
- Nested templates (templates within templates)
- Template permissions or access control
- Template tags (separate from categories)
- AI-generated templates

### Deferred to Other PRPs
- Export/import of templates → PRP-09
- Tag relationships in templates (not stored in templates)

## Success Metrics

### User Adoption
- 40%+ of users create at least one template
- Average 5 templates per user who uses feature
- Templates used 2-3 times on average
- "Save as Template" clicked 20% of the time on complex todos

### Productivity Gains
- Template usage saves 60% of time vs manual creation
- Users with templates create 30% more todos
- Subtask creation from templates 90% faster than manual

### Data Quality
- 0% invalid JSON in subtasks_json field
- 100% of template usages create valid todos
- Usage counts accurate 100% of the time

### User Satisfaction
- Users rate template feature "very useful" (survey)
- Feature requested as top 3 most valuable
- Low abandonment rate (users who create template use it again)
