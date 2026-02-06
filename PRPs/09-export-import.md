# PRP-09: Export & Import

## Feature Overview

JSON-based backup and restore system for todos with complete data preservation. Allows users to export all their todos, subtasks, tags, and relationships to a JSON file, then import them back (potentially on a different device/browser). Handles ID remapping, relationship preservation, and data validation.

**Dependencies**: PRP-01 (Todo CRUD), PRP-05 (Subtasks), PRP-06 (Tags)  
**Depends on it**: None

## User Stories

### As a user, I want to:
1. Export all my todos to a JSON file with one click
2. Export filtered/selected todos only (subset export)
3. Import todos from a JSON file
4. Merge imported todos with existing ones (no duplicates)
5. Replace all todos with imported data (fresh start)
6. See preview before importing (count of todos/tags/subtasks)
7. Get validation errors if JSON format is invalid
8. Download export file with timestamped filename
9. Backup my data before major changes
10. Migrate todos to a new browser/device
11. Share todos with team (export, send file, teammate imports)

### User Personas
- **Cautious User**: Exports before bulk delete/import operations
- **Device Switcher**: Exports from laptop, imports on phone
- **Team Collaborator**: Exports project todos, shares with colleague
- **Data Hoarder**: Weekly backups of entire todo database

## User Flow

### Export All Todos
1. User has 50 todos with various tags and subtasks
2. Clicks "Export" button in menu
3. Modal opens: "Export Todos"
4. Options:
   - [x] Include completed todos
   - [x] Include tags
   - [x] Include subtasks
5. Clicks "Download JSON"
6. File downloads: `todos-export-2025-01-20.json`
7. Success message: "Exported 50 todos, 8 tags, 120 subtasks"

### Export Filtered Todos
1. User filters for "work" tag + "high priority"
2. Result: 12 todos visible
3. Clicks "Export Filtered"
4. Export includes only those 12 todos with their tags/subtasks
5. File downloads: `todos-export-work-high-2025-01-20.json`

### Import with Merge
1. User clicks "Import" button
2. File picker opens
3. Selects `todos-export-2025-01-15.json`
4. Preview shows:
   - 30 todos to import
   - 5 new tags
   - 80 subtasks
5. Options:
   - (•) Merge with existing todos
   - ( ) Replace all todos
6. Clicks "Import"
7. System remaps IDs, preserves relationships
8. Success: "Imported 30 todos, created 5 tags, 80 subtasks"
9. Todos appear in list with new IDs

### Import with Replace
1. User wants fresh start
2. Clicks "Import" → selects file
3. Preview shows 50 todos
4. Selects: "Replace all todos"
5. Warning: "This will DELETE all existing todos. Continue?"
6. Confirms deletion
7. All old data deleted, new data imported
8. Success: "Replaced all data with 50 todos"

### Import Validation Error
1. User imports malformed JSON
2. System detects: missing required fields
3. Error modal: "Invalid import file"
4. Details: "3 todos missing 'title' field"
5. Import cancelled, no data changed
6. User can fix JSON and retry

## Technical Requirements

### Export Data Structure

```typescript
// lib/types.ts
export interface ExportData {
  version: string; // "1.0" for format versioning
  exportedAt: string; // ISO 8601 timestamp
  exportedBy: string; // User email or username
  
  todos: ExportTodo[];
  tags: ExportTag[];
  todoTags: ExportTodoTag[]; // Junction table data
}

export interface ExportTodo {
  // Original ID for reference (will be remapped on import)
  originalId: number;
  
  // Core fields
  title: string;
  completed: boolean;
  priority: Priority;
  due_date: string | null;
  recurrence_pattern: RecurrencePattern | null;
  reminder_minutes: number | null;
  
  // Subtasks embedded
  subtasks: ExportSubtask[];
  
  // Metadata
  created_at: string;
  updated_at: string;
}

export interface ExportSubtask {
  title: string;
  completed: boolean;
  position: number;
}

export interface ExportTag {
  originalId: number;
  name: string;
  color: string;
}

export interface ExportTodoTag {
  todoOriginalId: number;
  tagOriginalId: number;
}

export interface ImportResult {
  success: boolean;
  todosImported: number;
  subtasksImported: number;
  tagsCreated: number;
  tagsReused: number;
  errors: string[];
}

export interface ImportOptions {
  mode: 'merge' | 'replace';
  includeCompleted: boolean;
}
```

