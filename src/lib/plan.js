/**
 * Your plan: cut, maintain or bulk, and the numbers that follow from it.
 *
 * Everything is worked out from the resting burn (BMR) and weight unless a
 * number was typed in. Plans are kept with the day they started, so a day in
 * the past uses the plan that was in force then.
 */
import { MAIN_MEALS } from './meals';

export const GOALS = [
    { id: 'cut', label: 'Cut' },
    { id: 'maintain', label: 'Maintain' },
    { id: 'bulk', label: 'Bulk' },
];
export const goalLabel = (id) => GOALS.find((g) => g.id === id)?.label || '';

/** Everyday movement (walking around, chores) as a share of BMR. An estimate. */
export const MOVEMENT = 0.2;
export const movementOf = (bmr) => Math.round(bmr * MOVEMENT);
const CALORIES_PER_KG = 7700;
const BULK_EXTRA = 300;

export const round10 = (n) => Math.round(n / 10) * 10;
const n = (v) => Number(v) || 0;

/** Calories a day before exercise. Never below BMR. */
export const goalCalories = (goal, bmr) => {
    if (goal === 'maintain') return round10(bmr * (1 + MOVEMENT));
    if (goal === 'bulk') return round10(bmr * (1 + MOVEMENT)) + BULK_EXTRA;
    return round10(bmr);
};
export const suggestedProtein = (kg) => Math.round((kg * 1.6) / 5) * 5;
export const suggestedWater = (kg) => Math.round((kg * 35 + 350) / 100) * 100;

/** Kilos gained (+) or lost (−) a week at this many calories a day. */
export const weeklyPace = (calories, bmr) => ((calories - bmr * (1 + MOVEMENT)) * 7) / CALORIES_PER_KG;

/**
 * Weeks to the target weight, or null when these calories lead away from it.
 * Uses the pace as it's shown (to 0.1 kg), so the two add up.
 */
export const weeksToTarget = (kg, target, exactPace) => {
    const gap = target - kg;
    const pace = Math.round(exactPace * 10) / 10;
    if (Math.abs(gap) < 0.1) return 0;
    if (!pace || Math.sign(gap) !== Math.sign(pace)) return null;
    return Math.max(1, Math.round(gap / pace));
};

/** The plan in force on a day. `plans` is newest first. */
export const planOn = (plans, date) => plans.find((p) => p.start_date <= date) || null;

/** Every target for a day, from its plan and the body it applies to. */
export const targetsFor = (plan, { bmr, kg }) => plan && {
    goal: plan.goal,
    calories: n(plan.calories) || goalCalories(plan.goal, bmr),
    ownCalories: Boolean(plan.calories),
    protein: n(plan.protein_g) || suggestedProtein(kg),
    ownProtein: Boolean(plan.protein_g),
    water: n(plan.water_ml) || suggestedWater(kg),
    ownWater: Boolean(plan.water_ml),
    workouts: n(plan.workouts_per_week) || 4,
    targetWeight: plan.goal === 'maintain' ? null : n(plan.target_weight_kg) || null,
};

// ── Meals ──────────────────────────────────────────────────────────────────

const START_SHARES = { breakfast: 0.25, lunch: 0.35, snack: 0.1, dinner: 0.3 };
const DAYS_TO_LEARN = 7;

/**
 * How the day's calories split over the meals. A sensible split to start
 * with; after a week of logged days it follows how you really eat. A meal you
 * have on fewer than one day in four gets no share, so it's never asked of you.
 */
export const mealShares = (logs, date) => {
    const days = new Map();
    logs.forEach((l) => {
        if (l.type !== 'intake' || l.date >= date || !(l.meal_type in START_SHARES)) return;
        if (!days.has(l.date)) days.set(l.date, {});
        const day = days.get(l.date);
        day[l.meal_type] = (day[l.meal_type] || 0) + n(l.calories);
    });
    const full = [...days].filter(([, d]) => Object.keys(d).length >= 2)
        .sort(([a], [b]) => b.localeCompare(a)).slice(0, 28).map(([, d]) => d);
    if (full.length < DAYS_TO_LEARN) return START_SHARES;

    const sums = MAIN_MEALS.map((id) => full.reduce((t, d) => t + (d[id] || 0), 0));
    const total = sums.reduce((a, b) => a + b, 0);
    if (!total) return START_SHARES;
    const often = MAIN_MEALS.map((id) => full.filter((d) => d[id] > 0).length >= full.length / 4);
    const kept = sums.map((s, i) => (often[i] ? Math.max(0.05, s / total) : 0));
    const all = kept.reduce((a, b) => a + b, 0);
    return Object.fromEntries(MAIN_MEALS.map((id, i) => [id, kept[i] / all]));
};

const MEAL_TOLERANCE = 0.15;
const DAY_TOLERANCE = 0.05;
// The most and least a meal still to come is ever asked to make up for the others
const MOST = 1.15;
const LEAST = 0.7;

/** Is this far from the target the wrong way for the goal? Cut: over. Bulk: short. Maintain: either. */
const wrongWay = (goal, difference, tolerance) => (
    (goal !== 'bulk' && difference > tolerance) || (goal !== 'cut' && difference < -tolerance)
);

/**
 * Where the day stands, meal by meal.
 *
 * `eaten` is { mealId: calories }, `limit` the day's calories with exercise
 * added. `slot` is the meal the clock is on, or null for a day that's over.
 * Meals still to come share what's left, but never get an extreme amount: a
 * day that's far behind isn't fixed with one huge dinner.
 */
export const dayProgress = ({ goal, limit, eaten, shares, slot }) => {
    const total = Object.values(eaten).reduce((t, v) => t + n(v), 0);
    const left = limit - total;
    const now = slot ? MAIN_MEALS.indexOf(slot) : MAIN_MEALS.length;
    const toCome = (id, i) => i >= now && !eaten[id] && shares[id] > 0;
    const comingShare = MAIN_MEALS.filter(toCome).reduce((t, id) => t + shares[id], 0);

    const meals = MAIN_MEALS.map((id, i) => {
        const target = round10(limit * shares[id]);
        const coming = toCome(id, i);
        const fair = coming ? (left * shares[id]) / comingShare : 0;
        return {
            id,
            share: shares[id],
            target,
            coming,
            aim: coming ? round10(Math.min(target * MOST, Math.max(target * LEAST, fair))) : null,
            capped: coming && (fair > target * MOST || fair < target * LEAST),
            onTarget: Boolean(eaten[id]) && target > 0 && !wrongWay(goal, eaten[id] - target, target * MEAL_TOLERANCE),
        };
    });
    const expected = meals.filter((m) => !m.coming).reduce((t, m) => t + m.target, 0);
    const next = meals.find((m) => m.coming) || null;
    const difference = next ? total - expected : total - limit;
    return {
        total,
        left,
        meals,
        next,
        difference,
        off: total > 0 && wrongWay(goal, difference, limit * DAY_TOLERANCE),
    };
};
