import { format, parseISO, startOfMonth, endOfMonth, subMonths, addMonths, subDays, getDate, getDaysInMonth, getDay } from 'date-fns';

export const FINANCE_PALETTE = [
    'cat-1',
    'cat-2',
    'cat-3',
    'cat-4',
    'cat-5',
    'cat-6',
];

const LEGACY_HEX_TO_KEY = {
    '#3b566f': 'cat-1',
    '#5d7a4a': 'cat-2',
    '#a8741f': 'cat-3',
    '#4c8782': 'cat-4',
    '#96536c': 'cat-5',
    '#bd5f2b': 'cat-6',
};

export const resolveFinanceColor = (value, fallbackIdx = null) => {
    if (typeof value === 'string') {
        const trimmed = value.trim().toLowerCase();
        if (/^cat-[1-6]$/.test(trimmed)) return `var(--f-${trimmed})`;
        if (LEGACY_HEX_TO_KEY[trimmed]) return `var(--f-${LEGACY_HEX_TO_KEY[trimmed]})`;
        if (trimmed.startsWith('var(') || trimmed.startsWith('#') || trimmed.startsWith('rgb')) {
            return value;
        }
    }
    if (fallbackIdx !== null && fallbackIdx !== undefined) {
        return `var(--f-cat-${(Math.abs(fallbackIdx) % 6) + 1})`;
    }
    return 'var(--f-fill)';
};

const PALETTE_HEX_MAP = {
    'cat-1': '#6366f1',
    'cat-2': '#10b981',
    'cat-3': '#f59e0b',
    'cat-4': '#06b6d4',
    'cat-5': '#a855f7',
    'cat-6': '#f97316',
};

export const toCategoryHex = (value) => PALETTE_HEX_MAP[value] || value || '#6366f1';

export const fmtINR = (value) => `₹${Math.round(Math.abs(Number(value) || 0)).toLocaleString('en-IN')}`;

export const sanitizeDecimal = (val) => {
    const cleaned = String(val ?? '').replace(/[^\d.]/g, '');
    const parts = cleaned.split('.');
    return parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
};

export const sanitizeInt = (val) => String(val ?? '').replace(/[^\d]/g, '');

export const toLocalDateStr = (value) => {
    if (!value) return '';
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    try {
        const d = typeof value === 'string' ? parseISO(value) : value;
        if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
        return format(d, 'yyyy-MM-dd');
    } catch {
        return String(value).slice(0, 10);
    }
};

export const localDateToNoonIso = (dateStr) => {
    const [y, m, d] = String(dateStr).split('-').map(Number);
    if (!y || !m || !d) return new Date().toISOString();
    return new Date(y, m - 1, d, 12, 0, 0, 0).toISOString();
};

export const getMonthMeta = (monthKey, todayStr) => {
    const [y, m] = monthKey.split('-').map(Number);
    const ref = new Date(y, m - 1, 1, 12, 0, 0);
    const currentMonthKey = todayStr.slice(0, 7);
    const isCurrent = monthKey === currentMonthKey;
    const days = getDaysInMonth(ref);
    const todayDay = isCurrent ? getDate(parseISO(todayStr)) : days;
    return {
        key: monthKey,
        year: y,
        monthIdx: m - 1,
        label: format(ref, 'MMMM'),
        short: format(ref, 'MMM'),
        days,
        isCurrent,
        todayDay,
        startDateStr: format(startOfMonth(ref), 'yyyy-MM-dd'),
        endDateStr: format(endOfMonth(ref), 'yyyy-MM-dd'),
    };
};

export const shiftMonthKey = (monthKey, delta) => {
    const [y, m] = monthKey.split('-').map(Number);
    const base = new Date(y, m - 1, 15, 12, 0, 0);
    const next = delta < 0 ? subMonths(base, Math.abs(delta)) : addMonths(base, delta);
    return format(next, 'yyyy-MM');
};

export const buildRecentMonthKeys = (endMonthKey, count = 6) => {
    const keys = [];
    for (let i = count - 1; i >= 0; i -= 1) {
        keys.push(shiftMonthKey(endMonthKey, -i));
    }
    return keys;
};

export const formatShortDate = (dateStr, includeYear = false) => {
    if (!dateStr) return '';
    try {
        const d = parseISO(dateStr);
        return format(d, includeYear ? 'MMM d, yyyy' : 'MMM d');
    } catch {
        return dateStr;
    }
};

export const isRecurringTransaction = (tx) => {
    if (!tx) return false;
    if (tx.is_recurring) return true;
    if (typeof tx.category === 'string' && tx.category.toLowerCase() === 'recurring') return true;
    if (typeof tx.description === 'string' && tx.description.toLowerCase().includes('(recurring)')) return true;
    return false;
};

// Natural split copy stored inside description so no DB migration is required.
// Supports both new "(Between N of ₹X)" and legacy "(Split 1/N of ₹X)" formats.
const SPLIT_RE = /\s*\((?:Between\s+(\d+)|Split\s+1\/(\d+))(?:[^)]*)\)\s*$/i;