### API Routes

#### Export Endpoint

```typescript
// app/api/todos/export/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { todoDB, subtaskDB, tagDB, todoTagDB } from '@/lib/db';
import type { ExportData, ExportTodo } from '@/lib/types';

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const includeCompleted = searchParams.get('includeCompleted') === 'true';
  const todoIds = searchParams.get('todoIds')?.split(',').map(Number);

  try {
    // Get todos
    let todos = todoDB.findByUserId(session.userId);
    
    // Filter by completion status
    if (!includeCompleted) {
      todos = todos.filter(todo => !todo.completed);
    }
    
    // Filter by specific IDs (for filtered export)
    if (todoIds && todoIds.length > 0) {
      todos = todos.filter(todo => todoIds.includes(todo.id));
    }

    // Get all tags used by these todos
    const todoIdSet = new Set(todos.map(t => t.id));
    const allTodoTags = todoTagDB.findByUserId(session.userId);
    const relevantTodoTags = allTodoTags.filter(tt => todoIdSet.has(tt.todo_id));
    
    const tagIdSet = new Set(relevantTodoTags.map(tt => tt.tag_id));
    const allTags = tagDB.findByUserId(session.userId);
    const relevantTags = allTags.filter(tag => tagIdSet.has(tag.id));

    // Build export data
    const exportData: ExportData = {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      exportedBy: session.userId.toString(), // Or user email if available
      
      todos: todos.map(todo => ({
        originalId: todo.id,
        title: todo.title,
        completed: !!todo.completed,
        priority: todo.priority,
        due_date: todo.due_date,
        recurrence_pattern: todo.recurrence_pattern,
        reminder_minutes: todo.reminder_minutes,
        subtasks: subtaskDB.findByTodoId(todo.id).map(st => ({
          title: st.title,
          completed: !!st.completed,
          position: st.position,
        })),
        created_at: todo.created_at,
        updated_at: todo.updated_at,
      })),
      
      tags: relevantTags.map(tag => ({
        originalId: tag.id,
        name: tag.name,
        color: tag.color,
      })),
      
      todoTags: relevantTodoTags.map(tt => ({
        todoOriginalId: tt.todo_id,
        tagOriginalId: tt.tag_id,
      })),
    };

    return NextResponse.json(exportData);
  } catch (error) {
    console.error('Export error:', error);
    return NextResponse.json(
      { error: 'Failed to export todos' },
      { status: 500 }
    );
  }
}
```

#### Import Endpoint

