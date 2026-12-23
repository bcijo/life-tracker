import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X, Plus, Check } from 'lucide-react';
import Modal from '../Modal';
import FoodForm from './FoodForm';
import { FoodRow, MealPick, caloriesOf, num } from './parts';
import { usualFoods, lastMeal, readMeal } from '../../lib/usualFoods';
import { foodKey, defaultPortion, mealLine } from '../../lib/portion';
import { mealById } from '../../lib/meals';
import { describeDay } from '../../lib/dayLabel';
import { normalizeFoodName, parseNaturalFoodQuery } from '../../lib/indianFoodCatalog';

const newItem = (food, parsed) => ({ key: foodKey(food), food, portion: defaultPortion(food, parsed) });

/**
 * Add a whole meal at once. Opens on what you usually eat at this meal, so
 * most meals are a few taps; typing searches, and typing a full meal
 * ("2 roti, dal and curd") finds each food in it.
 *
 * `plate` is what's been picked so far. The page holds it, so closing the
 * sheet by accident doesn't lose it. `calm` is on until the evening, when the
 * total is never called "over".
 */
const AddFoodSheet = ({ isOpen, onClose, meal, setMeal, plate, setPlate, date, left, limit, calm, cal, onLog }) => {
    const [text, setText] = useState('');
    const [found, setFound] = useState({}); // foods looked up online, by what was typed
    const [looking, setLooking] = useState('');
    const [error, setError] = useState('');
    const [form, setForm] = useState(null); // { name, photo } while creating a food
    const [saving, setSaving] = useState(false);
    const inputRef = useRef(null);
    const fileRef = useRef(null);
    const { logs, foodCatalog, searchFoodDatabase, lookupAndCacheFood, addCustomFood } = cal;

    useEffect(() => {
        if (!isOpen) { setText(''); setError(''); setForm(null); setFound({}); }
    }, [isOpen]);

    const usual = useMemo(() => usualFoods(logs, foodCatalog, meal, date), [logs, foodCatalog, meal, date]);
    const previous = useMemo(() => lastMeal(logs, foodCatalog, meal, date), [logs, foodCatalog, meal, date]);
    const reading = useMemo(
        () => (text.trim() ? readMeal(text, searchFoodDatabase, usual.map((u) => u.key)) : null),
        [text, searchFoodDatabase, usual],
    );

    const day = describeDay(date);
    const onPlate = (key) => plate.find((p) => p.key === key);
    const change = (key) => (portion) => setPlate((items) => (portion
        ? items.map((p) => (p.key === key ? { ...p, portion } : p))
        : items.filter((p) => p.key !== key)));

    const put = (items) => setPlate((now) => [...now, ...items.filter((i) => !now.some((p) => p.key === i.key))]);
    const pick = (item) => {
        put([{ ...item, searched: Boolean(text) }]);
        if (text) { setText(''); setError(''); }
    };

    const lookUp = async (raw) => {
        setLooking(raw);
        setError('');
        try {
            const { food, parsedQuery } = await lookupAndCacheFood(raw);
            setFound((f) => ({ ...f, [raw]: food }));
            // A single food goes straight on the plate; in a typed meal it fills its row
            if (reading?.single !== false) pick(newItem(food, parsedQuery));
        } catch (err) {
            console.warn('Food lookup failed:', err);
            setError(`Couldn't look up "${raw}" just now. Try again, or enter it yourself.`);
        } finally {
            setLooking('');
        }
    };

    const saveFood = async (values) => {
        const saved = await addCustomFood(values);
        put([{ ...newItem(saved, form.name ? parseNaturalFoodQuery(text) : null), searched: true }]);
        setForm(null);
        setText('');
    };

    const log = async () => {
        setSaving(true);
        try { await onLog(); } finally { setSaving(false); }
    };

    // A row keeps its place when it's picked. Foods that aren't among the usual
    // ones (searched, looked up, created) are listed first.
    const usualKeys = new Set(usual.map((u) => u.key));
    const shownUsual = usual.slice(0, 20);
    const extras = plate.filter((p) => !shownUsual.some((u) => u.key === p.key)).reverse();
    const total = plate.reduce((t, i) => t + caloriesOf(i), 0);
    const after = left - total;
    const mealName = mealById(meal)?.label || 'meal';

    const row = (item) => {
        const picked = onPlate(item.key);
        return <FoodRow key={item.key} item={picked || item} on={Boolean(picked)} onAdd={pick} onChange={change(item.key)} />;
    };

    let list;
    if (reading?.single === false) {
        const parts = reading.parts.map((p) => {
            const food = p.item ? null : found[p.text];
            return { ...p, item: p.item || (food ? newItem(food) : null) };
        });
        const ready = parts.filter((p) => p.item && !onPlate(p.item.key));
        const missing = parts.filter((p) => !p.item);
        list = (
            <>
                {ready.length > 1 && (
                    <button
                        type="button"
                        className="c-btn is-plain is-wide"
                        style={{ margin: '4px 0 8px' }}
                        onClick={() => { put(ready.map((p) => ({ ...p.item, searched: true }))); setText(missing.map((p) => p.text).join(', ')); }}
                    >
                        Pick these {ready.length} · {num(ready.reduce((t, p) => t + caloriesOf(p.item), 0))} calories
                    </button>
                )}
                {parts.map((p, i) => {
                    if (p.item) {
                        const picked = onPlate(p.item.key);
                        return <FoodRow key={`${i}-${p.item.key}`} item={picked || p.item} on={Boolean(picked)} onAdd={(it) => put([{ ...it, searched: true }])} onChange={change(p.item.key)} />;
                    }
                    return (
                        <div className="c-food" key={`${i}-${p.text}`}>
                            <div className="c-food-line">
                                <div className="c-food-main" style={{ cursor: 'default' }}>
                                    <b>{p.text}</b>
                                    <span>Not in your foods yet</span>
                                </div>
                                <button type="button" className="c-link" disabled={Boolean(looking)} onClick={() => lookUp(p.text)}>
                                    {looking === p.text ? 'Looking…' : 'Look up'}
                                </button>
                            </div>
                        </div>
                    );
                })}
            </>
        );
    } else if (reading) {
        const typed = Boolean(reading.parsed.mode);
        list = (
            <>
                {!reading.matched && (
                    <p className="c-note" style={{ padding: '6px 0 10px' }}>
                        "{reading.query}" isn't in your foods yet. Look it up online and it's saved for next time.
                    </p>
                )}
                {!reading.matched && reading.results.length > 0 && <p className="c-label" style={{ marginTop: 8 }}>Similar foods you have</p>}
                {reading.results.map((food) => {
                    const known = usual.find((u) => u.key === foodKey(food));
                    return row(known && !typed ? known : newItem(food, reading.parsed));
                })}
            </>
        );
    } else {
        const repeated = previous && previous.items.every((i) => onPlate(i.key));
        // Stays in place once picked, so the list below doesn't jump; a second tap unpicks
        const repeat = () => (repeated
            ? setPlate((now) => now.filter((p) => !previous.items.some((i) => i.key === p.key)))
            : put(previous.items));
        const before = previous && describeDay(previous.date);
        list = (
            <>
                {extras.map(row)}
                {previous && (
                    <div className={`c-food ${repeated ? 'is-on' : ''}`}>
                        <div className="c-food-line">
                            <button
                                type="button"
                                className="c-food-main"
                                onClick={repeat}
                                aria-pressed={repeated}
                                aria-label={`Same as ${before.isYesterday ? 'yesterday' : before.name}: ${mealLine(previous.entries)}, ${num(previous.calories)} calories`}
                            >
                                <b>Same as {before.isYesterday && day.isToday ? 'yesterday' : before.short}</b>
                                <span>{mealLine(previous.entries)} · {num(previous.calories)} calories</span>
                            </button>
                            <button type="button" className="c-plus" tabIndex={-1} aria-hidden="true" onClick={repeat}>
                                <span>{repeated ? <Check size={18} /> : <Plus size={18} />}</span>
                            </button>
                        </div>
                    </div>
                )}
                {shownUsual.length > 0 && <p className="c-label">What you usually have</p>}
                {shownUsual.map(row)}
                {!usual.length && (
                    <>
                        {foodCatalog.length > 0 && <p className="c-label">Your foods</p>}
                        {foodCatalog.filter((f) => !usualKeys.has(normalizeFoodName(f.name)) && !extras.some((e) => e.key === foodKey(f))).slice(0, 12).map((f) => row(newItem(f)))}
                        <p className="c-note" style={{ padding: '14px 0' }}>
                            After a few meals, the foods you eat most show up here, so you can add them with a tap.
                        </p>
                    </>
                )}
            </>
        );
    }

    const query = reading?.single ? reading.query : '';

    return (
        <Modal isOpen={isOpen} onClose={onClose} fill maxWidth="520px" ariaLabel={`Add to ${mealName}`}>
            {form ? (
                <FoodForm name={form.name} photo={form.photo} onBack={() => setForm(null)} onSave={saveFood} saveLabel={`Save and pick`} />
            ) : (
                <div className="c-sheet">
                    <div className="c-sheet-head">
                        <MealPick value={meal} onChange={setMeal}><h2>{mealName}</h2></MealPick>
                        {!day.isToday && <span className="c-note" style={{ marginLeft: 8 }}>{day.isYesterday ? 'yesterday' : day.short}</span>}
                    </div>
                    <div className="c-search">
                        <Search size={18} />
                        <input
                            ref={inputRef}
                            type="text"
                            enterKeyHint="search"
                            value={text}
                            onChange={(e) => { setText(e.target.value); setError(''); }}
                            placeholder="Search, or type 2 roti, dal"
                            aria-label="Search for a food, or type a whole meal"
                            autoComplete="off"
                            autoCorrect="off"
                            spellCheck={false}
                        />
                        {text && (
                            <button type="button" className="c-icon" onClick={() => { setText(''); setError(''); inputRef.current?.focus(); }} aria-label="Clear">
                                <X size={18} />
                            </button>
                        )}
                    </div>
                    <div className="c-links">
                        {query && (
                            <button type="button" className="c-link" disabled={Boolean(looking)} onClick={() => lookUp(text.trim())}>
                                {looking ? 'Looking…' : 'Look up online'}
                            </button>
                        )}
                        <button type="button" className="c-link" onClick={() => fileRef.current?.click()}>Scan a label</button>
                        <button type="button" className="c-link" onClick={() => setForm({ name: query })}>Enter it myself</button>
                        <input
                            ref={fileRef}
                            type="file"
                            accept="image/*"
                            hidden
                            onChange={(e) => {
                                const photo = e.target.files?.[0];
                                e.target.value = '';
                                if (photo) setForm({ name: query, photo });
                            }}
                        />
                    </div>
                    {error && <p className="c-error" role="alert" style={{ margin: '0 0 8px' }}>{error}</p>}
                    <div className="c-scroll is-tall">{list}</div>
                    {plate.length > 0 && (
                        <div className="c-foot">
                            <div className="c-foot-text" aria-live="polite">
                                <b>{num(total)} calories</b>
                                <span>{after >= 0 ? `${num(after)} left after this` : calm ? `${num(limit - after)} of ${num(limit)} after this` : `${num(-after)} over after this`}</span>
                            </div>
                            <button type="button" className="c-btn" onClick={log} disabled={saving}>
                                {saving ? 'Adding…' : `Add ${plate.length} ${plate.length === 1 ? 'food' : 'foods'}`}
                            </button>
                        </div>
                    )}
                </div>
            )}
        </Modal>
    );
};

export default AddFoodSheet;
