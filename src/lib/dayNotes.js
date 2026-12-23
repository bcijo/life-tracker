/**
 * The short sentences on the Calories page.
 *
 * Nothing says "short", "behind" or "over" before EVENING: until then a day
 * isn't finished, so the notes only say what's next. A note is
 * { lead?, text, tone }, where tone is 'good', 'off' or 'plain'.
 */
import { goalLabel } from './plan';
import { mealById } from './meals';

export const EVENING = 19;
export const isEvening = (now) => now.getHours() >= EVENING;

const num = (v) => Math.round(v).toLocaleString('en-IN');
const about = (v) => num(Math.round(Math.abs(v) / 10) * 10);
const kilos = (v) => `${Math.round(Math.abs(v) * 10) / 10} kg`;
const mealName = (id) => mealById(id)?.label || '';
const yourGoal = (goal) => (goal === 'maintain' ? '' : ` for your ${goalLabel(goal).toLowerCase()}`);

/** One line under the big number. `when` is 'day', 'evening' or 'past'. */
export const statusNote = ({ goal, limit, progress, when }) => {
    const { total, difference, off, next } = progress;
    // Well past what the goal needs, in the direction that isn't "off": still no win
    const tooMuch = goal === 'bulk' && total > limit * 1.15;
    const tooLittle = goal === 'cut' && !next && difference < -limit * 0.2;
    const nextLine = next ? `${mealName(next.id)} can be about ${num(next.aim)}.` : '';

    if (!total) {
        if (when === 'past') return null;
        if (when === 'evening') return { lead: 'Nothing logged yet today.', text: nextLine, tone: 'plain' };
        return { lead: `${num(limit)} to eat today.`, text: next ? `Start with about ${num(next.aim)} at ${mealName(next.id).toLowerCase()}.` : '', tone: 'plain' };
    }

    if (when === 'day') {
        if (!off && !tooMuch) return { lead: `On track${yourGoal(goal)}.`, text: nextLine, tone: 'good' };
        return next ? { text: nextLine, tone: 'plain' } : null;
    }

    const amount = `${about(difference)} ${difference < 0 ? 'short' : 'over'}`;
    const day = when === 'past' ? 'that day' : 'today';
    if (tooMuch) {
        return { lead: when === 'past' ? 'More than your bulk needed.' : "That's enough for today.", text: next ? `A light ${mealName(next.id).toLowerCase()} will do.` : "One day won't change much.", tone: 'plain' };
    }
    if (next) {
        if (!off) return { lead: `On track${yourGoal(goal)}.`, text: nextLine, tone: 'good' };
        return {
            lead: `${amount} so far.`,
            text: next.capped
                ? `About ${num(next.aim)} at ${mealName(next.id).toLowerCase()} is enough. One day won't change much.`
                : `About ${num(next.aim)} at ${mealName(next.id).toLowerCase()} gets you back on track.`,
            tone: 'off',
        };
    }

    if (off) return { lead: `${amount} ${day}.`, text: "One day won't change much.", tone: 'off' };
    if (tooLittle) {
        return { lead: `${about(difference)} under your plan ${day}.`, text: 'Eating enough helps you keep muscle.', tone: 'plain' };
    }
    if (goal === 'maintain') return { lead: when === 'past' ? 'On target.' : 'You did it.', text: 'You ate about as much as you burn.', tone: 'good' };
    return {
        lead: when === 'past' ? 'On target.' : 'You did it.',
        text: `${when === 'past' ? 'This day' : 'Today'} moved you towards your ${goalLabel(goal).toLowerCase()} goal.`,
        tone: 'good',
    };
};

// ── Water ──

/** Spreads the goal from 7 am to 10 pm and says how far along you are. */
export const waterNote = ({ total, goal, when, now }) => {
    if (total >= goal) return { text: 'Goal reached.', tone: 'good' };
    if (when !== 'evening' || !total) return null;
    const due = goal * Math.min(1, Math.max(0, now.getHours() + now.getMinutes() / 60 - 7) / 15);
    const behind = Math.round((due - total) / 250) * 250;
    if (behind < 250) return { text: 'On track for the day.', tone: 'good' };
    return { text: `${behind >= 1000 ? `${behind / 1000} L` : `${behind} ml`} behind for this time of day. A glass or two before bed gets you closer.`, tone: 'off' };
};

