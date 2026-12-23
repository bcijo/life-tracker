/**
 * Meal types used by the Calories page and the day summary.
 * `id` is what's stored in calorie_logs.meal_type. The order here is the
 * order shown everywhere.
 */
export const MEALS = [
    { id: 'breakfast', label: 'Breakfast' },
    { id: 'lunch', label: 'Lunch' },
    { id: 'snack', label: 'Snack' },
    { id: 'dinner', label: 'Dinner' },
    { id: 'pre_workout', label: 'Pre-workout' },
    { id: 'post_workout', label: 'Post-workout' },
];

/** Always listed; the workout meals appear once something is logged in them. */
export const MAIN_MEALS = ['breakfast', 'lunch', 'snack', 'dinner'];

const BY_ID = Object.fromEntries(MEALS.map((m) => [m.id, m]));

export const mealById = (id) => BY_ID[id] || null;

/** Sensible default meal for the current time of day. */
export const defaultMealForNow = (now = new Date()) => {
    const hr = now.getHours();
    if (hr < 11) return 'breakfast';
    if (hr < 16) return 'lunch';
    if (hr < 19) return 'snack';
    return 'dinner';
};