```typescript
// app/api/todos/import/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { todoDB, subtaskDB, tagDB, todoTagDB } from '@/lib/db';
import type { ExportData, ImportResult, ImportOptions } from '@/lib/types';
import { validateImportData } from '@/lib/importValidator';

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { data, options } = body as { 
      data: ExportData; 
      options: ImportOptions;
    };

    // Validate import data
    const validation = validateImportData(data);
    if (!validation.valid) {
      return NextResponse.json(
        { error: 'Invalid import data', details: validation.errors },
        { status: 400 }
      );
    }

    let result: ImportResult = {
      success: true,
      todosImported: 0,
      subtasksImported: 0,
      tagsCreated: 0,
      tagsReused: 0,
      errors: [],
    };

    // Replace mode: delete all existing data
    if (options.mode === 'replace') {
      const existingTodos = todoDB.findByUserId(session.userId);
      existingTodos.forEach(todo => todoDB.delete(todo.id));
      
      const existingTags = tagDB.findByUserId(session.userId);
      existingTags.forEach(tag => tagDB.delete(tag.id));
    }

    // Build tag mapping (original ID → new ID)
    const tagMapping = new Map<number, number>();
    const existingTags = tagDB.findByUserId(session.userId);
    
    for (const exportTag of data.tags) {
      // Check if tag already exists (by name)
      const existing = existingTags.find(t => t.name === exportTag.name);
      
      if (existing) {
        tagMapping.set(exportTag.originalId, existing.id);
        result.tagsReused++;
      } else {
        // Create new tag
        const newTag = tagDB.create({
          user_id: session.userId,
          name: exportTag.name,
          color: exportTag.color,
        });
        tagMapping.set(exportTag.originalId, newTag.id);
        result.tagsCreated++;
      }
    }

    // Build todo mapping (original ID → new ID)
    const todoMapping = new Map<number, number>();

    // Import todos
    for (const exportTodo of data.todos) {
      // Skip completed if option is false
      if (!options.includeCompleted && exportTodo.completed) {
        continue;
      }

      // Create todo
      const newTodo = todoDB.create({
        user_id: session.userId,
        title: exportTodo.title,
        completed: exportTodo.completed ? 1 : 0,
        priority: exportTodo.priority,
        due_date: exportTodo.due_date,
        recurrence_pattern: exportTodo.recurrence_pattern,
        reminder_minutes: exportTodo.reminder_minutes,
      });
      
      todoMapping.set(exportTodo.originalId, newTodo.id);
      result.todosImported++;

      // Import subtasks
      for (const exportSubtask of exportTodo.subtasks) {
        subtaskDB.create({
          todo_id: newTodo.id,
          title: exportSubtask.title,
          completed: exportSubtask.completed ? 1 : 0,
          position: exportSubtask.position,
        });
        result.subtasksImported++;
      }
    }

    // Import todo-tag relationships
    for (const todoTag of data.todoTags) {
      const newTodoId = todoMapping.get(todoTag.todoOriginalId);
      const newTagId = tagMapping.get(todoTag.tagOriginalId);
      
      if (newTodoId && newTagId) {
        // Check if relationship doesn't already exist
        const existing = todoTagDB.findByTodoId(newTodoId)
          .some(tt => tt.tag_id === newTagId);
        
        if (!existing) {
          todoTagDB.create({
            todo_id: newTodoId,
            tag_id: newTagId,
          });
        }
      }
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error('Import error:', error);
    return NextResponse.json(
      { error: 'Failed to import todos', details: error.message },
      { status: 500 }
    );
  }
}
```

### Import Validation

