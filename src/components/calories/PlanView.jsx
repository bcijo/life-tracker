import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { format } from 'date-fns';
import { SheetHead, num, one } from './parts';
import { GOALS, goalCalories, weeklyPace, weeksToTarget } from '../../lib/plan';

const DEFAULT_WATER = 3000;

const Row = ({ title, note, error, children }) => (
    <div className="c-plan-row">
        <div className="c-row-text">
            <span className="c-row-title">{title}</span>
            {error ? <span className="c-error" role="alert" style={{ display: 'block', margin: '1px 0 0' }}>{error}</span> : note && <span className="c-plan-note">{note}</span>}
        </div>
        {children}
    </div>
);

/**
 * A number and its unit, each in its own column so the rows line up. Saved
 * when you leave the field. With `clearable`, emptying it goes back to the
 * number worked out for you (saved as null).
 */
const NumRow = ({ title, note, unit, value, show = one, min, max, clearable = false, onSave }) => {
    const [draft, setDraft] = useState(null);
    const [error, setError] = useState('');
    const commit = () => {
        if (draft === null) return;
        const text = draft.trim();
        const typed = Number(text);
        if (!text) {
            setDraft(null);
            setError('');
            if (clearable) onSave(null);
        } else if (!(typed >= min && typed <= max)) {
            setError(`Enter ${num(min)} to ${num(max)}.`);
        } else {
            setDraft(null);
            setError('');
            if (typed !== value) onSave(typed);
        }
    };
    // Closing the sheet with the field still open keeps what was typed
    const latest = useRef(commit);
    latest.current = commit;
    useEffect(() => () => latest.current(), []);

    // Opening a field drops the thousands comma, which loses the selection, so
    // select it all again: once right away and once after a tap has placed the caret
    const field = useRef(null);
    const editing = draft !== null;
    useLayoutEffect(() => {
        if (!editing) return undefined;
        const input = field.current;
        const opened = input.value;
        input.select();
        const frame = requestAnimationFrame(() => { if (input.value === opened) input.select(); });
        return () => cancelAnimationFrame(frame);
    }, [editing]);

    return (
        <Row title={title} note={note} error={error}>
            <label className="c-num">
                <input
                    ref={field}
                    type="text"
                    inputMode="decimal"
                    aria-label={`${title}, ${unit}`}
                    aria-invalid={Boolean(error)}
                    value={draft ?? show(value)}
                    onFocus={() => { if (draft === null) setDraft(String(value)); }}
                    onChange={(e) => { setDraft(e.target.value.replace(',', '.').replace(/[^\d.]/g, '')); setError(''); }}
                    onBlur={commit}
                    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                />
                <small>{unit}</small>
            </label>
        </Row>
    );
};

