/**
 * What "Get advice" is based on.
 *
 * The app works out every number and picks what matters most. The AI only
 * puts that into words, and `checkWords` turns its answer down if it uses a
 * number it wasn't given or judges a day that isn't over. `ownWords` is the
 * app's own version, for when the AI can't be reached or is turned down.
 */
import { goalLabel, round10, weeklyPace } from './plan';
import { mealById } from './meals';
import { baseName, foodKey, mealLine, portionOfEntry } from './portion';
import { isStrength, statusNote, waterNote, weightNote } from './dayNotes';
import { buildTrends, RANGES } from './trends';
import { scanChange, scanNote } from './inbody';
import { format, parseISO, subDays } from 'date-fns';

const num = (v) => Math.round(v).toLocaleString('en-IN');
const one = (v) => Math.round(v * 10) / 10;
const litres = (ml) => `${Math.round(ml / 10) / 100} L`;
const listed = (items) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items[0] || '');
export const clock = (time) => format(new Date(time), new Date(time).getMinutes() ? 'h:mm a' : 'h a').toLowerCase();

// ── What has been logged ───────────────────────────────────────────────────

/** Today in a few numbers, to tell whether anything has changed. */
export const snapshotOf = ({ date, day, limit, goal, slot, kg }) => ({
    date,
    meals: day.intakeLogs.reduce((acc, l) => {
        const id = mealById(l.meal_type) ? l.meal_type : 'snack';
        return { ...acc, [id]: Math.round((acc[id] || 0) + (Number(l.calories) || 0)) };
    }, {}),
    water: day.totalWaterMl,
    workouts: day.burnLogs.map((l) => `${l.name}, ${Math.round(Number(l.duration_mins) || 0)} min`).sort(),
    kg,
    limit,
    goal,
    slot,
});
export const isEmptyDay = (s) => !Object.keys(s.meals).length && !s.water && !s.workouts.length;

/** "850 calories at dinner and 500 ml of water", or null when nothing was added. */
export const whatsNew = (before, now) => {
    const added = [];
    Object.entries(now.meals).forEach(([id, calories]) => {
        const more = calories - (before.meals[id] || 0);
        if (more > 0) added.push(`${num(more)} calories at ${mealById(id).label.toLowerCase()}`);
    });
    if (now.water > before.water) added.push(`${num(now.water - before.water)} ml of water`);
    const had = [...before.workouts];
    now.workouts.forEach((w) => {
        const i = had.indexOf(w);
        if (i >= 0) had.splice(i, 1);
        else added.push(w.replace(/, 0 min$/, '').toLowerCase());
    });
    if (now.kg !== before.kg && now.kg) added.push(`a weight of ${one(now.kg)} kg`);
    return added.length ? listed(added) : null;
};

// ── The numbers ────────────────────────────────────────────────────────────

/** Foods eaten more than once in the last 4 weeks, with the amount had last time. */
const usualFoods = (logs, date) => {
    const from = format(subDays(parseISO(date), 28), 'yyyy-MM-dd');
    const foods = new Map();
    logs.forEach((l) => {
        if (l.type !== 'intake' || l.meal_type === 'water' || l.date < from || l.date > date) return;
        const key = foodKey(l.name);
        const f = foods.get(key) || { name: baseName(l.name), times: 0, meals: {}, last: l };
        f.times += 1;
        f.meals[l.meal_type] = (f.meals[l.meal_type] || 0) + 1;
        if (String(l.created_at || l.date) > String(f.last.created_at || f.last.date)) f.last = l;
        foods.set(key, f);
    });
    return [...foods.values()].filter((f) => f.times > 1).map((f) => {
        const portion = portionOfEntry(f.last);
        return {
            ...f,
            amount: portion.mode === 'unit' ? `${portion.amount} of them` : `${portion.amount} g`,
            calories: Math.round(Number(f.last.calories) || 0),
            protein: Math.round(Number(f.last.protein_g) || 0),
        };
    });
};
const forAI = ({ name, amount, calories, protein }) => ({ food: name, usualAmount: amount, calories, proteinGrams: protein });

/** Is the weight going where the goal wants it, and what would help? */
const weightPlan = ({ goal, change, kg, bmr, target, lastWeek }) => {
    if (change === null || !goal) return null;
    const { tone, text } = weightNote({ goal, change, kg, when: 'evening' });
    if (tone === 'good') return { good: true, verdict: text, action: 'Keep going as you are' };
    const gap = weeklyPace(target, bmr) - change; // kilos a week still missing; negative when it's going up too fast
    const by = round10(Math.min(300, Math.max(100, Math.abs(gap) * 1100)));
    const offPlan = lastWeek ? lastWeek.eaten - target - lastWeek.exercise : 0;
    const plan = `about ${num(target)} calories a day, plus what you burn exercising`;
    let action;
    // Getting to the plan comes before changing it
    if (gap > 0) action = offPlan < -100 ? `Get up to ${plan}` : `Eat about ${num(by)} more calories a day`;
    else if (offPlan > 100) action = `Get back to ${plan}`;
    // Never below what the body burns at rest: move more instead
    else action = target - by >= bmr ? `Eat about ${num(by)} fewer calories a day` : 'Add a 30 minute walk on most days';
    return { good: false, verdict: text, action };
};

