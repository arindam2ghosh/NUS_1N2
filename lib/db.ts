// lib/db.ts - Single source of truth for all database operations
import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

// Type definitions
export type Priority = 'high' | 'medium' | 'low';
export type RecurrencePattern = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface User {
  id: number;
  email: string;
  created_at: string;
  updated_at: string;
}

export interface Authenticator {
  id: number;
  user_id: number;
  credential_id: string;
  public_key: string;
  counter: number;
  transports: string | null;
  created_at: string;
  last_used_at: string | null;
}

export interface Todo {
  id: number;
  user_id: number;
  title: string;
  completed: number;
  priority: Priority;
  due_date: string | null;
  recurrence_pattern: RecurrencePattern | null;
  reminder_minutes: number | null;
  last_notification_sent: string | null;
  created_at: string;
  updated_at: string;
}

export interface Subtask {
  id: number;
  todo_id: number;
  title: string;
  completed: number;
  position: number;
  created_at: string;
}

export interface Tag {
  id: number;
  user_id: number;
  name: string;
  color: string;
  created_at: string;
}

export interface TodoTag {
  id: number;
  todo_id: number;
  tag_id: number;
  created_at: string;
}

export interface Template {
  id: number;
  user_id: number;
  name: string;
  description: string | null;
  title_template: string;
  priority: Priority;
  due_date_offset_days: number | null;
  reminder_minutes: number | null;
  recurrence_pattern: RecurrencePattern | null;
  subtasks_json: string | null;
  usage_count: number;
  created_at: string;
  updated_at: string;
}

export interface Holiday {
  id: number;
  date: string;
  name: string;
  country: string;
  created_at: string;
}

// Initialize database
// Use environment variable for Docker, or default to project root
const dbPath = process.env.DATABASE_PATH || path.join(process.cwd(), 'todos.db');

