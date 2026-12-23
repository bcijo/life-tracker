import React, { useEffect, useId, useRef, useState } from 'react';
import { smoothPath } from '../../lib/curve';
import { num } from './parts';

const MARGIN = 0.12; // empty space above and below a line, as a share of its height

/**
 * Picking a point on a line: tap or slide a finger along it (arrow keys work
 * too). `spots` are the points' positions in % of the lane; the nearest one is
 * picked. Tapping the picked one again lets go of it.
 */
export const usePick = (spots, resetKey) => {
    const [index, setIndex] = useState(null);
    const lane = useRef(null);
    const pressed = useRef(null);
    useEffect(() => setIndex(null), [resetKey]);

    const last = spots.length - 1;
    const picked = index !== null && index <= last ? index : null;
    const at = (e) => {
        const box = lane.current.getBoundingClientRect();
        const x = ((e.clientX - box.left) / box.width) * 100;
        return spots.reduce((best, s, i) => (Math.abs(s - x) < Math.abs(spots[best] - x) ? i : best), 0);
    };
    return {
        picked,
        lane,
        clear: () => setIndex(null),
        props: {
            tabIndex: 0,
            role: 'slider',
            'aria-valuemin': 1,
            'aria-valuemax': spots.length,
            'aria-valuenow': (picked ?? last) + 1,
            onPointerDown: (e) => { const i = at(e); pressed.current = { i, was: picked, moved: false }; setIndex(i); },
            onPointerMove: (e) => {
                if (!pressed.current && e.pointerType !== 'mouse') return;
                const i = at(e);
                if (pressed.current && i !== pressed.current.i) pressed.current.moved = true;
                if (pressed.current) setIndex(i);
            },
            onPointerUp: () => {
                const p = pressed.current;
                pressed.current = null;
                if (p && !p.moved && p.was === p.i) setIndex(null);
            },
            // The finger was scrolling the page, not choosing a point
            onPointerCancel: () => { if (pressed.current) setIndex(pressed.current.was); pressed.current = null; },
            onPointerLeave: () => { pressed.current = null; },
            onKeyDown: (e) => {
                const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
                if (step) { e.preventDefault(); setIndex((i) => Math.min(last, Math.max(0, (i ?? (step > 0 ? -1 : last + 1)) + step))); }
                if (e.key === 'Escape') setIndex(null);
            },
        },
    };
};

/** Positions dates from 0 to 100 between the first and last of `dates`. */
export const dateScale = (dates) => {
    const first = Date.parse(dates[0]);
    const span = Date.parse(dates[dates.length - 1]) - first;
    return (date) => (span ? ((Date.parse(date) - first) / span) * 100 : 50);
};

const Ticks = ({ ticks, x, picked }) => (
    <div className="c-marks" aria-hidden="true">
        {ticks.map((t, i) => t.label && (
            <span
                key={t.date}
                className={`${t.date === picked ? 'is-picked' : ''} ${ticks.length > 7 && i === 0 ? 'is-first' : ''}`}
                style={{ left: `${x(t.date)}%` }}
            >
                {t.label}
            </span>
        ))}
    </div>
);

/**
 * A smooth line through [{ date, value, title }], spaced by date. It doesn't
 * start at zero, so small changes show; the highest and lowest are labelled.
 * With `ticks` ([{ date, label }]) it spans all of them, even days without a point.
 */
export const LineChart = ({ points, ticks, label, format, axis = (v) => v.toFixed(1), summary }) => {
    const x = dateScale((ticks || points).map((p) => p.date));
    const values = points.map((p) => p.value);
    const low = Math.min(...values);
    const high = Math.max(...values);
    const pad = Math.max((high - low) * MARGIN, 0.3);
    const y = (v) => ((high + pad - v) / (high - low + 2 * pad)) * 100;
    const pick = usePick(points.map((p) => x(p.date)), points[0].date + points.length);
    const chosen = points[pick.picked];
    const last = points[points.length - 1];
    const dots = ticks && points.length > 1 ? [] : points.length <= 12 ? points : [last];
    const path = smoothPath(points.map((p) => [x(p.date), y(p.value)]));

    return (
        <div>
            <div className="c-readout" aria-live="polite">
                {chosen ? <><b>{format(chosen.value)}</b><span>{chosen.title}</span></> : <span>{summary}</span>}
            </div>
            <div className="c-plot" {...pick.props} aria-label={label} aria-valuetext={chosen ? `${chosen.title}, ${format(chosen.value)}` : summary}>
                <div className="c-line" ref={pick.lane}>
                    <div className="c-line-grid" style={{ top: `${y(high)}%` }}><span>{axis(high)}</span></div>
                    {axis(high) !== axis(low) && <div className="c-line-grid" style={{ top: `${y(low)}%` }}><span>{axis(low)}</span></div>}
                    {points.length > 1 && (
                        <>
                            {ticks && (
                                <svg className="c-line-area" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                                    <path d={`${path}L${x(last.date)} 100L${x(points[0].date)} 100Z`} />
                                </svg>
                            )}
                            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d={path} /></svg>
                        </>
                    )}
                    {chosen && <div className="c-line-hair" style={{ left: `${x(chosen.date)}%` }} />}
                    {(chosen && !dots.includes(chosen) ? [...dots, chosen] : dots).map((p) => (
                        <div key={p.date} className="c-line-dot" style={{ left: `${x(p.date)}%`, top: `${y(p.value)}%`, ...(chosen && p !== chosen ? { opacity: 0.35 } : {}) }} />
                    ))}
                </div>
                {ticks && <div className="c-marks-lane"><Ticks ticks={ticks} x={x} picked={chosen?.date} /></div>}
            </div>
            {!ticks && points.length > 1 && (
                <div className="c-ticks" aria-hidden="true"><div>{points[0].tick}</div><div>{last.tick}</div></div>
            )}
        </div>
    );
};

