import React, { useEffect, useRef } from 'react';
import { MEALS } from '../../lib/meals';

/**
 * Meal chooser. By default a 3 × 2 grid of chips (one row on wider screens).
 * With `row`, a single swipeable line that keeps the selected meal in view,
 * for places where height matters.
 */
const MealPicker = ({ value, onChange, ariaLabel = 'Meal', row = false }) => {
    const ref = useRef(null);

    useEffect(() => {
        const box = ref.current;
        const chip = box?.querySelector('[aria-checked="true"]');
        if (row && chip) box.scrollLeft = chip.offsetLeft - (box.clientWidth - chip.clientWidth) / 2;
    }, [value, row]);

    return (
    <div ref={ref} className={`meal-picker ${row ? 'is-row' : ''}`} role="radiogroup" aria-label={ariaLabel}>
        {MEALS.map((m) => {
            const active = value === m.id;
            return (
                <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`meal-chip ${active ? 'is-active' : ''}`}
                    onClick={() => onChange(m.id)}
                >
                    <span aria-hidden="true">{m.emoji}</span>
                    <span className="meal-chip-label">{m.short}</span>
                </button>
            );
        })}
        <style>{`
            .meal-picker {
                display: grid;
                grid-template-columns: repeat(3, minmax(0, 1fr));
                gap: 6px;
            }
            @media (min-width: 560px) {
                .meal-picker { grid-template-columns: repeat(6, minmax(0, 1fr)); }
            }
            .meal-chip {
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 5px;
                min-width: 0;
                min-height: 40px;
                padding: 8px 6px;
                border-radius: 12px;
                border: 1px solid var(--border-subtle);
                background: var(--surface-input);
                color: var(--text-secondary);
                font: inherit;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                transition: background .15s ease, border-color .15s ease, color .15s ease;
            }
            .meal-chip.is-active {
                background: var(--surface-elevated);
                border-color: var(--accent-primary);
                color: var(--text-primary);
                box-shadow: 0 0 0 1px var(--accent-primary) inset;
            }
            .meal-chip-label {
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }
            .meal-picker.is-row {
                display: flex;
                flex-shrink: 0;
                position: relative;
                overflow-x: auto;
                scrollbar-width: none;
                margin: 0 calc(-1 * var(--modal-pad-x, 0px));
                padding: 0 var(--modal-pad-x, 0px);
            }
            .meal-picker.is-row::-webkit-scrollbar { display: none; }
            .meal-picker.is-row .meal-chip { flex: 0 0 auto; padding: 0 14px; height: 40px; }
        `}</style>
    </div>
    );
};

export default MealPicker;
