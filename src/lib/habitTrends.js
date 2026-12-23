import { format, subDays, getDay } from 'date-fns';
import { getLocalDateStr } from '../hooks/useHabits';

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const MIN_TREND_DAYS = 7;

const normalizeEntryDate = (entry) => {
    if (typeof entry === 'string') return { date: entry.split('T')[0], status: 'completed' };
    if (entry && entry.date) return { date: String(entry.date).split('T')[0], status: entry.status || 'completed' };
    return null;
};

/**
 * Counts distinct calendar days where at least one habit was recorded
 * as completed or failed (paused days do not count as tracked activity).
 */
export const countRecordedDays = (habits = []) => {
    const dates = new Set();
    habits.forEach((h) => {
        (h.history || []).forEach((raw) => {
            const entry = normalizeEntryDate(raw);
            if (entry && (entry.status === 'completed' || entry.status === 'failed')) {
                dates.add(entry.date);
            }
        });
    });
    return dates.size;
};

const isHabitTrackedOn = (habit, dateStr, globalStart) => {
    if (habit.is_paused) return false;
    if (globalStart && dateStr < globalStart) return false;
    if (habit.tracking_start_date && dateStr < habit.tracking_start_date) return false;
    return true;
};

/**
 * Computes completion rate stats across a list of day Date objects.
 */
const tallyWindow = (habits, getStatusForDate, days, globalStart) => {
    let done = 0;
    let expected = 0;
    let morningDone = 0;
    let morningExpected = 0;
    let eveningDone = 0;
    let eveningExpected = 0;
    let perfectDays = 0;
    let longestRun = 0;
    let currentRun = 0;

    const byDow = Array.from({ length: 7 }, () => ({ done: 0, expected: 0 }));
    const perHabit = new Map(habits.map((h) => [h.id, { done: 0, expected: 0, skipped: 0 }]));

    days.forEach((date) => {
        const dateStr = getLocalDateStr(date);
        const dow = getDay(date);
        let dayDone = 0;
        let dayExpected = 0;

        habits.forEach((h) => {
            if (!isHabitTrackedOn(h, dateStr, globalStart)) return;
            const activeDays = h.active_days || ALL_DAYS;
            if (!activeDays.includes(dow)) return;
            const status = getStatusForDate(h, dateStr);
            if (status === 'paused') return;

            expected += 1;
            dayExpected += 1;
            byDow[dow].expected += 1;

            const bucket = perHabit.get(h.id);
            bucket.expected += 1;

            const isEvening = h.time_of_day === 'evening';
            if (isEvening) eveningExpected += 1;
            else morningExpected += 1;

            if (status === 'completed') {
                done += 1;
                dayDone += 1;
                byDow[dow].done += 1;
                bucket.done += 1;
                if (isEvening) eveningDone += 1;
                else morningDone += 1;
            } else {
                bucket.skipped += 1;
            }
        });

        if (dayExpected > 0 && dayDone === dayExpected) {
            perfectDays += 1;
            currentRun += 1;
            if (currentRun > longestRun) longestRun = currentRun;
        } else if (dayExpected > 0) {
            currentRun = 0;
        }
    });

    return {
        done,
        expected,
        rate: expected > 0 ? Math.round((done / expected) * 100) : 0,
        morning: morningExpected > 0 ? Math.round((morningDone / morningExpected) * 100) : null,
        evening: eveningExpected > 0 ? Math.round((eveningDone / eveningExpected) * 100) : null,
        perfectDays,
        longestRun,
        byDow,
        perHabit,
    };
};

const makeDays = (endDate, length) => Array.from({ length }, (_, i) => subDays(endDate, length - 1 - i));

/**
 * Computes Week (7 days), Month (30 days), or Quarter (12 weeks / 84 days)
 * trends and concise insights straight from live habit history.
 */
