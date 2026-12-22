/**
 * Numbers behind the Trends page.
 *
 * Averages cover finished days with food logged, so a day you didn't log (or
 * today, half eaten) doesn't make it look as if you ate less than you did.
 */
import { format, subDays, parseISO, differenceInCalendarDays } from 'date-fns';
import { baseName, foodKey } from './portion';
import { mealById } from './meals';

export const RANGES = [
    { id: 'week', label: 'Week', days: 7, before: 'the week before' },
    { id: 'month', label: 'Month', days: 30, before: 'the 30 days before' },
    { id: 'quarter', label: '3 months', days: 91, before: 'the 3 months before' },
];

export const NUTRIENTS = [
    { id: 'protein', label: 'Protein', column: 'protein_g' },
    { id: 'carbs', label: 'Carbs', column: 'carbs_g' },
    { id: 'fat', label: 'Fat', column: 'fat_g' },
    { id: 'fiber', label: 'Fibre', column: 'fiber_g' },
    { id: 'sugar', label: 'Sugar', column: 'sugar_g' },
];

const n = (v) => Number(v) || 0;
const iso = (d) => format(d, 'yyyy-MM-dd');
const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);

const groupByDate = (rows) => rows.reduce((map, r) => {
    if (!map.has(r.date)) map.set(r.date, []);
    map.get(r.date).push(r);
    return map;
}, new Map());

/** One record per day, oldest first, ending `offset` days before today. */
const daysOf = ({ byLog, byWater, byWeight, restingBurn, goal, today }, count, offset = 0) => (
    Array.from({ length: count }, (_, i) => {
        const date = iso(subDays(today, offset + count - 1 - i));
        const logs = byLog.get(date) || [];
        const food = logs.filter((l) => l.type === 'intake' && l.meal_type !== 'water');
        const moves = logs.filter((l) => l.type === 'burn');
        // Water can be stored in either table, sometimes both
        const water = new Map([
            ...(byWater.get(date) || []).map((w) => [w.id, n(w.amount_ml)]),
            ...logs.filter((l) => l.meal_type === 'water').map((l) => [l.id, n(l.grams) || 250]),
        ]);
        const exercise = moves.reduce((t, l) => t + n(l.calories), 0);
        return {
            date,
            food,
            isToday: offset + count - 1 - i === 0,
            logged: food.length > 0,
            eaten: food.reduce((t, l) => t + n(l.calories), 0),
            limit: (goal || restingBurn) + exercise,
            exercise,
            minutes: moves.reduce((t, l) => t + n(l.duration_mins), 0),
            sessions: moves.length,
            water: [...water.values()].reduce((a, b) => a + b, 0),
            weight: byWeight.has(date) ? n(byWeight.get(date)[0].weight_kg) : null,
            ...Object.fromEntries(NUTRIENTS.map((x) => [x.id, food.reduce((t, l) => t + n(l[x.column]), 0)])),
        };
    })
);

