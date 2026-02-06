// lib/timezone.ts - Singapore timezone utilities
export const SINGAPORE_TIMEZONE = 'Asia/Singapore';

/**
 * Get current date/time in Singapore timezone
 * ALWAYS use this instead of new Date() for any date operations
 */
export function getSingaporeNow(): Date {
  const now = new Date();
  const singaporeTime = new Date(
    now.toLocaleString('en-US', { timeZone: SINGAPORE_TIMEZONE })
  );
  return singaporeTime;
}

/**
 * Format date to Singapore timezone string
 */
export function formatSingaporeDate(date: Date | string, format: 'date' | 'datetime' | 'time' = 'date'): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  
  const options: Intl.DateTimeFormatOptions = {
    timeZone: SINGAPORE_TIMEZONE,
  };

  switch (format) {
    case 'date':
      options.year = 'numeric';
      options.month = 'short';
      options.day = 'numeric';
      break;
    case 'datetime':
      options.year = 'numeric';
      options.month = 'short';
      options.day = 'numeric';
      options.hour = '2-digit';
      options.minute = '2-digit';
      break;
    case 'time':
      options.hour = '2-digit';
      options.minute = '2-digit';
      break;
  }

  return d.toLocaleString('en-SG', options);
}

/**
 * Convert date to ISO string in Singapore timezone
 */
export function toSingaporeISO(date: Date): string {
  return new Date(
    date.toLocaleString('en-US', { timeZone: SINGAPORE_TIMEZONE })
  ).toISOString();
}

/**
 * Check if a date is today in Singapore timezone
 */
export function isToday(date: Date | string): boolean {
  const d = typeof date === 'string' ? new Date(date) : date;
  const now = getSingaporeNow();
  
  return (
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear()
  );
}

/**
 * Get start of day in Singapore timezone
 */
export function getSingaporeStartOfDay(date?: Date): Date {
  const d = date || getSingaporeNow();
  const singaporeDate = new Date(
    d.toLocaleString('en-US', { timeZone: SINGAPORE_TIMEZONE })
  );
  singaporeDate.setHours(0, 0, 0, 0);
  return singaporeDate;
}

/**
 * Get end of day in Singapore timezone
 */
export function getSingaporeEndOfDay(date?: Date): Date {
  const d = date || getSingaporeNow();
  const singaporeDate = new Date(
    d.toLocaleString('en-US', { timeZone: SINGAPORE_TIMEZONE })
  );
  singaporeDate.setHours(23, 59, 59, 999);
  return singaporeDate;
}