```typescript
// lib/importValidator.ts
import type { ExportData, Priority, RecurrencePattern } from './types';

interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateImportData(data: any): ValidationResult {
  const errors: string[] = [];

  // Check structure
  if (!data || typeof data !== 'object') {
    return { valid: false, errors: ['Invalid JSON structure'] };
  }

  // Check version
  if (!data.version || typeof data.version !== 'string') {
    errors.push('Missing or invalid version field');
  }

  // Check exportedAt
  if (!data.exportedAt || isNaN(Date.parse(data.exportedAt))) {
    errors.push('Missing or invalid exportedAt timestamp');
  }

  // Validate todos array
  if (!Array.isArray(data.todos)) {
    errors.push('Missing or invalid todos array');
  } else {
    data.todos.forEach((todo, index) => {
      validateTodo(todo, index, errors);
    });
  }

  // Validate tags array
  if (!Array.isArray(data.tags)) {
    errors.push('Missing or invalid tags array');
  } else {
    data.tags.forEach((tag, index) => {
      validateTag(tag, index, errors);
    });
  }

  // Validate todoTags array
  if (!Array.isArray(data.todoTags)) {
    errors.push('Missing or invalid todoTags array');
  } else {
    validateRelationships(data, errors);
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

function validateTodo(todo: any, index: number, errors: string[]): void {
  const prefix = `Todo ${index + 1}`;

  if (typeof todo.originalId !== 'number') {
    errors.push(`${prefix}: Missing or invalid originalId`);
  }

  if (!todo.title || typeof todo.title !== 'string') {
    errors.push(`${prefix}: Missing or invalid title`);
  }

  if (todo.title && todo.title.length > 500) {
    errors.push(`${prefix}: Title exceeds 500 characters`);
  }

  if (typeof todo.completed !== 'boolean') {
    errors.push(`${prefix}: Invalid completed value (must be boolean)`);
  }

  const validPriorities: Priority[] = ['high', 'medium', 'low'];
  if (!validPriorities.includes(todo.priority)) {
    errors.push(`${prefix}: Invalid priority (must be high/medium/low)`);
  }

  if (todo.due_date !== null && (typeof todo.due_date !== 'string' || isNaN(Date.parse(todo.due_date)))) {
    errors.push(`${prefix}: Invalid due_date format`);
  }

  const validRecurrence: (RecurrencePattern | null)[] = ['daily', 'weekly', 'monthly', 'yearly', null];
  if (todo.recurrence_pattern !== null && !validRecurrence.includes(todo.recurrence_pattern)) {
    errors.push(`${prefix}: Invalid recurrence_pattern`);
  }

  if (todo.reminder_minutes !== null && (typeof todo.reminder_minutes !== 'number' || todo.reminder_minutes < 0)) {
    errors.push(`${prefix}: Invalid reminder_minutes`);
  }

  // Validate subtasks
  if (!Array.isArray(todo.subtasks)) {
    errors.push(`${prefix}: Missing or invalid subtasks array`);
  } else {
    todo.subtasks.forEach((subtask: any, stIndex: number) => {
      validateSubtask(subtask, index, stIndex, errors);
    });
  }
}

function validateSubtask(subtask: any, todoIndex: number, subtaskIndex: number, errors: string[]): void {
  const prefix = `Todo ${todoIndex + 1}, Subtask ${subtaskIndex + 1}`;

  if (!subtask.title || typeof subtask.title !== 'string') {
    errors.push(`${prefix}: Missing or invalid title`);
  }

  if (typeof subtask.completed !== 'boolean') {
    errors.push(`${prefix}: Invalid completed value`);
  }

  if (typeof subtask.position !== 'number') {
    errors.push(`${prefix}: Invalid position value`);
  }
}

function validateTag(tag: any, index: number, errors: string[]): void {
  const prefix = `Tag ${index + 1}`;

  if (typeof tag.originalId !== 'number') {
    errors.push(`${prefix}: Missing or invalid originalId`);
  }

  if (!tag.name || typeof tag.name !== 'string') {
    errors.push(`${prefix}: Missing or invalid name`);
  }

  if (tag.name && tag.name.length > 50) {
    errors.push(`${prefix}: Name exceeds 50 characters`);
  }

  if (!tag.color || typeof tag.color !== 'string') {
    errors.push(`${prefix}: Missing or invalid color`);
  }
}

function validateRelationships(data: ExportData, errors: string[]): void {
  const todoIds = new Set(data.todos.map(t => t.originalId));
  const tagIds = new Set(data.tags.map(t => t.originalId));

  data.todoTags.forEach((tt, index) => {
    if (!todoIds.has(tt.todoOriginalId)) {
      errors.push(`TodoTag ${index + 1}: References non-existent todo ID ${tt.todoOriginalId}`);
    }
    
    if (!tagIds.has(tt.tagOriginalId)) {
      errors.push(`TodoTag ${index + 1}: References non-existent tag ID ${tt.tagOriginalId}`);
    }
  });
}
```

### UI Components

#### Export Modal