// Ensure directory exists for the database file
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Create tables
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS authenticators (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    credential_id TEXT UNIQUE NOT NULL,
    public_key TEXT NOT NULL,
    counter INTEGER NOT NULL DEFAULT 0,
    transports TEXT,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    last_used_at TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS todos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    completed INTEGER DEFAULT 0,
    priority TEXT DEFAULT 'medium' CHECK(priority IN ('high', 'medium', 'low')),
    due_date TEXT,
    recurrence_pattern TEXT CHECK(recurrence_pattern IN ('daily', 'weekly', 'monthly', 'yearly')),
    reminder_minutes INTEGER,
    last_notification_sent TEXT,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS subtasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    todo_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    completed INTEGER DEFAULT 0,
    position INTEGER NOT NULL,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (todo_id) REFERENCES todos(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(user_id, name)
  );

  CREATE TABLE IF NOT EXISTS todo_tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    todo_id INTEGER NOT NULL,
    tag_id INTEGER NOT NULL,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (todo_id) REFERENCES todos(id) ON DELETE CASCADE,
    FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE,
    UNIQUE(todo_id, tag_id)
  );

  CREATE TABLE IF NOT EXISTS templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    title_template TEXT NOT NULL,
    priority TEXT DEFAULT 'medium' CHECK(priority IN ('high', 'medium', 'low')),
    due_date_offset_days INTEGER,
    reminder_minutes INTEGER,
    recurrence_pattern TEXT CHECK(recurrence_pattern IN ('daily', 'weekly', 'monthly', 'yearly')),
    subtasks_json TEXT,
    usage_count INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS holidays (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    country TEXT NOT NULL DEFAULT 'SG',
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE INDEX IF NOT EXISTS idx_todos_user_id ON todos(user_id);
  CREATE INDEX IF NOT EXISTS idx_todos_due_date ON todos(due_date);
  CREATE INDEX IF NOT EXISTS idx_subtasks_todo_id ON subtasks(todo_id);
  CREATE INDEX IF NOT EXISTS idx_tags_user_id ON tags(user_id);
  CREATE INDEX IF NOT EXISTS idx_todo_tags_todo_id ON todo_tags(todo_id);
  CREATE INDEX IF NOT EXISTS idx_todo_tags_tag_id ON todo_tags(tag_id);
  CREATE INDEX IF NOT EXISTS idx_templates_user_id ON templates(user_id);
  CREATE INDEX IF NOT EXISTS idx_holidays_date ON holidays(date);
`);

// User operations
export const userDB = {
  findAll(): User[] {
    const stmt = db.prepare('SELECT * FROM users');
    return stmt.all() as User[];
  },

  findById(id: number): User | undefined {
    const stmt = db.prepare('SELECT * FROM users WHERE id = ?');
    return stmt.get(id) as User | undefined;
  },

  findByEmail(email: string): User | undefined {
    const stmt = db.prepare('SELECT * FROM users WHERE email = ?');
    return stmt.get(email) as User | undefined;
  },

  create(data: { email: string }): User {
    const stmt = db.prepare('INSERT INTO users (email) VALUES (?)');
    const result = stmt.run(data.email);
    return this.findById(result.lastInsertRowid as number)!;
  },

  delete(id: number): void {
    const stmt = db.prepare('DELETE FROM users WHERE id = ?');
    stmt.run(id);
  },
};

// Authenticator operations
export const authenticatorDB = {
  findAll(): Authenticator[] {
    const stmt = db.prepare('SELECT * FROM authenticators');
    return stmt.all() as Authenticator[];
  },

  findById(id: number): Authenticator | undefined {
    const stmt = db.prepare('SELECT * FROM authenticators WHERE id = ?');
    return stmt.get(id) as Authenticator | undefined;
  },

  findByUserId(userId: number): Authenticator[] {
    const stmt = db.prepare('SELECT * FROM authenticators WHERE user_id = ?');
    return stmt.all(userId) as Authenticator[];
  },

  findByCredentialId(credentialId: string): Authenticator | undefined {
    const stmt = db.prepare('SELECT * FROM authenticators WHERE credential_id = ?');
    return stmt.get(credentialId) as Authenticator | undefined;
  },

  create(data: {
    user_id: number;
    credential_id: string;
    public_key: string;
    counter: number;
    transports: string | null;
  }): Authenticator {
    const stmt = db.prepare(`
      INSERT INTO authenticators (user_id, credential_id, public_key, counter, transports)
      VALUES (?, ?, ?, ?, ?)
    `);
    const result = stmt.run(
      data.user_id,
      data.credential_id,
      data.public_key,
      data.counter,
      data.transports
    );
    return this.findById(result.lastInsertRowid as number)!;
  },

  update(id: number, data: { counter?: number; last_used_at?: string }): void {
    const updates: string[] = [];
    const values: any[] = [];

    if (data.counter !== undefined) {
      updates.push('counter = ?');
      values.push(data.counter);
    }
    if (data.last_used_at) {
      updates.push('last_used_at = ?');
      values.push(data.last_used_at);
    }

    if (updates.length === 0) return;

    values.push(id);
    const stmt = db.prepare(`UPDATE authenticators SET ${updates.join(', ')} WHERE id = ?`);
    stmt.run(...values);
  },

  delete(id: number): void {
    const stmt = db.prepare('DELETE FROM authenticators WHERE id = ?');
    stmt.run(id);
  },
};

// Todo operations
export const todoDB = {
  findAll(): Todo[] {
    const stmt = db.prepare('SELECT * FROM todos ORDER BY created_at DESC');
    return stmt.all() as Todo[];
  },

  findById(id: number): Todo | undefined {
    const stmt = db.prepare('SELECT * FROM todos WHERE id = ?');
    return stmt.get(id) as Todo | undefined;
  },

  findByUserId(userId: number): Todo[] {
    const stmt = db.prepare('SELECT * FROM todos WHERE user_id = ? ORDER BY created_at DESC');
    return stmt.all(userId) as Todo[];
  },

  create(data: {
    user_id: number;
    title: string;
    completed?: number;
    priority?: Priority;
    due_date?: string | null;
    recurrence_pattern?: RecurrencePattern | null;
    reminder_minutes?: number | null;
  }): Todo {
    const stmt = db.prepare(`
      INSERT INTO todos (user_id, title, completed, priority, due_date, recurrence_pattern, reminder_minutes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const result = stmt.run(
      data.user_id,
      data.title,
      data.completed ?? 0,
      data.priority ?? 'medium',
      data.due_date ?? null,
      data.recurrence_pattern ?? null,
      data.reminder_minutes ?? null
    );
    return this.findById(result.lastInsertRowid as number)!;
  },

  update(id: number, data: Partial<Omit<Todo, 'id' | 'user_id' | 'created_at'>>): Todo {
    const updates: string[] = ['updated_at = datetime("now", "localtime")'];
    const values: any[] = [];

    if (data.title !== undefined) {
      updates.push('title = ?');
      values.push(data.title);
    }
    if (data.completed !== undefined) {
      updates.push('completed = ?');
      values.push(data.completed);
    }
    if (data.priority !== undefined) {
      updates.push('priority = ?');
      values.push(data.priority);
    }
    if (data.due_date !== undefined) {
      updates.push('due_date = ?');
      values.push(data.due_date);
    }
    if (data.recurrence_pattern !== undefined) {
      updates.push('recurrence_pattern = ?');
      values.push(data.recurrence_pattern);
    }
    if (data.reminder_minutes !== undefined) {
      updates.push('reminder_minutes = ?');
      values.push(data.reminder_minutes);
    }
    if (data.last_notification_sent !== undefined) {
      updates.push('last_notification_sent = ?');
      values.push(data.last_notification_sent);
    }

    values.push(id);
    const stmt = db.prepare(`UPDATE todos SET ${updates.join(', ')} WHERE id = ?`);
    stmt.run(...values);
    return this.findById(id)!;
  },

  delete(id: number): void {
    const stmt = db.prepare('DELETE FROM todos WHERE id = ?');
    stmt.run(id);
  },

  findDueForReminders(beforeMinutes: number): Todo[] {
    const stmt = db.prepare(`
      SELECT * FROM todos
      WHERE completed = 0
        AND due_date IS NOT NULL
        AND reminder_minutes IS NOT NULL
        AND (last_notification_sent IS NULL OR 
             datetime(last_notification_sent) < datetime(due_date, '-' || reminder_minutes || ' minutes', '-1 hour'))
        AND datetime('now') >= datetime(due_date, '-' || reminder_minutes || ' minutes')
        AND datetime('now') < datetime(due_date)
    `);
    return stmt.all() as Todo[];
  },
};

