import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, Check, Minus, Plus } from 'lucide-react';
import Modal from '../Modal';
import { MealPick, caloriesOf, num } from './parts';
import { compressImageFile, identifyMealFromPhoto } from '../../lib/groq';
import { normalizeFoodName } from '../../lib/indianFoodCatalog';
import { mealById } from '../../lib/meals';
import { portionGrams, portionText, unitOf } from '../../lib/portion';

/**
 * Matches an AI food name against the user's local catalog strictly enough to
 * avoid wrong swaps (for example, never turning "Meatball curry" into
 * "Chicken curry").
 */
const matchSavedFood = (item, searchFoodDatabase) => {
    const { results, hasExactMatch } = searchFoodDatabase(item.name);
    if (!results?.length) return null;
    const top = results[0];
    if (hasExactMatch) return top;

    const qWords = normalizeFoodName(item.name).split(' ').filter(Boolean);
    const cWords = normalizeFoodName(top.normalized_name || top.name).split(' ').filter(Boolean);
    if (!qWords.length || !cWords.length) return null;

    const qSet = new Set(qWords);
    const cSet = new Set(cWords);
    const allQInC = qWords.every((w) => cSet.has(w)) && cWords.length - qWords.length <= 2;
    const allCInQ = cWords.every((w) => qSet.has(w)) && (cWords.length >= 2 || qWords.length <= 2);

    return (allQInC || allCInQ) ? top : null;
};

const initialPortionFor = (food, item) => {
    const u = unitOf(food);
    if (u.whole && item.count > 0) return { mode: 'unit', amount: item.count };
    if (u.whole && item.grams > 0) {
        const est = Math.round(item.grams / Math.max(1, u.grams));
        if (est >= 1 && Math.abs(est * u.grams - item.grams) <= Math.max(15, u.grams * 0.35)) {
            return { mode: 'unit', amount: est };
        }
    }
    return { mode: 'weight', amount: Math.max(5, Math.round(item.grams || 100)) };
};

const sliderMaxFor = (portion, food) => {
    const u = unitOf(food);
    if (portion.mode === 'unit') return Math.max(10, Math.ceil(portion.amount * 2));
    const step = u.liquid ? 10 : 5;
    return Math.max(500, Math.ceil((portion.amount * 2) / step) * step);
};

/**
 * Clamps normalized coordinates inside the frame and gently nudges nearby pins
 * apart so labels remain readable.
 */
const placePins = (items) => {
    const placed = items
        .filter((it) => it.x !== null && it.y !== null)
        .map((it) => ({
            id: it.id,
            short: it.short,
            matched: Boolean(it.food),
            x: Math.max(15, Math.min(85, it.x)),
            y: Math.max(12, Math.min(88, it.y)),
        }));

    for (let pass = 0; pass < 3; pass += 1) {
        for (let i = 0; i < placed.length; i += 1) {
            for (let j = i + 1; j < placed.length; j += 1) {
                const dx = Math.abs(placed[i].x - placed[j].x);
                const dy = placed[i].y - placed[j].y;
                if (dx < 24 && Math.abs(dy) < 11) {
                    const push = (11 - Math.abs(dy)) / 2 + 1;
                    const dir = dy <= 0 ? -1 : 1;
                    placed[i].y = Math.max(10, Math.min(90, placed[i].y + dir * push));
                    placed[j].y = Math.max(10, Math.min(90, placed[j].y - dir * push));
                }
            }
        }
    }
    return placed;
};

/**
 * Meal photo flow:
 * 1. Dark cinema viewfinder scan stage with hairline sweep, approximate pins,
 *    and frosted chips (always manual before reviewing or logging).
 * 2. Minimal review list matching saved foods first, with inline expandable
 *    portion sliders and quiet Web / Manual actions for unsaved items.
 * 3. Underline manual entry form when adding an unsaved item directly.
 */