```typescript
// components/ExportModal.tsx
'use client';

import { useState } from 'react';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  filteredTodoIds?: number[]; // If provided, only export these
  totalTodos: number;
}

export function ExportModal({ isOpen, onClose, filteredTodoIds, totalTodos }: ExportModalProps) {
  const [includeCompleted, setIncludeCompleted] = useState(true);
  const [isExporting, setIsExporting] = useState(false);

  const handleExport = async () => {
    setIsExporting(true);

    try {
      // Build query params
      const params = new URLSearchParams({
        includeCompleted: includeCompleted.toString(),
      });
      
      if (filteredTodoIds) {
        params.append('todoIds', filteredTodoIds.join(','));
      }

      const response = await fetch(`/api/todos/export?${params}`);
      const data = await response.json();

      // Generate filename with timestamp
      const timestamp = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
      const filename = filteredTodoIds 
        ? `todos-export-filtered-${timestamp}.json`
        : `todos-export-${timestamp}.json`;

      // Trigger download
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);

      // Show success
      alert(`Exported ${data.todos.length} todos, ${data.tags.length} tags, ${data.todos.reduce((sum, t) => sum + t.subtasks.length, 0)} subtasks`);
      
      onClose();
    } catch (error) {
      console.error('Export failed:', error);
      alert('Export failed. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg p-6 max-w-md w-full">
        <h2 className="text-2xl font-bold mb-4">Export Todos</h2>
        
        <p className="text-gray-600 mb-4">
          {filteredTodoIds 
            ? `Export ${filteredTodoIds.length} filtered todos`
            : `Export all ${totalTodos} todos`
          }
        </p>

        <div className="space-y-3 mb-6">
          <label className="flex items-center">
            <input
              type="checkbox"
              checked={includeCompleted}
              onChange={(e) => setIncludeCompleted(e.target.checked)}
              className="mr-2"
            />
            Include completed todos
          </label>
        </div>

        <div className="flex gap-3">
          <button
            onClick={handleExport}
            disabled={isExporting}
            className="flex-1 bg-blue-600 text-white py-2 rounded hover:bg-blue-700 disabled:bg-gray-400"
          >
            {isExporting ? 'Exporting...' : 'Download JSON'}
          </button>
          <button
            onClick={onClose}
            className="flex-1 bg-gray-200 py-2 rounded hover:bg-gray-300"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
```

#### Import Modal

```typescript
// components/ImportModal.tsx
'use client';

import { useState, useRef } from 'react';
import type { ExportData, ImportResult, ImportOptions } from '@/lib/types';

interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportSuccess: () => void;
}

export function ImportModal({ isOpen, onClose, onImportSuccess }: ImportModalProps) {
  const [importData, setImportData] = useState<ExportData | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [includeCompleted, setIncludeCompleted] = useState(true);
  const [isImporting, setIsImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target?.result as string);
        setImportData(data);
        setError(null);
      } catch (err) {
        setError('Invalid JSON file');
        setImportData(null);
      }
    };
    reader.readAsText(file);
  };

  const handleImport = async () => {
    if (!importData) return;

    if (importMode === 'replace') {
      const confirmed = confirm(
        'This will DELETE all existing todos and replace them with imported data. Continue?'
      );
      if (!confirmed) return;
    }

    setIsImporting(true);
    setError(null);

    try {
      const options: ImportOptions = {
        mode: importMode,
        includeCompleted,
      };

      const response = await fetch('/api/todos/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: importData, options }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.details || 'Import failed');
      }

      const result: ImportResult = await response.json();

      alert(
        `Successfully imported:\n` +
        `- ${result.todosImported} todos\n` +
        `- ${result.subtasksImported} subtasks\n` +
        `- ${result.tagsCreated} new tags\n` +
        `- ${result.tagsReused} existing tags reused`
      );

      onImportSuccess();
      onClose();
      resetState();
    } catch (error) {
      console.error('Import failed:', error);
      setError(error.message || 'Import failed. Please check the file format.');
    } finally {
      setIsImporting(false);
    }
  };

  const resetState = () => {
    setImportData(null);
    setImportMode('merge');
    setIncludeCompleted(true);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg p-6 max-w-md w-full">
        <h2 className="text-2xl font-bold mb-4">Import Todos</h2>

        {/* File Picker */}
        <div className="mb-4">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            onChange={handleFileSelect}
            className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded file:border-0 file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
          />
        </div>

        {/* Preview */}
        {importData && (
          <div className="mb-4 p-3 bg-gray-50 rounded">
            <h3 className="font-semibold mb-2">Preview</h3>
            <ul className="text-sm text-gray-700 space-y-1">
              <li>• {importData.todos.length} todos</li>
              <li>• {importData.tags.length} tags</li>
              <li>• {importData.todos.reduce((sum, t) => sum + t.subtasks.length, 0)} subtasks</li>
              <li className="text-xs text-gray-500 mt-2">
                Exported: {new Date(importData.exportedAt).toLocaleString()}
              </li>
            </ul>
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
            {error}
          </div>
        )}

        {/* Options */}
        {importData && !error && (
          <div className="space-y-3 mb-6">
            <div>
              <label className="block font-medium mb-2 text-sm">Import Mode</label>
              <div className="space-y-2">
                <label className="flex items-center">
                  <input
                    type="radio"
                    name="importMode"
                    value="merge"
                    checked={importMode === 'merge'}
                    onChange={() => setImportMode('merge')}
                    className="mr-2"
                  />
                  Merge with existing todos
                </label>
                <label className="flex items-center">
                  <input
                    type="radio"
                    name="importMode"
                    value="replace"
                    checked={importMode === 'replace'}
                    onChange={() => setImportMode('replace')}
                    className="mr-2"
                  />
                  Replace all todos (delete existing)
                </label>
              </div>
            </div>

            <label className="flex items-center">
              <input
                type="checkbox"
                checked={includeCompleted}
                onChange={(e) => setIncludeCompleted(e.target.checked)}
                className="mr-2"
              />
              Include completed todos
            </label>
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-3">
          <button
            onClick={handleImport}
            disabled={!importData || isImporting || !!error}
            className="flex-1 bg-blue-600 text-white py-2 rounded hover:bg-blue-700 disabled:bg-gray-400"
          >
            {isImporting ? 'Importing...' : 'Import'}
          </button>
          <button
            onClick={() => {
              onClose();
              resetState();
            }}
            className="flex-1 bg-gray-200 py-2 rounded hover:bg-gray-300"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
```

