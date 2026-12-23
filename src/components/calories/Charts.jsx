import React, { useEffect, useRef, useState } from 'react';
import { smoothPath } from '../../lib/curve';

/**
 * Picking a point on a chart: tap or slide a finger along it (arrow keys work
 * too). The nearest point is picked, so thin bars are easy to hit.
 */
const usePick = (count, resetKey) => {
    const [picked, setPicked] = useState(null);
    const ref = useRef(null);
    const pressed = useRef(null);
    useEffect(() => setPicked(null), [resetKey]);

    const at = (e) => {
        const box = ref.current.getBoundingClientRect();
        return Math.min(count - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * count)));
    };
    return {
        picked,
        props: {
            ref,
            tabIndex: 0,
            role: 'slider',
            'aria-valuemin': 1,
            'aria-valuemax': count,
            'aria-valuenow': (picked ?? count - 1) + 1,
            onPointerDown: (e) => { const i = at(e); pressed.current = { i, was: picked, moved: false }; setPicked(i); },
            onPointerMove: (e) => {
                if (!pressed.current && e.pointerType !== 'mouse') return;
                const i = at(e);
                if (pressed.current && i !== pressed.current.i) pressed.current.moved = true;
                setPicked(i);
            },
            onPointerUp: () => {
                // Tapping the picked one again lets go of it
                const p = pressed.current;
                pressed.current = null;
                if (p && !p.moved && p.was === p.i) setPicked(null);
            },
            onPointerCancel: () => { pressed.current = null; },
            onPointerLeave: (e) => { if (e.pointerType === 'mouse') setPicked(null); },
            onKeyDown: (e) => {
                const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
                if (step) { e.preventDefault(); setPicked((p) => Math.min(count - 1, Math.max(0, (p ?? (step > 0 ? -1 : count)) + step))); }
                if (e.key === 'Escape') setPicked(null);
            },
        },
    };
};

/**
 * Bars from zero. `showLimit` marks each bar's own limit and colours the bars
 * that went past it. `summary` is the line above the chart until a bar is picked.
 */
export const BarChart = ({ bars, label, format, summary, showLimit = false, goal = null, pickNote, action }) => {
    const { picked, props } = usePick(bars.length, bars[0]?.key + bars.length);
    const bar = bars[picked];
    const top = Math.max(1, goal || 0, ...bars.map((b) => Math.max(b.value, showLimit ? b.limit : 0))) * 1.04;
    const pct = (v) => `${(v / top) * 100}%`;
    const over = (b) => showLimit && b.value > b.limit;
    const sparse = bars.length > 7;

    return (
        <div>
            <div className="c-readout" aria-live="polite">
                {bar ? (
                    <>
                        <b>{bar.value ? format(bar.value) : 'Nothing logged'}</b>
                        <span>{bar.title}{pickNote && bar.value ? `, ${pickNote(bar)}` : ''}</span>
                        {action && action(bar)}
                    </>
                ) : <span>{summary}</span>}
            </div>
            <div
                {...props}
                className={`c-plot ${bar ? 'has-pick' : ''}`}
                aria-label={label}
                aria-valuetext={bar ? `${bar.title}, ${bar.value ? format(bar.value) : 'nothing logged'}` : summary}
            >
                <div className="c-bars">
                    {bars.map((b, i) => (
                        <div key={b.key} className={i === picked ? 'is-picked' : ''}>
                            {b.value > 0 && <div className={`c-bar ${over(b) ? 'is-over' : ''}`} style={{ height: pct(b.value) }} />}
                            {showLimit && <div className="c-limit" style={{ bottom: pct(b.limit) }} />}
                            {goal && <div className="c-limit" style={{ bottom: pct(goal) }} />}
                        </div>
                    ))}
                </div>
                <div className={`c-ticks ${sparse ? 'is-sparse' : ''}`} aria-hidden="true">
                    {bars.map((b, i) => <div key={b.key} className={i === picked ? 'is-picked' : ''}>{b.tick}</div>)}
                </div>
            </div>
        </div>
    );
};

/** A smooth line through [{ date, value, title }], spaced by date. It doesn't start at zero, so small changes show. */
export const LineChart = ({ points, label, format, summary }) => {
    const first = Date.parse(points[0].date);
    const span = Math.max(1, Date.parse(points[points.length - 1].date) - first);
    const x = (p) => (points.length === 1 ? 50 : ((Date.parse(p.date) - first) / span) * 100);
    const values = points.map((p) => p.value);
    const low = Math.min(...values);
    const high = Math.max(...values);
    const pad = Math.max((high - low) * 0.15, 0.3);
    const y = (v) => ((high + pad - v) / (high - low + 2 * pad)) * 100;

    // Pick by position on a fine grid, then snap to the nearest weigh-in
    const { picked, props } = usePick(100, points[0].date + points.length);
    const nearest = picked === null ? null : points.reduce((best, p) => (Math.abs(x(p) - picked) < Math.abs(x(best) - picked) ? p : best), points[0]);
    const last = points[points.length - 1];
    const dots = points.length <= 12 ? points : [last];

    return (
        <div>
            <div className="c-readout" aria-live="polite">
                {nearest ? <><b>{format(nearest.value)}</b><span>{nearest.title}</span></> : <span>{summary}</span>}
            </div>
            <div className="c-plot" {...props} aria-label={label} aria-valuetext={nearest ? `${nearest.title}, ${format(nearest.value)}` : summary}>
                <div className="c-line">
                    <div className="c-line-grid" style={{ top: `${y(high)}%` }}><span>{high.toFixed(1)}</span></div>
                    {high - low >= 0.2 && <div className="c-line-grid" style={{ top: `${y(low)}%` }}><span>{low.toFixed(1)}</span></div>}
                    {points.length > 1 && (
                        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                            <path d={smoothPath(points.map((p) => [x(p), y(p.value)]))} />
                        </svg>
                    )}
                    {nearest && <div className="c-line-hair" style={{ left: `${x(nearest)}%` }} />}
                    {(nearest && !dots.includes(nearest) ? [...dots, nearest] : dots).map((p) => (
                        <div key={p.date} className="c-line-dot" style={{ left: `${x(p)}%`, top: `${y(p.value)}%`, ...(nearest && p !== nearest ? { opacity: 0.35 } : {}) }} />
                    ))}
                </div>
            </div>
            {points.length > 1 && (
                <div className="c-ticks is-sparse" aria-hidden="true" style={{ justifyContent: 'space-between', marginRight: 44 }}>
                    <div>{points[0].tick}</div><div>{last.tick}</div>
                </div>
            )}
        </div>
    );
};
