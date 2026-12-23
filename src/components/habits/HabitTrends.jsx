import React, { useMemo, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { MIN_TREND_DAYS, countRecordedDays, computeHabitTrends } from '../../lib/habitTrends';

const HabitTrends = ({ habits, getStatusForDate, trackingStartDate, onBack }) => {
    const [range, setRange] = useState('week');
    const [pickedIdx, setPickedIdx] = useState(null);

    const recordedDays = useMemo(() => countRecordedDays(habits), [habits]);

    const data = useMemo(
        () => computeHabitTrends(habits, getStatusForDate, range, trackingStartDate || null),
        [habits, getStatusForDate, range, trackingStartDate],
    );

    if (recordedDays < MIN_TREND_DAYS) {
        const left = MIN_TREND_DAYS - recordedDays;
        const pct = Math.round((recordedDays / MIN_TREND_DAYS) * 100);
        const message = recordedDays === 0
            ? `Record your habits for the next ${MIN_TREND_DAYS} days to unlock your first set of trends.`
            : `Record your habits for ${left} more ${left === 1 ? 'day' : 'days'} to unlock your first set of trends.`;

        return (
            <div className="h-page h-trends">
                <header className="h-top">
                    <button type="button" className="h-icon" onClick={onBack} aria-label="Back">
                        <ChevronLeft size={21} />
                    </button>
                    <h1>Trends</h1>
                </header>

                <div style={{ marginTop: 52 }}>
                    <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 600, lineHeight: 1.15, letterSpacing: '-0.02em' }}>
                        No trends yet
                    </h2>
                    <p style={{ margin: '12px 0 0', fontSize: 15, lineHeight: 1.55, color: 'var(--text-secondary)' }}>
                        {message}
                    </p>
                    <div style={{ marginTop: 26 }}>
                        <div className="h-meter"><span style={{ width: `${pct}%` }} /></div>
                        <div style={{ marginTop: 8, fontSize: 13, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                            {recordedDays} of {MIN_TREND_DAYS} days recorded
                        </div>
                    </div>
                    <div style={{ marginTop: 28 }}>
                        <button type="button" className="h-btn is-outline" onClick={onBack}>
                            Back to today
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    const activeIdx = pickedIdx !== null ? Math.min(pickedIdx, data.bars.length - 1) : data.bars.length - 1;
    const pick = data.bars[activeIdx];

    const switchRange = (next) => {
        setRange(next);
        setPickedIdx(null);
    };

    return (
        <div className="h-page h-trends">
            <header className="h-top">
                <button type="button" className="h-icon" onClick={onBack} aria-label="Back">
                    <ChevronLeft size={21} />
                </button>
                <h1>Trends</h1>
            </header>

            <div className="h-tabs" style={{ marginTop: 8 }} role="tablist" aria-label="Trend range">
                {[['week', 'Week'], ['month', 'Month'], ['quarter', 'Quarter']].map(([id, label]) => (
                    <button
                        key={id}
                        type="button"
                        role="tab"
                        className="h-tab"
                        aria-selected={range === id}
                        onClick={() => switchRange(id)}
                    >
                        {label}
                    </button>
                ))}
            </div>

            <div style={{ marginTop: 22 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
                    <span style={{ fontFamily: 'var(--font-display)', fontSize: 54, lineHeight: 1, fontWeight: 600, letterSpacing: '-0.03em', fontVariantNumeric: 'tabular-nums' }}>
                        {data.avg}%
                    </span>
                    {data.deltaText && (
                        <span style={{ fontSize: 13.5, fontWeight: 600, color: data.delta !== null && data.delta < 0 ? 'var(--h-over)' : 'var(--h-link)' }}>
                            {data.deltaText}
                        </span>
                    )}
                </div>
                <p style={{ margin: '10px 0 0', fontSize: 14, lineHeight: 1.5, color: 'var(--text-secondary)' }}>
                    {data.summary}
                </p>
            </div>

            {data.bars.length > 0 && (
                <div style={{ marginTop: 26 }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 8 }}>
                        <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 17.5, fontWeight: 600 }}>
                            {data.chartTitle}
                        </h2>
                        {pick && (
                            <span style={{ fontSize: 12.5, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                                {pick.readout} · <strong style={{ color: 'var(--text-primary)' }}>{pick.done}/{pick.total}</strong> ({pick.pct}%)
                            </span>
                        )}
                    </div>
                    <div className={`h-bars ${data.tight ? 'is-tight' : ''}`}>
                        {data.bars.map((b, i) => (
                            <button
                                key={i}
                                type="button"
                                className={`h-bar-col ${i === activeIdx ? '' : 'is-dim'}`}
                                onClick={() => setPickedIdx(i)}
                                aria-label={`${b.readout}: ${b.done} of ${b.total}`}
                            >
                                <span className="h-bar-fill" style={{ height: `${Math.max(b.total > 0 ? 6 : 0, b.pct)}%` }} />
                            </button>
                        ))}
                    </div>
                    {data.sparseTicks ? (
                        <div className="h-ticks is-sparse">
                            {data.sparseTicks.map((t, i) => <span key={i}>{t}</span>)}
                        </div>
                    ) : (
                        <div className="h-ticks">
                            {data.bars.map((b, i) => (
                                <span key={i} className={i === activeIdx ? 'is-picked' : ''}>{b.label}</span>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {data.insights.length > 0 && (
                <div style={{ marginTop: 28 }}>
                    <h2 style={{ margin: '0 0 2px', fontFamily: 'var(--font-display)', fontSize: 17.5, fontWeight: 600 }}>
                        Little insights
                    </h2>
                    <ul className="h-insights">
                        {data.insights.map((ins, i) => (
                            <li key={i} className="h-insight">
                                <div className="h-insight-top">
                                    <span className="h-insight-eyebrow">{ins.eyebrow}</span>
                                    <span className={`h-insight-stat ${ins.tone === 'soft' ? 'is-soft' : ins.tone === 'plain' ? 'is-plain' : ''}`}>
                                        {ins.stat}
                                    </span>
                                </div>
                                <div className="h-insight-title">{ins.title}</div>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {(data.morning !== null || data.evening !== null) && (
                <div style={{ marginTop: 26 }}>
                    <h2 style={{ margin: '0 0 10px', fontFamily: 'var(--font-display)', fontSize: 17.5, fontWeight: 600 }}>
                        Morning vs. evening
                    </h2>
                    {data.morning !== null && (
                        <div style={{ paddingBottom: data.evening !== null ? 10 : 0 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
                                <span>Morning</span>
                                <span style={{ color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>{data.morning}%</span>
                            </div>
                            <div className="h-meter is-thin"><span style={{ width: `${data.morning}%` }} /></div>
                        </div>
                    )}
                    {data.evening !== null && (
                        <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
                                <span>Evening</span>
                                <span style={{ color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>{data.evening}%</span>
                            </div>
                            <div className="h-meter is-thin"><span style={{ width: `${data.evening}%` }} /></div>
                        </div>
                    )}
                </div>
            )}

            {data.habitStats.length > 0 && (
                <div style={{ marginTop: 28 }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 8 }}>
                        <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 17.5, fontWeight: 600 }}>
                            By habit
                        </h2>
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{data.compareLabel}</span>
                    </div>
                    <div className="h-by-head">
                        <span />
                        <span>Change</span>
                        <span>Rate</span>
                    </div>
                    <ul className="h-list">
                        {data.habitStats.map((h) => (
                            <li key={h.id} style={{ padding: '10px 0', borderTop: '1px solid var(--border-subtle)' }}>
                                <div className="h-by-row">
                                    <span className="h-by-name">{h.name}</span>
                                    <span className={`h-delta ${h.delta > 0 ? 'is-up' : h.delta < 0 ? 'is-down' : ''}`}>
                                        {h.delta === null
                                            ? ''
                                            : h.delta > 0
                                                ? `↑ ${h.delta}%`
                                                : h.delta < 0
                                                    ? `↓ ${Math.abs(h.delta)}%`
                                                    : '0%'}
                                    </span>
                                    <span className="h-by-rate">{h.rate}%</span>
                                </div>
                                <div className="h-meter is-thin"><span style={{ width: `${h.rate}%` }} /></div>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
};

export default HabitTrends;