export const parseSplitDescription = (rawDesc = '') => {
    const str = String(rawDesc || '');
    const m = str.match(SPLIT_RE);
    if (!m) return { cleanDesc: str.trim(), splitBetween: 1 };
    const people = parseInt(m[1] || m[2], 10);
    return {
        cleanDesc: str.replace(SPLIT_RE, '').trim(),
        splitBetween: Number.isFinite(people) && people > 1 ? people : 1,
    };
};

export const formatSplitDescription = (cleanDesc, splitBetween, rawTotal) => {
    const base = String(cleanDesc || '').trim();
    const people = Math.max(1, parseInt(splitBetween, 10) || 1);
    if (people <= 1) return base;
    return `${base} (Between ${people} of ${fmtINR(rawTotal)})`;
};

export const getCategoryForTx = (tx, categories = []) => {
    if (!tx || !categories.length) return null;
    return (
        categories.find((c) => c.id === tx.card_id) ||
        categories.find((c) => c.id === tx.category) ||
        categories.find((c) => Array.isArray(c.category_ids) && c.category_ids.includes(tx.category)) ||
        null
    );
};

export const txMatchesBudget = (tx, budget, categories = []) => {
    const ids = budget?.category_ids || [];
    if (!ids.length) return true; // an unlinked budget covers all daily expenses
    if (tx.card_id && ids.includes(tx.card_id)) return true;
    if (tx.category && ids.includes(tx.category)) return true;
    const cat = getCategoryForTx(tx, categories);
    if (cat && ids.includes(cat.id)) return true;
    return false;
};

export const computeMonthStats = ({
    monthKey,
    todayStr,
    transactions = [],
    budgets = [],
    outlierThreshold = 5000,
    includeOutliersInPace = false,
}) => {
    const meta = getMonthMeta(monthKey, todayStr);
    const expenses = transactions.filter((t) => t.type === 'expense' && !isRecurringTransaction(t));
    const total = expenses.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);

    const budgetTotal = budgets.reduce((s, b) => s + (parseFloat(b.amount) || 0), 0);
    const left = budgetTotal - total;
    const isOver = budgetTotal > 0 && left < 0;
    const pct = budgetTotal > 0 ? Math.min(100, (total / budgetTotal) * 100) : 0;

    const elapsed = meta.isCurrent ? Math.max(1, meta.todayDay) : meta.days;
    const remainingDays = meta.isCurrent ? Math.max(1, meta.days - meta.todayDay) : 0;
    const expectedPacePct = meta.isCurrent ? Math.min(100, (meta.todayDay / meta.days) * 100) : 100;

    const todayTxs = meta.isCurrent
        ? expenses.filter((t) => toLocalDateStr(t.date) === todayStr)
        : [];
    const spentToday = todayTxs.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);

    const bigOneOffs = outlierThreshold > 0
        ? expenses.filter((t) => (parseFloat(t.amount) || 0) >= outlierThreshold)
        : [];
    const bigSum = bigOneOffs.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
    const paceBase = (!includeOutliersInPace && outlierThreshold > 0) ? Math.max(0, total - bigSum) : total;
    const dailyPace = Math.round(paceBase / elapsed);
    const safePerDay = budgetTotal > 0 && meta.isCurrent ? Math.max(0, Math.round(left / remainingDays)) : null;

    let statusTone = 'normal';
    let statusText = '';
    if (budgetTotal > 0) {
        if (meta.isCurrent) {
            if (isOver) {
                statusTone = 'over';
                statusText = `Over your monthly budget by ${fmtINR(Math.abs(left))} with ${remainingDays} ${remainingDays === 1 ? 'day' : 'days'} left.`;
            } else {
                const projected = Math.round(total + dailyPace * remainingDays);
                if (projected > budgetTotal && dailyPace > 0) {
                    const daysUntilOut = Math.max(1, Math.floor(left / dailyPace));
                    const runOutDay = Math.min(meta.days, meta.todayDay + daysUntilOut);
                    statusTone = 'over';
                    statusText = `Ahead of pace. At ${fmtINR(dailyPace)}/day, budget runs out around ${meta.short} ${runOutDay}.`;
                } else {
                    const surplus = budgetTotal - projected;
                    statusTone = 'good';
                    statusText = `On track · ${fmtINR(left)} left of ${fmtINR(budgetTotal)} (about ${fmtINR(surplus)} to spare).`;
                }
            }
        } else if (isOver) {
            statusTone = 'over';
            statusText = `Finished ${fmtINR(Math.abs(left))} over your ${fmtINR(budgetTotal)} budget.`;
        } else {
            statusTone = 'good';
            statusText = `Finished ${fmtINR(left)} under your ${fmtINR(budgetTotal)} budget.`;
        }
    }

    return {
        meta,
        expenses,
        todayTxs,
        spentToday,
        total,
        budgetTotal,
        left,
        isOver,
        pct,
        elapsed,
        remainingDays,
        expectedPacePct,
        bigOneOffs,
        bigSum,
        dailyPace,
        safePerDay,
        statusTone,
        statusText,
    };
};