// Subtask operations
export const subtaskDB = {
  findAll(): Subtask[] {
    const stmt = db.prepare('SELECT * FROM subtasks ORDER BY position');
    return stmt.all() as Subtask[];
  },

  findById(id: number): Subtask | undefined {
    const stmt = db.prepare('SELECT * FROM subtasks WHERE id = ?');
    return stmt.get(id) as Subtask | undefined;
  },

  findByTodoId(todoId: number): Subtask[] {
    const stmt = db.prepare('SELECT * FROM subtasks WHERE todo_id = ? ORDER BY position');
    return stmt.all(todoId) as Subtask[];
  },

  create(data: { todo_id: number; title: string; completed?: number; position: number }): Subtask {
    const stmt = db.prepare(`
      INSERT INTO subtasks (todo_id, title, completed, position)
      VALUES (?, ?, ?, ?)
    `);
    const result = stmt.run(data.todo_id, data.title, data.completed ?? 0, data.position);
    return this.findById(result.lastInsertRowid as number)!;
  },

  update(id: number, data: { title?: string; completed?: number; position?: number }): void {
    const updates: string[] = [];
    const values: any[] = [];

    if (data.title !== undefined) {
      updates.push('title = ?');
      values.push(data.title);
    }
    if (data.completed !== undefined) {
      updates.push('completed = ?');
      values.push(data.completed);
    }
    if (data.position !== undefined) {
      updates.push('position = ?');
      values.push(data.position);
    }

    if (updates.length === 0) return;

    values.push(id);
    const stmt = db.prepare(`UPDATE subtasks SET ${updates.join(', ')} WHERE id = ?`);
    stmt.run(...values);
  },

  delete(id: number): void {
    const stmt = db.prepare('DELETE FROM subtasks WHERE id = ?');
    stmt.run(id);
  },

  reorderPositions(todoId: number, subtaskIds: number[]): void {
    const stmt = db.prepare('UPDATE subtasks SET position = ? WHERE id = ?');
    const transaction = db.transaction(() => {
      subtaskIds.forEach((id, index) => {
        stmt.run(index, id);
      });
    });
    transaction();
  },
};