/** What matters most tomorrow, most important first. */
const focusFor = ({ goal, protein, water, workouts, foods }) => {
    const list = [];
    if (protein.left >= protein.target * 0.15) {
        const more = Math.min(30, Math.max(10, Math.round(protein.left / 5) * 5));
        const from = foods.map((f) => f.name);
        list.push({
            id: 'protein',
            text: `Add about ${more} g of protein.${from.length ? ` ${listed(from)} ${from.length > 1 ? 'are' : 'is'} the best source${from.length > 1 ? 's' : ''} you already eat.` : ' Eggs, curd, dal or paneer all help.'}`,
        });
    }
    if (goal === 'bulk' && !workouts.strength) list.push({ id: 'strength', text: 'Do a strength session. It turns the extra food into muscle.' });
    if (water.ml < water.goal * 0.8) list.push({ id: 'water', text: 'Drink two glasses of water before lunch, so less is left for the evening.' });
    if (workouts.target && workouts.done < workouts.target) {
        const left = workouts.target - workouts.done;
        list.push({ id: 'workout', text: `Fit in a workout. ${left} more ${left === 1 ? 'reaches' : 'reach'} your weekly goal.` });
    }
    return list.length ? list : [{ id: 'same', text: 'Do the same again.' }];
};

/** Everything the sheets show and the AI is told. `input` comes from the Calories page. */
export const adviceFacts = (input) => {
    const { now, date, day, targets, limit, progress, kg, bmr, change, logs, waterLogs, weightLogs, bodyOn, week, trained, scans, when } = input;
    const goal = targets?.goal || null;
    const eaten = day.totalIntake;
    const next = progress?.next && progress.left > 0 ? { id: progress.next.id, name: mealById(progress.next.id).label, calories: progress.next.aim } : null;
    const foods = usualFoods(logs, date);
    const proteinFoods = foods.filter((f) => f.protein >= 5).sort((a, b) => b.protein / b.calories - a.protein / a.calories).slice(0, 3);
    const protein = { eaten: Math.round(day.totalProtein), target: targets?.protein || null };
    protein.left = protein.target ? Math.max(0, protein.target - protein.eaten) : 0;
    const water = { ml: day.totalWaterMl, goal: day.waterGoalMl };

    const t = buildTrends({ logs, waterLogs, weightLogs, bodyOn, range: RANGES[0], today: parseISO(date) });
    const lastWeek = t.loggedDays >= 3 ? {
        eaten: t.energy.eaten, burned: t.energy.burned, exercise: t.energy.exercise, balance: t.energy.balance,
        protein: Math.round(t.nutrients.find((x) => x.id === 'protein').average),
    } : null;

    const sessions = logs.filter((l) => l.type === 'burn' && l.date >= week[0].date && l.date <= date);
    const workouts = { done: trained, target: targets?.workouts || null, strength: sessions.filter(isStrength).length };
    const [scan, scanBefore] = scans.filter((s) => s.scan_date <= date);
    const scanDiff = scan ? scanChange(scan, scanBefore) : null;
    const weight = { kg, change, plan: weightPlan({ goal, change, kg, bmr, target: targets?.calories, lastWeek }) };

    return {
        now, when, goal, eaten, limit, left: limit - eaten, progress, next, protein, water, workouts, weight, lastWeek, bmr,
        moves: day.burnLogs,
        entries: day.intakeLogs,
        thenFoods: next ? foods.filter((f) => f.meals[next.id] > 1).sort((a, b) => b.meals[next.id] - a.meals[next.id]).slice(0, 5) : [],
        proteinFoods,
        focus: focusFor({ goal, protein, water, workouts, foods: proteinFoods.slice(0, 2) }),
        scan: scan ? { ...scan, change: scanDiff, since: scanBefore?.scan_date, note: scanDiff && scanNote(scanDiff) } : null,
        empty: !eaten && !water.ml && !day.burnLogs.length,
    };
};

// ── What the sheets show ───────────────────────────────────────────────────