## Edge Cases

### 1. Empty Export
- **Scenario**: User exports when they have 0 todos
- **Handling**: Generate valid JSON with empty arrays
- **Test**: Verify export works with empty dataset

### 2. Circular Tag References
- **Scenario**: Malformed JSON with circular todoTags references
- **Handling**: Validation detects and rejects
- **Test**: Verify circular references caught in validation

### 3. Very Large Export (10,000+ todos)
- **Scenario**: Power user exports massive dataset
- **Handling**: Stream export, chunked processing if needed
- **Test**: Verify export of 10,000 todos completes in < 10 seconds

### 4. Import Same File Twice (Merge Mode)
- **Scenario**: User imports same export file twice
- **Handling**: Creates duplicates (intentional - user may want copies)
- **Test**: Verify no errors, todos duplicated with new IDs

### 5. Import with Missing Tag References
- **Scenario**: todoTags references tag ID that doesn't exist in tags array
- **Handling**: Validation rejects with specific error
- **Test**: Verify detailed error message

### 6. Import with Future Due Dates (Timezone Issues)
- **Scenario**: Export from different timezone, due dates misaligned
- **Handling**: All dates stored as ISO 8601, timezone-agnostic
- **Test**: Verify dates preserve correctly across timezones

### 7. Malformed JSON (Extra Commas, Missing Brackets)
- **Scenario**: User manually edits export file, breaks JSON
- **Handling**: JSON.parse throws, caught with friendly error
- **Test**: Verify graceful error handling

### 8. Import During Active Operation
- **Scenario**: User starts import while otro API call in progress
- **Handling**: Import is atomic within transaction (if supported)
- **Test**: Verify no data corruption from concurrent operations

### 9. Export Filtered with No Results
- **Scenario**: User filters for specific criteria, no matches, clicks export
- **Handling**: Export 0 todos successfully
- **Test**: Verify empty export valid

### 10. Replace Mode with No Confirmation
- **Scenario**: User accidentally selects replace mode
- **Handling**: Force confirmation dialog before deletion
- **Test**: Verify confirmation required for replace mode

## Acceptance Criteria

### Must Have
- [ ] Export all todos to JSON file
- [ ] Export includes todos, subtasks, tags, and relationships
- [ ] Export filename includes timestamp (YYYY-MM-DD format)
- [ ] Import from JSON file with file picker
- [ ] Import preview shows counts before importing
- [ ] Merge mode: adds imported todos to existing
- [ ] Replace mode: deletes all existing, then imports
- [ ] Replace mode requires explicit confirmation
- [ ] ID remapping: imported todos get new IDs
- [ ] Relationship preservation: tags remain linked to correct todos
- [ ] Tag deduplication: existing tags reused by name
- [ ] Validation: rejects invalid JSON with specific errors
- [ ] Success feedback: shows counts of imported items
- [ ] Export performance: 1000 todos in < 2 seconds
- [ ] Import performance: 1000 todos in < 5 seconds

