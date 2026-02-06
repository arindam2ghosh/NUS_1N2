# PRP-04: Reminders & Notifications

## Feature Overview

Browser-based notification system that alerts users about upcoming todos at configurable intervals (15 minutes to 1 week before due date). Uses polling mechanism to check for due reminders, prevents duplicate notifications, and works within Singapore timezone for accurate timing.

**Dependencies**: PRP-01 (Todo CRUD), PRP-03 (Recurring Todos)  
**Depends on it**: None

## User Stories

### As a user, I want to:
1. Set a reminder for a todo at a specific time before it's due
2. Receive browser notifications when reminders trigger
3. Choose from preset reminder times (15m, 30m, 1h, 2h, 1d, 2d, 1w before)
4. Grant notification permissions once and receive alerts thereafter
5. Not receive duplicate notifications for the same reminder
6. Have reminders work correctly in Singapore timezone
7. See reminder status on the todo (clock icon with time)

### User Personas
- **Deadline-Driven Worker**: Sets 1-hour reminders for meetings and deadlines
- **Early Planner**: Uses 1-week reminders for important upcoming events
- **Forgetful Organizer**: Relies on notifications to remember tasks
- **Multi-Tab User**: Wants notifications even when app isn't active tab

## User Flow

### Setting a Reminder
1. User creates/edits a todo with due date: "Meeting at 2:00 PM"
2. Clicks reminder dropdown
3. Selects "1 hour before"
4. Saves todo
5. Clock icon appears: "🔔 1h before"

### Receiving a Notification
1. System polls `/api/notifications/check` every minute
2. At 1:00 PM, API detects reminder is due
3. Frontend receives reminder data
4. Browser shows notification: "Upcoming: Meeting at 2:00 PM (in 1 hour)"
5. User clicks notification → app focuses and highlights todo
6. `last_notification_sent` updated to prevent duplicates

### Granting Permissions
1. User first visits app
2. Banner appears: "Enable notifications to receive todo reminders"
3. User clicks "Enable"
4. Browser permission prompt appears
5. User grants permission
6. Banner dismisses, notifications enabled

## Technical Requirements

### Database Schema

Reminder fields already exist in `todos` table:

```sql
CREATE TABLE todos (
  -- ... other fields
  reminder_minutes INTEGER CHECK(reminder_minutes IN (15, 30, 60, 120, 1440, 2880, 10080)),
  last_notification_sent TEXT, -- ISO 8601 timestamp
  -- ... other fields
);

CREATE INDEX idx_todos_reminder_due ON todos(due_date, reminder_minutes, last_notification_sent);
```

### TypeScript Interfaces

```typescript
// lib/db.ts
export type ReminderMinutes = 15 | 30 | 60 | 120 | 1440 | 2880 | 10080;

export interface ReminderConfig {
  value: ReminderMinutes;
  label: string;
  icon: string;
  description: string;
}

export const REMINDER_CONFIGS: Record<ReminderMinutes, ReminderConfig> = {
  15: { value: 15, label: '15 minutes', icon: '🔔', description: '15 minutes before' },
  30: { value: 30, label: '30 minutes', icon: '🔔', description: '30 minutes before' },
  60: { value: 60, label: '1 hour', icon: '🔔', description: '1 hour before' },
  120: { value: 120, label: '2 hours', icon: '🔔', description: '2 hours before' },
  1440: { value: 1440, label: '1 day', icon: '📅', description: '1 day before' },
  2880: { value: 2880, label: '2 days', icon: '📅', description: '2 days before' },
  10080: { value: 10080, label: '1 week', icon: '📆', description: '1 week before' },
};

export interface NotificationPayload {
  todo_id: number;
  title: string;
  due_date: string;
  reminder_minutes: ReminderMinutes;
  minutes_until_due: number;
}
```

### API Endpoints

#### GET /api/notifications/check

**Purpose**: Check for todos with due reminders  
**Auth**: Required  
**Query Params**: None  

**Response 200**:
```json
{
  "notifications": [
    {
      "todo_id": 1,
      "title": "Team meeting",
      "due_date": "2026-02-07T14:00:00+08:00",
      "reminder_minutes": 60,
      "minutes_until_due": 60
    }
  ]
}
```

