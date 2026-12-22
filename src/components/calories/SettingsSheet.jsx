import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import Modal from '../Modal';
import FoodForm from './FoodForm';
import { SheetHead, num, one, litres, Steps } from './parts';
import { calculateMifflinBmr } from '../../hooks/useCalories';
import { normalizeFoodName } from '../../lib/indianFoodCatalog';
import { unitOf, weightUnit } from '../../lib/portion';

const round10 = (n) => Math.round(n / 10) * 10;

/**
 * Goal choices from the resting burn. Everyday movement adds roughly a fifth on
 * top of it, so eating the resting burn loses weight slowly. Nothing lower is
 * suggested.
 */
const goalChoices = (resting) => [
    { id: 'rest', label: 'Lose weight slowly', note: 'What your body burns at rest', value: resting, stored: null },
    { id: 'keep', label: 'Keep my weight', note: 'Adds everyday movement', value: round10(resting * 1.2) },
    { id: 'gain', label: 'Gain weight', note: 'A little more than you burn', value: round10(resting * 1.2 + 300) },
];

const GoalView = ({ settings, resting, onSave, onBack }) => {
    const choices = goalChoices(resting);
    const match = settings.calorie_goal ? choices.find((c) => c.id !== 'rest' && c.value === Number(settings.calorie_goal)) : choices[0];
    const [picked, setPicked] = useState(match ? match.id : 'own');
    const [own, setOwn] = useState(String(settings.calorie_goal || round10(resting)));
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);

    const save = async () => {
        const choice = choices.find((c) => c.id === picked);
        const goal = choice ? (choice.stored === null ? null : choice.value) : Math.round(Number(own));
        if (goal !== null && !(goal >= 800 && goal <= 8000)) return setError('Enter a number between 800 and 8,000.');
        setSaving(true);
        await onSave({ calorie_goal: goal });
        return onBack();
    };

    return (
        <div className="c-sheet">
            <SheetHead title="Daily goal" onBack={onBack} />
            <p className="c-note">How many calories to eat in a day. Exercise is added on top.</p>
            <div className="c-options" role="radiogroup" aria-label="Daily goal">
                {[...choices, { id: 'own', label: 'My own number', note: 'From a plan or a dietitian' }].map((c) => (
                    <button key={c.id} type="button" role="radio" aria-checked={picked === c.id} className="c-option" onClick={() => { setPicked(c.id); setError(''); }}>
                        <span className="c-option-dot" />
                        <span className="c-option-text"><b>{c.label}</b><small>{c.note}</small></span>
                        {c.value && <span className="c-option-value">{num(c.value)}</span>}
                    </button>
                ))}
            </div>
            {picked === 'own' && (
                <label className="c-field">Calories a day
                    <input type="text" inputMode="numeric" value={own} onChange={(e) => { setOwn(e.target.value.replace(/\D/g, '')); setError(''); }} />
                </label>
            )}
            {error && <p className="c-error" role="alert">{error}</p>}
            <p className="c-note" style={{ marginTop: 14 }}>These are estimates from your weight, height, age and sex. Ask a doctor first if you have a health condition.</p>
            <div className="c-actions"><button type="button" className="c-btn" onClick={save} disabled={saving}>Save</button></div>
        </div>
    );
};

const BodyView = ({ settings, onSave, onBack }) => {
    const [form, setForm] = useState(() => ({
        weight_kg: String(settings.weight_kg ?? ''), height_cm: String(settings.height_cm ?? ''), age: String(settings.age ?? ''),
        gender: settings.gender || 'male', bmr_override: settings.bmr_override ? String(settings.bmr_override) : '',
    }));
    const [saving, setSaving] = useState(false);
    const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
    const worked = calculateMifflinBmr({ ...form, bmr_override: null });
    const save = async (e) => {
        e.preventDefault();
        setSaving(true);
        await onSave(form);
        onBack();
    };
    return (
        <form className="c-sheet" onSubmit={save}>
            <SheetHead title="Body details" onBack={onBack} />
            <p className="c-note">Used to work out what your body burns at rest.</p>
            <div className="c-fields">
                <label className="c-field">Weight (kg)<input type="text" inputMode="decimal" value={form.weight_kg} onChange={set('weight_kg')} /></label>
                <label className="c-field">Height (cm)<input type="text" inputMode="decimal" value={form.height_cm} onChange={set('height_cm')} /></label>
                <label className="c-field">Age<input type="text" inputMode="numeric" value={form.age} onChange={set('age')} /></label>
                <label className="c-field">Sex
                    <select value={form.gender} onChange={set('gender')}><option value="male">Male</option><option value="female">Female</option></select>
                </label>
                <label className="c-field is-full">Resting burn, if you know it
                    <input type="text" inputMode="numeric" value={form.bmr_override} onChange={set('bmr_override')} placeholder={`${num(worked)}, worked out for you`} />
                </label>
            </div>
            <div className="c-actions"><button type="submit" className="c-btn" disabled={saving}>Save</button></div>
        </form>
    );
};

