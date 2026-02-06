// app/api/todos/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { todoDB, subtaskDB, tagDB, todoTagDB } from '@/lib/db';

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  try {
    const todos = todoDB.findByUserId(session.userId);
    
    // Get subtasks and tags for each todo
    const todosWithDetails = todos.map((todo) => {
      const subtasks = subtaskDB.findByTodoId(todo.id);
      const todoTags = todoTagDB.findByTodoId(todo.id);
      const tags = todoTags.map((tt) => tagDB.findById(tt.tag_id)).filter(Boolean);

      return {
        ...todo,
        subtasks,
        tags,
      };
    });

    return NextResponse.json({ todos: todosWithDetails });
  } catch (error) {
    console.error('Failed to fetch todos:', error);
    return NextResponse.json({ error: 'Failed to fetch todos' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { title, priority, due_date, recurrence_pattern, reminder_minutes, tag_ids, subtasks } =
      body;

    if (!title || title.trim().length === 0) {
      return NextResponse.json({ error: 'Title is required' }, { status: 400 });
    }

    if (title.length > 500) {
      return NextResponse.json({ error: 'Title too long (max 500 characters)' }, { status: 400 });
    }

    // Create todo
    const todo = todoDB.create({
      user_id: session.userId,
      title: title.trim(),
      priority: priority || 'medium',
      due_date: due_date || null,
      recurrence_pattern: recurrence_pattern || null,
      reminder_minutes: reminder_minutes || null,
    });

    // Create subtasks if provided
    if (subtasks && Array.isArray(subtasks)) {
      subtasks.forEach((subtask: { title: string }, index: number) => {
        if (subtask.title && subtask.title.trim()) {
          subtaskDB.create({
            todo_id: todo.id,
            title: subtask.title.trim(),
            position: index,
          });
        }
      });
    }

    // Attach tags if provided
    if (tag_ids && Array.isArray(tag_ids)) {
      tag_ids.forEach((tagId: number) => {
        todoTagDB.create({ todo_id: todo.id, tag_id: tagId });
      });
    }

    // Fetch complete todo with subtasks and tags
    const completeTodo = {
      ...todo,
      subtasks: subtaskDB.findByTodoId(todo.id),
      tags: (todoTagDB.findByTodoId(todo.id)
        .map((tt) => tagDB.findById(tt.tag_id))
        .filter(Boolean)),
    };

    return NextResponse.json(completeTodo, { status: 201 });
  } catch (error) {
    console.error('Failed to create todo:', error);
    return NextResponse.json({ error: 'Failed to create todo' }, { status: 500 });
  }
}