/** Goal, body details and daily targets in one place. */
const PlanView = ({ cal, onBack, onDone }) => {
    const { bmrSettings, bodyOn, planToday: plan, savePlan, saveBmrSettings, logDailyWeight, saveWaterGoal } = cal;
    const today = format(new Date(), 'yyyy-MM-dd');
    const { kg, bmr } = bodyOn(today);
    const water = plan?.water || bmrSettings.water_goal_ml || DEFAULT_WATER;
    const height = Number(bmrSettings.height_cm);
    const lightest = 18.5 * (height / 100) ** 2; // the low end of a healthy weight for this height

    const saveBody = (changes) => saveBmrSettings({ ...bmrSettings, weight_kg: kg, ...changes });
    const pick = (goal) => {
        if (goal === plan?.goal) return;
        const target = goal === 'cut' ? Math.max(kg - 4, Math.min(kg, lightest)) : kg + 4;
        savePlan({
            goal,
            calories: null,
            target_weight_kg: goal === 'maintain' ? null : Math.round(target * 10) / 10,
            // A water goal chosen before there was a plan still counts
            ...(!plan && water !== DEFAULT_WATER ? { water_ml: water } : {}),
        });
    };

    const pace = plan && weeklyPace(plan.calories, bmr);
    const paceText = !plan ? 'Pick one to get a target for each meal.'
        : Math.abs(pace) < 0.05 ? 'Stay around the same weight.'
            : `${pace < 0 ? 'Lose' : 'Gain'} about ${one(Math.abs(pace))} kg a week.`;
    const weeks = plan?.targetWeight ? weeksToTarget(kg, plan.targetWeight, pace) : null;
    const targetNote = plan?.targetWeight && plan.targetWeight < lightest - 0.05 ? 'Below the healthy range for your height'
        : weeks === null ? "Not reached at this pace"
            : weeks === 0 ? "You're there"
                : `About ${weeks === 1 ? 'a week' : `${weeks} weeks`} at this pace`;

    return (
        <div className="c-sheet">
            <SheetHead title="Your plan" onBack={onBack} />
            <div className="c-goals" role="radiogroup" aria-label="Goal">
                {GOALS.map((g) => (
                    <button key={g.id} type="button" role="radio" aria-checked={plan?.goal === g.id} onClick={() => pick(g.id)}>
                        {g.label}
                        <small>{num(plan?.goal === g.id ? plan.calories : goalCalories(g.id, bmr))}</small>
                    </button>
                ))}
            </div>
            <p className="c-note" style={{ margin: '8px 0 12px' }}>{paceText} Calories a day, before exercise.</p>

            <NumRow title="Current weight" note="Saved as today's weight" unit="kg" value={kg} min={20} max={300} onSave={(v) => logDailyWeight({ weight_kg: v, date: today })} />
            {plan && plan.goal !== 'maintain' && (
                <NumRow title="Target weight" note={targetNote} unit="kg" value={plan.targetWeight || kg} min={30} max={300} onSave={(v) => savePlan({ target_weight_kg: v })} />
            )}
            <NumRow title="Height" unit="cm" value={height} min={100} max={250} onSave={(v) => saveBody({ height_cm: v })} />
            <NumRow title="Age" unit="years" value={Number(bmrSettings.age)} min={13} max={110} onSave={(v) => saveBody({ age: Math.round(v) })} />
            <Row title="Sex">
                <label className="c-num is-pick">
                    <select value={bmrSettings.gender || 'male'} onChange={(e) => saveBody({ gender: e.target.value })} aria-label="Sex">
                        <option value="male">Male</option>
                        <option value="female">Female</option>
                    </select>
                    <ChevronDown size={16} aria-hidden="true" />
                </label>
            </Row>
            <NumRow title="BMR" note={bmrSettings.bmr_override ? 'Set by you' : 'From your details'} unit="a day" show={num} value={bmr} min={600} max={5000} clearable onSave={(v) => saveBody({ bmr_override: v && Math.round(v) })} />
            {plan && (
                <>
                    <NumRow title="Calories" note={plan.ownCalories ? 'Set by you' : 'From your BMR and goal'} unit="a day" show={num} value={plan.calories} min={800} max={8000} clearable onSave={(v) => savePlan({ calories: v && Math.round(v) })} />
                    <NumRow title="Protein goal" note={plan.ownProtein ? 'Set by you' : '1.6 g per kg'} unit="g" value={plan.protein} min={20} max={400} clearable onSave={(v) => savePlan({ protein_g: v && Math.round(v) })} />
                </>
            )}
            <NumRow
                title="Water goal"
                note={plan ? (plan.ownWater ? 'Set by you' : 'From your weight') : ''}
                unit="L"
                show={(v) => String(Math.round(v * 100) / 100)}
                value={water / 1000}
                min={1}
                max={10}
                clearable={Boolean(plan)}
                onSave={(v) => { const ml = v && Math.round(v * 1000); return plan ? savePlan({ water_ml: ml }) : saveWaterGoal(ml); }}
            />
            {plan && <NumRow title="Workouts" unit="a week" value={plan.workouts} min={1} max={14} onSave={(v) => savePlan({ workouts_per_week: Math.round(v) })} />}

            <p className="c-note" style={{ marginTop: 12 }}>
                {plan ? 'Clear a number you set to go back to the one worked out for you. ' : ''}These are estimates. Ask a doctor first if you have a health condition.
            </p>
            <div className="c-actions"><button type="button" className="c-btn" onClick={onDone}>Done</button></div>
        </div>
    );
};

export default PlanView;