// Tag operations
export const tagDB = {
  findAll(): Tag[] {
    const stmt = db.prepare('SELECT * FROM tags ORDER BY created_at');
    return stmt.all() as Tag[];
  },

  findById(id: number): Tag | undefined {
    const stmt = db.prepare('SELECT * FROM tags WHERE id = ?');
    return stmt.get(id) as Tag | undefined;
  },

  findByUserId(userId: number): Tag[] {
    const stmt = db.prepare('SELECT * FROM tags WHERE user_id = ? ORDER BY name');
    return stmt.all(userId) as Tag[];
  },

  create(data: { user_id: number; name: string; color: string }): Tag {
    const stmt = db.prepare('INSERT INTO tags (user_id, name, color) VALUES (?, ?, ?)');
    const result = stmt.run(data.user_id, data.name, data.color);
    return this.findById(result.lastInsertRowid as number)!;
  },

  update(id: number, data: { name?: string; color?: string }): void {
    const updates: string[] = [];
    const values: any[] = [];

    if (data.name !== undefined) {
      updates.push('name = ?');
      values.push(data.name);
    }
    if (data.color !== undefined) {
      updates.push('color = ?');
      values.push(data.color);
    }

    if (updates.length === 0) return;

    values.push(id);
    const stmt = db.prepare(`UPDATE tags SET ${updates.join(', ')} WHERE id = ?`);
    stmt.run(...values);
  },

  delete(id: number): void {
    const stmt = db.prepare('DELETE FROM tags WHERE id = ?');
    stmt.run(id);
  },
};

// TodoTag operations
export const todoTagDB = {
  findAll(): TodoTag[] {
    const stmt = db.prepare('SELECT * FROM todo_tags');
    return stmt.all() as TodoTag[];
  },

  findByTodoId(todoId: number): TodoTag[] {
    const stmt = db.prepare('SELECT * FROM todo_tags WHERE todo_id = ?');
    return stmt.all(todoId) as TodoTag[];
  },

  findByTagId(tagId: number): TodoTag[] {
    const stmt = db.prepare('SELECT * FROM todo_tags WHERE tag_id = ?');
    return stmt.all(tagId) as TodoTag[];
  },

  findByUserId(userId: number): TodoTag[] {
    const stmt = db.prepare(`
      SELECT tt.* FROM todo_tags tt
      JOIN todos t ON tt.todo_id = t.id
      WHERE t.user_id = ?
    `);
    return stmt.all(userId) as TodoTag[];
  },

  create(data: { todo_id: number; tag_id: number }): TodoTag {
    const stmt = db.prepare('INSERT INTO todo_tags (todo_id, tag_id) VALUES (?, ?)');
    const result = stmt.run(data.todo_id, data.tag_id);
    const getStmt = db.prepare('SELECT * FROM todo_tags WHERE id = ?');
    return getStmt.get(result.lastInsertRowid) as TodoTag;
  },

  delete(todoId: number, tagId: number): void {
    const stmt = db.prepare('DELETE FROM todo_tags WHERE todo_id = ? AND tag_id = ?');
    stmt.run(todoId, tagId);
  },

  deleteByTodoId(todoId: number): void {
    const stmt = db.prepare('DELETE FROM todo_tags WHERE todo_id = ?');
    stmt.run(todoId);
  },
};