const FoodsView = ({ foods, onBack, onOpen }) => {
    const [query, setQuery] = useState('');
    const shown = useMemo(() => {
        const q = normalizeFoodName(query);
        return foods.filter((f) => !q || normalizeFoodName(f.name).includes(q)).sort((a, b) => a.name.localeCompare(b.name));
    }, [foods, query]);
    return (
        <div className="c-sheet">
            <SheetHead title="My foods" onBack={onBack} />
            <div className="c-search">
                <Search size={18} />
                <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${foods.length} foods`} aria-label="Search my foods" />
            </div>
            <div className="c-links"><button type="button" className="c-link" onClick={() => onOpen({})}>New food</button></div>
            <div className="c-scroll is-tall">
                {shown.map((f) => (
                    <button key={f.id || f.name} type="button" className="c-row-main c-food-line" style={{ width: '100%' }} onClick={() => onOpen(f)}>
                        <span className="c-row-text">
                            <span className="c-row-title" style={{ fontSize: 16, overflowWrap: 'anywhere' }}>{f.name}</span>
                            <span className="c-row-sub">
                                {num(f.calories_per_100g)} calories in 100 {weightUnit(f)}{unitOf(f).natural ? `, one ${unitOf(f).name} is ${Math.round(unitOf(f).grams)} ${weightUnit(f)}` : ''}
                            </span>
                        </span>
                        <ChevronRight size={18} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
                    </button>
                ))}
                {!shown.length && <p className="c-note" style={{ padding: '14px 0' }}>{foods.length ? 'No food by that name.' : 'Foods you look up, scan or enter are kept here.'}</p>}
            </div>
        </div>
    );
};

/** Goal, body details, water goal and saved foods. `view` picks where it opens. */
const SettingsSheet = ({ isOpen, onClose, startAt = 'menu', cal }) => {
    const [view, setView] = useState(startAt);
    const [food, setFood] = useState(null);
    const { bmrSettings, expectedBmr, foodCatalog, saveBmrSettings, saveWaterGoal, dailySummary, addCustomFood, updateSavedFood } = cal;
    useEffect(() => { if (isOpen) { setView(startAt); setFood(null); } }, [isOpen, startAt]);

    const back = () => (startAt === 'menu' ? setView('menu') : onClose());
    const save = (changes) => saveBmrSettings({ ...bmrSettings, ...changes });
    const waterGoal = dailySummary.waterGoalMl;

    const item = (id, title, value) => (
        <button type="button" className="c-row-main c-food-line" style={{ width: '100%' }} onClick={() => setView(id)}>
            <span className="c-row-text"><span className="c-row-title" style={{ fontSize: 16 }}>{title}</span><span className="c-row-sub">{value}</span></span>
            <ChevronRight size={18} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
        </button>
    );

    return (
        <Modal isOpen={isOpen} onClose={onClose} maxWidth="460px" fill={view === 'foods' || view === 'food'} ariaLabel="Settings">
            {view === 'menu' && (
                <div className="c-sheet">
                    <SheetHead title="Settings" />
                    {item('goal', 'Daily goal', `${num(bmrSettings.calorie_goal || expectedBmr)} calories`)}
                    {item('body', 'Body details', `${one(bmrSettings.weight_kg)} kg, ${one(bmrSettings.height_cm)} cm, ${bmrSettings.age} years`)}
                    {item('foods', 'My foods', `${foodCatalog.length} saved`)}
                    <div className="c-food-line" style={{ borderBottom: 'none' }}>
                        <span className="c-row-text"><span className="c-row-title" style={{ fontSize: 16 }}>Water goal</span><span className="c-row-sub">{litres(waterGoal)} a day</span></span>
                        <Steps label="daily water goal" onLess={() => saveWaterGoal(waterGoal - 250)} onMore={() => saveWaterGoal(waterGoal + 250)} />
                    </div>
                </div>
            )}
            {view === 'goal' && <GoalView settings={bmrSettings} resting={expectedBmr} onSave={save} onBack={back} />}
            {view === 'body' && <BodyView settings={bmrSettings} onSave={save} onBack={back} />}
            {view === 'foods' && <FoodsView foods={foodCatalog} onBack={back} onOpen={(f) => { setFood(f.name ? f : null); setView('food'); }} />}
            {view === 'food' && (
                <FoodForm
                    food={food}
                    onBack={() => setView('foods')}
                    onSave={async (values) => { await (food ? updateSavedFood(food, values) : addCustomFood(values)); setView('foods'); }}
                />
            )}
        </Modal>
    );
};

export default SettingsSheet;