export const computeHabitTrends = (habits = [], getStatusForDate, range = 'week', globalStart = null) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const activeHabits = habits.filter((h) => !h.is_paused);
    const windowLen = range === 'month' ? 30 : range === 'quarter' ? 84 : 7;
    const currentDays = makeDays(today, windowLen);
    const prevEnd = subDays(today, windowLen);
    const prevDays = makeDays(prevEnd, windowLen);

    const cur = tallyWindow(activeHabits, getStatusForDate, currentDays, globalStart);
    const prev = tallyWindow(activeHabits, getStatusForDate, prevDays, globalStart);

    const overallDelta = prev.expected > 0 && cur.expected > 0 ? cur.rate - prev.rate : null;

    let bars = [];
    let chartTitle = 'Last 7 days';
    let compareLabel = 'vs last week';
    let tight = false;
    let sparseTicks = null;

    if (range === 'week') {
        bars = currentDays.map((d, i) => {
            const t = tallyWindow(activeHabits, getStatusForDate, [d], globalStart);
            return {
                label: WEEKDAY_SHORT[getDay(d)],
                readout: i === currentDays.length - 1 ? 'Today' : format(d, 'EEE d MMM'),
                pct: t.expected > 0 ? t.rate : 0,
                done: t.done,
                total: t.expected,
            };
        });
    } else if (range === 'month') {
        chartTitle = 'Last 30 days';
        compareLabel = 'vs prior 30 days';
        tight = true;
        sparseTicks = [
            format(currentDays[0], 'd MMM'),
            format(currentDays[Math.floor(currentDays.length / 2)], 'd MMM'),
            'Today',
        ];
        bars = currentDays.map((d, i) => {
            const t = tallyWindow(activeHabits, getStatusForDate, [d], globalStart);
            return {
                label: format(d, 'd'),
                readout: i === currentDays.length - 1 ? 'Today' : format(d, 'd MMM'),
                pct: t.expected > 0 ? t.rate : 0,
                done: t.done,
                total: t.expected,
            };
        });
    } else {
        chartTitle = 'Last 12 weeks';
        compareLabel = 'vs prior quarter';
        sparseTicks = [
            format(currentDays[0], 'MMM'),
            format(currentDays[Math.floor(currentDays.length / 2)], 'MMM'),
            format(today, 'MMM'),
        ];
        bars = Array.from({ length: 12 }, (_, w) => {
            const slice = currentDays.slice(w * 7, w * 7 + 7);
            const t = tallyWindow(activeHabits, getStatusForDate, slice, globalStart);
            return {
                label: `W${w + 1}`,
                readout: `Week of ${format(slice[0], 'd MMM')}`,
                pct: t.expected > 0 ? t.rate : 0,
                done: t.done,
                total: t.expected,
            };
        });
    }

    const habitStats = activeHabits
        .map((h) => {
            const c = cur.perHabit.get(h.id) || { done: 0, expected: 0, skipped: 0 };
            const p = prev.perHabit.get(h.id) || { done: 0, expected: 0, skipped: 0 };
            const rate = c.expected > 0 ? Math.round((c.done / c.expected) * 100) : 0;
            const prevRate = p.expected > 0 ? Math.round((p.done / p.expected) * 100) : null;
            return {
                id: h.id,
                name: h.name,
                rate,
                delta: prevRate !== null && c.expected > 0 ? rate - prevRate : null,
                done: c.done,
                expected: c.expected,
                skipped: c.skipped,
            };
        })
        .filter((h) => h.expected > 0)
        .sort((a, b) => b.rate - a.rate || b.done - a.done);

    // Build concise two line insights with zero hyphens or dashes
    const insights = [];

    const improved = habitStats
        .filter((h) => h.delta !== null && h.delta > 0)
        .sort((a, b) => b.delta - a.delta)[0];
    if (improved) {
        const eyebrow = range === 'month' ? 'Biggest glow up' : range === 'quarter' ? 'Most progressed' : 'Most improved';
        insights.push({ eyebrow, stat: `↑ ${improved.delta}%`, tone: 'up', title: improved.name });
    }

    const dodged = habitStats
        .filter((h) => h.skipped > 0)
        .sort((a, b) => b.skipped - a.skipped || a.rate - b.rate)[0];
    if (dodged) {
        const eyebrow = range === 'month' ? 'Your nemesis' : range === 'quarter' ? 'Hardest to love' : 'Dodged most';
        const stat = range === 'quarter' ? `${dodged.rate}%` : `${dodged.skipped} skipped`;
        insights.push({ eyebrow, stat, tone: 'soft', title: dodged.name });
    }

    const anchor = habitStats
        .filter((h) => h.expected >= 3)
        .sort((a, b) => b.rate - a.rate || b.expected - a.expected)[0];
    if (anchor) {
        const eyebrow = range === 'month' ? 'Most reliable' : range === 'quarter' ? 'Quiet legend' : 'Your anchor';
        insights.push({ eyebrow, stat: `${anchor.rate}%`, tone: 'plain', title: anchor.name });
    }

    const bestDow = cur.byDow
        .map((d, idx) => ({ idx, rate: d.expected > 0 ? Math.round((d.done / d.expected) * 100) : -1, expected: d.expected }))
        .filter((d) => d.expected > 0)
        .sort((a, b) => b.rate - a.rate)[0];

    if (range === 'quarter' && cur.longestRun >= 2) {
        insights.push({
            eyebrow: 'Longest perfect run',
            stat: `${cur.longestRun} days`,
            tone: 'plain',
            title: cur.perfectDays === 1 ? '1 perfect day' : `${cur.perfectDays} perfect days`,
        });
    } else if (bestDow) {
        insights.push({
            eyebrow: range === 'month' ? 'Strongest day' : 'Best day',
            stat: `${bestDow.rate}%`,
            tone: 'plain',
            title: WEEKDAY_NAMES[bestDow.idx],
        });
    }

    return {
        avg: cur.rate,
        delta: overallDelta,
        deltaText: overallDelta === null
            ? ''
            : overallDelta > 0
                ? `↑ ${overallDelta}% ${compareLabel}`
                : overallDelta < 0
                    ? `↓ ${Math.abs(overallDelta)}% ${compareLabel}`
                    : `Steady ${compareLabel}`,
        summary: `${cur.done} of ${cur.expected} scheduled habits done · ${cur.perfectDays} ${cur.perfectDays === 1 ? 'perfect day' : 'perfect days'}`,
        chartTitle,
        compareLabel,
        tight,
        sparseTicks,
        bars,
        morning: cur.morning,
        evening: cur.evening,
        habitStats,
        insights,
    };
};

