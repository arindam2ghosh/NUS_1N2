// app/api/todos/[id]/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { todoDB, subtaskDB, tagDB, todoTagDB } from '@/lib/db';
import { getSingaporeNow } from '@/lib/timezone';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const { id } = await params;
  const todoId = parseInt(id);

  try {
    const todo = todoDB.findById(todoId);
    
    if (!todo || todo.user_id !== session.userId) {
      return NextResponse.json({ error: 'Todo not found' }, { status: 404 });
    }

    const subtasks = subtaskDB.findByTodoId(todo.id);
    const todoTags = todoTagDB.findByTodoId(todo.id);
    const tags = todoTags.map((tt) => tagDB.findById(tt.tag_id)).filter(Boolean);

    return NextResponse.json({ ...todo, subtasks, tags });
  } catch (error) {
    console.error('Failed to fetch todo:', error);
    return NextResponse.json({ error: 'Failed to fetch todo' }, { status: 500 });
  }
}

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

  try {
    const todo = todoDB.findById(todoId);
    
    if (!todo || todo.user_id !== session.userId) {
      return NextResponse.json({ error: 'Todo not found' }, { status: 404 });
    }

    const body = await request.json();
    const { completed, ...otherUpdates } = body;

    // Handle recurring todos on completion
    if (completed === true && !todo.completed && todo.recurrence_pattern) {
      // Create next recurring instance
      const now = getSingaporeNow();
      let nextDueDate: Date | null = null;

      if (todo.due_date) {
        const currentDue = new Date(todo.due_date);
        
        switch (todo.recurrence_pattern) {
          case 'daily':
            nextDueDate = new Date(currentDue);
            nextDueDate.setDate(nextDueDate.getDate() + 1);
            break;
          case 'weekly':
            nextDueDate = new Date(currentDue);
            nextDueDate.setDate(nextDueDate.getDate() + 7);
            break;
          case 'monthly':
            nextDueDate = new Date(currentDue);
            nextDueDate.setMonth(nextDueDate.getMonth() + 1);
            break;
          case 'yearly':
            nextDueDate = new Date(currentDue);
            nextDueDate.setFullYear(nextDueDate.getFullYear() + 1);
            break;
        }
      }

      // Create new recurring instance
      const newTodo = todoDB.create({
        user_id: session.userId,
        title: todo.title,
        priority: todo.priority,
        due_date: nextDueDate ? nextDueDate.toISOString() : null,
        recurrence_pattern: todo.recurrence_pattern,
        reminder_minutes: todo.reminder_minutes,
      });

      // Copy tags
      const todoTags = todoTagDB.findByTodoId(todo.id);
      todoTags.forEach((tt) => {
        todoTagDB.create({ todo_id: newTodo.id, tag_id: tt.tag_id });
      });

      // Copy subtasks
      const subtasks = subtaskDB.findByTodoId(todo.id);
      subtasks.forEach((subtask) => {
        subtaskDB.create({
          todo_id: newTodo.id,
          title: subtask.title,
          position: subtask.position,
        });
      });
    }

    // Update the current todo
    const updatedTodo = todoDB.update(todoId, {
      ...otherUpdates,
      completed: completed !== undefined ? (completed ? 1 : 0) : undefined,
    });

    const subtasks = subtaskDB.findByTodoId(updatedTodo.id);
    const todoTags = todoTagDB.findByTodoId(updatedTodo.id);
    const tags = todoTags.map((tt) => tagDB.findById(tt.tag_id)).filter(Boolean);

    return NextResponse.json({ ...updatedTodo, subtasks, tags });
  } catch (error) {
    console.error('Failed to update todo:', error);
    return NextResponse.json({ error: 'Failed to update todo' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const { id } = await params;
  const todoId = parseInt(id);

  try {
    const todo = todoDB.findById(todoId);
    
    if (!todo || todo.user_id !== session.userId) {
      return NextResponse.json({ error: 'Todo not found' }, { status: 404 });
    }

    todoDB.delete(todoId);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Failed to delete todo:', error);
    return NextResponse.json({ error: 'Failed to delete todo' }, { status: 500 });
  }
}