### Should Have
- [ ] Export filtered todos only (subset export)
- [ ] Option to exclude completed todos from export
- [ ] Option to exclude completed todos on import
- [ ] Export includes metadata (version, timestamp, user)
- [ ] Import validates format version compatibility
- [ ] Detailed validation errors (line number, field name)
- [ ] Progress indicator for large imports
- [ ] Undo import (backup created before replace)

### Nice to Have
- [ ] Export to CSV format
- [ ] Import from other formats (Todoist, Trello JSON)
- [ ] Scheduled automatic backups
- [ ] Cloud backup integration (Dropbox, Google Drive)
- [ ] Export with encryption (password-protected)
- [ ] Diff preview (show what will change on import)
- [ ] Selective import (choose specific todos from file)

## Testing Requirements

### E2E Tests (Playwright)

**Test File**: `tests/10-export-import.spec.ts`

```typescript
import { test, expect } from '@playwright/test';
import { authenticateUser, createTodo, createTag } from './helpers';
import * as fs from 'fs';
import * as path from 'path';

test.describe('Export & Import', () => {
  const DOWNLOADS_PATH = path.join(__dirname, '../downloads');

  test.beforeEach(async ({ page }) => {
    await authenticateUser(page);
  });

  test('should export all todos to JSON', async ({ page }) => {
    await page.goto('/');
    
    // Create test data
    await createTodo(page, { title: 'Export test 1', priority: 'high' });
    await createTodo(page, { title: 'Export test 2', priority: 'low' });
    await createTag(page, { name: 'export-tag', color: 'blue' });

    // Trigger export
    const downloadPromise = page.waitForEvent('download');
    await page.click('button:has-text("Export")');
    await page.click('button:has-text("Download JSON")');

    const download = await downloadPromise;
    const downloadPath = path.join(DOWNLOADS_PATH, download.suggestedFilename());
    await download.saveAs(downloadPath);

    // Verify file contents
    const contents = fs.readFileSync(downloadPath, 'utf-8');
    const data = JSON.parse(contents);

    expect(data.version).toBe('1.0');
    expect(data.todos.length).toBeGreaterThanOrEqual(2);
    expect(data.todos[0]).toHaveProperty('title');
    expect(data.todos[0]).toHaveProperty('priority');
  });

  test('should import todos from JSON (merge mode)', async ({ page }) => {
    await page.goto('/');
    
    // Create import file
    const importData = {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      exportedBy: 'test@example.com',
      todos: [
        {
          originalId: 1,
          title: 'Imported todo',
          completed: false,
          priority: 'medium',
          due_date: null,
          recurrence_pattern: null,
          reminder_minutes: null,
          subtasks: [],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ],
      tags: [],
      todoTags: [],
    };

    const importPath = path.join(DOWNLOADS_PATH, 'test-import.json');
    fs.writeFileSync(importPath, JSON.stringify(importData, null, 2));

    // Import file
    await page.click('button:has-text("Import")');
    await page.setInputFiles('input[type="file"]', importPath);
    
    // Verify preview
    await expect(page.locator('text=1 todos')).toBeVisible();
    
    // Confirm import
    await page.check('input[value="merge"]');
    await page.click('button:has-text("Import")');

    // Verify success
    await expect(page.locator('text=Imported todo')).toBeVisible();
  });

  test('should validate invalid import data', async ({ page }) => {
    await page.goto('/');
    
    // Create invalid import file (missing title)
    const invalidData = {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      exportedBy: 'test@example.com',
      todos: [
        {
          originalId: 1,
          // Missing title field
          completed: false,
          priority: 'medium',
        },
      ],
      tags: [],
      todoTags: [],
    };

    const importPath = path.join(DOWNLOADS_PATH, 'invalid-import.json');
    fs.writeFileSync(importPath, JSON.stringify(invalidData, null, 2));

    // Attempt import
    await page.click('button:has-text("Import")');
    await page.setInputFiles('input[type="file"]', importPath);
    await page.click('button:has-text("Import")');

    // Verify error
    await expect(page.locator('text=/Invalid import|Missing.*title/i')).toBeVisible();
  });

  test('should replace all todos with imported data', async ({ page }) => {
    await page.goto('/');
    
    // Create existing todo
    await createTodo(page, { title: 'Will be replaced' });

    // Import with replace mode
    const importData = {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      exportedBy: 'test@example.com',
      todos: [
        {
          originalId: 1,
          title: 'New todo after replace',
          completed: false,
          priority: 'high',
          due_date: null,
          recurrence_pattern: null,
          reminder_minutes: null,
          subtasks: [],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ],
      tags: [],
      todoTags: [],
    };

    const importPath = path.join(DOWNLOADS_PATH, 'replace-import.json');
    fs.writeFileSync(importPath, JSON.stringify(importData, null, 2));

    await page.click('button:has-text("Import")');
    await page.setInputFiles('input[type="file"]', importPath);
    await page.check('input[value="replace"]');
    
    // Handle confirmation dialog
    page.on('dialog', dialog => dialog.accept());
    await page.click('button:has-text("Import")');

    // Verify old todo gone, new todo present
    await expect(page.locator('text=Will be replaced')).not.toBeVisible();
    await expect(page.locator('text=New todo after replace')).toBeVisible();
  });
});
```

