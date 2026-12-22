import React, { useEffect, useMemo, useState } from 'react';
import { format, parseISO, subDays } from 'date-fns';
import { X } from 'lucide-react';
import Modal from '../Modal';
import { SheetHead, Steps, num, one, litres } from './parts';
import { LineChart } from './Charts';
import { COMMON_EXERCISES } from '../../lib/indianFoodCatalog';
import { NUTRIENTS } from '../../lib/trends';
import { baseName } from '../../lib/portion';

/** How the big number adds up. */
export const BudgetSheet = ({ isOpen, onClose, goal, isOwnGoal, exercise, eaten, onChangeGoal }) => {
    const left = goal + exercise - eaten;
    return (
        <Modal isOpen={isOpen} onClose={onClose} maxWidth="420px" ariaLabel="How the day adds up">
            <div className="c-sheet">
                <SheetHead title="How it adds up" />
                <dl className="c-lines" style={{ marginTop: 0 }}>
                    <div>
                        <dt>Daily goal<small>{isOwnGoal ? 'The number you set' : 'What your body burns at rest'}</small></dt>
                        <dd>{num(goal)}</dd>
                    </div>
                    <div><dt>Exercise<small>Earns you more to eat</small></dt><dd>+ {num(exercise)}</dd></div>
                    <div><dt>Eaten</dt><dd>− {num(eaten)}</dd></div>
                    <div className="is-total"><dt>{left >= 0 ? 'Left' : 'Over'}</dt><dd>{num(Math.abs(left))}</dd></div>
                </dl>
                <div className="c-actions"><button type="button" className="c-btn is-plain" onClick={onChangeGoal}>Change daily goal</button></div>
            </div>
        </Modal>
    );
};

/** Nutrients for the day, each with the foods it mostly came from. */
export const NutritionSheet = ({ isOpen, onClose, entries }) => (
    <Modal isOpen={isOpen} onClose={onClose} maxWidth="420px" ariaLabel="Nutrition">
        <div className="c-sheet">
            <SheetHead title="Nutrition" />
            <dl className="c-lines" style={{ marginTop: 0 }}>
                {NUTRIENTS.map(({ id, label, column }) => {
                    const total = entries.reduce((t, e) => t + (Number(e[column]) || 0), 0);
                    const byFood = entries.reduce((m, e) => m.set(baseName(e.name), (m.get(baseName(e.name)) || 0) + (Number(e[column]) || 0)), new Map());
                    const from = [...byFood].filter(([, v]) => v > 0 && v >= total * 0.2).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([name]) => name);
                    return (
                        <div key={id}>
                            <dt>{label}{from.length > 0 && <small>Mostly from {from.join(' and ')}</small>}</dt>
                            <dd>{one(total)} g</dd>
                        </div>
                    );
                })}
            </dl>
        </div>
    </Modal>
);

