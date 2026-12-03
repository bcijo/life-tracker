/**
 * Meal types used by the Calories page, Saved Foods, the food card and the
 * day summary. `id` is what's stored in calorie_logs.meal_type.
 * The order here is the order shown in pickers and in Today's Log.
 */
export const MEALS = [
    { id: 'breakfast', label: 'Breakfast', short: 'Breakfast', emoji: '🌅', color: '#f59e0b' },
    { id: 'lunch', label: 'Lunch', short: 'Lunch', emoji: '☀️', color: '#10b981' },
    { id: 'snack', label: 'Snack', short: 'Snack', emoji: '☕', color: '#06b6d4' },
    { id: 'dinner', label: 'Dinner', short: 'Dinner', emoji: '🌙', color: '#8b5cf6' },
    { id: 'pre_workout', label: 'Pre-workout', short: 'Pre-workout', emoji: '⚡', color: '#f97316' },
    { id: 'post_workout', label: 'Post-workout', short: 'Post-workout', emoji: '💪', color: '#ec4899' },
];

const BY_ID = Object.fromEntries(MEALS.map((m) => [m.id, m]));

export const mealById = (id) => BY_ID[id] || null;

/** Display label for a stored meal_type (falls back to a tidied version of the id). */
export const mealLabel = (id) => BY_ID[id]?.label
    || String(id || 'Food').replace(/[_-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

/** Sensible default meal for the current time of day. */
export const defaultMealForNow = () => {
    const hr = new Date().getHours();
    if (hr < 11) return 'breakfast';
    if (hr < 16) return 'lunch';
    if (hr < 19) return 'snack';
    return 'dinner';
};
