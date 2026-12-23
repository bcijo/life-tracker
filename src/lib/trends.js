/**
 * Numbers behind the Trends page.
 *
 * Only finished days count, so today (half eaten) never looks like a deficit.
 * Food averages also skip days without food logged, for the same reason.
 */
import { format, subDays, addDays, parseISO, differenceInCalendarDays } from 'date-fns';
import { baseName, foodKey } from './portion';
import { mealById } from './meals';
import { movementOf } from './plan';

/**
 * `needs`: days with food logged before a range says anything reliable.
 * `size`: days per point on a line, so long ranges show the drift, not the noise.
 */
export const RANGES = [
    { id: 'week', label: 'Week', days: 7, needs: 7, size: 1, name: 'the last 7 days', hint: 'Slide along to see a day' },
    { id: 'month', label: 'Month', days: 30, needs: 14, size: 3, name: 'the last 30 days', hint: '3-day averages. Slide to look closer' },
    { id: 'quarter', label: '3 months', days: 91, needs: 30, size: 7, name: 'the last 3 months', hint: 'Weekly averages. Slide to see a week' },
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
const isFood = (l) => l.type === 'intake' && l.meal_type !== 'water';

/** How many finished days have food logged. They don't have to be in a row. */
export const daysLogged = (logs, today) => new Set(logs.filter((l) => isFood(l) && l.date < today).map((l) => l.date)).size;

export const rangesFor = (count) => RANGES.filter((r) => count >= r.needs);

const groupByDate = (rows) => rows.reduce((map, r) => {
    if (!map.has(r.date)) map.set(r.date, []);
    map.get(r.date).push(r);
    return map;
}, new Map());

/** What was eaten and burned, in whole calories that add up as shown. */
const energyOf = (days) => {
    const [eaten, bmr, movement, exercise] = ['eaten', 'bmr', 'movement', 'exercise'].map((k) => Math.round(mean(days.map((d) => d[k]))));
    const burned = bmr + movement + exercise;
    return { eaten, bmr, movement, exercise, burned, balance: eaten - burned };
};

export const buildTrends = ({ logs, waterLogs, weightLogs, bodyOn, range, today = new Date() }) => {
    const [byLog, byWater, byWeight] = [logs, waterLogs, weightLogs].map(groupByDate);
    const from = iso(subDays(today, range.days));
    const until = iso(subDays(today, 1));

    // Days before the first entry aren't days without exercise, so leave them out
    const first = [...byLog.keys(), ...byWater.keys()].filter((d) => d >= from && d <= until).sort()[0];
    const earlier = [...byLog.keys(), ...byWater.keys()].some((d) => d < from);
    const start = earlier || !first ? from : first;

    const days = Array.from({ length: differenceInCalendarDays(parseISO(until), parseISO(start)) + 1 }, (_, i) => {
        const date = iso(addDays(parseISO(start), i));
        const dayLogs = byLog.get(date) || [];
        const food = dayLogs.filter(isFood);
        const moves = dayLogs.filter((l) => l.type === 'burn');
        // Water can be stored in either table, sometimes both
        const water = new Map([
            ...(byWater.get(date) || []).map((w) => [w.id, n(w.amount_ml)]),
            ...dayLogs.filter((l) => l.meal_type === 'water').map((l) => [l.id, n(l.grams) || 250]),
        ]);
        const { bmr } = bodyOn(date);
        const sum = (list, value) => list.reduce((t, l) => t + n(value(l)), 0);
        return {
            date,
            food,
            logged: food.length > 0,
            eaten: sum(food, (l) => l.calories),
            bmr,
            movement: movementOf(bmr),
            exercise: sum(moves, (l) => l.calories),
            minutes: sum(moves, (l) => l.duration_mins),
            trained: moves.length > 0,
            water: [...water.values()].reduce((a, b) => a + b, 0),
            meals: food.reduce((acc, l) => {
                const id = mealById(l.meal_type) ? l.meal_type : 'snack';
                return { ...acc, [id]: (acc[id] || 0) + n(l.calories) };
            }, {}),
            ...Object.fromEntries(NUTRIENTS.map((x) => [x.id, sum(food, (l) => l[x.column])])),
        };
    });

    // Points on the lines. Counted back from yesterday, so the last one is always complete
    const { size } = range;
    const groups = [];
    for (let end = days.length; end > 0; end -= size) {
        const chunk = days.slice(Math.max(0, end - size), end);
        const label = (pattern) => format(parseISO(chunk[0].date), pattern);
        groups.unshift({
            days: chunk,
            date: chunk[chunk.length - 1].date,
            title: size === 1 ? label('EEE d MMM') : size === 3 ? `3 days from ${label('d MMM')}` : `Week of ${label('d MMM')}`,
            label: label(size === 1 ? 'EEE' : 'd MMM'),
        });
    }
    const every = groups.length <= 7 ? 1 : groups.length <= 10 ? 3 : 4;
    const ticks = groups.map((g, i) => ({ date: g.date, label: (groups.length - 1 - i) % every ? '' : g.label }));

    const logged = days.filter((d) => d.logged);
    const watered = days.filter((d) => d.water > 0);
    /** One averaged point per group, skipping groups with no day that counts. */
    const line = (value, counts = (d) => d.logged) => groups.flatMap((g) => {
        const used = g.days.filter(counts);
        return used.length ? [{ date: g.date, title: g.title, value: mean(used.map(value)) }] : [];
    });

    const totals = logged.flatMap((d) => Object.entries(d.meals)).reduce((acc, [id, sum]) => ({ ...acc, [id]: (acc[id] || 0) + sum }), {});
    const eatenTotal = logged.reduce((t, d) => t + d.eaten, 0);
    const isWeekend = (d) => [0, 6].includes(parseISO(d.date).getDay());
    const [weekend, weekday] = [logged.filter(isWeekend), logged.filter((d) => !isWeekend(d))];
    const meals = Object.keys(totals).map((id) => {
        const value = (d) => d.meals[id] || 0;
        return {
            id,
            label: mealById(id).label,
            average: mean(logged.map(value)),
            share: eatenTotal ? totals[id] / eatenTotal : 0,
            points: line(value),
            weekendGap: weekend.length >= 2 && weekday.length >= 4 ? mean(weekend.map(value)) - mean(weekday.map(value)) : 0,
        };
    }).sort((a, b) => b.average - a.average);

    const foods = [...logged.flatMap((d) => d.food).reduce((map, l) => {
        const key = foodKey(l.name);
        const f = map.get(key) || { key, name: baseName(l.name), times: 0, calories: 0 };
        f.times += 1;
        f.calories += n(l.calories);
        return map.set(key, f);
    }, new Map()).values()]
        .map((f) => ({ ...f, share: eatenTotal ? f.calories / eatenTotal : 0 }))
        .sort((a, b) => b.calories - a.calories)
        .slice(0, 10);

    return {
        ticks,
        days: days.length,
        loggedDays: logged.length,
        energy: logged.length ? energyOf(logged) : null,
        energyPoints: groups.flatMap((g) => {
            const used = g.days.filter((d) => d.logged);
            return used.length ? [{ date: g.date, title: g.title, day: size === 1 ? g.date : null, ...energyOf(used) }] : [];
        }),
        meals,
        foods,
        nutrients: NUTRIENTS.map((x) => ({
            ...x,
            average: mean(logged.map((d) => d[x.id])),
            points: line((d) => d[x.id]),
            reached: (goal) => logged.filter((d) => Math.round(d[x.id]) >= goal).length,
        })),
        water: {
            days: watered.length,
            average: mean(watered.map((d) => d.water)),
            points: line((d) => d.water / 1000, (d) => d.water > 0),
            reached: (goal) => watered.filter((d) => d.water >= goal).length,
        },
        exercise: {
            trained: days.filter((d) => d.trained).length,
            minutes: days.reduce((t, d) => t + d.minutes, 0),
            average: mean(days.map((d) => d.exercise)),
            points: line((d) => d.exercise, () => true),
        },
        weight: weightTrendOf(byWeight, { from, size, today }),
    };
};

/**
 * Weigh-ins, today's included since a weigh-in is never half done. Long ranges
 * average each stretch, because water and food move weight by a kilo a day.
 */
const weightTrendOf = (byWeight, { from, size, today }) => {
    const kg = (date) => n(byWeight.get(date)[0].weight_kg);
    const dates = [...byWeight.keys()].filter((d) => d <= iso(today)).sort();
    const inside = dates.filter((d) => d >= from);
    if (!inside.length) return null;
    const point = (list) => ({
        date: list[list.length - 1],
        since: list[0],
        title: list.length > 1 ? `Average from ${format(parseISO(list[0]), 'd MMM')} to ${format(parseISO(list[list.length - 1]), 'd MMM')}` : format(parseISO(list[0]), 'EEE d MMM'),
        value: mean(list.map(kg)),
    });
    let points;
    if (size === 1) {
        // Start from the weigh-in before this week, so there's something to compare with
        const prior = dates.filter((d) => d < from).pop();
        const near = prior && differenceInCalendarDays(parseISO(from), parseISO(prior)) <= 14;
        points = [...(near ? [prior] : []), ...inside].map((d) => point([d]));
    } else {
        const stretches = inside.reduce((map, d) => {
            const k = Math.floor(differenceInCalendarDays(today, parseISO(d)) / size);
            return map.set(k, [...(map.get(k) || []), d]);
        }, new Map());
        points = [...stretches.values()].map(point);
    }
    const change = points[points.length - 1].value - points[0].value;
    return { points, latest: kg(inside[inside.length - 1]), change, since: points[0].since };
};
