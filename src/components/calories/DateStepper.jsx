import React from 'react';
import { ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react';
import { describeDay } from '../../lib/dayLabel';

/**
 * ‹ Today · Tue, 22 Dec › — step a day at a time, or tap the middle to pick
 * from the list. `days` is the list of selectable YYYY-MM-DD strings, oldest first.
 */
const DateStepper = ({ value, days, onChange }) => {
    const i = days.indexOf(value);
    const day = describeDay(value);
    return (
        <div className={`cal-stepper ${day.isToday ? '' : 'is-past'}`}>
            <button type="button" onClick={() => onChange(days[i - 1])} disabled={i <= 0} aria-label="Previous day">
                <ChevronLeft size={18} />
            </button>
            <label className="cal-stepper-mid">
                <strong>{day.name}</strong>
                <span>{day.short}</span>
                <ChevronDown size={14} />
                {/* Native picker laid over the label */}
                <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Choose day">
                    {[...days].reverse().map((d) => {
                        const x = describeDay(d);
                        return <option key={d} value={d}>{`${x.name} · ${x.short}`}</option>;
                    })}
                </select>
            </label>
            <button type="button" onClick={() => onChange(days[i + 1])} disabled={i < 0 || i >= days.length - 1} aria-label="Next day">
                <ChevronRight size={18} />
            </button>
            {!day.isToday && (
                <button type="button" className="cal-stepper-today" onClick={() => onChange(days[days.length - 1])}>
                    Today
                </button>
            )}
            <style>{`
                .cal-stepper {
                    display: flex;
                    align-items: center;
                    height: 44px;
                    border-radius: 14px;
                    border: 1px solid var(--border-subtle);
                    background: var(--surface-input);
                }
                .cal-stepper.is-past { border-color: var(--accent-primary); }
                .cal-stepper > button {
                    width: 48px;
                    height: 100%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    background: none;
                    border: none;
                    color: var(--text-secondary);
                    cursor: pointer;
                }
                .cal-stepper > button:disabled { opacity: 0.25; cursor: default; }
                .cal-stepper > button.cal-stepper-today {
                    width: auto;
                    height: 34px;
                    margin-right: 5px;
                    padding: 0 12px;
                    border-radius: 10px;
                    background: var(--accent-gradient);
                    color: #fff;
                    font: inherit;
                    font-size: 12px;
                    font-weight: 800;
                }
                .cal-stepper-mid {
                    position: relative;
                    flex: 1;
                    height: 100%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 8px;
                    min-width: 0;
                    white-space: nowrap;
                    color: var(--text-primary);
                    font-size: 14px;
                }
                .cal-stepper-mid span { font-size: 12px; color: var(--text-muted); }
                .cal-stepper-mid svg { color: var(--text-muted); flex-shrink: 0; }
                .cal-stepper-mid select {
                    position: absolute;
                    inset: 0;
                    width: 100%;
                    opacity: 0;
                    font-size: 16px;
                    cursor: pointer;
                }
            `}</style>
        </div>
    );
};

export default DateStepper;