/**
 * Built in gentle micro step nudges when offline or without a Groq key.
 */
export const getLocalFallbackNudge = (habitName = '', variant = 0) => {
    const n = String(habitName).toLowerCase();
    const sets = [
        {
            test: /leetcode|code|coding|dsa|program|algo|study|math/,
            lines: [
                'Just open one question and read the prompt. Even looking at it counts today.',
                'Set a two minute timer and outline just the first idea on paper.',
            ],
        },
        {
            test: /read|book|page/,
            lines: [
                'Just open your book to the bookmark and read one page. You can stop right after.',
                'Read just one paragraph before checking your phone again.',
            ],
        },
        {
            test: /run|walk|step|jog|gym|workout|strength|exercise|lift|stretch|yoga/,
            lines: [
                'Put on your shoes and give it two easy minutes. Starting is the whole win.',
                'Do a tiny warm up right where you are and let momentum take over.',
            ],
        },
        {
            test: /meditat|breath|calm|mindful/,
            lines: [
                'Sit comfortably for three slow breaths. That is all you need to start.',
                'Close your eyes for sixty quiet seconds before moving on.',
            ],
        },
        {
            test: /journal|write|diary|note/,
            lines: [
                'Write just one honest sentence about today. No pressure for more.',
                'Open the page and jot down three words describing how you feel.',
            ],
        },
        {
            test: /water|hydrat|drink/,
            lines: [
                'Pour a single glass right now and take a few sips.',
                'Keep water beside you and take one slow sip.',
            ],
        },
        {
            test: /sleep|bed|screen/,
            lines: [
                'Put your phone down across the room for five minutes to unwind.',
                'Dim one light now to gently signal bedtime.',
            ],
        },
    ];

    const match = sets.find((s) => s.test.test(n));
    const pool = match ? match.lines : [
        'Lower the bar to two minutes. Just open it, take the first tiny step, and mark it done when you begin.',
        'Start small today. Showing up for one easy minute keeps the rhythm alive.',
    ];
    return pool[variant % pool.length];
};
