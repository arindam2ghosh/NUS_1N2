'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import type { Todo, Holiday } from '@/lib/db';

interface CalendarDay {
  date: Date;
  isCurrentMonth: boolean;
  todos: Todo[];
  holiday?: Holiday;
}

export default function CalendarPage() {
  const router = useRouter();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [todos, setTodos] = useState<Todo[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedDay, setSelectedDay] = useState<CalendarDay | null>(null);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  useEffect(() => {
    fetchData();
  }, [year, month]);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      // Fetch todos
      const todosRes = await fetch('/api/todos');
      if (todosRes.ok) {
        const data = await todosRes.json();
        setTodos(data.todos);
      }

      // Fetch holidays for current month
      const holidaysRes = await fetch(`/api/holidays?year=${year}&month=${month + 1}`);
      if (holidaysRes.ok) {
        const data = await holidaysRes.json();
        setHolidays(data.holidays);
      }
    } catch (error) {
      console.error('Failed to fetch data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const generateCalendarDays = (): CalendarDay[] => {
    const firstDayOfMonth = new Date(year, month, 1);
    const lastDayOfMonth = new Date(year, month + 1, 0);
    const firstDayOfWeek = firstDayOfMonth.getDay();
    const daysInMonth = lastDayOfMonth.getDate();

    const days: CalendarDay[] = [];

    // Previous month padding
    const prevMonthLastDay = new Date(year, month, 0).getDate();
    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const date = new Date(year, month - 1, prevMonthLastDay - i);
      days.push({
        date,
        isCurrentMonth: false,
        todos: getTodosForDate(date),
        holiday: getHolidayForDate(date),
      });
    }

    // Current month
    for (let day = 1; day <= daysInMonth; day++) {
      const date = new Date(year, month, day);
      days.push({
        date,
        isCurrentMonth: true,
        todos: getTodosForDate(date),
        holiday: getHolidayForDate(date),
      });
    }

    // Next month padding
    const remainingDays = 42 - days.length; // 6 weeks * 7 days
    for (let day = 1; day <= remainingDays; day++) {
      const date = new Date(year, month + 1, day);
      days.push({
        date,
        isCurrentMonth: false,
        todos: getTodosForDate(date),
        holiday: getHolidayForDate(date),
      });
    }

    return days;
  };

  const getTodosForDate = (date: Date): Todo[] => {
    const dateStr = date.toISOString().split('T')[0];
    return todos.filter((todo) => {
      if (!todo.due_date) return false;
      const todoDueDate = new Date(todo.due_date).toISOString().split('T')[0];
      return todoDueDate === dateStr;
    });
  };

  const getHolidayForDate = (date: Date): Holiday | undefined => {
    const dateStr = date.toISOString().split('T')[0];
    return holidays.find((holiday) => {
      const holidayDate = new Date(holiday.date).toISOString().split('T')[0];
      return holidayDate === dateStr;
    });
  };

  const previousMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1));
  };

  const nextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1));
  };

  const todayMonth = () => {
    setCurrentDate(new Date());
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      router.push('/login');
    } catch (error) {
      console.error('Logout failed:', error);
    }
  };

  const calendarDays = generateCalendarDays();
  const monthName = currentDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const isToday = (date: Date) => {
    const today = new Date();
    return (
      date.getDate() === today.getDate() &&
      date.getMonth() === today.getMonth() &&
      date.getFullYear() === today.getFullYear()
    );
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-xl text-gray-600">Loading calendar...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100">
      {/* Header */}
      <header className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-6">
            <h1 className="text-2xl font-bold text-gray-800">Calendar</h1>
            <nav className="flex gap-4">
              <a href="/" className="text-gray-600 hover:text-blue-600">
                Todos
              </a>
              <a href="/calendar" className="text-blue-600 font-medium">
                Calendar
              </a>
            </nav>
          </div>
          <button
            onClick={handleLogout}
            className="px-4 py-2 text-sm text-gray-700 hover:text-gray-900 border rounded-lg hover:bg-gray-50"
          >
            Logout
          </button>
        </div>
      </header>

      <div className="max-w-7xl mx-auto p-6">
        {/* Calendar Controls */}
        <div className="bg-white rounded-lg shadow-md p-4 mb-6 flex items-center justify-between">
          <button
            onClick={previousMonth}
            className="px-4 py-2 bg-gray-200 hover:bg-gray-300 rounded-lg font-medium"
          >
            ← Previous
          </button>

          <div className="flex items-center gap-4">
            <h2 className="text-2xl font-bold text-gray-800">{monthName}</h2>
            <button
              onClick={todayMonth}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
            >
              Today
            </button>
          </div>

          <button
            onClick={nextMonth}
            className="px-4 py-2 bg-gray-200 hover:bg-gray-300 rounded-lg font-medium"
          >
            Next →
          </button>
        </div>

        {/* Calendar Grid */}
        <div className="bg-white rounded-lg shadow-md p-6">
          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-2 mb-4">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
              <div key={day} className="text-center font-semibold text-gray-600 py-2">
                {day}
              </div>
            ))}
          </div>

          {/* Calendar Days */}
          <div className="grid grid-cols-7 gap-2">
            {calendarDays.map((day, index) => {
              const isCurrentDay = isToday(day.date);
              const hasHoliday = !!day.holiday;
              const hasTodos = day.todos.length > 0;

              return (
                <button
                  key={index}
                  onClick={() => setSelectedDay(day)}
                  className={`
                    min-h-[100px] p-2 border rounded-lg text-left transition
                    ${!day.isCurrentMonth ? 'bg-gray-50 text-gray-400' : 'bg-white hover:bg-gray-50'}
                    ${isCurrentDay ? 'border-blue-500 border-2 bg-blue-50' : 'border-gray-200'}
                    ${hasHoliday ? 'bg-red-50' : ''}
                  `}
                >
                  <div className="flex justify-between items-start mb-1">
                    <span
                      className={`text-sm font-medium ${
                        isCurrentDay ? 'text-blue-600 font-bold' : ''
                      }`}
                    >
                      {day.date.getDate()}
                    </span>
                    {hasTodos && (
                      <span className="px-1.5 py-0.5 bg-blue-600 text-white text-xs rounded-full">
                        {day.todos.length}
                      </span>
                    )}
                  </div>

                  {hasHoliday && (
                    <div className="text-xs text-red-600 font-medium mb-1 truncate">
                      {day.holiday!.name}
                    </div>
                  )}

                  {hasTodos && (
                    <div className="space-y-1">
                      {day.todos.slice(0, 2).map((todo) => (
                        <div
                          key={todo.id}
                          className={`text-xs truncate px-1 py-0.5 rounded ${
                            todo.completed ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'
                          }`}
                        >
                          {todo.title}
                        </div>
                      ))}
                      {day.todos.length > 2 && (
                        <div className="text-xs text-gray-500">+{day.todos.length - 2} more</div>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Legend */}
        <div className="mt-6 bg-white rounded-lg shadow-md p-4">
          <h3 className="font-semibold text-gray-800 mb-3">Legend</h3>
          <div className="flex flex-wrap gap-6 text-sm">
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 border-2 border-blue-500 rounded"></div>
              <span>Today</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 bg-red-50 border border-gray-200 rounded"></div>
              <span>Public Holiday</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-6 h-4 bg-blue-600 text-white text-xs rounded-full flex items-center justify-center">
                3
              </div>
              <span>Number of todos</span>
            </div>
          </div>
        </div>
      </div>

      {/* Day Details Modal */}
      {selectedDay && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50"
          onClick={() => setSelectedDay(null)}
        >
          <div
            className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[80vh] overflow-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h2 className="text-2xl font-bold text-gray-800">
                    {selectedDay.date.toLocaleDateString('en-US', {
                      weekday: 'long',
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric',
                    })}
                  </h2>
                  {selectedDay.holiday && (
                    <p className="text-red-600 font-medium mt-1">🎉 {selectedDay.holiday.name}</p>
                  )}
                </div>
                <button
                  onClick={() => setSelectedDay(null)}
                  className="text-gray-500 hover:text-gray-700 text-2xl"
                >
                  ×
                </button>
              </div>

              {selectedDay.todos.length === 0 ? (
                <p className="text-gray-500 text-center py-8">No todos for this day</p>
              ) : (
                <div className="space-y-3">
                  <h3 className="font-semibold text-gray-700">
                    Todos ({selectedDay.todos.length})
                  </h3>
                  {selectedDay.todos.map((todo) => (
                    <div
                      key={todo.id}
                      className={`p-4 border rounded-lg ${
                        todo.completed ? 'bg-green-50 border-green-200' : 'bg-white border-gray-200'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={!!todo.completed}
                          readOnly
                          className="mt-1 w-5 h-5"
                        />
                        <div className="flex-1">
                          <h4
                            className={`font-medium ${
                              todo.completed ? 'line-through text-gray-500' : 'text-gray-800'
                            }`}
                          >
                            {todo.title}
                          </h4>
                          <div className="flex gap-2 mt-2">
                            <span
                              className={`px-2 py-1 rounded text-xs ${
                                todo.priority === 'high'
                                  ? 'bg-red-100 text-red-700'
                                  : todo.priority === 'medium'
                                  ? 'bg-amber-100 text-amber-700'
                                  : 'bg-green-100 text-green-700'
                              }`}
                            >
                              {todo.priority}
                            </span>
                            {todo.recurrence_pattern && (
                              <span className="px-2 py-1 rounded text-xs bg-purple-100 text-purple-700">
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
        </div>
      )}
    </div>
  );
}