export const buildTrends = ({ logs, waterLogs, weightLogs, restingBurn, goal, waterGoal, range, today = new Date() }) => {
    const byWeight = groupByDate(weightLogs);
    const ctx = { byLog: groupByDate(logs), byWater: groupByDate(waterLogs), byWeight, restingBurn, goal, today };
    const days = daysOf(ctx, range.days);
    const previous = daysOf(ctx, range.days, range.days);
    const counted = days.filter((d) => d.logged && !d.isToday);
    const base = counted.length ? counted : days.filter((d) => d.logged);
    const basePrevious = previous.filter((d) => d.logged);
    const food = base.flatMap((d) => d.food);
    const total = food.reduce((t, l) => t + n(l.calories), 0);

    // Average per logged day at each meal
    const mealTotals = food.reduce((acc, l) => {
        const id = mealById(l.meal_type) ? l.meal_type : 'snack';
        acc[id] = (acc[id] || 0) + n(l.calories);
        return acc;
    }, {});
    const meals = Object.entries(mealTotals)
        .map(([id, sum]) => ({ id, label: mealById(id).label, average: sum / base.length, share: total ? sum / total : 0 }))
        .sort((a, b) => b.average - a.average);

    const foods = [...food.reduce((map, l) => {
        const key = foodKey(l.name);
        const f = map.get(key) || { key, name: baseName(l.name), times: 0, calories: 0 };
        f.times += 1;
        f.calories += n(l.calories);
        return map.set(key, f);
    }, new Map()).values()]
        .map((f) => ({ ...f, share: total ? f.calories / total : 0 }))
        .sort((a, b) => b.calories - a.calories)
        .slice(0, 6);

    const weekend = base.filter((d) => [0, 6].includes(parseISO(d.date).getDay()));
    const weekday = base.filter((d) => ![0, 6].includes(parseISO(d.date).getDay()));
    const finished = days.filter((d) => !d.isToday);
    // Start from the weigh-in before this period, so there's something to compare with
    const inRange = days.filter((d) => d.weight !== null).map((d) => ({ date: d.date, weight: d.weight }));
    const prior = [...byWeight.keys()].filter((date) => date < days[0].date && differenceInCalendarDays(parseISO(days[0].date), parseISO(date)) <= 45).sort().pop();
    const weights = inRange.length && prior ? [{ date: prior, weight: n(byWeight.get(prior)[0].weight_kg) }, ...inRange] : inRange;

    return {
        days,
        loggedDays: base.length,
        eaten: mean(base.map((d) => d.eaten)),
        limit: mean(base.map((d) => d.limit)),
        daysUnder: base.filter((d) => d.eaten <= d.limit).length,
        // Only worth saying when both periods have something to compare
        change: base.length >= 3 && basePrevious.length >= 3 ? mean(base.map((d) => d.eaten)) - mean(basePrevious.map((d) => d.eaten)) : null,
        weekendGap: weekend.length >= 2 && weekday.length >= 4 ? mean(weekend.map((d) => d.eaten)) - mean(weekday.map((d) => d.eaten)) : null,
        nutrients: NUTRIENTS.map((x) => ({ ...x, average: mean(base.map((d) => d[x.id])) })),
        meals,
        foods,
        water: { average: mean(finished.filter((d) => d.water > 0).map((d) => d.water)), daysMet: finished.filter((d) => d.water >= waterGoal).length, days: finished.length, any: days.some((d) => d.water > 0) },
        exercise: { sessions: days.reduce((t, d) => t + d.sessions, 0), minutes: days.reduce((t, d) => t + d.minutes, 0), calories: days.reduce((t, d) => t + d.exercise, 0) },
        weight: weights.length ? { points: weights, latest: weights[weights.length - 1].weight, change: weights[weights.length - 1].weight - weights[0].weight } : null,
    };
};

/**
 * Bars for a chart: one per day, or one per week over long ranges.
 * `skipEmpty` averages only the days that have a value.
 */
export const toBars = (days, value, { skipEmpty = true, sum = false } = {}) => {
    const label = (date, pattern) => format(parseISO(date), pattern);
    if (days.length <= 31) {
        return days.map((d, i) => ({
            key: d.date,
            date: d.date,
            value: value(d),
            limit: d.limit,
            title: d.isToday ? 'Today so far' : label(d.date, 'EEE d MMM'),
            tick: days.length <= 7 ? label(d.date, 'EEE') : (days.length - 1 - i) % 7 === 0 ? label(d.date, 'd MMM') : '',
        }));
    }
    const weeks = [];
    for (let i = 0; i < days.length; i += 7) {
        const chunk = days.slice(i, i + 7);
        const used = skipEmpty && !sum ? chunk.filter((d) => value(d) > 0) : chunk;
        const values = used.map(value);
        weeks.push({
            key: chunk[0].date,
            value: sum ? values.reduce((a, b) => a + b, 0) : mean(values),
            limit: mean((used.length ? used : chunk).map((d) => d.limit)),
            title: `Week of ${label(chunk[0].date, 'd MMM')}`,
            tick: weeks.length % 4 === 0 ? label(chunk[0].date, 'd MMM') : '',
        });
    }
    return weeks;
};
