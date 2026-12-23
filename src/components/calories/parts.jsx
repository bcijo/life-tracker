import React, { useState } from 'react';
import { Minus, Plus, ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react';
import { MEALS } from '../../lib/meals';
import { calculateFromPer100g } from '../../hooks/useCalories';
import { portionText, portionGrams, bumpPortion, switchPortion, unitOf, weightUnit } from '../../lib/portion';

export const num = (n) => Math.round(Number(n) || 0).toLocaleString('en-IN');
export const one = (n) => String(Math.round((Number(n) || 0) * 10) / 10);
export const litres = (ml) => `${Math.round((ml || 0) / 10) / 100} L`;

export const caloriesOf = ({ food, portion }) => calculateFromPer100g(food, portionGrams(portion, food)).calories;

export const SheetHead = ({ title, onBack, children }) => (
    <div className="c-sheet-head">
        {onBack && (
            <button type="button" className="c-icon" onClick={onBack} aria-label="Back"><ChevronLeft size={22} /></button>
        )}
        {children || <h2>{title}</h2>}
    </div>
);

/** A native picker behind plain text, so it opens the phone's own list. */
export const MealPick = ({ value, onChange, children }) => (
    <label className="c-pick">
        {children}
        <ChevronDown size={18} />
        <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Meal">
            {MEALS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
    </label>
);

/** − and +, 44px targets. `label` says what is being changed. */
export const Steps = ({ onLess, onMore, label }) => (
    <div className="c-steps">
        <button type="button" onClick={onLess} aria-label={`Less ${label}`}><span><Minus size={16} /></span></button>
        <button type="button" onClick={onMore} aria-label={`More ${label}`}><span><Plus size={16} /></span></button>
    </div>
);

/** Type an exact amount, in pieces/cups or in grams/ml. */
export const AmountEditor = ({ food, portion, onChange }) => {
    // Keeps what's being typed ("1.") while the amount itself stays a number
    const [draft, setDraft] = useState(null);
    const unit = unitOf(food);
    const setMode = (mode) => { setDraft(null); onChange(switchPortion(portion, food, mode)); };
    return (
        <div className="c-amount">
            <input
                type="text"
                inputMode="decimal"
                aria-label="Amount"
                value={draft ?? String(portion.amount)}
                onFocus={(e) => e.target.select()}
                onBlur={() => setDraft(null)}
                onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                onChange={(e) => {
                    const text = e.target.value.replace(',', '.').replace(/[^\d.]/g, '');
                    setDraft(text);
                    const amount = parseFloat(text);
                    if (amount > 0 && amount <= 5000) onChange({ ...portion, amount });
                }}
            />
            <div className="c-seg" role="group" aria-label="Unit">
                <button type="button" aria-pressed={portion.mode === 'unit'} onClick={() => setMode('unit')}>
                    {`${unit.name} (${Math.round(unit.grams)} ${weightUnit(food)})`}
                </button>
                <button type="button" aria-pressed={portion.mode === 'weight'} onClick={() => setMode('weight')}>
                    {unit.liquid ? 'ml' : 'grams'}
                </button>
            </div>
        </div>
    );
};

/**
 * One food. Tap it to put it on the plate; once it's there, − and + change how
 * much, and tapping it again opens the exact amount.
 */
export const FoodRow = ({ item, on, onAdd, onChange }) => {
    const [editing, setEditing] = useState(false);
    const { food, portion } = item;
    const amount = portionText(portion, food);
    const calories = num(caloriesOf(item));
    return (
        <div className={`c-food ${on ? 'is-on' : ''}`}>
            <div className="c-food-line">
                <button
                    type="button"
                    className="c-food-main"
                    // Keeps the keyboard as it was: tapping a food shouldn't close it mid-search
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => (on ? setEditing(!editing) : onAdd(item))}
                    aria-expanded={on ? editing : undefined}
                    aria-label={on ? `${food.name}, ${amount}, ${calories} calories. Change amount` : `Add ${food.name}, ${amount}, ${calories} calories`}
                >
                    <b>{food.name}</b>
                    <span><u>{amount}</u> · {calories} calories</span>
                </button>
                {on ? (
                    <Steps label={food.name} onLess={() => onChange(bumpPortion(portion, food, -1))} onMore={() => onChange(bumpPortion(portion, food, 1))} />
                ) : (
                    <button type="button" className="c-plus" tabIndex={-1} aria-hidden="true" onMouseDown={(e) => e.preventDefault()} onClick={() => onAdd(item)}>
                        <span><Plus size={18} /></span>
                    </button>
                )}
            </div>
            {on && editing && <AmountEditor food={food} portion={portion} onChange={onChange} />}
        </div>
    );
};

/** A line in a form-like sheet: a name on the left, its number on the right. */
export const PlanRow = ({ title, note, error, warn = false, children }) => (
    <div className="c-plan-row">
        <div className="c-row-text">
            <span className="c-row-title">{title}</span>
            {error
                ? <span className="c-error" role="alert" style={{ display: 'block', margin: '1px 0 0' }}>{error}</span>
                : note && <span className={`c-plan-note ${warn ? 'is-warn' : ''}`}>{note}</span>}
        </div>
        {children}
    </div>
);

/** A line that opens something else. */
export const OpenRow = ({ title, note, onClick }) => (
    <button type="button" className="c-plan-row c-open-row" onClick={onClick}>
        <span className="c-row-text">
            <span className="c-row-title">{title}</span>
            {note && <span className="c-plan-note">{note}</span>}
        </span>
        <ChevronRight size={18} aria-hidden="true" />
    </button>
);
