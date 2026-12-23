import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { format, subDays, addDays, parseISO, startOfWeek, differenceInCalendarDays } from 'date-fns';
import { ChevronLeft, ChevronRight, ChevronDown, ChartSpline, SlidersHorizontal, Plus, Check, Camera } from 'lucide-react';
import useCalories from '../hooks/useCalories';
import useNow from '../hooks/useNow';
import useAdvice from '../hooks/useAdvice';
import AddFoodSheet from '../components/calories/AddFoodSheet';
import MealPhotoSheet from '../components/calories/MealPhotoSheet';
import MealSheet from '../components/calories/MealSheet';
import SettingsSheet from '../components/calories/SettingsSheet';
import InbodySheet from '../components/calories/InbodySheet';
import AdviceSheet from '../components/calories/AdviceSheet';
import Trends from '../components/calories/Trends';
import { Note, BudgetSheet, NutritionSheet, WaterSheet, ExerciseSheet, WeightSheet } from '../components/calories/DaySheets';
import { num, one, litres } from '../components/calories/parts';
import { MEALS, MAIN_MEALS, mealById, defaultMealForNow } from '../lib/meals';
import { describeDay } from '../lib/dayLabel';
import { daysLogged, rangesFor } from '../lib/trends';
import { mealLine, baseName, portionGrams } from '../lib/portion';
import { goalLabel, mealShares, dayProgress } from '../lib/plan';
import { isEvening, statusNote, waterNote, waterHabit, exerciseNote, weightTrend, weightWords, weightNote } from '../lib/dayNotes';
import { CHAT_ASKS, adviceFacts, chatMessage, clock, snapshotOf } from '../lib/advice';
import '../styles/calories.css';

const iso = (d) => format(d, 'yyyy-MM-dd');
const UNDO_MS = 6000;
// Oldest first, so a meal reads in the order it was eaten
const inOrder = (rows) => [...rows].sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));