// Template operations
export const templateDB = {
  findAll(): Template[] {
    const stmt = db.prepare('SELECT * FROM templates ORDER BY usage_count DESC, created_at DESC');
    return stmt.all() as Template[];
  },

  findById(id: number): Template | undefined {
    const stmt = db.prepare('SELECT * FROM templates WHERE id = ?');
    return stmt.get(id) as Template | undefined;
  },

  findByUserId(userId: number): Template[] {
    const stmt = db.prepare(
      'SELECT * FROM templates WHERE user_id = ? ORDER BY usage_count DESC, created_at DESC'
    );
    return stmt.all(userId) as Template[];
  },

  create(data: {
    user_id: number;
    name: string;
    description: string | null;
    title_template: string;
    priority?: Priority;
    due_date_offset_days?: number | null;
    reminder_minutes?: number | null;
    recurrence_pattern?: RecurrencePattern | null;
    subtasks_json?: string | null;
  }): Template {
    const stmt = db.prepare(`
      INSERT INTO templates (
        user_id, name, description, title_template, priority,
        due_date_offset_days, reminder_minutes, recurrence_pattern, subtasks_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const result = stmt.run(
      data.user_id,
      data.name,
      data.description || null,
      data.title_template,
      data.priority || 'medium',
      data.due_date_offset_days ?? null,
      data.reminder_minutes ?? null,
      data.recurrence_pattern ?? null,
      data.subtasks_json ?? null
    );
    return this.findById(result.lastInsertRowid as number)!;
  },

  update(id: number, data: Partial<Omit<Template, 'id' | 'user_id' | 'created_at' | 'usage_count'>>): void {
    const updates: string[] = ['updated_at = datetime("now", "localtime")'];
    const values: any[] = [];

    if (data.name !== undefined) {
      updates.push('name = ?');
      values.push(data.name);
    }
    if (data.description !== undefined) {
      updates.push('description = ?');
      values.push(data.description);
    }
    if (data.title_template !== undefined) {
      updates.push('title_template = ?');
      values.push(data.title_template);
    }
    if (data.priority !== undefined) {
      updates.push('priority = ?');
      values.push(data.priority);
    }
    if (data.due_date_offset_days !== undefined) {
      updates.push('due_date_offset_days = ?');
      values.push(data.due_date_offset_days);
    }
    if (data.reminder_minutes !== undefined) {
      updates.push('reminder_minutes = ?');
      values.push(data.reminder_minutes);
    }
    if (data.recurrence_pattern !== undefined) {
      updates.push('recurrence_pattern = ?');
      values.push(data.recurrence_pattern);
    }
    if (data.subtasks_json !== undefined) {
      updates.push('subtasks_json = ?');
      values.push(data.subtasks_json);
    }

    values.push(id);
    const stmt = db.prepare(`UPDATE templates SET ${updates.join(', ')} WHERE id = ?`);
    stmt.run(...values);
  },

  incrementUsageCount(id: number): void {
    const stmt = db.prepare('UPDATE templates SET usage_count = usage_count + 1 WHERE id = ?');
    stmt.run(id);
  },

  delete(id: number): void {
    const stmt = db.prepare('DELETE FROM templates WHERE id = ?');
    stmt.run(id);
  },
};

// Holiday operations
export const holidayDB = {
  findAll(): Holiday[] {
    const stmt = db.prepare('SELECT * FROM holidays ORDER BY date');
    return stmt.all() as Holiday[];
  },

  findByDateRange(startDate: string, endDate: string): Holiday[] {
    const stmt = db.prepare('SELECT * FROM holidays WHERE date >= ? AND date <= ? ORDER BY date');
    return stmt.all(startDate, endDate) as Holiday[];
  },

  findByDate(date: string): Holiday | undefined {
    const stmt = db.prepare('SELECT * FROM holidays WHERE date = ?');
    return stmt.get(date) as Holiday | undefined;
  },

  findByYear(year: number): Holiday[] {
    const stmt = db.prepare('SELECT * FROM holidays WHERE date LIKE ? ORDER BY date');
    return stmt.all(`${year}-%`) as Holiday[];
  },

  create(data: { date: string; name: string; country?: string }): Holiday {
    const stmt = db.prepare('INSERT INTO holidays (date, name, country) VALUES (?, ?, ?)');
    const result = stmt.run(data.date, data.name, data.country || 'SG');
    const getStmt = db.prepare('SELECT * FROM holidays WHERE id = ?');
    return getStmt.get(result.lastInsertRowid) as Holiday;
  },

  delete(id: number): void {
    const stmt = db.prepare('DELETE FROM holidays WHERE id = ?');
    stmt.run(id);
  },
};

export default db;