const MealPhotoSheet = ({
    isOpen,
    file,
    meal,
    setMeal,
    date,
    left,
    cal,
    onPickAnother,
    onClose,
}) => {
    const [phase, setPhase] = useState('scanning'); // scanning | ready | error | results | manual
    const [previewUrl, setPreviewUrl] = useState(null);
    const [photoReady, setPhotoReady] = useState(false);
    const [items, setItems] = useState([]);
    const [revealedCount, setRevealedCount] = useState(0);
    const [errorText, setErrorText] = useState('');
    const [expandPhoto, setExpandPhoto] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [lookingId, setLookingId] = useState(null);
    const [manualTarget, setManualTarget] = useState(null);
    const [manualForm, setManualForm] = useState({ name: '', weight: '', cal: '', p: '', c: '', f: '' });
    const [manualError, setManualError] = useState('');
    const [saving, setSaving] = useState(false);
    const runRef = useRef(0);
    const timersRef = useRef([]);

    const clearTimers = () => {
        timersRef.current.forEach(clearTimeout);
        timersRef.current = [];
    };

    const runScan = async (targetFile) => {
        if (!targetFile) return;
        clearTimers();
        const runId = ++runRef.current;

        setPreviewUrl((old) => {
            if (old) URL.revokeObjectURL(old);
            return URL.createObjectURL(targetFile);
        });
        setPhotoReady(false);
        setPhase('scanning');
        setItems([]);
        setRevealedCount(0);
        setErrorText('');
        setExpandPhoto(false);
        setEditingId(null);

        try {
            const compressed = await compressImageFile(targetFile, 1024, 0.78);
            const raw = await identifyMealFromPhoto(compressed);
            if (runId !== runRef.current) return;

            if (!raw.length) {
                setErrorText('No food spotted in this photo. Try a clearer angle or closer shot.');
                setPhase('error');
                return;
            }

            const enriched = raw.map((it) => {
                const food = matchSavedFood(it, cal.searchFoodDatabase);
                const portion = food ? initialPortionFor(food, it) : { mode: 'weight', amount: it.grams };
                return {
                    ...it,
                    food,
                    portion,
                    maxAmount: food ? sliderMaxFor(portion, food) : 500,
                    picked: Boolean(food),
                };
            });

            setItems(enriched);
            // Reveal each detected food calmly so the pins glide in one by one
            enriched.forEach((_, idx) => {
                timersRef.current.push(setTimeout(() => {
                    if (runRef.current !== runId) return;
                    setRevealedCount(idx + 1);
                }, 140 + idx * 190));
            });
            timersRef.current.push(setTimeout(() => {
                if (runRef.current !== runId) return;
                setPhase('ready');
            }, 220 + enriched.length * 190));
        } catch (err) {
            if (runId !== runRef.current) return;
            console.warn('Meal photo scan failed:', err);
            const msg = String(err?.message || '');
            if (msg.includes('VITE_GROQ_API_KEY')) {
                setErrorText('Add your Groq API key to scan meal photos.');
            } else if (msg.includes('429')) {
                setErrorText('Free tier limit hit for a moment. Wait a minute and try again.');
            } else {
                setErrorText('Could not read this plate right now. Try again or choose another photo.');
            }
            setPhase('error');
        }
    };

    useEffect(() => {
        if (isOpen && file) {
            runScan(file);
        } else if (!isOpen) {
            clearTimers();
            runRef.current += 1;
        }
        return () => clearTimers();
        // Only trigger when opened with a new file
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, file]);

    useEffect(() => () => {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
    }, [previewUrl]);

    const pins = useMemo(() => placePins(items), [items]);
    const matched = useMemo(() => items.filter((it) => Boolean(it.food)), [items]);
    const unsaved = useMemo(() => items.filter((it) => !it.food), [items]);
    const picked = useMemo(() => matched.filter((it) => it.picked), [matched]);
    const totalCal = useMemo(
        () => picked.reduce((sum, it) => sum + caloriesOf({ food: it.food, portion: it.portion }), 0),
        [picked],
    );
    const afterLeft = left - totalCal;
    const mealName = mealById(meal)?.label || 'Lunch';

    const updatePortion = (id, nextAmount, expand = false) => {
        setItems((prev) => prev.map((it) => (
            it.id === id
                ? {
                    ...it,
                    picked: true,
                    portion: { ...it.portion, amount: nextAmount },
                    maxAmount: expand ? Math.max(it.maxAmount || 0, Math.ceil(nextAmount)) : it.maxAmount,
                }
                : it
        )));
    };

    const handleLookupWeb = async (it) => {
        setLookingId(it.id);
        setErrorText('');
        try {
            const { food } = await cal.lookupAndCacheFood(it.name);
            const portion = initialPortionFor(food, it);
            setItems((prev) => prev.map((row) => (
                row.id === it.id
                    ? { ...row, food, picked: true, portion, maxAmount: sliderMaxFor(portion, food) }
                    : row
            )));
        } catch (err) {
            console.warn('Web food lookup failed:', err);
            setErrorText(`Could not find "${it.name}" online right now. Try adding it manually.`);
        } finally {
            setLookingId(null);
        }
    };

    const openManual = (it) => {
        setManualTarget(it);
        setManualError('');
        setManualForm({
            name: it.name,
            weight: String(it.grams),
            cal: '',
            p: '',
            c: '',
            f: '',
        });
        setPhase('manual');
    };

    const handleSaveManual = async (e) => {
        e.preventDefault();
        const trimmed = manualForm.name.trim();
        if (!trimmed) return setManualError('Give the food a name.');
        if (manualForm.cal === '' || !(Number(manualForm.cal) >= 0)) return setManualError('Enter calories per 100 g.');

        setSaving(true);
        setManualError('');
        try {
            const saved = await cal.addCustomFood({
                name: trimmed,
                calories_per_100g: manualForm.cal,
                protein_per_100g: manualForm.p || 0,
                carbs_per_100g: manualForm.c || 0,
                fat_per_100g: manualForm.f || 0,
                source: 'manual',
            });
            const estWeight = Math.max(1, parseFloat(manualForm.weight) || manualTarget.grams || 100);
            const portion = { mode: 'weight', amount: estWeight };
            setItems((prev) => prev.map((row) => (
                row.id === manualTarget.id
                    ? { ...row, name: saved.name, food: saved, picked: true, portion, maxAmount: sliderMaxFor(portion, saved) }
                    : row
            )));
            setManualTarget(null);
            setPhase('results');
        } catch (err) {
            setManualError(err.message || 'Could not save this food. Try again.');
        } finally {
            setSaving(false);
        }
    };

    const handleLog = async () => {
        if (!picked.length || saving) return;
        setSaving(true);
        setErrorText('');
        try {
            for (const it of picked) {
                // Keep detected meal order cleanly
                // eslint-disable-next-line no-await-in-loop
                await cal.addFoodIntake({
                    foodItem: it.food,
                    grams: portionGrams(it.portion, it.food),
                    count: it.portion.mode === 'unit' ? it.portion.amount : null,
                    mealType: meal,
                    date,
                });
            }
            onClose();
        } catch (err) {
            console.warn('Logging meal photo failed:', err);
            setErrorText('Could not log this meal right now. Check your connection and try again.');
        } finally {
            setSaving(false);
        }
    };

    const isStage = phase === 'scanning' || phase === 'ready' || phase === 'error';

    return (
        <Modal isOpen={isOpen} onClose={onClose} fill maxWidth="500px" ariaLabel="Meal photo">
            {isStage ? (
                <div className="cp-stage-sheet">
                    <div className="cp-stage-top">
                        <span>Meal photo</span>
                    </div>

                    <div
                        className={`cp-stage ${phase === 'scanning' ? 'is-active' : phase === 'ready' ? 'is-done' : ''}`}
                        style={!photoReady ? { width: '100%', aspectRatio: '4 / 3' } : undefined}
                    >
                        {previewUrl && (
                            <img
                                src={previewUrl}
                                alt="Your meal"
                                className="cp-stage-photo"
                                onLoad={() => setPhotoReady(true)}
                            />
                        )}
                        <div className="cp-vignette" aria-hidden="true" />
                        <span className="cp-corner tl" aria-hidden="true" />
                        <span className="cp-corner tr" aria-hidden="true" />
                        <span className="cp-corner bl" aria-hidden="true" />
                        <span className="cp-corner br" aria-hidden="true" />
                        <div className="cp-beam" aria-hidden="true" />

                        {pins.map((pin) => {
                            const idx = items.findIndex((it) => it.id === pin.id);
                            return (
                                <div
                                    key={pin.id}
                                    className={`cp-pin ${pin.matched ? '' : 'is-unsaved'} ${pin.x > 62 ? 'is-right' : ''} ${idx < revealedCount ? 'is-shown' : ''}`}
                                    style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
                                    aria-hidden="true"
                                >
                                    <i />
                                    <span>{pin.short}</span>
                                </div>
                            );
                        })}
                    </div>

                    <div className="cp-stage-meta">
                        <div className="cp-stage-title">
                            {phase === 'error'
                                ? 'Could not read photo'
                                : phase === 'ready'
                                    ? `${items.length} ${items.length === 1 ? 'food' : 'foods'} found`
                                    : revealedCount === 0
                                        ? 'Reading your plate'
                                        : 'Matching saved foods'}
                        </div>
                        <div className="cp-stage-sub">
                            {phase === 'error'
                                ? errorText
                                : phase === 'ready'
                                    ? `${matched.length} saved matched. ${unsaved.length} ${unsaved.length === 1 ? 'needs' : 'need'} saving.`
                                    : 'Nothing is logged until you confirm.'}
                        </div>

                        {items.length > 0 && (
                            <div className="cp-chips">
                                {items.slice(0, revealedCount).map((it) => (
                                    <span key={it.id} className={`cp-chip ${it.food ? '' : 'is-new'}`}>
                                        {it.short}
                                    </span>
                                ))}
                            </div>
                        )}

                        <div className="cp-stage-foot">
                            <button type="button" className="cp-scan-alt" onClick={onPickAnother}>
                                Retake
                            </button>
                            {phase === 'error' ? (
                                <button type="button" className="cp-scan-cta" onClick={() => runScan(file)}>
                                    Try again
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    className="cp-scan-cta"
                                    disabled={phase !== 'ready'}
                                    onClick={() => setPhase('results')}
                                >
                                    {phase === 'ready' ? `Review ${items.length} ${items.length === 1 ? 'item' : 'items'}` : 'Looking at your plate...'}
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            ) : phase === 'manual' ? (
                <div className="c-sheet">
                    <div className="c-sheet-head">
                        <button type="button" className="c-icon" onClick={() => setPhase('results')} aria-label="Back">
                            <ChevronLeft size={21} />
                        </button>
                        <h2>Add food</h2>
                    </div>
                    <form className="c-scroll" onSubmit={handleSaveManual}>
                        <p className="c-note">
                            Per 100 g. Saved for next time and added to {mealName}.
                        </p>
                        <div className="cp-ugrid">
                            <label className="cp-ufield is-full">
                                Name
                                <input
                                    type="text"
                                    value={manualForm.name}
                                    onChange={(e) => setManualForm((f) => ({ ...f, name: e.target.value }))}
                                />
                            </label>
                            <label className="cp-ufield">
                                Weight (g)
                                <input
                                    type="number"
                                    inputMode="decimal"
                                    value={manualForm.weight}
                                    onChange={(e) => setManualForm((f) => ({ ...f, weight: e.target.value }))}
                                />
                            </label>
                            <label className="cp-ufield">
                                Calories per 100 g
                                <input
                                    type="number"
                                    inputMode="decimal"
                                    value={manualForm.cal}
                                    onChange={(e) => setManualForm((f) => ({ ...f, cal: e.target.value }))}
                                    placeholder="e.g. 180"
                                />
                            </label>
                            <label className="cp-ufield">
                                Protein (g)
                                <input
                                    type="number"
                                    step="0.1"
                                    inputMode="decimal"
                                    value={manualForm.p}
                                    onChange={(e) => setManualForm((f) => ({ ...f, p: e.target.value }))}
                                    placeholder="0"
                                />
                            </label>
                            <label className="cp-ufield">
                                Carbs (g)
                                <input
                                    type="number"
                                    step="0.1"
                                    inputMode="decimal"
                                    value={manualForm.c}
                                    onChange={(e) => setManualForm((f) => ({ ...f, c: e.target.value }))}
                                    placeholder="0"
                                />
                            </label>
                            <label className="cp-ufield is-full">
                                Fat (g)
                                <input
                                    type="number"
                                    step="0.1"
                                    inputMode="decimal"
                                    value={manualForm.f}
                                    onChange={(e) => setManualForm((f) => ({ ...f, f: e.target.value }))}
                                    placeholder="0"
                                />
                            </label>
                        </div>
                        {manualError && <p className="c-error" role="alert">{manualError}</p>}
                        <button type="submit" className="cp-usave" disabled={saving}>
                            {saving ? 'Saving...' : 'Save and pick'}
                        </button>
                    </form>
                </div>
            ) : (
                <div className="c-sheet">
                    <div className="cp-rhead">
                        {previewUrl && (
                            <button
                                type="button"
                                className="cp-thumb"
                                onClick={() => setExpandPhoto((v) => !v)}
                                aria-label="Toggle meal photo preview"
                            >
                                <img src={previewUrl} alt="Meal thumbnail" />
                            </button>
                        )}
                        <div className="cp-rhead-text">
                            <MealPick value={meal} onChange={setMeal}><h2>{mealName}</h2></MealPick>
                            <div className="cp-rhead-sub">
                                <span>{items.length} spotted</span>
                                <span>·</span>
                                <button type="button" onClick={onPickAnother}>Rescan</button>
                            </div>
                        </div>
                    </div>

                    <div className="c-scroll">
                        {expandPhoto && previewUrl && (
                            <div className="cp-photo-expand">
                                <img src={previewUrl} alt="Expanded meal plate" />
                            </div>
                        )}

                        {errorText && <p className="c-error" role="alert" style={{ marginBottom: 8 }}>{errorText}</p>}

                        {matched.length > 0 && (
                            <>
                                <p className="cp-section">Saved foods</p>
                                {matched.map((it) => {
                                    const u = unitOf(it.food);
                                    const isOpen = editingId === it.id;
                                    const isUnit = it.portion.mode === 'unit';
                                    const step = isUnit ? (u.whole ? 1 : 0.5) : (u.liquid ? 10 : 5);
                                    const minVal = isUnit ? (u.whole ? 1 : 0.5) : 5;
                                    const maxVal = it.maxAmount || sliderMaxFor(it.portion, it.food);
                                    const itemCal = num(caloriesOf({ food: it.food, portion: it.portion }));

                                    return (
                                        <div key={it.id} className={`cp-row ${it.picked ? '' : 'is-off'}`}>
                                            <div className="cp-row-line">
                                                <button
                                                    type="button"
                                                    className={`cp-dot ${it.picked ? 'is-on' : ''}`}
                                                    onClick={() => setItems((prev) => prev.map((r) => (r.id === it.id ? { ...r, picked: !r.picked } : r)))}
                                                    aria-label={it.picked ? `Unpick ${it.food.name}` : `Pick ${it.food.name}`}
                                                >
                                                    {it.picked && <Check size={12} strokeWidth={2.8} />}
                                                </button>
                                                <button
                                                    type="button"
                                                    className="cp-main"
                                                    aria-expanded={isOpen}
                                                    onClick={() => setEditingId(isOpen ? null : it.id)}
                                                >
                                                    <div>
                                                        <div className="cp-name">{it.food.name}</div>
                                                        <div className="cp-meta">{isOpen ? 'Tap to close' : 'Tap to adjust'}</div>
                                                    </div>
                                                    <div className="cp-nums">
                                                        <b>{portionText(it.portion, it.food)}</b>
                                                        <small>{itemCal} cal</small>
                                                    </div>
                                                </button>
                                            </div>
                                            {isOpen && (
                                                <div className="cp-editor">
                                                    <button
                                                        type="button"
                                                        className="cp-step"
                                                        aria-label={`Less ${it.food.name}`}
                                                        onClick={() => updatePortion(it.id, Math.max(minVal, Math.round((it.portion.amount - step) * 10) / 10))}
                                                    >
                                                        <Minus size={15} />
                                                    </button>
                                                    <input
                                                        type="range"
                                                        className="cp-slider"
                                                        min={minVal}
                                                        max={maxVal}
                                                        step={step}
                                                        value={Math.min(maxVal, Math.max(minVal, it.portion.amount))}
                                                        aria-label={`Adjust ${it.food.name}`}
                                                        onChange={(e) => updatePortion(it.id, parseFloat(e.target.value))}
                                                    />
                                                    <button
                                                        type="button"
                                                        className="cp-step"
                                                        aria-label={`More ${it.food.name}`}
                                                        onClick={() => updatePortion(it.id, Math.min(maxVal, Math.round((it.portion.amount + step) * 10) / 10))}
                                                    >
                                                        <Plus size={15} />
                                                    </button>
                                                    <input
                                                        type="number"
                                                        className="cp-input-num"
                                                        min={minVal}
                                                        step={step}
                                                        value={it.portion.amount}
                                                        aria-label={`Exact amount for ${it.food.name}`}
                                                        onChange={(e) => {
                                                            const val = parseFloat(e.target.value);
                                                            if (val > 0 && val <= 5000) updatePortion(it.id, val, true);
                                                        }}
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </>
                        )}

                        {unsaved.length > 0 && (
                            <>
                                <p className="cp-section" style={{ marginTop: matched.length ? 20 : 2 }}>Needs saving</p>
                                {unsaved.map((it) => (
                                    <div key={it.id} className="cp-row">
                                        <div className="cp-row-line">
                                            <span className="cp-dot is-dashed" aria-hidden="true" />
                                            <div className="cp-main" style={{ cursor: 'default' }}>
                                                <div style={{ minWidth: 0 }}>
                                                    <div className="cp-name">{it.name}</div>
                                                    <div className="cp-meta">
                                                        Approx {Math.round(it.grams)} g{it.note ? ` · ${it.note}` : ''}
                                                    </div>
                                                </div>
                                                <div className="cp-actions">
                                                    <button
                                                        type="button"
                                                        className="cp-action"
                                                        disabled={Boolean(lookingId)}
                                                        onClick={() => handleLookupWeb(it)}
                                                    >
                                                        {lookingId === it.id ? 'Searching' : 'Web'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="cp-action is-muted"
                                                        onClick={() => openManual(it)}
                                                    >
                                                        Manual
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </>
                        )}
                    </div>

                    <div className="c-foot">
                        <div className="cp-foot-num">
                            <b>{num(totalCal)} cal</b>
                            <span>
                                {afterLeft < 0
                                    ? `${num(Math.abs(afterLeft))} over after ${mealName}`
                                    : `${num(afterLeft)} left after ${mealName}`}
                            </span>
                        </div>
                        <button
                            type="button"
                            className="cp-submit"
                            disabled={picked.length === 0 || saving}
                            onClick={handleLog}
                        >
                            {saving ? 'Adding...' : `Add ${picked.length}`}
                        </button>
                    </div>
                </div>
            )}
        </Modal>
    );
};

export default MealPhotoSheet;