**Implementation**:
```typescript
// app/api/notifications/check/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { todoDB } from '@/lib/db';
import { getSingaporeNow } from '@/lib/timezone';

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const now = getSingaporeNow();
  const notifications: NotificationPayload[] = [];

  // Get all incomplete todos with reminders
  const todos = todoDB.getByUserId(session.userId).filter(
    (todo) => !todo.completed && todo.due_date && todo.reminder_minutes
  );

  for (const todo of todos) {
    const dueDate = new Date(todo.due_date!);
    const reminderTime = new Date(dueDate.getTime() - todo.reminder_minutes! * 60 * 1000);
    
    // Check if reminder is due and not already sent
    if (now >= reminderTime) {
      // Check if already notified (within last 2 minutes to handle polling interval)
      if (todo.last_notification_sent) {
        const lastSent = new Date(todo.last_notification_sent);
        const minutesSinceLastSent = (now.getTime() - lastSent.getTime()) / (60 * 1000);
        
        // If notified recently, skip
        if (minutesSinceLastSent < 2) {
          continue;
        }
      }

      // Calculate minutes until due
      const minutesUntilDue = Math.round((dueDate.getTime() - now.getTime()) / (60 * 1000));

      notifications.push({
        todo_id: todo.id,
        title: todo.title,
        due_date: todo.due_date!,
        reminder_minutes: todo.reminder_minutes!,
        minutes_until_due: minutesUntilDue,
      });

      // Update last_notification_sent
      todoDB.update(todo.id, {
        last_notification_sent: now.toISOString(),
      });
    }
  }

  return NextResponse.json({ notifications });
}
```

#### POST /api/notifications/mark-sent

**Purpose**: Manually mark notification as sent (fallback)  
**Auth**: Required  

**Request Body**:
```json
{
  "todo_id": 1
}
```

**Response 200**:
```json
{
  "success": true
}
```

### Frontend: Notification Hook

```typescript
// lib/hooks/useNotifications.ts
import { useEffect, useState } from 'react';
import type { NotificationPayload } from '@/lib/db';

export function useNotifications() {
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [isSupported, setIsSupported] = useState(false);

  useEffect(() => {
    // Check browser support
    setIsSupported('Notification' in window);
    
    if ('Notification' in window) {
      setPermission(Notification.permission);
    }
  }, []);

  const requestPermission = async () => {
    if (!isSupported) return false;
    
    const result = await Notification.requestPermission();
    setPermission(result);
    return result === 'granted';
  };

  const showNotification = (notification: NotificationPayload) => {
    if (permission !== 'granted') return;

    const timeDesc = formatTimeUntil(notification.minutes_until_due);
    
    const notif = new Notification('Todo Reminder', {
      body: `${notification.title} (${timeDesc})`,
      icon: '/icon-192.png',
      badge: '/icon-96.png',
      tag: `todo-${notification.todo_id}`, // Prevent duplicates
      requireInteraction: true,
      timestamp: new Date(notification.due_date).getTime(),
    });

    notif.onclick = () => {
      window.focus();
      // Scroll to todo or highlight it
      const element = document.getElementById(`todo-${notification.todo_id}`);
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
        element.classList.add('highlight-flash');
      }
      notif.close();
    };
  };

  const checkForNotifications = async () => {
    try {
      const response = await fetch('/api/notifications/check');
      if (!response.ok) return;

      const { notifications } = await response.json();
      
      notifications.forEach((notif: NotificationPayload) => {
        showNotification(notif);
      });
    } catch (err) {
      console.error('Failed to check notifications:', err);
    }
  };

  return {
    permission,
    isSupported,
    requestPermission,
    showNotification,
    checkForNotifications,
  };
}

function formatTimeUntil(minutes: number): string {
  if (minutes <= 0) return 'now';
  if (minutes < 60) return `in ${minutes} minute${minutes !== 1 ? 's' : ''}`;
  
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `in ${hours} hour${hours !== 1 ? 's' : ''}`;
  
  const days = Math.floor(hours / 24);
  return `in ${days} day${days !== 1 ? 's' : ''}`;
}
```