export const WaterSheet = ({ isOpen, onClose, total, goal, drinks, onAdd, onRemove, onGoal }) => {
    const [custom, setCustom] = useState('');
    const addCustom = (e) => {
        e.preventDefault();
        const ml = Math.round(parseFloat(custom));
        if (ml > 0 && ml <= 5000) { onAdd(ml); setCustom(''); }
    };
    return (
        <Modal isOpen={isOpen} onClose={onClose} maxWidth="420px" ariaLabel="Water">
            <div className="c-sheet">
                <SheetHead title="Water" />
                <div className="c-figure"><b>{litres(total)}</b><span>of {litres(goal)}</span></div>
                <div className="c-meter" style={{ marginTop: 14 }}><span style={{ width: `${Math.min(100, (total / goal) * 100)}%` }} /></div>
                <div className="c-chips" style={{ marginTop: 18 }}>
                    {[250, 500, 750, 1000].map((ml) => (
                        <button key={ml} type="button" className="c-chip" onClick={() => onAdd(ml)}>+ {ml === 1000 ? '1 L' : `${ml} ml`}</button>
                    ))}
                </div>
                <form className="c-amount" style={{ padding: '12px 0 0' }} onSubmit={addCustom}>
                    <input style={{ flex: 1, minWidth: 0 }} type="text" inputMode="numeric" value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, ''))} placeholder="Other amount in ml" aria-label="Other amount in ml" />
                    <button type="submit" className="c-btn is-plain" style={{ minHeight: 44 }} disabled={!custom}>Add</button>
                </form>
                {drinks.length > 0 && (
                    <>
                        <p className="c-label">Logged</p>
                        {drinks.map((d) => (
                            <div className="c-food-line" key={d.id} style={{ minHeight: 48 }}>
                                <span className="c-row-text">{num(d.amount_ml)} ml{d.created_at && <span className="c-note"> at {format(new Date(d.created_at), 'h:mm a')}</span>}</span>
                                <button type="button" className="c-icon" style={{ marginRight: -12 }} onClick={() => onRemove(d)} aria-label={`Remove ${d.amount_ml} ml`}><X size={18} /></button>
                            </div>
                        ))}
                    </>
                )}
                <div className="c-food-line" style={{ borderBottom: 'none', marginTop: 10 }}>
                    <span className="c-row-text">Daily goal, {litres(goal)}</span>
                    <Steps label="daily water goal" onLess={() => onGoal(goal - 250)} onMore={() => onGoal(goal + 250)} />
                </div>
            </div>
        </Modal>
    );
};