/** The day against its goals, in rows. Evening only. */
export const dayRows = (f) => {
    const off = Math.abs(f.left);
    const near = off <= f.limit * 0.05;
    const under = { bulk: 'short', maintain: 'short', cut: 'under' }[f.goal] || 'left';
    const wrong = f.left < 0 ? f.goal !== 'bulk' : under === 'short';
    const calories = f.next ? { note: `${num(f.left)} left`, tone: 'plain' }
        : near && f.goal ? { note: 'On target', tone: 'good' }
            : { note: `${num(round10(off))} ${f.left < 0 ? 'over' : under}`, tone: wrong ? 'off' : 'plain' };
    const drink = waterNote({ total: f.water.ml, goal: f.water.goal, when: 'evening', now: f.now });
    const minutes = f.moves.reduce((t, l) => t + (Number(l.duration_mins) || 0), 0);
    return [
        { name: 'Calories', value: `${num(f.eaten)} of ${num(f.limit)}`, ...calories },
        {
            name: 'Protein',
            value: f.protein.target ? `${num(f.protein.eaten)} of ${num(f.protein.target)} g` : `${num(f.protein.eaten)} g`,
            note: !f.protein.target ? '' : f.protein.left ? `${num(f.protein.left)} g to go` : 'Goal reached',
            tone: !f.protein.target ? 'plain' : !f.protein.left ? 'good' : f.next || f.protein.left < f.protein.target * 0.15 ? 'plain' : 'off',
        },
        {
            name: 'Water',
            value: `${litres(f.water.ml)} of ${litres(f.water.goal)}`,
            note: f.water.ml >= f.water.goal ? 'Goal reached' : `${litres(f.water.goal - f.water.ml)} to go`,
            tone: f.water.ml >= f.water.goal ? 'good' : drink?.tone === 'off' || !f.water.ml ? 'off' : 'plain',
        },
        {
            name: 'Exercise',
            value: f.moves.length ? `${num(f.moves.reduce((t, l) => t + (Number(l.calories) || 0), 0))} burned` : 'None',
            note: f.moves.length ? `${listed([...new Set(f.moves.map((l) => l.name))])}${minutes ? `, ${minutes} min` : ''}` : '',
            tone: f.moves.length ? 'good' : 'plain',
        },
    ];
};

/** The first line of "Right now". Plain sums, never a verdict. */
export const nowLine = (f) => (f.empty
    ? `Nothing logged yet today. You have about ${num(f.limit)} calories to eat.`
    : `You've had ${num(f.eaten)} of ${num(f.limit)} calories. Water is at ${litres(f.water.ml)} of ${litres(f.water.goal)}.`);

export const KINDS = {
    now: { title: 'Right now', then: 'Next', field: 'next' },
    day: { title: 'Your day', then: 'Tomorrow', field: 'tomorrow' },
    weight: { title: 'Your weight', then: 'Next', field: 'next' },
};

/** The app's own words: { say, next }. */
export const ownWords = (kind, f) => {
    if (kind === 'now') {
        const names = f.proteinFoods.slice(0, 2).map((x) => x.name);
        const drink = f.water.ml < f.water.goal ? `A glass of water now and then gets you to ${litres(f.water.goal)}.` : '';
        if (!f.next) return { next: drink || 'You can leave it there for today, or have something light if you get hungry.' };
        const food = names.length && f.protein.left >= 20 ? ` For protein, have ${names.join(' or ')}.` : '';
        return { next: `${f.next.name}: about ${num(f.next.calories)} calories.${food}` };
    }
    if (kind === 'day') {
        if (f.empty) return { say: 'Nothing is logged for today yet.', next: 'Log each meal as you eat it, and this shows how the day went.' };
        const s = f.goal && statusNote({ goal: f.goal, limit: f.limit, progress: f.progress, when: 'evening' });
        return {
            say: s ? [s.lead, s.text].filter(Boolean).join(' ') : `You've had ${num(f.eaten)} of ${num(f.limit)} calories today.`,
            next: f.focus[0].text,
        };
    }
    const scan = f.scan?.note ? ` ${f.scan.note.text}` : '';
    if (f.weight.change === null) {
        return { say: `There aren't enough weigh-ins yet to see a direction.${scan}`, next: 'Weigh yourself 2 or 3 times a week, in the morning before eating. After two weeks you can see where it is going.' };
    }
    const moved = `${f.weight.change ? `${f.weight.change < 0 ? 'Down' : 'Up'} ${one(Math.abs(f.weight.change))} kg` : 'Steady'} this week.`;
    if (!f.weight.plan) return { say: `${moved}${scan}`, next: 'Pick cut, maintain or bulk in Your plan, and this can say if it is going the right way.' };
    return { say: `${f.weight.plan.verdict}${scan}`, next: `${f.weight.plan.action}.` };
};

// ── To and from the AI ─────────────────────────────────────────────────────

