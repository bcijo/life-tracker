import React from 'react';
import { MEALS } from '../../lib/meals';

/**
 * Meal chooser: a 3 × 2 grid of chips on phones, one row on wider screens.
 * Fits all six meals without truncating labels.
 */
const MealPicker = ({ value, onChange, ariaLabel = 'Meal' }) => (
    <div className="meal-picker" role="radiogroup" aria-label={ariaLabel}>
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
        `}</style>
    </div>
);

export default MealPicker;