### Unit Tests

**Test File**: `lib/importValidator.test.ts`

```typescript
import { describe, it, expect } from 'vitest';
import { validateImportData } from './importValidator';

describe('validateImportData', () => {
  it('should accept valid import data', () => {
    const data = {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      exportedBy: 'user@example.com',
      todos: [{
        originalId: 1,
        title: 'Test todo',
        completed: false,
        priority: 'medium',
        due_date: null,
        recurrence_pattern: null,
        reminder_minutes: null,
        subtasks: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }],
      tags: [],
      todoTags: [],
    };

    const result = validateImportData(data);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('should reject todo with missing title', () => {
    const data = {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      exportedBy: 'user@example.com',
      todos: [{
        originalId: 1,
        // Missing title
        completed: false,
        priority: 'medium',
      }],
      tags: [],
      todoTags: [],
    };

    const result = validateImportData(data);
    expect(result.valid).toBe(false);
    expect(result.errors.some(e => e.includes('title'))).toBe(true);
  });

  it('should reject invalid priority', () => {
    const data = {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      exportedBy: 'user@example.com',
      todos: [{
        originalId: 1,
        title: 'Test',
        completed: false,
        priority: 'urgent', // Invalid priority
        due_date: null,
        recurrence_pattern: null,
        reminder_minutes: null,
        subtasks: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }],
      tags: [],
      todoTags: [],
    };

    const result = validateImportData(data);
    expect(result.valid).toBe(false);
    expect(result.errors.some(e => e.includes('priority'))).toBe(true);
  });
});
```

## Out of Scope

### Explicitly NOT Included
- Export to CSV, Excel, or other formats
- Import from other todo apps (Todoist, Trello, Asana)
- Cloud synchronization
- Automatic scheduled backups
- Encryption of export files
- Compression of large exports
- Resume interrupted imports
- Partial/selective import (choose specific todos)

### Deferred to Other PRPs
- Multi-user collaboration (requires user management)
- Version control / history (requires audit log)

## Success Metrics

### Performance
- Export 1000 todos in < 2 seconds
- Import 1000 todos in < 5 seconds
- Validation of 1000-todo import in < 1 second
- File size: ~1KB per 10 todos (with reasonable data)

### Data Integrity
- 100% of relationships preserved (todos ↔ tags)
- 100% of subtasks linked to correct parent todo
- 0% data loss during export/import cycle
- ID remapping works 100% of time without conflicts

### User Experience
- Export file downloads successfully 100% of time
- Import validation catches 100% of format errors
- Replace mode confirmation prevents accidental deletions
- Clear error messages for validation failures

### Adoption
- 40%+ of users export at least once (backup behavior)
- 20%+ of users import (switching devices or restoring)
- 95%+ success rate for valid imports
- Average time to complete import: < 30 seconds
