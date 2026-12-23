import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { format, subDays, addDays, parseISO, differenceInCalendarDays } from 'date-fns';
import { ChevronLeft, ChevronRight, ChevronDown, ChartNoAxesColumn, SlidersHorizontal, Plus } from 'lucide-react';
import useCalories from '../hooks/useCalories';
import AddFoodSheet from '../components/calories/AddFoodSheet';
import MealSheet from '../components/calories/MealSheet';
import SettingsSheet from '../components/calories/SettingsSheet';
import Trends from '../components/calories/Trends';
import { BudgetSheet, NutritionSheet, WaterSheet, ExerciseSheet, WeightSheet } from '../components/calories/DaySheets';
import { num, one, litres } from '../components/calories/parts';
import { MEALS, MAIN_MEALS, mealById, defaultMealForNow } from '../lib/meals';
import { describeDay } from '../lib/dayLabel';
import { mealLine, baseName, portionGrams } from '../lib/portion';
import '../styles/calories.css';

const iso = (d) => format(d, 'yyyy-MM-dd');
const UNDO_MS = 6000;
// Oldest first, so a meal reads in the order it was eaten
const inOrder = (rows) => [...rows].sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));

const Calories = () => {
    const today = iso(new Date());
    const [date, setDate] = useState(today);
    const [sheet, setSheet] = useState(null); // { name, meal?, at? }
    const [plate, setPlate] = useState([]);
    const [addMeal, setAddMeal] = useState(defaultMealForNow);
    const [toast, setToast] = useState(null);
    const [params, setParams] = useSearchParams();
    const navigate = useNavigate();

    const cal = useCalories(date);
    const { dailySummary: day, bmrSettings, expectedBmr, weightLogs, currentWeight, foodCatalog } = cal;
    const label = describeDay(date);
    const isTrends = params.get('view') === 'trends';

    // ── Undo: a removed entry leaves the screen now and the database a moment later
    const pending = useRef(null);
    const settle = useCallback(() => {
        const p = pending.current;
        pending.current = null;
        if (!p) return;
        clearTimeout(p.timer);
        p.commit?.();
        setToast(null);
    }, []);
    const offerUndo = (message, { commit, undo }) => {
        settle();
        pending.current = { commit, undo, timer: setTimeout(settle, UNDO_MS) };
        setToast(message);
    };
    const undo = () => {
        const p = pending.current;
        pending.current = null;
        if (p) { clearTimeout(p.timer); p.undo(); }
        setToast(null);
    };
    useEffect(() => {
        const onHide = () => { if (document.visibilityState === 'hidden') settle(); };
        document.addEventListener('visibilitychange', onHide);
        return () => { document.removeEventListener('visibilitychange', onHide); settle(); };
    }, [settle]);

    useEffect(() => { window.scrollTo(0, 0); }, [isTrends]);

    const close = () => setSheet(null);
    const openAdd = (meal) => { setAddMeal(meal); setSheet({ name: 'add' }); };
    const goTo = (d) => { if (d && d <= today) setDate(d); };

    const remove = (entry, message) => {
        const stashed = cal.stashLog(entry.id);
        if (stashed) offerUndo(message, { commit: stashed.commit, undo: stashed.restore });
    };
    const removeWeight = async (entry) => {
        close();
        await cal.deleteDailyWeight(entry.date);
        offerUndo('Weight removed', { undo: () => cal.logDailyWeight({ weight_kg: entry.weight_kg, date: entry.date }) });
    };

    const logPlate = async () => {
        // One at a time, so they keep the order they were picked in
        for (const { food, portion } of plate) {
            // eslint-disable-next-line no-await-in-loop
            await cal.addFoodIntake({
                foodItem: food,
                grams: portionGrams(portion, food),
                count: portion.mode === 'unit' ? portion.amount : null,
                mealType: addMeal,
                date,
            });
        }
        setPlate([]);
        close();
    };

    const saveEntry = (entry, changes) => cal.updateFoodLog(entry, changes);

    // ── The day
    const goal = Number(bmrSettings.calorie_goal) || expectedBmr;
    const limit = goal + day.exerciseBurn;
    const left = limit - day.totalIntake;
    const over = left < 0;
    const now = label.isToday ? defaultMealForNow() : null;

    const groups = MEALS.map((m) => ({
        ...m,
        // Entries with a meal the app doesn't know are shown under Snack
        entries: inOrder(day.intakeLogs.filter((l) => (mealById(l.meal_type) ? l.meal_type === m.id : m.id === 'snack'))),
    })).filter((m) => MAIN_MEALS.includes(m.id) || m.entries.length);

    const latest = weightLogs.find((w) => w.date <= date);
    const earlier = latest && weightLogs.find((w) => differenceInCalendarDays(parseISO(latest.date), parseISO(w.date)) >= 6);
    const weightChange = earlier ? Math.round((latest.weight_kg - earlier.weight_kg) * 10) / 10 : null;
    const weightNote = !latest ? '' : latest.date === date
        ? (weightChange ? `${one(Math.abs(weightChange))} kg ${weightChange < 0 ? 'down' : 'up'} since ${format(parseISO(earlier.date), 'd MMM')}` : '')
        : `Last weighed ${describeDay(latest.date).isYesterday ? 'yesterday' : format(parseISO(latest.date), 'd MMM')}`;
    const minutes = day.burnLogs.reduce((t, l) => t + (Number(l.duration_mins) || 0), 0);

    if (isTrends) {
        return (
            <Trends
                cal={cal}
                onBack={() => (window.history.state?.idx > 0 ? navigate(-1) : setParams({}, { replace: true }))}
                onOpenDay={(d) => { setDate(d); setParams({}); }}
            />
        );
    }

    const mealSheet = groups.find((g) => g.id === sheet?.meal);

    return (
        <div className="c-page">
            <header className="c-top">
                <label className="c-day">
                    <h1>{label.isToday || label.isYesterday ? label.name : format(parseISO(date), 'EEE d MMM')}</h1>
                    <ChevronDown size={18} />
                    <input
                        type="date"
                        value={date}
                        max={today}
                        onChange={(e) => goTo(e.target.value)}
                        onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* the browser opens its own */ } }}
                        aria-label="Choose a day"
                    />
                </label>
                <button type="button" className="c-icon" onClick={() => goTo(iso(subDays(parseISO(date), 1)))} data-step="" aria-label="Day before"><ChevronLeft size={20} /></button>
                {!label.isToday && <button type="button" className="c-icon" onClick={() => goTo(iso(addDays(parseISO(date), 1)))} data-step="" aria-label="Day after"><ChevronRight size={20} /></button>}
                <span className="c-top-space" />
                <button type="button" className="c-icon" onClick={() => setParams({ view: 'trends' })} aria-label="Trends"><ChartNoAxesColumn size={21} /></button>
                <button type="button" className="c-icon" onClick={() => setSheet({ name: 'settings', at: 'menu' })} aria-label="Settings"><SlidersHorizontal size={20} /></button>
            </header>
            {!label.isToday && <button type="button" className="c-link c-back-today" onClick={() => setDate(today)}>Back to today</button>}

            <button type="button" className={`c-hero ${over ? 'is-over' : ''}`} onClick={() => setSheet({ name: 'budget' })}>
                <span className="c-hero-top">
                    <span className="c-hero-num">{num(Math.abs(left))}</span>
                    <span className="c-hero-label">{over ? 'calories over' : label.isToday ? 'calories left' : 'calories under'}<small>of {num(limit)}</small></span>
                </span>
                <span className={`c-meter ${over ? 'is-over' : ''}`}><span style={{ width: `${Math.min(100, (day.totalIntake / Math.max(1, limit)) * 100)}%` }} /></span>
            </button>

            <button type="button" className="c-macros" onClick={() => setSheet({ name: 'nutrition' })}>
                {[['Protein', day.totalProtein], ['Carbs', day.totalCarbs], ['Fat', day.totalFat]].map(([name, g]) => (
                    <span key={name}><b>{num(g)} g</b><small>{name}</small></span>
                ))}
            </button>

            <ul className="c-list" aria-label="Meals">
                {groups.map((g) => {
                    const has = g.entries.length > 0;
                    return (
                        <li key={g.id} className={`c-row ${has || g.id === now ? '' : 'is-quiet'}`}>
                            <button type="button" className="c-row-main" onClick={() => (has ? setSheet({ name: 'meal', meal: g.id }) : openAdd(g.id))}>
                                <span className="c-row-text">
                                    <span className="c-row-title">{g.label}</span>
                                    {has && <span className="c-row-sub">{mealLine(g.entries)}</span>}
                                </span>
                                {has && <span className="c-row-value">{num(g.entries.reduce((t, e) => t + (Number(e.calories) || 0), 0))}</span>}
                            </button>
                            <button type="button" className={`c-plus ${g.id === now ? 'is-now' : ''}`} onClick={() => openAdd(g.id)} aria-label={`Add to ${g.label}`}>
                                <span><Plus size={18} /></span>
                            </button>
                        </li>
                    );
                })}
            </ul>

            <ul className="c-list" aria-label="Water, exercise and weight">
                <li className="c-row">
                    <button type="button" className="c-row-main" onClick={() => setSheet({ name: 'water' })}>
                        <span className="c-row-text">
                            <span className="c-row-title">Water</span>
                            <span className="c-row-sub">{litres(day.totalWaterMl)} of {litres(day.waterGoalMl)}</span>
                        </span>
                    </button>
                    <button type="button" className="c-pill" onClick={() => cal.addWater(250, date)} aria-label="Add 250 ml of water"><span>+ 250 ml</span></button>
                </li>
                <li className="c-row">
                    <button type="button" className="c-row-main" onClick={() => setSheet({ name: 'exercise' })}>
                        <span className="c-row-text">
                            <span className="c-row-title">Exercise</span>
                            {day.burnLogs.length > 0 && <span className="c-row-sub">{[...new Set(day.burnLogs.map((l) => l.name))].join(', ')}{minutes ? `, ${minutes} min` : ''}</span>}
                        </span>
                        {day.burnLogs.length > 0 && <span className="c-row-value">{num(day.exerciseBurn)}</span>}
                    </button>
                    <button type="button" className="c-plus" onClick={() => setSheet({ name: 'exercise' })} aria-label="Add exercise"><span><Plus size={18} /></span></button>
                </li>
                <li className="c-row">
                    <button type="button" className="c-row-main" onClick={() => setSheet({ name: 'weight' })}>
                        <span className="c-row-text">
                            <span className="c-row-title">Weight</span>
                            {weightNote && <span className="c-row-sub">{weightNote}</span>}
                        </span>
                        {latest && <span className="c-row-value">{one(latest.weight_kg)} <small>kg</small></span>}
                    </button>
                    <button type="button" className="c-plus" onClick={() => setSheet({ name: 'weight' })} aria-label="Log weight"><span><Plus size={18} /></span></button>
                </li>
            </ul>

            <AddFoodSheet
                isOpen={sheet?.name === 'add'}
                onClose={close}
                meal={addMeal}
                setMeal={setAddMeal}
                plate={plate}
                setPlate={setPlate}
                date={date}
                left={left}
                cal={cal}
                onLog={logPlate}
            />
            <MealSheet
                isOpen={sheet?.name === 'meal' && Boolean(mealSheet?.entries.length)}
                onClose={close}
                title={mealSheet?.label || ''}
                entries={mealSheet?.entries || []}
                catalog={foodCatalog}
                onAddMore={() => openAdd(sheet.meal)}
                onSave={saveEntry}
                onRemove={(e) => { close(); remove(e, `${baseName(e.name)} removed`); }}
            />
            <BudgetSheet
                isOpen={sheet?.name === 'budget'}
                onClose={close}
                goal={goal}
                isOwnGoal={Boolean(bmrSettings.calorie_goal)}
                exercise={day.exerciseBurn}
                eaten={day.totalIntake}
                onChangeGoal={() => setSheet({ name: 'settings', at: 'goal' })}
            />
            <NutritionSheet isOpen={sheet?.name === 'nutrition'} onClose={close} entries={day.intakeLogs} />
            <WaterSheet
                isOpen={sheet?.name === 'water'}
                onClose={close}
                total={day.totalWaterMl}
                goal={day.waterGoalMl}
                drinks={day.waterLogs}
                onAdd={(ml) => cal.addWater(ml, date)}
                onRemove={(d) => remove(d, `${d.amount_ml} ml removed`)}
                onGoal={cal.saveWaterGoal}
            />
            <ExerciseSheet
                isOpen={sheet?.name === 'exercise'}
                onClose={close}
                sessions={inOrder(day.burnLogs)}
                weight={currentWeight}
                onAdd={(x) => cal.addExerciseBurn({ ...x, date })}
                onRemove={(e) => remove(e, `${e.name} removed`)}
                estimate={cal.estimateExerciseBurn}
            />
            <WeightSheet
                isOpen={sheet?.name === 'weight'}
                onClose={close}
                date={date}
                dayName={label.isToday || label.isYesterday ? label.name : label.short}
                logs={weightLogs}
                current={currentWeight}
                onSave={(kg) => cal.logDailyWeight({ weight_kg: kg, date })}
                onRemove={removeWeight}
            />
            <SettingsSheet isOpen={sheet?.name === 'settings'} onClose={close} startAt={sheet?.at} cal={cal} />

            {toast && createPortal(
                // Over an open sheet it sits at the top, clear of the sheet's buttons
                <div className={`c-toast ${sheet ? 'is-top' : ''}`} role="status">
                    <span>{toast}</span>
                    <button type="button" onClick={undo}>Undo</button>
                </div>,
                document.body,
            )}
        </div>
    );
};

export default Calories;
