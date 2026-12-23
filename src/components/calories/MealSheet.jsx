import React, { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import Modal from '../Modal';
import { SheetHead, Steps, AmountEditor, MealPick, num, one } from './parts';
import { baseName, foodOfEntry, portionOfEntry, portionText, portionGrams, bumpPortion } from '../../lib/portion';
import { mealById } from '../../lib/meals';

const COLUMNS = [['Protein', 'protein_g'], ['Carbs', 'carbs_g'], ['Fat', 'fat_g'], ['Fibre', 'fiber_g'], ['Sugar', 'sugar_g']];

const EntryView = ({ entry, catalog, onBack, onSave, onRemove }) => {
    const food = foodOfEntry(entry, catalog);
    const start = portionOfEntry(entry);
    const [portion, setPortion] = useState(start);
    const [meal, setMeal] = useState(entry.meal_type);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    // The logged numbers are the truth, so scale those rather than the saved food
    const startGrams = Number(entry.grams) || portionGrams(start, food);
    const perUnit = start.mode === 'unit' && start.amount > 0 ? startGrams / start.amount : null;
    const grams = portion.mode === 'unit' && perUnit ? portion.amount * perUnit : portionGrams(portion, food);
    const factor = startGrams > 0 ? grams / startGrams : 1;
    const changed = Math.abs(grams - startGrams) > 0.05 || portion.mode !== start.mode || meal !== entry.meal_type;

    const save = async () => {
        setSaving(true);
        setError('');
        const base = baseName(entry.name);
        const { error: failed } = await onSave(entry, {
            grams,
            name: portion.mode === 'unit' ? `${base} × ${portion.amount}` : base,
            mealType: meal,
        });
        if (failed) { setError("That didn't save. Check your connection and try again."); setSaving(false); }
    };

    return (
        <div className="c-sheet">
            <SheetHead title={baseName(entry.name)} onBack={onBack} />
            <div className="c-row-main" style={{ padding: 0, cursor: 'default' }}>
                <div className="c-figure c-row-text"><b>{num(entry.calories * factor)}</b><span>calories in {portionText(portion, food)}</span></div>
                <Steps label={baseName(entry.name)} onLess={() => setPortion(bumpPortion(portion, food, -1) || portion)} onMore={() => setPortion(bumpPortion(portion, food, 1))} />
            </div>
            <div style={{ paddingTop: 16 }}><AmountEditor food={food} portion={portion} onChange={setPortion} /></div>
            <dl className="c-lines" style={{ marginTop: 0 }}>
                {COLUMNS.map(([label, key]) => (
                    <div key={key}><dt>{label}</dt><dd>{one((Number(entry[key]) || 0) * factor)} g</dd></div>
                ))}
                <div style={{ alignItems: 'center', paddingBlock: 2 }}>
                    <dt>Meal</dt>
                    <dd><MealPick value={meal} onChange={setMeal}>{mealById(meal)?.label || 'Other'}</MealPick></dd>
                </div>
            </dl>
            {error && <p className="c-error" role="alert">{error}</p>}
            <div className="c-actions">
                <button type="button" className="c-btn is-danger" onClick={() => onRemove(entry)}>Remove</button>
                <button type="button" className="c-btn" onClick={save} disabled={!changed || saving}>{saving ? 'Saving…' : 'Save'}</button>
            </div>
        </div>
    );
};

/** What was eaten at one meal. Tap a food to change or remove it. */
const MealSheet = ({ isOpen, onClose, title, entries, target, catalog, onAddMore, onSave, onRemove }) => {
    const [openId, setOpenId] = useState(null);
    useEffect(() => { if (!isOpen) setOpenId(null); }, [isOpen]);
    const open = entries.find((e) => e.id === openId);
    const sum = (key) => entries.reduce((t, e) => t + (Number(e[key]) || 0), 0);

    return (
        <Modal isOpen={isOpen} onClose={onClose} maxWidth="440px" ariaLabel={open ? baseName(open.name) : title}>
            {open ? (
                <EntryView
                    key={open.id}
                    entry={open}
                    catalog={catalog}
                    onBack={() => setOpenId(null)}
                    onSave={async (...args) => {
                        const res = await onSave(...args);
                        if (!res?.error) setOpenId(null);
                        return res || {};
                    }}
                    onRemove={onRemove}
                />
            ) : (
                <div className="c-sheet">
                    <SheetHead title={title} />
                    <div className="c-figure"><b>{num(sum('calories'))}</b><span>{target ? `of about ${num(target)} calories` : 'calories'}</span></div>
                    <p className="c-note" style={{ marginTop: 6 }}>
                        Protein {num(sum('protein_g'))} g, carbs {num(sum('carbs_g'))} g, fat {num(sum('fat_g'))} g
                    </p>
                    <div style={{ marginTop: 14, borderTop: '1px solid var(--border-subtle)' }}>
                        {entries.map((e) => (
                            <button key={e.id} type="button" className="c-row-main c-food-line" style={{ width: '100%' }} onClick={() => setOpenId(e.id)}>
                                <span className="c-row-text">
                                    <span className="c-row-title" style={{ fontSize: 16 }}>{baseName(e.name)}</span>
                                    <span className="c-row-sub">{portionText(portionOfEntry(e), foodOfEntry(e, catalog))}</span>
                                </span>
                                <span className="c-row-value" style={{ fontSize: 16 }}>{num(e.calories)}</span>
                                <ChevronRight size={18} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
                            </button>
                        ))}
                    </div>
                    <div className="c-actions"><button type="button" className="c-btn" onClick={onAddMore}>Add more</button></div>
                </div>
            )}
        </Modal>
    );
};

export default MealSheet;
