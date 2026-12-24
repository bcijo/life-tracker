import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X, Plus, Check, ChevronLeft, ChevronRight, ChevronUp, Minus } from 'lucide-react';
import Modal from '../Modal';
import FoodForm from './FoodForm';
import { MealPick, caloriesOf, num, one } from './parts';
import { calculateFromPer100g } from '../../hooks/useCalories';
import { usualFoods, lastMeal, readMeal } from '../../lib/usualFoods';
import {
    foodKey,
    defaultPortion,
    mealLine,
    portionGrams,
    portionText,
    switchPortion,
    unitOf,
    weightUnit,
} from '../../lib/portion';
import { mealById } from '../../lib/meals';
import { describeDay } from '../../lib/dayLabel';
import { normalizeFoodName, parseNaturalFoodQuery } from '../../lib/indianFoodCatalog';

const PLURAL_UNIT = {
    piece: 'pieces', cup: 'cups', glass: 'glasses', slice: 'slices', egg: 'eggs', 'egg white': 'egg whites',
    omelette: 'omelettes', banana: 'bananas', biscuit: 'biscuits', cookie: 'cookies', bar: 'bars', pack: 'packs',
    scoop: 'scoops', bowl: 'bowls', serving: 'servings', paratha: 'parathas',
};

const fractionLabel = (n) => {
    const rounded = Math.round(n * 100) / 100;
    const whole = Math.floor(rounded);
    const part = { 0.25: '¼', 0.5: '½', 0.75: '¾' }[Math.round((rounded - whole) * 100) / 100];
    return part ? `${whole || ''}${part}` : String(rounded);
};

const unitDisplay = (portion, food) => {
    if (portion.mode === 'weight') return weightUnit(food);
    const { name } = unitOf(food);
    return portion.amount > 1 ? PLURAL_UNIT[name] || name : name;
};

const stepFor = (food, mode) => {
    const u = unitOf(food);
    if (mode === 'unit') return u.whole ? 1 : 0.5;
    return u.liquid ? 10 : 5;
};

const minFor = (mode) => (mode === 'unit' ? 0.5 : 5);

const maxFor = (food, portion) => {
    if (portion.mode === 'unit') return Math.max(8, Math.ceil(portion.amount * 2));
    const step = stepFor(food, 'weight');
    return Math.max(400, Math.ceil((portion.amount * 2) / step) * step);
};

const presetsFor = (food, mode) => {
    const u = unitOf(food);
    if (mode === 'unit') return u.whole ? [1, 2, 3, 4] : [0.5, 1, 1.5, 2];
    if (u.liquid) return [100, 150, 200, 250];
    if (u.whole && u.grams > 0 && u.grams <= 65) {
        return [1, 2, 3, 4].map((n) => Math.max(5, Math.round(u.grams * n)));
    }
    return [100, 150, 200, 250];
};

const newItem = (food, parsed) => ({ key: foodKey(food), food, portion: defaultPortion(food, parsed) });

const RULER_TICKS = Array.from({ length: 17 }, (_, i) => i);

/**
 * Two step meal picker:
 * 1. Browse usual foods or search (typing never silently adds a food on tap).
 * 2. Calm measure view with editable hero number, unit switch, quick picks,
 *    and a ruler slider.
 *
 * Already picked foods stay tucked inside the expandable lower Selected drawer
 * right above the footer, with one tap removal and a brief Undo safety net.
 */