### UI Components

#### Notification Permission Banner

```typescript
// components/NotificationBanner.tsx
'use client';

import { useState } from 'react';
import { useNotifications } from '@/lib/hooks/useNotifications';

export function NotificationBanner() {
  const { permission, isSupported, requestPermission } = useNotifications();
  const [dismissed, setDismissed] = useState(false);

  if (!isSupported || permission === 'granted' || permission === 'denied' || dismissed) {
    return null;
  }

  const handleEnable = async () => {
    const granted = await requestPermission();
    if (!granted) {
      setDismissed(true);
    }
  };

  return (
    <div className="bg-blue-50 border-l-4 border-blue-400 p-4 mb-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center">
          <span className="text-2xl mr-3">🔔</span>
          <p className="text-sm text-blue-700">
            Enable notifications to receive todo reminders
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={handleEnable}
            className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 text-sm"
          >
            Enable
          </button>
          <button
            onClick={() => setDismissed(true)}
            className="px-4 py-2 text-blue-600 hover:text-blue-800 text-sm"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
}
```

#### Reminder Selector

```typescript
// components/ReminderSelector.tsx
import type { ReminderMinutes } from '@/lib/db';
import { REMINDER_CONFIGS } from '@/lib/db';

interface ReminderSelectorProps {
  value: ReminderMinutes | null;
  onChange: (minutes: ReminderMinutes | null) => void;
  disabled?: boolean;
}

export function ReminderSelector({ value, onChange, disabled }: ReminderSelectorProps) {
  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium">Reminder</label>
      <select
        value={value || 'none'}
        onChange={(e) => onChange(e.target.value === 'none' ? null : parseInt(e.target.value) as ReminderMinutes)}
        disabled={disabled}
        className="w-full px-3 py-2 border rounded-lg"
      >
        <option value="none">No reminder</option>
        {Object.values(REMINDER_CONFIGS).map((config) => (
          <option key={config.value} value={config.value}>
            {config.icon} {config.description}
          </option>
        ))}
      </select>
    </div>
  );
}
```

#### Reminder Badge

```typescript
// components/ReminderBadge.tsx
import type { ReminderMinutes } from '@/lib/db';
import { REMINDER_CONFIGS } from '@/lib/db';

interface ReminderBadgeProps {
  minutes: ReminderMinutes;
}

export function ReminderBadge({ minutes }: ReminderBadgeProps) {
  const config = REMINDER_CONFIGS[minutes];
  
  return (
    <span className="inline-flex items-center px-2 py-1 text-xs bg-indigo-100 text-indigo-800 rounded-full">
      {config.icon} {config.label}
    </span>
  );
}
```

#### Enhanced App with Notifications

```typescript
// app/page.tsx (updated sections)
'use client';

import { useEffect } from 'react';
import { useNotifications } from '@/lib/hooks/useNotifications';
import { NotificationBanner } from '@/components/NotificationBanner';

export default function TodoPage() {
  const { checkForNotifications } = useNotifications();

  // Poll for notifications every minute
  useEffect(() => {
    checkForNotifications(); // Check immediately
    
    const interval = setInterval(() => {
      checkForNotifications();
    }, 60 * 1000); // Every 60 seconds

    return () => clearInterval(interval);
  }, [checkForNotifications]);

  return (
    <div className="max-w-4xl mx-auto p-6">
      <NotificationBanner />
      
      {/* Rest of todo UI */}
    </div>
  );
}
```

## Edge Cases

### 1. Permission Denied
- **Scenario**: User denies notification permission
- **Handling**: Hide banner, show info icon that explains how to re-enable
- **Test**: Verify app works normally without notifications

### 2. Browser Not Supported
- **Scenario**: Old browser without Notification API
- **Handling**: `isSupported` flag prevents showing permission UI
- **Test**: Verify graceful degradation on IE11, old Safari

### 3. Tab Not Active
- **Scenario**: User has app in background tab
- **Handling**: Polling continues, notifications show even when inactive
- **Test**: Verify notifications appear with tab unfocused