export const computePeriodInsights = ({ transactions = [], startDateStr, endDateStr, categories = [] }) => {
    const clean = transactions.filter((t) => t.type === 'expense' && !isRecurringTransaction(t));
    const total = clean.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);

    const dayTotals = {};
    const dayCatTotals = {};
    const catTotals = new Map();

    clean.forEach((t) => {
        const ds = toLocalDateStr(t.date);
        const amt = parseFloat(t.amount) || 0;
        const cat = getCategoryForTx(t, categories);
        const catKey = cat ? cat.id : 'uncategorized';
        const catName = cat ? cat.name : 'Other';
        const catColor = cat?.color || '#94a3b8';

        dayTotals[ds] = (dayTotals[ds] || 0) + amt;
        if (!dayCatTotals[ds]) dayCatTotals[ds] = {};
        dayCatTotals[ds][catKey] = {
            name: catName,
            amount: (dayCatTotals[ds][catKey]?.amount || 0) + amt,
        };

        if (!catTotals.has(catKey)) {
            catTotals.set(catKey, { id: catKey, name: catName, color: catColor, spent: 0 });
        }
        catTotals.get(catKey).spent += amt;
    });

    const byCat = Array.from(catTotals.values())
        .sort((a, b) => b.spent - a.spent)
        .map((c) => ({ ...c, share: total > 0 ? Math.round((c.spent / total) * 100) : 0 }));

    const topDayEntry = Object.entries(dayTotals).sort((a, b) => b[1] - a[1])[0] || null;
    let topDayCatName = '';
    if (topDayEntry) {
        const top = Object.values(dayCatTotals[topDayEntry[0]] || {}).sort((a, b) => b.amount - a.amount)[0];
        topDayCatName = top ? top.name : '';
    }

    let weSum = 0;
    let wdSum = 0;
    let weDays = 0;
    let wdDays = 0;
    const cur = parseISO(startDateStr);
    const end = parseISO(endDateStr);
    let safety = 0;
    while (cur <= end && safety < 400) {
        safety += 1;
        const ds = format(cur, 'yyyy-MM-dd');
        const dow = getDay(cur);
        const amt = dayTotals[ds] || 0;
        if (dow === 0 || dow === 6) {
            weSum += amt;
            weDays += 1;
        } else {
            wdSum += amt;
            wdDays += 1;
        }
        cur.setDate(cur.getDate() + 1);
    }

    const weAvg = weDays > 0 ? weSum / weDays : 0;
    const wdAvg = wdDays > 0 ? wdSum / wdDays : 0;
    let wkLabel = 'Even across the week';
    if (wdAvg > 0 && weAvg > 0) {
        const diffPct = Math.round(((weAvg - wdAvg) / wdAvg) * 100);
        if (Math.abs(diffPct) < 5) wkLabel = 'Roughly equal';
        else wkLabel = diffPct > 0 ? `+${diffPct}% higher on weekends` : `${Math.abs(diffPct)}% lower on weekends`;
    } else if (weAvg > 0 && wdAvg === 0) {
        wkLabel = 'Weekends only';
    } else if (total === 0) {
        wkLabel = '—';
    }

    return { total, byCat, topDayEntry, topDayCatName, wkLabel, dayTotals };
};

export const groupActivityRows = (txs, monthKey, todayStr) => {
    const meta = getMonthMeta(monthKey, todayStr);
    if (!meta.isCurrent) {
        const map = new Map();
        txs.forEach((t) => {
            const ds = toLocalDateStr(t.date);
            const dayNum = parseInt(ds.slice(8, 10), 10) || 1;
            const wk = dayNum >= 22 ? 'Week 4' : dayNum >= 15 ? 'Week 3' : dayNum >= 8 ? 'Week 2' : 'Week 1';
            if (!map.has(wk)) map.set(wk, { title: wk, items: [], total: 0 });
            const g = map.get(wk);
            g.items.push(t);
            g.total += parseFloat(t.amount) || 0;
        });
        return Array.from(map.values());
    }

    const yesterdayStr = format(subDays(parseISO(todayStr), 1), 'yyyy-MM-dd');
    const today = [];
    const yesterday = [];
    const earlier = [];

    txs.forEach((t) => {
        const ds = toLocalDateStr(t.date);
        if (ds === todayStr) today.push(t);
        else if (ds === yesterdayStr) yesterday.push(t);
        else earlier.push(t);
    });

    const groups = [];
    if (today.length) groups.push({ title: 'Today', items: today, total: today.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0) });
    if (yesterday.length) groups.push({ title: 'Yesterday', items: yesterday, total: yesterday.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0) });
    if (earlier.length) groups.push({ title: `Earlier in ${meta.label}`, items: earlier, total: earlier.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0) });
    return groups;
};