/** Only what this kind of advice needs. Numbers as they may be written. */
export const factsForAI = (kind, f) => {
    const goal = f.goal ? goalLabel(f.goal).toLowerCase() : 'none picked';
    const meal = f.next && { nextMeal: f.next.name, nextMealCalories: f.next.calories, foodsUsuallyHadThen: f.thenFoods.map(forAI) };
    const base = { goal, time: clock(f.now), neverBelowCalories: f.bmr, proteinFoods: f.proteinFoods.map(forAI) };
    if (kind === 'now') {
        return { ...base, caloriesSoFar: f.eaten, caloriesForTheDay: f.limit, proteinSoFarGrams: f.protein.eaten, proteinGoalGrams: f.protein.target, ...meal };
    }
    const lastWeek = f.lastWeek && {
        eatenADay: f.lastWeek.eaten, burnedADay: f.lastWeek.burned, proteinADayGrams: f.lastWeek.protein,
        [f.lastWeek.balance > 0 ? 'surplusADay' : 'deficitADay']: Math.abs(f.lastWeek.balance),
    };
    const workouts = { doneThisWeek: f.workouts.done, weeklyGoal: f.workouts.target, strengthSessionsThisWeek: f.workouts.strength };
    if (kind === 'day') {
        const byMeal = f.entries.reduce((m, e) => { const k = mealById(e.meal_type)?.label || 'Snack'; return { ...m, [k]: [...(m[k] || []), e] }; }, {});
        return {
            ...base, ...meal,
            today: Object.fromEntries(dayRows(f).map((r) => [r.name.toLowerCase(), [r.value, r.note].filter(Boolean).join(', ')])),
            meals: Object.fromEntries(Object.entries(byMeal).map(([k, list]) => [k, mealLine(list)])),
            focus: f.focus.slice(0, 2).map((x) => x.text),
            workouts, lastWeek,
        };
    }
    const { scan } = f;
    return {
        ...base,
        weightKg: one(f.weight.kg), changeThisWeekKg: f.weight.change,
        verdict: f.weight.plan?.verdict || null, action: f.weight.plan?.action || null,
        lastWeek, workouts,
        inbodyScan: scan && {
            date: scan.scan_date, skeletalMuscleKg: Number(scan.skeletal_muscle_kg) || null, bodyFatPercent: Number(scan.body_fat_pct) || null,
            ...(scan.change ? { previousDate: scan.since, muscleChangeKg: scan.change.skeletal_muscle_kg, fatChangeKg: scan.change.body_fat_kg, whatItShows: scan.note?.text } : {}),
        },
    };
};

const JUDGES = /\b(short|shortfall|behind|over(?!all)|exceed\w*|too (?:much|little|many|few|low|high)|not enough|low|lacking|missed|missing|failed|catch up|make up for)\b/i;
const numbersIn = (text) => (String(text).match(/\d[\d,]*(?:\.\d+)?/g) || []).map((x) => Number(x.replace(/,/g, '')));

const tidy = (text) => String(text)
    .replace(/[\p{Extended_Pictographic}\u200d\ufe0f*_#`]/gu, '')
    .replace(/\s*[—–]\s*|\s+-\s+/g, ', ')
    .replace(/!+/g, '.')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,])/g, '$1')
    .replace(/\b\d{4,5}\b/g, (n) => num(Number(n)))
    .trim();

/** The AI's answer as { say, next }, or null when it can't be used. */
export const checkWords = (kind, answer, facts) => {
    const fields = kind === 'now' ? ['next'] : ['say', KINDS[kind].field];
    const words = Object.fromEntries(fields.map((k) => [k === 'say' ? 'say' : 'next', typeof answer?.[k] === 'string' ? tidy(answer[k]) : '']));
    const text = Object.values(words).join(' ');
    if (Object.values(words).some((w) => w.length < 8 || w.length > 320)) return null;
    const known = new Set(numbersIn(JSON.stringify(facts)));
    if (numbersIn(text).some((v) => v > 3 && !known.has(v))) return null;
    if (kind === 'now' && JUDGES.test(text)) return null;
    return words;
};

/** The advice as the first message of a chat. */
export const chatMessage = (kind, f, words, at) => [
    `**${KINDS[kind].title}${kind === 'day' && at ? `, ${clock(at)}` : ''}**`,
    kind === 'now' ? nowLine(f) : words.say,
    ...(kind === 'day' && !f.empty ? [dayRows(f).map((r) => `- ${r.name}: ${r.value}${r.note ? ` (${r.note.charAt(0).toLowerCase()}${r.note.slice(1)})` : ''}`).join('\n')] : []),
    `**${KINDS[kind].then}:** ${words.next}`,
].join('\n\n');

export const CHAT_ASKS = {
    now: ['What should I eat next?', 'How do I get more protein?', 'How did I eat this week?'],
    day: ['What should I eat tomorrow?', 'How do I get more protein?', 'How did I eat this week?'],
    weight: ['How many calories should I eat a day?', 'How do I get more protein?', 'What does my InBody scan say?'],
};