const Calories = () => {
    const now = useNow();
    const today = iso(now);
    const [date, setDate] = useState(today);
    const [sheet, setSheet] = useState(null); // { name, meal?, at?, adding?, kind?, back? }
    const [plate, setPlate] = useState([]);
    const [addMeal, setAddMeal] = useState(defaultMealForNow);
    const [photoFile, setPhotoFile] = useState(null);
    const photoInputRef = useRef(null);
    const [toast, setToast] = useState(null);
    const [params, setParams] = useSearchParams();
    const navigate = useNavigate();

    const cal = useCalories(date);
    const { dailySummary: day, bmrSettings, targets, goalOn, logs, waterLogs, weightLogs, currentWeight, foodCatalog } = cal;
    const label = describeDay(date, now);
    // A day is judged once it's nearly done: nothing is called short or over before the evening
    const when = !label.isToday ? 'past' : isEvening(now) ? 'evening' : 'day';
    // Trends stay out of sight until there are enough days to say something true
    const [trendsView, setTrendsView] = useState({ tab: 'energy', range: 'week' });
    const logged = useMemo(() => daysLogged(logs, today), [logs, today]);
    const ranges = useMemo(() => rangesFor(logged), [logged]);
    const isTrends = params.get('view') === 'trends' && (ranges.length > 0 || cal.loadingLogs);
    const topic = isTrends ? params.get('topic') : null;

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
    const offerUndo = (message, { commit, undo } = {}) => {
        settle();
        pending.current = { commit, undo, timer: setTimeout(settle, UNDO_MS) };
        setToast({ message, canUndo: Boolean(undo) });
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

    useEffect(() => { window.scrollTo(0, 0); }, [isTrends, topic]);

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

    const removeScan = async (scan) => {
        if (await cal.removeScan(scan)) offerUndo('Scan removed', { undo: () => cal.saveInbodyScan(scan) });
        else offerUndo("The scan couldn't be removed. Check your connection.");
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
    const goal = goalOn(date);
    const limit = goal + day.exerciseBurn;
    const left = limit - day.totalIntake;
    const over = left < 0;
    const calm = over && when === 'day'; // past the day's calories, but the day isn't over
    const slot = label.isToday ? defaultMealForNow(now) : null;

    const groups = MEALS.map((m) => ({
        ...m,
        // Entries with a meal the app doesn't know are shown under Snack
        entries: inOrder(day.intakeLogs.filter((l) => (mealById(l.meal_type) ? l.meal_type === m.id : m.id === 'snack'))),
    })).filter((m) => MAIN_MEALS.includes(m.id) || m.entries.length)
        .map((m) => ({ ...m, calories: m.entries.reduce((t, e) => t + (Number(e.calories) || 0), 0) }));

    const shares = useMemo(() => mealShares(logs, date), [logs, date]);
    // Without a goal the split over the meals is only used for advice
    const split = dayProgress({
        goal: targets?.goal || 'maintain', limit, shares, slot, eaten: Object.fromEntries(groups.map((g) => [g.id, g.calories])),
    });
    const progress = targets && split;
    const status = progress && statusNote({ goal: targets.goal, limit, progress, when });
    const nextMeal = progress ? progress.next?.id : slot;

    // ── The week around it
    const monday = startOfWeek(parseISO(date), { weekStartsOn: 1 });
    const week = Array.from({ length: 7 }, (_, i) => {
        const d = iso(addDays(monday, i));
        return { date: d, letter: 'MTWTFSS'[i], done: logs.some((l) => l.type === 'burn' && l.date === d) };
    });
    const trained = week.filter((d) => d.done).length;
    const water = useMemo(() => {
        const from = iso(subDays(parseISO(date), 14));
        const recent = waterLogs.filter((w) => w.date >= from && w.date < date);
        const weekBefore = Array.from({ length: 7 }, (_, i) => iso(subDays(parseISO(date), 7 - i)))
            .map((d) => ({ d, ml: recent.filter((w) => w.date === d).reduce((t, w) => t + (Number(w.amount_ml) || 0), 0) }))
            .filter((x) => x.ml > 0)
            .map(({ d, ml }) => ({ date: d, value: ml / 1000, title: format(parseISO(d), 'EEE d MMM'), tick: format(parseISO(d), 'EEE') }));
        return { weekBefore, habit: waterHabit(recent) };
    }, [waterLogs, date]);

    const latest = weightLogs.find((w) => w.date <= date);
    const earlier = latest && weightLogs.find((w) => differenceInCalendarDays(parseISO(latest.date), parseISO(w.date)) >= 6);
    const weightChange = earlier ? Math.round((latest.weight_kg - earlier.weight_kg) * 10) / 10 : null;
    const trend = weightTrend(weightLogs, date);
    const weightLine = trend !== null ? weightWords(trend) : !latest ? '' : latest.date === date
        ? (weightChange ? `${one(Math.abs(weightChange))} kg ${weightChange < 0 ? 'down' : 'up'} since ${format(parseISO(earlier.date), 'd MMM')}` : '')
        : `Last weighed ${describeDay(latest.date).isYesterday ? 'yesterday' : format(parseISO(latest.date), 'd MMM')}`;
    const minutes = day.burnLogs.reduce((t, l) => t + (Number(l.duration_mins) || 0), 0);

    // ── Advice
    const getFacts = () => adviceFacts({
        now, date, day, targets, limit, progress: split, week, trained, when,
        kg: currentWeight, bmr: cal.bodyOn(date).bmr, change: trend,
        logs, waterLogs, weightLogs, bodyOn: cal.bodyOn, scans: cal.scans,
    });
    const advice = useAdvice({
        ready: label.isToday && !cal.loadingLogs,
        evening: when === 'evening',
        now,
        today,
        userId: cal.userId,
        snapshot: snapshotOf({ date, day, limit, goal: targets?.goal || null, slot, kg: currentWeight }),
        getFacts,
    });
    const openAdvice = (kind, back = null) => { advice.ask(kind); setSheet({ name: 'advice', kind, back }); };
    const goBack = sheet?.back ? () => setSheet(sheet.back) : null;

    if (isTrends) {
        return (
            <Trends
                cal={cal}
                now={now}
                ranges={ranges}
                logged={logged}
                view={trendsView}
                onView={(changes) => setTrendsView((v) => ({ ...v, ...changes }))}
                topic={topic}
                onTopic={(id) => setParams({ view: 'trends', topic: id })}
                onBack={() => (window.history.state?.idx > 0 ? navigate(-1) : setParams(topic ? { view: 'trends' } : {}, { replace: true }))}
                onOpenDay={(d) => { setDate(d); setParams({}); }}
            />
        );
    }

    const mealSheet = groups.find((g) => g.id === sheet?.meal);
    const kind = sheet?.name === 'advice' ? sheet.kind : null;
    const facts = kind && getFacts();
    const words = !kind || advice.writing[kind] ? null : (kind === 'day' ? advice.update : advice.answers[kind])?.words || null;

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
                <button type="button" className="c-icon" onClick={() => photoInputRef.current?.click()} aria-label="Photo of meal"><Camera size={20} /></button>
                {ranges.length > 0 && <button type="button" className="c-icon" onClick={() => setParams({ view: 'trends' })} aria-label="Trends"><ChartSpline size={21} /></button>}
                <button type="button" className="c-icon" onClick={() => setSheet({ name: 'settings', at: 'menu' })} aria-label="Settings"><SlidersHorizontal size={20} /></button>
            </header>
            <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setAddMeal(nextMeal || defaultMealForNow(now));
                    setPhotoFile(file);
                }}
            />
            {!label.isToday && <button type="button" className="c-link c-back-today" onClick={() => setDate(today)}>Back to today</button>}

            <button type="button" className={`c-hero ${over && !calm && !targets ? 'is-over' : ''}`} onClick={() => setSheet({ name: 'budget' })}>
                <span className="c-hero-top">
                    <span className="c-hero-num">{num(calm ? day.totalIntake : Math.abs(left))}</span>
                    <span className="c-hero-label">{calm ? 'calories eaten' : over ? 'calories over' : label.isToday ? 'calories left' : 'calories under'}<small>of {num(limit)}</small></span>
                </span>
                {progress ? (
                    <span className="c-segments" aria-hidden="true">
                        {progress.meals.filter((m) => m.share > 0).map((m) => (
                            <span key={m.id} style={{ flexGrow: m.share * 100 }}>
                                <span style={{ width: `${Math.min(100, ((groups.find((g) => g.id === m.id)?.calories || 0) / m.target) * 100)}%` }} />
                            </span>
                        ))}
                    </span>
                ) : (
                    <span className={`c-meter ${over && !calm ? 'is-over' : ''}`}><span style={{ width: `${Math.min(100, (day.totalIntake / Math.max(1, limit)) * 100)}%` }} /></span>
                )}
            </button>
            <Note note={status} className="c-status" />
            {label.isToday && (
                <button type="button" className="c-goal" onClick={() => setSheet({ name: 'settings', at: 'plan' })}>
                    <span>{targets ? <>Goal: <b>{goalLabel(targets.goal)}</b></> : 'Cut, maintain or bulk?'}</span>
                    <span>{targets ? 'Your plan' : 'Set a goal'}</span>
                </button>
            )}

            <button type="button" className="c-macros" onClick={() => setSheet({ name: 'nutrition' })}>
                {[['Protein', day.totalProtein, targets?.protein], ['Carbs', day.totalCarbs], ['Fat', day.totalFat]].map(([name, g, of]) => (
                    <span key={name}><b>{num(g)}{of ? <i> of {num(of)} g</i> : ' g'}</b><small>{name}</small></span>
                ))}
            </button>

            <ul className="c-list" aria-label="Meals">
                {groups.map((g) => {
                    const has = g.entries.length > 0;
                    const plan = progress?.meals.find((m) => m.id === g.id && m.share > 0);
                    return (
                        <li key={g.id} className={`c-row ${has || g.id === nextMeal ? '' : 'is-quiet'}`}>
                            <button type="button" className="c-row-main" onClick={() => (has ? setSheet({ name: 'meal', meal: g.id }) : openAdd(g.id))}>
                                <span className="c-row-text">
                                    <span className="c-row-title">{g.label}</span>
                                    {has && <span className="c-row-sub">{mealLine(g.entries)}</span>}
                                    {plan?.coming && <span className={`c-row-sub ${g.id === nextMeal ? 'is-next' : ''}`}>Aim for about {num(plan.aim)}</span>}
                                </span>
                                {has && (
                                    <span className="c-row-value">
                                        {plan?.onTarget && <Check size={16} strokeWidth={2.6} role="img" aria-label="On target" />}
                                        {num(g.calories)}
                                        {plan && <small>of {num(plan.target)}</small>}
                                    </span>
                                )}
                            </button>
                            <button type="button" className={`c-plus ${g.id === nextMeal ? 'is-now' : ''}`} onClick={() => openAdd(g.id)} aria-label={`Add to ${g.label}`}>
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
                            <span className="c-meter is-row" aria-hidden="true"><span style={{ width: `${Math.min(100, (day.totalWaterMl / day.waterGoalMl) * 100)}%` }} /></span>
                        </span>
                        <span className="c-row-value">{litres(day.totalWaterMl)}<small>of {litres(day.waterGoalMl)}</small></span>
                    </button>
                    <button type="button" className="c-pill" onClick={() => cal.addWater(250, date)} aria-label="Add 250 ml of water"><span>+ 250 ml</span></button>
                </li>
                <li className="c-row">
                    <button type="button" className="c-row-main" onClick={() => setSheet({ name: 'exercise' })}>
                        <span className="c-row-text">
                            <span className="c-row-title">Exercise</span>
                            {day.burnLogs.length > 0 && <span className="c-row-sub">{[...new Set(day.burnLogs.map((l) => l.name))].join(', ')}{minutes ? `, ${minutes} min` : ''}</span>}
                        </span>
                        {targets
                            ? <span className="c-row-value">{trained}<small>of {targets.workouts} workouts</small></span>
                            : day.burnLogs.length > 0 && <span className="c-row-value">{num(day.exerciseBurn)}</span>}
                    </button>
                    <button type="button" className="c-plus" onClick={() => setSheet({ name: 'exercise', adding: true })} aria-label="Add exercise"><span><Plus size={18} /></span></button>
                </li>
                <li className="c-row">
                    <button type="button" className="c-row-main" onClick={() => setSheet({ name: 'weight' })}>
                        <span className="c-row-text">
                            <span className="c-row-title">Weight</span>
                            {weightLine && <span className="c-row-sub">{weightLine}</span>}
                        </span>
                        {latest && <span className="c-row-value">{one(latest.weight_kg)} kg</span>}
                    </button>
                    <button type="button" className="c-plus" onClick={() => setSheet({ name: 'weight' })} aria-label="Log weight"><span><Plus size={18} /></span></button>
                </li>
            </ul>

            {label.isToday && (
                <button type="button" className="c-ask" onClick={() => openAdvice(when === 'evening' ? 'day' : 'now')} disabled={cal.loadingLogs}>
                    <span className="c-row-text">
                        <b>Get advice</b>
                        {when === 'evening' && (advice.update
                            ? <small>Today's update is ready, {clock(advice.update.at)}</small>
                            : advice.writing.day && <small>Writing today's update</small>)}
                    </span>
                    <ChevronRight size={18} aria-hidden="true" />
                </button>
            )}

            <AddFoodSheet
                isOpen={sheet?.name === 'add'}
                onClose={close}
                meal={addMeal}
                setMeal={setAddMeal}
                plate={plate}
                setPlate={setPlate}
                date={date}
                left={left}
                limit={limit}
                calm={when === 'day'}
                cal={cal}
                onLog={logPlate}
            />
            <MealPhotoSheet
                isOpen={Boolean(photoFile)}
                file={photoFile}
                meal={addMeal}
                setMeal={setAddMeal}
                date={date}
                left={left}
                cal={cal}
                onPickAnother={() => photoInputRef.current?.click()}
                onClose={() => setPhotoFile(null)}
            />
            <MealSheet
                isOpen={sheet?.name === 'meal' && Boolean(mealSheet?.entries.length)}
                onClose={close}
                title={mealSheet?.label || ''}
                entries={mealSheet?.entries || []}
                target={progress?.meals.find((m) => m.id === sheet?.meal && m.share > 0)?.target}
                catalog={foodCatalog}
                onAddMore={() => openAdd(sheet.meal)}
                onSave={saveEntry}
                onRemove={(e) => { close(); remove(e, `${baseName(e.name)} removed`); }}
            />
            <BudgetSheet
                isOpen={sheet?.name === 'budget'}
                onClose={close}
                goal={goal}
                targets={targets}
                isOwnGoal={targets ? targets.ownCalories : Boolean(bmrSettings.calorie_goal)}
                exercise={day.exerciseBurn}
                eaten={day.totalIntake}
                calm={calm}
                onChangeGoal={() => setSheet({ name: 'settings', at: 'plan' })}
            />
            <NutritionSheet isOpen={sheet?.name === 'nutrition'} onClose={close} entries={day.intakeLogs} proteinGoal={targets?.protein} />
            <WaterSheet
                isOpen={sheet?.name === 'water'}
                onClose={close}
                total={day.totalWaterMl}
                goal={day.waterGoalMl}
                note={waterNote({ total: day.totalWaterMl, goal: day.waterGoalMl, when, now })}
                drinks={day.waterLogs}
                week={water.weekBefore}
                habit={water.habit}
                onAdd={(ml) => cal.addWater(ml, date)}
                onRemove={(d) => remove(d, `${d.amount_ml} ml removed`)}
                // The plan changes from today on, so an earlier day's goal can't be changed
                onGoal={!cal.planToday ? cal.saveWaterGoal : label.isToday ? (ml) => cal.savePlan({ water_ml: Math.max(1000, Math.min(10000, ml)) }) : null}
            />
            <ExerciseSheet
                isOpen={sheet?.name === 'exercise'}
                onClose={close}
                adding={sheet?.adding}
                week={week}
                thisWeek={week.some((d) => d.date === today)}
                target={targets?.workouts}
                note={targets && exerciseNote({
                    goal: targets.goal,
                    sessions: logs.filter((l) => l.type === 'burn' && l.date >= week[0].date && l.date <= date),
                    done: trained,
                    target: targets.workouts,
                    daysLeft: 6 - week.findIndex((d) => d.date === date),
                    when,
                })}
                sessions={inOrder(day.burnLogs)}
                dayName={label.isToday || label.isYesterday ? label.name : label.short}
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
                note={weightNote({ goal: targets?.goal, change: trend, kg: currentWeight, when })}
                scan={cal.scans[0]}
                onScan={() => setSheet({ name: 'inbody', back: { name: 'weight' } })}
                onAdvice={label.isToday ? () => openAdvice('weight', { name: 'weight' }) : null}
                onSave={(kg) => cal.logDailyWeight({ weight_kg: kg, date })}
                onRemove={removeWeight}
            />
            <SettingsSheet
                isOpen={sheet?.name === 'settings'}
                onClose={close}
                startAt={sheet?.at}
                cal={cal}
                onScan={() => setSheet({ name: 'inbody', back: { name: 'settings', at: 'plan' } })}
            />
            <InbodySheet
                isOpen={sheet?.name === 'inbody'}
                onClose={close}
                onBack={goBack}
                cal={cal}
                onAdvice={label.isToday ? () => openAdvice('weight', sheet) : null}
                onRemoved={removeScan}
            />
            {kind && (
                <AdviceSheet
                    isOpen
                    onClose={close}
                    onBack={goBack}
                    kind={kind}
                    facts={facts}
                    words={words}
                    update={advice.update}
                    onChat={() => navigate('/assistant', { state: { advice: { text: chatMessage(kind, facts, words, advice.update?.at), asks: CHAT_ASKS[kind] } } })}
                />
            )}

            {toast && createPortal(
                // Over an open sheet it sits at the top, clear of the sheet's buttons
                <div className={`c-toast ${sheet ? 'is-top' : ''}`} role="status">
                    <span>{toast.message}</span>
                    {toast.canUndo && <button type="button" onClick={undo}>Undo</button>}
                </div>,
                document.body,
            )}
        </div>
    );
};

export default Calories;