### 4. Multiple Tabs Open
- **Scenario**: User has app open in 3 tabs
- **Handling**: Each tab polls independently, `tag` property prevents duplicate notifications
- **Test**: Verify only one notification shows despite multiple tabs

### 5. Clock Skew
- **Scenario**: User's system clock is wrong
- **Handling**: Server uses Singapore timezone, client displays relative time
- **Test**: Verify reminders work even with client clock offset

### 6. Rapid Due Date Changes
- **Scenario**: User changes due date multiple times quickly
- **Handling**: Reminder recalculates each time, `last_notification_sent` resets
- **Test**: Verify notification triggers correctly after due date changes

### 7. Notification While Editing
- **Scenario**: Notification fires while user editing the same todo
- **Handling**: Notification still shows, click focuses todo (safe)
- **Test**: Verify no race condition between edit and notification

### 8. Overdue Todos
- **Scenario**: Todo due 2 hours ago with 1-hour reminder
- **Handling**: Notification should have fired 3 hours ago, don't notify now
- **Logic**: Only notify if `now >= reminderTime` AND `now < dueTime`
- **Test**: Verify overdue todos don't trigger notifications

## Acceptance Criteria

### Must Have
- [ ] User can set reminder when creating/editing todo with due date
- [ ] 7 preset reminder options available (15m, 30m, 1h, 2h, 1d, 2d, 1w)
- [ ] Browser notification permission requested on first use
- [ ] Notifications display: "Todo Reminder" title + todo title + time until due
- [ ] Clicking notification focuses app and scrolls to todo
- [ ] Polling checks for reminders every 60 seconds
- [ ] `last_notification_sent` prevents duplicate notifications
- [ ] Reminder badge shows on todos with reminders set
- [ ] Notifications use Singapore timezone for calculations
- [ ] Reminders only trigger for incomplete todos
- [ ] Notification tag prevents duplicates across tabs