/**
 * Eaten against burned, with the gap between them filled in: orange where more
 * was eaten (a surplus), the accent where more was burned (a deficit). BMR is
 * the dashed line, and exercise has a small line of its own underneath. `pick`
 * comes from usePick, because the numbers around the chart follow it.
 */
export const EnergyChart = ({ points, ticks, pick, bmr, label, valueText }) => {
    const id = useId().replace(/:/g, '');
    const x = dateScale(ticks.map((t) => t.date));
    const all = points.flatMap((p) => [p.eaten, p.burned, p.bmr]);
    const [low, high] = [Math.min(...all), Math.max(...all)];
    const pad = Math.max((high - low) * MARGIN, 40);
    const y = (v) => ((high + pad - v) / (high - low + 2 * pad)) * 100;
    // A light week still looks light: the scale never zooms in past 300 calories
    const most = Math.max(300, ...points.map((p) => p.exercise));
    const ey = (v) => 100 - (v / most) * 100;
    const path = (key, scale = y) => smoothPath(points.map((p) => [x(p.date), scale(p[key])]));

    const [first, last] = [points[0], points[points.length - 1]];
    const [x0, x1] = [x(first.date), x(last.date)];
    const close = (edge) => `L${x1} ${edge}L${x0} ${edge}Z`;
    const eaten = path('eaten');
    const burned = path('burned');
    const chosen = points[pick.picked];
    const dots = chosen ? [chosen] : [];

    // Name the BMR line at the end, and on the side, where the eaten line is out of the way
    const right = Math.abs(last.eaten - last.bmr) > Math.abs(first.eaten - first.bmr);
    const end = right ? last : first;

    return (
        <div className="c-plot" {...pick.props} aria-label={label} aria-valuetext={valueText}>
            <div className="c-energy" ref={pick.lane}>
                {chosen && <div className="c-line-hair" style={{ left: `${x(chosen.date)}%` }} />}
                <div className="c-energy-main">
                    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                        <defs>
                            <clipPath id={`${id}over`}><path d={`${burned}${close(-20)}`} /></clipPath>
                            <clipPath id={`${id}under`}><path d={`${burned}${close(120)}`} /></clipPath>
                        </defs>
                        <path className="is-surplus" d={`${eaten}${close(120)}`} clipPath={`url(#${id}over)`} />
                        <path className="is-deficit" d={`${eaten}${close(-20)}`} clipPath={`url(#${id}under)`} />
                        <path className="is-bmr" d={path('bmr')} />
                        <path className="is-burned" d={burned} />
                        <path className="is-eaten" d={eaten} />
                    </svg>
                    <span
                        className={`c-energy-bmr ${end.eaten < end.bmr ? 'is-above' : ''}`}
                        style={{ top: `${y(end.bmr)}%`, ...(right ? { right: 0 } : { left: 0 }) }}
                    >
                        BMR {num(bmr)}
                    </span>
                    {dots.map((p) => (
                        <React.Fragment key={p.date}>
                            <div className="c-line-dot" style={{ left: `${x(p.date)}%`, top: `${y(p.burned)}%` }} />
                            <div className="c-line-dot is-eaten" style={{ left: `${x(p.date)}%`, top: `${y(p.eaten)}%` }} />
                        </React.Fragment>
                    ))}
                </div>
                <div className="c-energy-name">Exercise</div>
                <div className="c-energy-moves">
                    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                        <path className="is-deficit" d={`${path('exercise', ey)}${close(100)}`} />
                        <path className="is-burned" d={path('exercise', ey)} />
                    </svg>
                    {dots.map((p) => <div key={p.date} className="c-line-dot" style={{ left: `${x(p.date)}%`, top: `${ey(p.exercise)}%` }} />)}
                </div>
                <Ticks ticks={ticks} x={x} picked={chosen?.date} />
            </div>
        </div>
    );
};

/** A tiny line for a list row: the shape only, the number is next to it. */
export const Spark = ({ points }) => {
    if (points.length < 2) return <span className="c-spark" />;
    const x = dateScale(points.map((p) => p.date));
    const values = points.map((p) => p.value);
    const [low, high] = [Math.min(...values), Math.max(...values)];
    const y = (v) => (high > low ? 10 + ((high - v) / (high - low)) * 80 : 50);
    return (
        <span className="c-spark">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d={smoothPath(points.map((p) => [x(p.date), y(p.value)]))} /></svg>
        </span>
    );
};