/** When in the day most of the water is drunk, or null without enough to go on. */
export const waterHabit = (logs) => {
    const parts = { morning: 0, afternoon: 0, evening: 0 };
    const days = new Set();
    logs.forEach((w) => {
        if (!w.created_at) return;
        const hour = new Date(w.created_at).getHours();
        parts[hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'] += Number(w.amount_ml) || 0;
        days.add(w.date);
    });
    const total = parts.morning + parts.afternoon + parts.evening;
    if (days.size < 5 || !total) return null;
    const [part, amount] = Object.entries(parts).sort((a, b) => b[1] - a[1])[0];
    return amount / total >= 0.45 ? `You drink most of it in the ${part}.` : null;
};

// ── Exercise ──

const STRENGTH = /gym|strength|weight|lift|resistance|squat|deadlift|bench|press|push|pull|calisthenic|crossfit|dumbbell|barbell|kettlebell|leg day/i;
const WALK = /walk|treadmill/i;
export const isStrength = (session) => STRENGTH.test(session.name);

/** `sessions` are this week's, `done` the days trained, `daysLeft` the days after today. */
export const exerciseNote = ({ goal, sessions, done, target, daysLeft, when }) => {
    if (when !== 'evening' || !sessions.length) return null;
    const strength = sessions.some(isStrength);
    const kind = sessions.every((s) => WALK.test(s.name)) ? 'All walks' : 'All cardio';
    if (!strength && sessions.length > 1 && goal === 'bulk') return { text: `${kind} so far. Bulking needs strength training.`, tone: 'off' };
    if (!strength && sessions.length > 1 && goal === 'cut') return { text: 'Good for your cut. One strength day would help you keep muscle.', tone: 'good' };
    const left = target - done;
    if (left <= 0) return { text: 'Weekly goal reached.', tone: 'good' };
    if (left > daysLeft) return { text: `${left} more to reach your weekly goal, with ${daysLeft === 0 ? 'no days' : daysLeft === 1 ? 'one day' : `${daysLeft} days`} left.`, tone: 'off' };
    return { text: `${left} more to reach your weekly goal.`, tone: 'plain' };
};

// ── Weight ──

const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/**
 * This week's average against last week's. Water and food move weight by a
 * kilo from day to day, so single weigh-ins say little.
 */
export const weightTrend = (logs, date) => {
    const average = (from, to) => {
        const kgs = logs.filter((w) => { const ago = daysBetween(w.date, date); return ago >= from && ago <= to; }).map((w) => Number(w.weight_kg));
        return kgs.length ? kgs.reduce((a, b) => a + b, 0) / kgs.length : null;
    };
    const now = average(0, 6);
    const before = average(7, 13);
    return now === null || before === null ? null : Math.round((now - before) * 10) / 10;
};

export const weightWords = (change) => (change ? `${change < 0 ? 'Down' : 'Up'} ${kilos(change)} this week` : 'Steady this week');

/** Whether the week's change is what the goal asks for. Judged only in the evening. */
export const weightNote = ({ goal, change, kg, when }) => {
    if (change === null) return null;
    const words = weightWords(change);
    if (when !== 'evening' || !goal) return { text: `${words}.`, tone: 'plain' };
    if (goal === 'maintain') {
        return Math.abs(change) <= 0.3 ? { text: `${words}, right where you want it.`, tone: 'good' } : { text: `${words}. You want it steady.`, tone: 'off' };
    }
    const right = goal === 'cut' ? change < 0 : change > 0;
    if (!right) return { text: `${words}. A ${goal} should go ${goal === 'cut' ? 'down' : 'up'}.`, tone: 'off' };
    if (Math.abs(change) > kg * (goal === 'cut' ? 0.01 : 0.006)) {
        return { text: `${words}, faster than planned. ${goal === 'cut' ? 'Eating a little more helps you keep muscle.' : 'Eating a little less keeps more of it muscle.'}`, tone: 'off' };
    }
    return { text: `${words}, right for a ${goal}.`, tone: 'good' };
};