### Should Have
- [ ] Permission banner dismissible
- [ ] Info icon to re-enable notifications after denial
- [ ] Visual indicator when reminder has fired
- [ ] Smooth polling (doesn't impact UI performance)
- [ ] Notification sound (browser default)
- [ ] Notification icon uses app logo

### Nice to Have
- [ ] Custom notification sounds per priority
- [ ] Snooze notification (remind again in X minutes)
- [ ] Notification history log
- [ ] Test notification button
- [ ] Batch notifications (group multiple due reminders)

## Testing Requirements

### E2E Tests (Playwright)

**Test File**: `tests/05-notifications.spec.ts`

```typescript
import { test, expect } from '@playwright/test';
import { authenticateUser } from './helpers';

test.describe('Reminders & Notifications', () => {
  test.beforeEach(async ({ context, page }) => {
    // Grant notification permissions
    await context.grantPermissions(['notifications']);
    await authenticateUser(page);
  });

  test('should set reminder on todo', async ({ page }) => {
    await page.goto('/');
    
    await page.fill('input[placeholder*="Add a new todo"]', 'Meeting');
    await page.fill('input[type="datetime-local"]', '2026-02-07T14:00');
    await page.selectOption('select:has-option([value="60"])', '60'); // 1 hour
    await page.click('button:has-text("Add")');

    await expect(page.locator('span:has-text("1 hour")')).toBeVisible();
  });

  test('should request notification permission', async ({ page }) => {
    await page.goto('/');
    
    // Banner should appear (if permission not yet granted)
    const banner = page.locator('text=Enable notifications');
    if (await banner.isVisible()) {
      await expect(banner).toBeVisible();
    }
  });

  test('should poll for notifications', async ({ page }) => {
    await page.goto('/');
    
    // Monitor network requests
    const requests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/notifications/check')) {
        requests.push(request.url());
      }
    });

    // Wait 2 minutes to verify polling
    await page.waitForTimeout(120 * 1000);
    
    // Should have polled at least twice
    expect(requests.length).toBeGreaterThanOrEqual(2);
  });

  test('should not show notification for completed todo', async ({ page }) => {
    await page.goto('/');
    
    // Create todo with reminder
    const now = new Date();
    const dueDate = new Date(now.getTime() + 30 * 60 * 1000); // 30 minutes from now
    
    await page.fill('input[placeholder*="Add a new todo"]', 'Soon task');
    await page.fill('input[type="datetime-local"]', dueDate.toISOString().slice(0, 16));
    await page.selectOption('select:has-option([value="15"])', '15'); // 15 minutes
    await page.click('button:has-text("Add")');

    // Complete it immediately
    await page.check('input[type="checkbox"]');

    // Wait past reminder time
    await page.waitForTimeout(16 * 60 * 1000);

    // No notification should appear (completed todos don't notify)
    const notificationCount = await page.evaluate(() => {
      return (window as any).notificationCount || 0;
    });
    
    expect(notificationCount).toBe(0);
  });
});
```

### Integration Tests

**Test File**: `app/api/notifications/check/route.test.ts`

```typescript
import { describe, it, expect, beforeEach } from 'vitest';
import { GET } from './route';
import { todoDB } from '@/lib/db';
import { getSingaporeNow } from '@/lib/timezone';

describe('GET /api/notifications/check', () => {
  beforeEach(() => {
    // Setup test database
  });

  it('should return notifications for due reminders', async () => {
    const now = getSingaporeNow();
    const dueDate = new Date(now.getTime() + 60 * 60 * 1000); // 1 hour from now
    
    // Create todo with 1-hour reminder
    const todo = todoDB.create({
      user_id: 1,
      title: 'Test notification',
      due_date: dueDate.toISOString(),
      reminder_minutes: 60,
    });

    const request = new Request('http://localhost/api/notifications/check');
    const response = await GET(request);
    const data = await response.json();

    expect(data.notifications).toHaveLength(1);
    expect(data.notifications[0].todo_id).toBe(todo.id);
  });

  it('should not return duplicate notifications', async () => {
    const now = getSingaporeNow();
    const dueDate = new Date(now.getTime() + 60 * 60 * 1000);
    
    const todo = todoDB.create({
      user_id: 1,
      title: 'Test',
      due_date: dueDate.toISOString(),
      reminder_minutes: 60,
    });

    // First check - should notify
    const request1 = new Request('http://localhost/api/notifications/check');
    const response1 = await GET(request1);
    const data1 = await response1.json();
    expect(data1.notifications).toHaveLength(1);

    // Second check immediately - should NOT notify (too soon)
    const request2 = new Request('http://localhost/api/notifications/check');
    const response2 = await GET(request2);
    const data2 = await response2.json();
    expect(data2.notifications).toHaveLength(0);
  });

  it('should not notify for overdue todos', async () => {
    const now = getSingaporeNow();
    const dueDate = new Date(now.getTime() - 60 * 60 * 1000); // 1 hour ago
    
    todoDB.create({
      user_id: 1,
      title: 'Overdue',
      due_date: dueDate.toISOString(),
      reminder_minutes: 60,
    });

    const request = new Request('http://localhost/api/notifications/check');
    const response = await GET(request);
    const data = await response.json();

    expect(data.notifications).toHaveLength(0);
  });
});
```

## Out of Scope

### Explicitly NOT Included
- Email notifications (browser only)
- SMS notifications
- Push notifications to mobile apps
- Custom reminder times (only presets)
- Snooze functionality
- Notification history/log
- Notification preferences per todo type
- Sound customization
- Notification grouping/batching

### Deferred to Other PRPs
- Reminder preservation in recurring todos → PRP-03
- Template reminder defaults → PRP-07

## Success Metrics

### User Engagement
- 60%+ of todos with due dates have reminders set
- 40%+ of users grant notification permission
- 80%+ of triggered notifications are clicked/interacted with

### Reliability
- 99%+ of due reminders trigger correctly
- 0% duplicate notifications in same browser
- < 5% notification failures (permission, browser support)

### Performance
- Polling uses < 1% CPU when idle
- API response time < 50ms for notification check
- No UI lag during background polling

### Timing Accuracy
- Notifications trigger within 2 minutes of target time (accounting for 1-min polling)
- 100% timezone correctness (Singapore)
- Zero premature notifications (before reminder time)
