import React from 'react';
import { Minus, Plus } from 'lucide-react';

const PRESETS = {
    ml: [100, 150, 200, 250, 500],
    grams: [50, 100, 150, 200, 250],
    unit: [0.5, 1, 2, 3, 4],
};
const STEP = { ml: 50, grams: 10, unit: 0.5 };

const capitalise = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** The ways a food can be measured, in the order they're offered. */
export const portionModes = (unitInfo, isLiquid) => [
    ...(isLiquid ? [{ id: 'ml', label: 'ml' }] : []),
    ...(unitInfo.isCountable
        ? [{ id: 'unit', label: `${capitalise(unitInfo.unitName)} · ${unitInfo.gramsPerUnit}${isLiquid ? 'ml' : 'g'}` }]
        : []),
    { id: 'grams', label: 'grams' },
];

/**
 * How much of a food: unit chips, a − / + stepper and one row of presets.
 * `amount` is the text in the box for the current mode.
 */
const PortionEditor = ({ unitInfo, isLiquid, mode, onModeChange, amount, onAmountChange }) => {
    const step = STEP[mode];
    const suffix = mode === 'ml' ? 'ml' : mode === 'grams' ? 'g' : '×';
    const bump = (dir) => {
        const current = parseFloat(amount) || 0;
        // Never go below one step, but don't let "−" raise an amount that's already smaller
        const floor = dir < 0 ? Math.min(step, current) : 0;
        onAmountChange(String(Math.max(floor, Math.round((current + dir * step) * 100) / 100)));
    };

    return (
        <div className="portion">
            <div className="portion-row" role="radiogroup" aria-label="Measure in">
                {portionModes(unitInfo, isLiquid).map((o) => (
                    <button
                        key={o.id}
                        type="button"
                        role="radio"
                        aria-checked={mode === o.id}
                        className="portion-chip"
                        onClick={() => mode !== o.id && onModeChange(o.id)}
                    >
                        {o.label}
                    </button>
                ))}
            </div>

            <div className="portion-stepper">
                <button type="button" onClick={() => bump(-1)} aria-label="Less"><Minus size={18} /></button>
                <label>
                    <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        value={amount}
                        onChange={(e) => onAmountChange(e.target.value)}
                        onFocus={(e) => e.target.select()}
                        aria-label="Amount"
                    />
                    <span>{suffix}</span>
                </label>
                <button type="button" onClick={() => bump(1)} aria-label="More"><Plus size={18} /></button>
            </div>

            <div className="portion-row">
                {PRESETS[mode].map((v) => (
                    <button
                        key={v}
                        type="button"
                        className="portion-chip is-preset"
                        aria-pressed={Number(amount) === v}
                        onClick={() => onAmountChange(String(v))}
                    >
                        {v}
                    </button>
                ))}
            </div>

            <style>{`
                .portion { display: flex; flex-direction: column; gap: 8px; }
                .portion-row { display: flex; gap: 6px; }
                .portion-chip {
                    flex: 1 1 0;
                    min-width: 0;
                    height: 40px;
                    padding: 0 4px;
                    border-radius: 10px;
                    border: 1px solid var(--border-subtle);
                    background: transparent;
                    color: var(--text-secondary);
                    font: inherit;
                    font-size: 13px;
                    font-weight: 700;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    cursor: pointer;
                }
                .portion-chip.is-preset { font-family: var(--font-mono); }
                .portion-chip[aria-checked="true"],
                .portion-chip[aria-pressed="true"] {
                    border-color: var(--accent-primary);
                    background: var(--surface-elevated);
                    color: var(--text-primary);
                    box-shadow: 0 0 0 1px var(--accent-primary) inset;
                }
                .portion-stepper { display: flex; gap: 6px; }
                .portion-stepper > button {
                    width: 52px;
                    height: 46px;
                    flex-shrink: 0;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    border-radius: 12px;
                    border: 1px solid var(--border-subtle);
                    background: var(--surface-elevated);
                    color: var(--text-primary);
                    cursor: pointer;
                }
                .portion-stepper label {
                    flex: 1;
                    min-width: 0;
                    height: 46px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 6px;
                    border-radius: 12px;
                    border: 1px solid var(--surface-input-border);
                    background: var(--surface-elevated);
                }
                .portion-stepper input {
                    height: 100%;
                    width: 5ch;
                    border: none;
                    background: transparent;
                    text-align: right;
                    font-family: var(--font-mono);
                    font-size: 20px;
                    font-weight: 800;
                    color: var(--text-primary);
                    outline: none;
                    -moz-appearance: textfield;
                }
                .portion-stepper input::-webkit-outer-spin-button,
                .portion-stepper input::-webkit-inner-spin-button { -webkit-appearance: none; }
                .portion-stepper span { font-size: 14px; color: var(--text-muted); }
            `}</style>
        </div>
    );
};

export default PortionEditor;
