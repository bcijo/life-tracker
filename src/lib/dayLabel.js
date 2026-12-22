import { format, subDays, parseISO } from 'date-fns';

/**
 * How to name a YYYY-MM-DD day relative to today:
 * "Today", "Yesterday" or the weekday, plus a short date.
 */
export const describeDay = (dateStr, now = new Date()) => {
    const isToday = dateStr === format(now, 'yyyy-MM-dd');
    const isYesterday = dateStr === format(subDays(now, 1), 'yyyy-MM-dd');
    const date = parseISO(dateStr);
    return {
        isToday,
        isYesterday,
        name: isToday ? 'Today' : isYesterday ? 'Yesterday' : format(date, 'EEEE'),
        short: format(date, 'EEE, d MMM'),
    };
};
