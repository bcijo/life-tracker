import React, { useEffect, useMemo, useState } from 'react';
import { format, parseISO, subDays } from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import FinanceHeader from './FinanceHeader';
import {
    buildRecentMonthKeys,
    computePeriodInsights,
    fmtINR,
    formatShortDate,
    getMonthMeta,
    resolveFinanceColor,
    shiftMonthKey,
    toLocalDateStr,
} from '../../lib/finances';

const barShortVal = (v) => {
    if (!v || v <= 0) return '—';
    if (v >= 1000) return `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k`;
    return String(Math.round(v));
};

const FinanceTrends = ({
    todayStr,
    activeMonthKey,
    budgetTotal,
    categories,
    hideAmounts,
    trendsRows,
    loadingTrends,
    trendsError,
    onLoadTrends,
    onOpenMonth,
    onBack,
}) => {
    const [tab, setTab] = useState('month'); // 'month' | 'week'
    const [pickedIdx, setPickedIdx] = useState(null);

    const endMonthKey = todayStr.slice(0, 7);

    useEffect(() => {
        onLoadTrends(endMonthKey);
    }, [endMonthKey, onLoadTrends]);

    const view = useMemo(() => {
        const monthKeys = buildRecentMonthKeys(endMonthKey, 6);

        if (tab === 'month') {
            const bars = monthKeys.map((mk) => {
                const m = getMonthMeta(mk, todayStr);
                const rows = trendsRows.filter((t) => toLocalDateStr(t.date).startsWith(mk));
                const value = rows.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
                return { key: mk, label: m.short, full: `${m.label} ${m.year}`, value, isOver: budgetTotal > 0 && value > budgetTotal, rows, meta: m };
            });

            const avgVal = bars.length ? Math.round(bars.reduce((s, b) => s + b.value, 0) / bars.length) : 0;
            const idx = pickedIdx !== null ? Math.min(pickedIdx, bars.length - 1) : bars.length - 1;
            const picked = bars[idx];

            const endStr = `${picked.meta.key}-${String(picked.meta.isCurrent ? picked.meta.todayDay : picked.meta.days).padStart(2, '0')}`;
            const insights = computePeriodInsights({
                transactions: picked.rows,
                startDateStr: picked.meta.startDateStr,
                endDateStr: endStr,
                categories,
            });

            const prevKey = shiftMonthKey(picked.key, -1);
            const hasPrev = monthKeys.includes(prevKey);
            const prevCatMap = {};
            let deltaLine = '';
            let compareLabel = 'First month';

            if (hasPrev) {
                const prevMeta = getMonthMeta(prevKey, todayStr);
                compareLabel = `vs ${prevMeta.short}`;
                const prevRows = trendsRows.filter((t) => toLocalDateStr(t.date).startsWith(prevKey));
                prevRows.forEach((t) => {
                    const matched = categories.find(
                        (c) => c.id === t.card_id || c.id === t.category || (Array.isArray(c.category_ids) && c.category_ids.includes(t.category)),
                    );
                    const k = matched ? matched.id : 'uncategorized';
                    prevCatMap[k] = (prevCatMap[k] || 0) + (parseFloat(t.amount) || 0);
                });
                const prevTotal = prevRows.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
                if (prevTotal > 0) {
                    const pct = Math.round(((picked.value - prevTotal) / prevTotal) * 100);
                    deltaLine = `${pct > 0 ? '+' : ''}${pct}% vs ${prevMeta.label}`;
                }
            }

            return {
                bars,
                activeIdx: idx,
                picked,
                heroVal: avgVal,
                heroCaption: 'a month on average',
                deltaLine,
                insights,
                compareTitle: `By category (${picked.meta.short})`,
                compareLabel,
                prevCatMap,
                pickedMonthKey: picked.key,
                maxVal: Math.max(...bars.map((b) => b.value), budgetTotal || 0, 1),
            };
        }

        // Last 7 days strictly compared vs prior 7 days ("last week")
        const todayDate = parseISO(todayStr);
        const thisWeekDates = Array.from({ length: 7 }, (_, i) => format(subDays(todayDate, 6 - i), 'yyyy-MM-dd'));
        const lastWeekStart = format(subDays(todayDate, 13), 'yyyy-MM-dd');
        const lastWeekEnd = format(subDays(todayDate, 7), 'yyyy-MM-dd');
        const thisWeekStart = thisWeekDates[0];
        const thisWeekEnd = thisWeekDates[6];

        const thisWeekRows = trendsRows.filter((t) => {
            const ds = toLocalDateStr(t.date);
            return ds >= thisWeekStart && ds <= thisWeekEnd;
        });
        const lastWeekRows = trendsRows.filter((t) => {
            const ds = toLocalDateStr(t.date);
            return ds >= lastWeekStart && ds <= lastWeekEnd;
        });

        const dayCap = budgetTotal > 0 ? (budgetTotal / 30) * 2 : Infinity;
        const bars = thisWeekDates.map((ds) => {
            const value = thisWeekRows
                .filter((t) => toLocalDateStr(t.date) === ds)
                .reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
            const d = parseISO(ds);
            return {
                key: ds,
                label: format(d, 'EEE'),
                full: format(d, 'MMM d'),
                value,
                isOver: value > dayCap,
            };
        });

        const thisTotal = thisWeekRows.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
        const lastTotal = lastWeekRows.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
        const avgVal = Math.round(thisTotal / 7);
        const idx = pickedIdx !== null ? Math.min(pickedIdx, bars.length - 1) : bars.length - 1;
        const picked = bars[idx];

        let deltaLine = '';
        if (lastTotal > 0) {
            const pct = Math.round(((thisTotal - lastTotal) / lastTotal) * 100);
            deltaLine = `${pct > 0 ? '+' : ''}${pct}% vs last week (${formatShortDate(lastWeekStart)}–${formatShortDate(lastWeekEnd)})`;
        }

        const insights = computePeriodInsights({
            transactions: thisWeekRows,
            startDateStr: thisWeekStart,
            endDateStr: thisWeekEnd,
            categories,
        });

        const prevCatMap = {};
        lastWeekRows.forEach((t) => {
            const matched = categories.find(
                (c) => c.id === t.card_id || c.id === t.category || (Array.isArray(c.category_ids) && c.category_ids.includes(t.category)),
            );
            const k = matched ? matched.id : 'uncategorized';
            prevCatMap[k] = (prevCatMap[k] || 0) + (parseFloat(t.amount) || 0);
        });

        return {
            bars,
            activeIdx: idx,
            picked,
            heroVal: avgVal,
            heroCaption: 'a day this week',
            deltaLine,
            insights,
            compareTitle: 'By category (Last 7 days)',
            compareLabel: 'vs last week',
            prevCatMap,
            pickedMonthKey: null,
            maxVal: Math.max(...bars.map((b) => b.value), 1),
        };
    }, [tab, pickedIdx, endMonthKey, todayStr, trendsRows, budgetTotal, categories]);

    const topDayText = view.insights.topDayEntry
        ? `${formatShortDate(view.insights.topDayEntry[0])} · ${fmtINR(view.insights.topDayEntry[1])}${view.insights.topDayCatName ? ` (${view.insights.topDayCatName.split(' ')[0]})` : ''}`
        : '—';

    return (
        <div className="f-page f-fade-in">
            <FinanceHeader>
                <button type="button" className="f-icon" style={{ marginLeft: -6 }} onClick={onBack} aria-label="Back to Finances">
                    <ChevronLeft size={21} />
                </button>
                <h1 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 700, letterSpacing: '-0.015em' }}>
                    Trends
                </h1>
            </FinanceHeader>

            <div className="f-tabs" role="tablist" aria-label="Trends range">
                <button
                    type="button"
                    role="tab"
                    className="f-tab"
                    aria-selected={tab === 'month'}
                    onClick={() => { setTab('month'); setPickedIdx(null); }}
                >
                    6 Months
                </button>
                <button
                    type="button"
                    role="tab"
                    className="f-tab"
                    aria-selected={tab === 'week'}
                    onClick={() => { setTab('week'); setPickedIdx(null); }}
                >
                    Last 7 Days
                </button>
            </div>

            {loadingTrends && trendsRows.length === 0 ? (
                <p style={{ marginTop: 40, fontSize: 14, color: 'var(--text-muted)', textAlign: 'center' }}>
                    Loading trends…
                </p>
            ) : trendsError ? (
                <p className="f-error" style={{ marginTop: 32, textAlign: 'center' }}>{trendsError}</p>
            ) : (
                <>
                    <div style={{ marginTop: 22 }}>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
                            <span
                                className={hideAmounts ? 'f-blur' : ''}
                                style={{
                                    fontFamily: 'var(--font-display)',
                                    fontSize: 46,
                                    lineHeight: 1,
                                    fontWeight: 600,
                                    letterSpacing: '-0.03em',
                                }}
                            >
                                {fmtINR(view.heroVal)}
                            </span>
                            <span style={{ fontSize: 14, color: 'var(--text-secondary)' }}>{view.heroCaption}</span>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginTop: 8 }}>
                            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
                                {view.picked.full} ·{' '}
                                <strong className={hideAmounts ? 'f-blur' : ''} style={{ color: 'var(--text-primary)' }}>
                                    {fmtINR(view.picked.value)}
                                </strong>
                                {view.deltaLine && (
                                    <span style={{ marginLeft: 6, color: 'var(--text-muted)' }}>· {view.deltaLine}</span>
                                )}
                            </p>

                            {tab === 'month' && view.pickedMonthKey && view.pickedMonthKey !== activeMonthKey && (
                                <button
                                    type="button"
                                    className="f-link-inline"
                                    style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}
                                    onClick={() => onOpenMonth(view.pickedMonthKey)}
                                >
                                    Open {getMonthMeta(view.pickedMonthKey, todayStr).short}
                                    <ChevronRight size={15} />
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="f-bars" style={{ gridTemplateColumns: `repeat(${view.bars.length}, minmax(0, 1fr))` }}>
                        {view.bars.map((b, i) => {
                            const h = Math.max(b.value > 0 ? 10 : 3, Math.round((b.value / view.maxVal) * 124));
                            const isAct = i === view.activeIdx;
                            return (
                                <button
                                    key={b.key}
                                    type="button"
                                    className={`f-bar-col ${isAct ? 'is-active' : ''} ${b.isOver ? 'is-over' : ''}`}
                                    onClick={() => setPickedIdx(i)}
                                    aria-label={`${b.full}: ${fmtINR(b.value)}`}
                                >
                                    <span className={`f-bar-val ${hideAmounts ? 'f-blur' : ''}`}>{barShortVal(b.value)}</span>
                                    <span className="f-bar-pill" style={{ height: h }} />
                                </button>
                            );
                        })}
                    </div>
                    <div className="f-bar-ticks" style={{ gridTemplateColumns: `repeat(${view.bars.length}, minmax(0, 1fr))` }}>
                        {view.bars.map((b, i) => (
                            <span key={b.key} className={i === view.activeIdx ? 'is-active' : ''}>{b.label}</span>
                        ))}
                    </div>

                    <section className="f-band" style={{ marginTop: 22 }}>
                        <div className="f-band-head">
                            <h2 className="f-sec-title">Worth noticing</h2>
                        </div>
                        <ul className="f-list">
                            <li className="f-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, padding: '10px 0' }}>
                                <span style={{ fontSize: 14.5 }}>Top category</span>
                                <span style={{ fontSize: 14, fontWeight: 600, textAlign: 'right' }}>
                                    {view.insights.byCat[0] ? `${view.insights.byCat[0].name} · ${view.insights.byCat[0].share}%` : '—'}
                                </span>
                            </li>
                            <li className="f-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, padding: '10px 0' }}>
                                <span style={{ fontSize: 14.5 }}>Weekends vs weekdays</span>
                                <span style={{ fontSize: 14, fontWeight: 600, textAlign: 'right' }}>{view.insights.wkLabel}</span>
                            </li>
                            <li className="f-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, padding: '10px 0' }}>
                                <span style={{ fontSize: 14.5 }}>Biggest single day</span>
                                <span className={hideAmounts ? 'f-blur' : ''} style={{ fontSize: 14, fontWeight: 600, textAlign: 'right' }}>{topDayText}</span>
                            </li>
                        </ul>
                    </section>

                    <section className="f-band">
                        <div className="f-band-head">
                            <h2 className="f-sec-title">{view.compareTitle}</h2>
                            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{view.compareLabel}</span>
                        </div>
                        {view.insights.byCat.length === 0 ? (
                            <p style={{ margin: '8px 0 4px', fontSize: 13.5, color: 'var(--text-muted)' }}>
                                No spending recorded in this period.
                            </p>
                        ) : (
                            <ul className="f-list">
                                {view.insights.byCat.map((c) => {
                                    const prevSpent = view.prevCatMap[c.id] || 0;
                                    const diff = c.spent - prevSpent;
                                    const diffText = view.compareLabel === 'First month'
                                        ? '—'
                                        : prevSpent === 0
                                            ? 'New'
                                            : `${diff > 0 ? '+' : '−'}${fmtINR(Math.abs(diff))}`;
                                    const diffColor = view.compareLabel === 'First month'
                                        ? 'var(--text-muted)'
                                        : diff > 0
                                            ? 'var(--f-warn-text)'
                                            : 'var(--f-good)';

                                    return (
                                        <li key={c.id} className="f-row" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0' }}>
                                            <i className="f-dot" style={{ background: resolveFinanceColor(c.color, view.insights.byCat.indexOf(c)) }} />
                                            <span style={{ flex: 1, minWidth: 0, fontSize: 14.5, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                {c.name}
                                            </span>
                                            <span className={hideAmounts ? 'f-blur' : ''} style={{ fontSize: 12.5, color: diffColor, whiteSpace: 'nowrap' }}>
                                                {diffText}
                                            </span>
                                            <span className={hideAmounts ? 'f-blur' : ''} style={{ fontSize: 14.5, fontWeight: 600, minWidth: 68, textAlign: 'right' }}>
                                                {fmtINR(c.spent)}
                                            </span>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </section>
                </>
            )}
        </div>
    );
};

export default FinanceTrends;