export const ExerciseSheet = ({ isOpen, onClose, sessions, weight, onAdd, onRemove, estimate }) => {
    const [kind, setKind] = useState(COMMON_EXERCISES[0].name);
    const [other, setOther] = useState('');
    const [minutes, setMinutes] = useState(30);
    const [typed, setTyped] = useState(null); // calories typed over the estimate
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => { if (isOpen) { setTyped(null); setError(''); } }, [isOpen]);

    const preset = COMMON_EXERCISES.find((x) => x.name === kind);
    const guess = preset ? Math.round(preset.met * weight * (minutes / 60)) : '';
    const calories = typed ?? String(guess);
    const name = preset ? preset.name : other.trim();

    const add = async () => {
        setError('');
        if (!name) return setError('What did you do?');
        if (!(Number(calories) > 0)) return setError('Add the calories, or tap Estimate.');
        setBusy(true);
        const res = await onAdd({ name, caloriesBurned: calories, durationMins: minutes });
        setBusy(false);
        if (res?.error) return setError(res.error);
        return onClose();
    };
    const estimateOther = async () => {
        setBusy(true);
        setError('');
        try {
            const res = await estimate(other.trim(), minutes, weight);
            setTyped(String(res.calories_burned));
        } catch (err) {
            console.warn('Exercise estimate failed:', err);
            setError("Couldn't estimate that. Type the calories instead.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} maxWidth="420px" ariaLabel="Exercise">
            <div className="c-sheet">
                <SheetHead title="Exercise" />
                {sessions.map((s) => (
                    <div className="c-food-line" key={s.id}>
                        <span className="c-row-text">
                            <span className="c-row-title" style={{ fontSize: 16 }}>{s.name}</span>
                            <span className="c-row-sub">{s.duration_mins ? `${s.duration_mins} min · ` : ''}{num(s.calories)} calories</span>
                        </span>
                        <button type="button" className="c-icon" style={{ marginRight: -12 }} onClick={() => onRemove(s)} aria-label={`Remove ${s.name}`}><X size={18} /></button>
                    </div>
                ))}
                {sessions.length > 0 && <p className="c-label">Add another</p>}
                <div className="c-chips">
                    {[...COMMON_EXERCISES.map((x) => x.name), 'Other'].map((n) => (
                        <button key={n} type="button" className="c-chip" aria-pressed={kind === n} onClick={() => { setKind(n); setTyped(null); setError(''); }}>{n}</button>
                    ))}
                </div>
                {!preset && (
                    <label className="c-field" style={{ marginTop: 14 }}>What did you do?
                        <input type="text" value={other} onChange={(e) => setOther(e.target.value)} placeholder="Badminton, yoga, cycling" />
                    </label>
                )}
                <div className="c-food-line" style={{ marginTop: 8 }}>
                    <span className="c-row-text">{minutes} minutes</span>
                    <Steps label="minutes" onLess={() => { setMinutes(Math.max(5, minutes - 5)); if (preset) setTyped(null); }} onMore={() => { setMinutes(Math.min(600, minutes + 5)); if (preset) setTyped(null); }} />
                </div>
                <div className="c-amount" style={{ padding: '12px 0 0' }}>
                    <input type="text" inputMode="numeric" value={calories} onChange={(e) => setTyped(e.target.value.replace(/\D/g, ''))} aria-label="Calories burned" />
                    <span style={{ flex: 1 }}>calories</span>
                    {!preset && <button type="button" className="c-link" disabled={!other.trim() || busy} onClick={estimateOther}>{busy ? 'Working…' : 'Estimate'}</button>}
                </div>
                {preset && <p className="c-note" style={{ marginTop: 8 }}>Estimated for {one(weight)} kg. Type over it if your watch says otherwise.</p>}
                {error && <p className="c-error" role="alert">{error}</p>}
                <div className="c-actions"><button type="button" className="c-btn" onClick={add} disabled={busy}>Add</button></div>
            </div>
        </Modal>
    );
};

export const WeightSheet = ({ isOpen, onClose, date, dayName, logs, current, onSave, onRemove }) => {
    const logged = logs.find((w) => w.date === date);
    const [value, setValue] = useState('');
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    useEffect(() => {
        if (isOpen) { setValue(one(logged?.weight_kg ?? current)); setError(''); }
        // Start from the latest weight each time it opens
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, date]);

    const points = useMemo(() => {
        const since = format(subDays(new Date(), 90), 'yyyy-MM-dd');
        return logs.filter((w) => w.date >= since).map((w) => ({
            date: w.date, value: Number(w.weight_kg), title: format(parseISO(w.date), 'EEE d MMM'), tick: format(parseISO(w.date), 'd MMM'),
        })).sort((a, b) => a.date.localeCompare(b.date));
    }, [logs]);

    const step = (by) => setValue(((parseFloat(value) || current) + by).toFixed(1));
    const save = async (e) => {
        e.preventDefault();
        setSaving(true);
        const res = await onSave(value);
        setSaving(false);
        if (res?.error) return setError('Enter a weight between 20 and 300 kg.');
        return onClose();
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} maxWidth="420px" ariaLabel="Weight">
            <form className="c-sheet" onSubmit={save}>
                <SheetHead title="Weight" />
                <div className="c-amount" style={{ padding: 0 }}>
                    <input
                        type="text"
                        inputMode="decimal"
                        value={value}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => setValue(e.target.value.replace(',', '.').replace(/[^\d.]/g, ''))}
                        aria-label={`Weight in kg, ${dayName}`}
                        style={{ width: 112, height: 56, fontSize: 26, fontWeight: 600 }}
                    />
                    <span style={{ flex: 1 }}>kg</span>
                    <Steps label="weight" onLess={() => step(-0.1)} onMore={() => step(0.1)} />
                </div>
                {error && <p className="c-error" role="alert">{error}</p>}
                <div className="c-actions">
                    {logged && <button type="button" className="c-btn is-danger" onClick={() => onRemove(logged)}>Remove</button>}
                    <button type="submit" className="c-btn" disabled={saving}>{logged ? 'Update' : `Save for ${dayName.toLowerCase() === 'today' ? 'today' : dayName}`}</button>
                </div>
                {points.length > 1 && (
                    <>
                        <p className="c-label" style={{ marginTop: 26 }}>Last 3 months</p>
                        <LineChart points={points} label="Weight over the last 3 months" format={(v) => `${v.toFixed(1)} kg`} summary="Slide along the line to see each weigh-in" />
                    </>
                )}
            </form>
        </Modal>
    );
};