const AddFoodSheet = ({ isOpen, onClose, meal, setMeal, plate, setPlate, date, left, limit, calm, cal, onLog }) => {
    const [text, setText] = useState('');
    const [found, setFound] = useState({});
    const [looking, setLooking] = useState('');
    const [error, setError] = useState('');
    const [form, setForm] = useState(null); // { name, photo } from Scan a label
    const [saving, setSaving] = useState(false);
    const [draft, setDraft] = useState(null); // { key, food, portion, maxVal }
    const [draftText, setDraftText] = useState(null);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [toast, setToast] = useState(null); // { message, entry?, index? }
    const inputRef = useRef(null);
    const fileRef = useRef(null);
    const toastTimer = useRef(null);
    const { logs, foodCatalog, searchFoodDatabase, lookupAndCacheFood, addCustomFood } = cal;

    const clearToast = () => {
        clearTimeout(toastTimer.current);
        setToast(null);
    };

    const showToast = (message, undoData = null) => {
        clearTimeout(toastTimer.current);
        setToast({ message, ...undoData });
        toastTimer.current = setTimeout(() => setToast(null), 4500);
    };

    useEffect(() => {
        if (!isOpen) {
            setText('');
            setError('');
            setForm(null);
            setFound({});
            setDraft(null);
            setDraftText(null);
            setDrawerOpen(false);
            clearToast();
        }
        return () => clearTimeout(toastTimer.current);
    }, [isOpen]);

    useEffect(() => {
        if (plate.length === 0 && drawerOpen) setDrawerOpen(false);
    }, [plate.length, drawerOpen]);

    const usual = useMemo(() => usualFoods(logs, foodCatalog, meal, date), [logs, foodCatalog, meal, date]);
    const previous = useMemo(() => lastMeal(logs, foodCatalog, meal, date), [logs, foodCatalog, meal, date]);
    const reading = useMemo(
        () => (text.trim() ? readMeal(text, searchFoodDatabase, usual.map((u) => u.key)) : null),
        [text, searchFoodDatabase, usual],
    );

    const day = describeDay(date);
    const mealName = mealById(meal)?.label || 'Meal';
    const onPlate = (key) => plate.find((p) => p.key === key);

    const openMeasure = (item) => {
        const existing = onPlate(item.key);
        const startPortion = existing ? existing.portion : item.portion;
        setDraftText(null);
        setDraft({
            key: item.key,
            food: existing ? existing.food : item.food,
            portion: { ...startPortion },
            maxVal: maxFor(existing ? existing.food : item.food, startPortion),
        });
        setDrawerOpen(false);
    };

    const commitDraft = () => {
        if (!draft) return;
        const entry = { key: draft.key, food: draft.food, portion: draft.portion, searched: Boolean(text) };
        setPlate((items) => {
            const idx = items.findIndex((p) => p.key === entry.key);
            if (idx >= 0) {
                const next = [...items];
                next[idx] = entry;
                return next;
            }
            return [entry, ...items];
        });
        setDraftText(null);
        setDraft(null);
        if (text) { setText(''); setError(''); }
    };

    const removeItem = (key) => {
        const idx = plate.findIndex((p) => p.key === key);
        if (idx < 0) return;
        const removed = plate[idx];
        setPlate((items) => items.filter((p) => p.key !== key));
        if (draft?.key === key) { setDraftText(null); setDraft(null); }
        showToast(`Removed ${removed.food.name}`, { entry: removed, index: idx });
    };

    const undoRemove = () => {
        if (!toast?.entry) return;
        const { entry, index } = toast;
        setPlate((items) => {
            if (items.some((p) => p.key === entry.key)) return items;
            const next = [...items];
            next.splice(Math.min(index, next.length), 0, entry);
            return next;
        });
        clearToast();
    };

    const clearPlate = () => {
        if (!plate.length) return;
        setPlate([]);
        setDrawerOpen(false);
        showToast('Cleared selection');
    };

    const put = (items) => setPlate((now) => [...items.filter((i) => !now.some((p) => p.key === i.key)), ...now]);

    const lookUp = async (raw) => {
        setLooking(raw);
        setError('');
        try {
            const { food, parsedQuery } = await lookupAndCacheFood(raw);
            setFound((f) => ({ ...f, [raw]: food }));
            if (reading?.single !== false) openMeasure(newItem(food, parsedQuery));
        } catch (err) {
            console.warn('Food lookup failed:', err);
            setError(`Could not find "${raw}" right now. Try again.`);
        } finally {
            setLooking('');
        }
    };

    const saveFood = async (values) => {
        const saved = await addCustomFood(values);
        const item = newItem(saved, form?.name ? parseNaturalFoodQuery(text) : null);
        setForm(null);
        openMeasure(item);
    };

    const log = async () => {
        setSaving(true);
        try {
            await onLog();
            setDrawerOpen(false);
            clearToast();
        } finally {
            setSaving(false);
        }
    };

    const updateDraftAmount = (rawAmount, expand = false, keepText = false) => {
        if (!keepText) setDraftText(null);
        setDraft((cur) => {
            if (!cur) return cur;
            const minV = minFor(cur.portion.mode);
            const clamped = Math.max(minV, Math.min(2000, Math.round(rawAmount * 100) / 100));
            return {
                ...cur,
                portion: { ...cur.portion, amount: clamped },
                maxVal: expand ? Math.max(cur.maxVal, Math.ceil(clamped)) : cur.maxVal,
            };
        });
    };

    const switchDraftUnit = (nextMode) => {
        setDraftText(null);
        setDraft((cur) => {
            if (!cur || cur.portion.mode === nextMode) return cur;
            const nextPortion = switchPortion(cur.portion, cur.food, nextMode);
            if (nextPortion.mode === 'weight' && nextPortion.amount < 5) nextPortion.amount = 5;
            return {
                ...cur,
                portion: nextPortion,
                maxVal: maxFor(cur.food, nextPortion),
            };
        });
    };

    const renderRow = (item, { isLast = false, showRemove = false } = {}) => {
        const picked = onPlate(item.key);
        const shown = picked || item;
        const calText = num(caloriesOf(shown));
        const sub = picked
            ? (showRemove ? 'Tap to change amount' : 'In drawer below')
            : `Usually ${portionText(item.portion, item.food)} · ${Math.round(Number(item.food.calories_per_100g) || 0)} cal per 100 ${weightUnit(item.food)}`;

        return (
            <div key={item.key} className={`af-row ${isLast ? 'is-last' : ''}`}>
                <div className="af-row-line">
                    {!showRemove && (
                        <button
                            type="button"
                            className="af-dot-btn"
                            onClick={() => (picked ? removeItem(item.key) : openMeasure(item))}
                            aria-label={picked ? `Remove ${item.food.name}` : `Measure ${item.food.name}`}
                        >
                            <span className={`af-dot ${picked ? 'is-on' : ''}`}>
                                {picked && <Check size={12} strokeWidth={3} />}
                            </span>
                        </button>
                    )}
                    <button
                        type="button"
                        className="af-row-main"
                        onClick={() => openMeasure(item)}
                    >
                        <span className="af-row-text">
                            <span className="af-row-name">{item.food.name}</span>
                            <span className="af-row-sub">{sub}</span>
                        </span>
                        {picked ? (
                            <span className="af-row-val">
                                <b>{portionText(picked.portion, picked.food)}</b>
                                <small>{calText} cal</small>
                            </span>
                        ) : (
                            <ChevronRight size={16} className="af-chev" aria-hidden="true" />
                        )}
                    </button>
                    {showRemove && (
                        <button
                            type="button"
                            className="af-row-x"
                            onClick={() => removeItem(item.key)}
                            aria-label={`Remove ${item.food.name}`}
                        >
                            <X size={16} />
                        </button>
                    )}
                </div>
            </div>
        );
    };

    const usualKeys = new Set(usual.map((u) => u.key));
    const shownUsual = usual.slice(0, 20);
    const total = plate.reduce((t, i) => t + caloriesOf(i), 0);
    const after = left - total;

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
                        Pick these {ready.length} · {num(ready.reduce((t, p) => t + caloriesOf(p.item), 0))} cal
                    </button>
                )}
                {parts.map((p, i) => {
                    if (p.item) return renderRow(p.item, { isLast: i === parts.length - 1 });
                    return (
                        <div className={`af-row ${i === parts.length - 1 ? 'is-last' : ''}`} key={`${i}-${p.text}`}>
                            <div className="af-row-line">
                                <div className="af-row-main" style={{ cursor: 'default' }}>
                                    <span className="af-row-text">
                                        <span className="af-row-name">{p.text}</span>
                                        <span className="af-row-sub">Not in your foods yet</span>
                                    </span>
                                </div>
                                <button type="button" className="c-link" disabled={Boolean(looking)} onClick={() => lookUp(p.text)}>
                                    {looking === p.text ? 'Looking...' : 'Look up'}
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
                        &ldquo;{reading.query}&rdquo; is not in your foods yet. Look it up online and it is saved for next time.
                    </p>
                )}
                {!reading.matched && reading.results.length > 0 && <p className="c-sec-title" style={{ marginTop: 10 }}>Similar foods</p>}
                {reading.results.map((food, idx) => {
                    const known = usual.find((u) => u.key === foodKey(food));
                    return renderRow(known && !typed ? known : newItem(food, reading.parsed), { isLast: idx === reading.results.length - 1 });
                })}
            </>
        );
    } else {
        const repeated = previous && previous.items.every((i) => onPlate(i.key));
        const repeat = () => (repeated
            ? setPlate((now) => now.filter((p) => !previous.items.some((i) => i.key === p.key)))
            : put(previous.items));
        const before = previous && describeDay(previous.date);
        const fallbackFoods = !usual.length
            ? foodCatalog.filter((f) => !usualKeys.has(normalizeFoodName(f.name))).slice(0, 12).map((f) => newItem(f))
            : [];

        list = (
            <>
                {previous && (
                    <div className="af-row is-last" style={{ marginBottom: 12 }}>
                        <div className="af-row-line">
                            <button
                                type="button"
                                className="af-dot-btn"
                                onClick={repeat}
                                aria-label={`Same as ${before.isYesterday ? 'yesterday' : before.name}`}
                            >
                                <span className={`af-dot ${repeated ? 'is-on' : ''}`}>
                                    {repeated ? <Check size={12} strokeWidth={3} /> : <Plus size={12} strokeWidth={2.6} style={{ color: 'var(--text-secondary)' }} />}
                                </span>
                            </button>
                            <button type="button" className="af-row-main" onClick={repeat}>
                                <span className="af-row-text">
                                    <span className="af-row-name">Same as {before.isYesterday && day.isToday ? 'yesterday' : before.short}</span>
                                    <span className="af-row-sub">{mealLine(previous.entries)}</span>
                                </span>
                                <span className="af-row-val"><small>{num(previous.calories)} cal</small></span>
                            </button>
                        </div>
                    </div>
                )}
                {shownUsual.length > 0 && <p className="c-sec-title" style={{ marginTop: 8 }}>What you usually have</p>}
                {shownUsual.map((item, idx) => renderRow(item, { isLast: idx === shownUsual.length - 1 }))}
                {!usual.length && (
                    <>
                        {fallbackFoods.length > 0 && <p className="c-sec-title" style={{ marginTop: 8 }}>Your foods</p>}
                        {fallbackFoods.map((item, idx) => renderRow(item, { isLast: idx === fallbackFoods.length - 1 }))}
                        <p className="c-note" style={{ padding: '14px 0' }}>
                            After a few meals, the foods you eat most show up here.
                        </p>
                    </>
                )}
            </>
        );
    }

    const query = reading?.single ? reading.query : '';

    const renderMeasureView = () => {
        const { food, portion, maxVal } = draft;
        const u = unitOf(food);
        const wU = weightUnit(food);
        const grams = portionGrams(portion, food);
        const stats = calculateFromPer100g(food, grams);
        const isEdit = Boolean(onPlate(draft.key));
        const otherPlate = plate.filter((p) => p.key !== draft.key).reduce((t, i) => t + caloriesOf(i), 0);
        const afterDraft = left - (otherPlate + stats.calories);
        const step = stepFor(food, portion.mode);
        const minV = minFor(portion.mode);
        const presets = presetsFor(food, portion.mode);

        return (
            <div className="af-measure">
                <div className="c-sheet-head">
                    <button type="button" className="c-icon" onClick={() => setDraft(null)} aria-label="Back">
                        <ChevronLeft size={22} />
                    </button>
                    <h2>{food.name}</h2>
                </div>
                <div className="c-scroll">
                    <div className="af-hero">
                        <label className="af-hero-edit">
                            <input
                                type="text"
                                inputMode="decimal"
                                className="af-hero-input"
                                value={draftText ?? String(portion.amount)}
                                aria-label="Amount"
                                onFocus={(e) => e.target.select()}
                                onBlur={() => setDraftText(null)}
                                onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                                onChange={(e) => {
                                    const cleaned = e.target.value.replace(',', '.').replace(/[^\d.]/g, '');
                                    setDraftText(cleaned);
                                    const val = parseFloat(cleaned);
                                    if (Number.isFinite(val) && val > 0 && val <= 2000) updateDraftAmount(val, true, true);
                                }}
                            />
                            <span className="af-hero-unit">{unitDisplay(portion, food)}</span>
                        </label>
                        <div className="af-hero-cal">
                            {portion.mode === 'unit'
                                ? `${num(stats.calories)} calories · ${Math.round(grams)} ${wU}`
                                : `${num(stats.calories)} calories`}
                        </div>
                        <div className="af-hero-macros">
                            Protein {one(stats.protein_g)} g · Carbs {one(stats.carbs_g)} g · Fat {one(stats.fat_g)} g
                        </div>
                    </div>

                    <div className="c-seg af-unit-seg" role="group" aria-label="Unit">
                        <button
                            type="button"
                            aria-pressed={portion.mode === 'unit'}
                            onClick={() => switchDraftUnit('unit')}
                        >
                            {u.name} ({Math.round(u.grams)} {wU})
                        </button>
                        <button
                            type="button"
                            aria-pressed={portion.mode === 'weight'}
                            onClick={() => switchDraftUnit('weight')}
                        >
                            {u.liquid ? 'ml' : 'grams'}
                        </button>
                    </div>

                    <p className="c-sec-title" style={{ marginBottom: 8 }}>Quick pick</p>
                    <div className="af-presets">
                        {presets.map((val) => {
                            const pPortion = { mode: portion.mode, amount: val };
                            const pCal = num(caloriesOf({ food, portion: pPortion }));
                            const active = Math.abs(portion.amount - val) < 0.01;
                            return (
                                <button
                                    key={val}
                                    type="button"
                                    className={`af-preset ${active ? 'is-on' : ''}`}
                                    onClick={() => updateDraftAmount(val, true)}
                                >
                                    {portion.mode === 'unit' ? fractionLabel(val) : `${val} ${wU}`}
                                    <small>{pCal} cal</small>
                                </button>
                            );
                        })}
                    </div>

                    <div className="af-scale">
                        <div className="af-slider-row">
                            <button
                                type="button"
                                className="af-step"
                                onClick={() => updateDraftAmount(portion.amount - step)}
                                aria-label="Less"
                            >
                                <Minus size={16} />
                            </button>
                            <div className="af-range-box">
                                <input
                                    type="range"
                                    min={minV}
                                    max={maxVal}
                                    step={step}
                                    value={Math.min(maxVal, Math.max(minV, portion.amount))}
                                    aria-label={`Adjust ${food.name}`}
                                    onChange={(e) => updateDraftAmount(parseFloat(e.target.value))}
                                />
                                <div className="af-ticks" aria-hidden="true">
                                    {RULER_TICKS.map((t) => <i key={t} className={t % 4 === 0 ? 'is-tall' : ''} />)}
                                </div>
                            </div>
                            <button
                                type="button"
                                className="af-step"
                                onClick={() => updateDraftAmount(portion.amount + step, true)}
                                aria-label="More"
                            >
                                <Plus size={16} />
                            </button>
                        </div>
                        <div className="af-ends">
                            <span>{minV} {portion.mode === 'weight' ? wU : u.name}</span>
                            <span>Tap number for exact amount</span>
                            <span>{maxVal}</span>
                        </div>
                    </div>

                    {isEdit && (
                        <div className="af-remove-wrap">
                            <button type="button" className="c-btn is-danger" onClick={() => removeItem(draft.key)}>
                                Remove from plate
                            </button>
                        </div>
                    )}
                </div>

                <div className="c-foot">
                    <div className="c-foot-text" aria-live="polite">
                        <b>{num(stats.calories)} calories</b>
                        <span className={afterDraft < 0 && !calm ? 'is-over' : ''}>
                            {afterDraft >= 0
                                ? `${num(afterDraft)} left after ${mealName}`
                                : calm
                                    ? `${num(limit - afterDraft)} of ${num(limit)} after ${mealName}`
                                    : `${num(-afterDraft)} over after ${mealName}`}
                        </span>
                    </div>
                    <button type="button" className="c-btn" onClick={commitDraft}>
                        {isEdit ? 'Update' : 'Add to plate'}
                    </button>
                </div>
            </div>
        );
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} fill maxWidth="520px" ariaLabel={`Add to ${mealName}`}>
            {form ? (
                <FoodForm name={form.name} photo={form.photo} onBack={() => setForm(null)} onSave={saveFood} saveLabel="Save and pick" />
            ) : draft ? (
                renderMeasureView()
            ) : (
                <div className="c-sheet">
                    {toast && (
                        <div className="af-sheet-toast" role="status">
                            <span>{toast.message}</span>
                            {toast.entry
                                ? <button type="button" onClick={undoRemove}>Undo</button>
                                : <button type="button" onClick={clearToast}>Done</button>}
                        </div>
                    )}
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
                            placeholder="Search, or type 180 rice"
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
                    <div className="af-hint">
                        <span>{reading?.parsed?.mode ? 'Quantity spotted. Tap food to confirm.' : 'Tap a food to choose amount first'}</span>
                    </div>
                    <div className="c-links">
                        {query && (
                            <button type="button" className="c-link" disabled={Boolean(looking)} onClick={() => lookUp(text.trim())}>
                                {looking ? 'Looking...' : 'Look up online'}
                            </button>
                        )}
                        <button type="button" className="c-link" onClick={() => fileRef.current?.click()}>Scan a label</button>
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

                    {plate.length > 0 && drawerOpen && (
                        <div className="af-lower-drawer">
                            <div className="af-lower-head">
                                <span className="c-sec-title">Selected ({plate.length})</span>
                                {plate.length > 1 && (
                                    <button type="button" className="c-link" style={{ minHeight: 28, fontSize: 12.5 }} onClick={clearPlate}>
                                        Clear all
                                    </button>
                                )}
                            </div>
                            <div className="af-lower-scroll">
                                {plate.map((item, idx) => renderRow(item, { isLast: idx === plate.length - 1, showRemove: true }))}
                            </div>
                        </div>
                    )}

                    {plate.length > 0 && (
                        <div className="c-foot">
                            <button
                                type="button"
                                className="af-foot-btn"
                                onClick={() => setDrawerOpen((v) => !v)}
                                aria-expanded={drawerOpen}
                            >
                                <span className="af-foot-title">
                                    <b>{plate.length} selected · {num(total)} cal</b>
                                    <span className={`af-foot-chev ${drawerOpen ? 'is-open' : ''}`} aria-hidden="true">
                                        <ChevronUp size={16} />
                                    </span>
                                </span>
                                <span className={`af-foot-sub ${after < 0 && !calm ? 'is-over' : ''}`}>
                                    {after >= 0
                                        ? `${num(after)} left`
                                        : calm
                                            ? `${num(limit - after)} of ${num(limit)}`
                                            : `${num(-after)} over`} · Tap to {drawerOpen ? 'hide' : 'view'}
                                </span>
                            </button>
                            <button type="button" className="c-btn" onClick={log} disabled={saving}>
                                {saving ? 'Adding...' : `Add ${plate.length}`}
                            </button>
                        </div>
                    )}
                </div>
            )}
        </Modal>
    );
};

export default AddFoodSheet;
