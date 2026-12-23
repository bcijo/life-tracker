import React, { useMemo } from 'react';
import { format, parseISO } from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { EnergyChart, LineChart, Spark, dateScale, usePick } from './Charts';
import { num, one, litres } from './parts';
import { NUTRIENTS, RANGES, buildTrends } from '../../lib/trends';

const TABS = [
    { id: 'energy', label: 'Energy' },
    { id: 'food', label: 'Food' },
    { id: 'body', label: 'Body' },
];
const TOPICS = { bmr: 'BMR', meals: 'Meals', foods: 'Foods', nutrients: 'Nutrients', weight: 'Weight', water: 'Water', exercise: 'Exercise' };
const AT_MEAL = {
    breakfast: 'a day at breakfast', lunch: 'a day at lunch', snack: 'a day from snacks', dinner: 'a day at dinner',
    pre_workout: 'a day before workouts', post_workout: 'a day after workouts',
};

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const lower = (s) => s[0].toLowerCase() + s.slice(1);
const grams = (v) => `${v < 10 ? one(v) : num(v)} g`;
const percent = (share) => (share < 0.01 ? 'Under 1%' : `${Math.round(share * 100)}%`);
const dayMonth = (date) => format(parseISO(date), 'd MMM');
const weightWords = (w) => (Math.abs(w.change) < 0.05 ? 'Steady' : `${one(Math.abs(w.change))} kg ${w.change < 0 ? 'lighter' : 'heavier'}`);
const reachedWords = (goal, reached, days, unit = '') => `Your goal is ${goal}. ${reached ? `You reached it on ${reached} of ${plural(days, 'day')}${unit}` : "You didn't reach it in this time"}.`;
const balanceWord = (v) => (v > 0 ? 'surplus' : 'deficit');

const Figure = ({ value, children, note }) => (
    <section className="c-lead">
        <b>{value}</b>
        <span>{children}</span>
        {note && <p>{note}</p>}
    </section>
);

const Chips = ({ items, value, onPick, label }) => (
    <div className="c-chip-row" role="group" aria-label={label}>
        {items.map((i) => <button key={i.id} type="button" className="c-chip" aria-pressed={i.id === value} onClick={() => onPick(i.id)}>{i.label}</button>)}
    </div>
);

/** One line in a list. The arrow's space is kept on every row, so the numbers line up. */
const Row = ({ title, sub, value, unit, tone = '', spark, onOpen }) => {
    const Tag = onOpen ? 'button' : 'div';
    return (
        <li className={`c-row ${tone}`}>
            <Tag className="c-row-main" {...(onOpen && { type: 'button', onClick: onOpen })}>
                <span className="c-row-text"><span className="c-row-title">{title}</span>{sub && <span className="c-row-sub">{sub}</span>}</span>
                {spark && <Spark points={spark} />}
                <span className="c-row-value">{value}{unit && <small>{unit}</small>}</span>
                <span className="c-go">{onOpen && <ChevronRight size={18} aria-hidden="true" />}</span>
            </Tag>
        </li>
    );
};

const Empty = ({ range, onBack }) => (
    <div className="c-empty">
        <p>No food logged in {range.name}. Log a meal today and it shows up here tomorrow.</p>
        <button type="button" className="c-btn" onClick={onBack}>Add a meal</button>
    </div>
);

// ── Energy ──────────────────────────────────────────────────

const Energy = ({ t, range, onTopic, onOpenDay }) => {
    const { energyPoints: points, ticks } = t;
    const x = dateScale(ticks.map((k) => k.date));
    const pick = usePick(points.map((p) => x(p.date)), range.id);
    const chosen = points[pick.picked];
    const e = chosen || t.energy;
    const amount = num(Math.abs(e.balance));
    const when = !chosen ? 'a day on average' : chosen.day ? `on ${chosen.title}` : `a day, ${lower(chosen.title)}`;
    const said = e.balance ? `calories ${balanceWord(e.balance)} ${when}` : `calories between eaten and burned ${when}`;
    const average = t.loggedDays < t.days ? `Average of ${plural(t.loggedDays, 'logged day')}` : 'Average a day';

    return (
        <>
            <div aria-live="polite"><Figure value={amount}>{said}</Figure></div>
            {points.length > 1 ? (
                <>
                    <div className="c-readout">
                        {chosen ? (
                            <>
                                <button type="button" className="c-link" onClick={pick.clear}>Show average</button>
                                {chosen.day && <button type="button" className="c-link is-end" onClick={() => onOpenDay(chosen.day)}>Open this day</button>}
                            </>
                        ) : <span>{range.hint}</span>}
                    </div>
                    <EnergyChart
                        points={points}
                        ticks={ticks}
                        pick={pick}
                        bmr={e.bmr}
                        label="Calories eaten and burned"
                        valueText={chosen ? `${chosen.title}, ${num(e.eaten)} eaten, ${num(e.burned)} burned, ${amount} ${balanceWord(e.balance)}` : `${amount} ${said}`}
                    />
                    <div className="c-key" aria-hidden="true">
                        <span><i className="is-line is-eaten" />Eaten</span>
                        <span><i className="is-line" />Burned</span>
                        <span><i className="is-surplus" />Surplus</span>
                        <span><i className="is-deficit" />Deficit</span>
                    </div>
                </>
            ) : <p className="c-note" style={{ marginTop: 14 }}>Log food on one more day to see your lines.</p>}
            <ul className="c-list c-trend-rows" aria-label="How it adds up">
                <Row title="Eaten" sub={chosen ? chosen.title : average} value={num(e.eaten)} tone="is-eaten" />
                <Row title="BMR" sub="Burned at rest" value={num(e.bmr)} tone="is-burned" onOpen={() => onTopic('bmr')} />
                <Row title="Daily movement" sub="Burned walking around, estimated" value={num(e.movement)} tone="is-burned" />
                <Row title="Exercise" sub="Burned in workouts" value={num(e.exercise)} tone="is-burned" onOpen={() => onTopic('exercise')} />
                <Row
                    title={e.balance > 0 ? 'Surplus' : e.balance < 0 ? 'Deficit' : 'Difference'}
                    sub={e.balance > 0 ? 'You ate more than you burned' : e.balance < 0 ? 'You burned more than you ate' : 'You ate what you burned'}
                    value={amount}
                    tone="is-sum"
                />
            </ul>
        </>
    );
};

const Bmr = ({ body, settings }) => (
    <>
        <Figure
            value={num(body.bmr)}
            note={settings.bmr_override
                ? 'BMR is what your body burns at rest. This is the number you set in Your plan.'
                : body.scan ? `BMR is what your body burns at rest. This comes from your InBody scan on ${format(parseISO(body.scan.scan_date), 'd MMM yyyy')}.`
                : 'BMR is what your body burns at rest. It follows your weight, so it moves a little from week to week.'}
        >
            calories a day, even if you stayed in bed
        </Figure>
        {!settings.bmr_override && !body.scan && (
            <ul className="c-list c-trend-rows is-plain" aria-label="Worked out from">
                <Row title="Weight" value={`${one(body.kg)} kg`} />
                <Row title="Height" value={`${one(settings.height_cm)} cm`} />
                <Row title="Age" value={settings.age} />
                <Row title="Sex" value={settings.gender === 'female' ? 'Female' : 'Male'} />
            </ul>
        )}
    </>
);

// ── Food ────────────────────────────────────────────────────

const Food = ({ t, onTopic }) => {
    const protein = t.nutrients.find((x) => x.id === 'protein');
    const [meal, food] = [t.meals[0], t.foods[0]];
    return (
        <ul className="c-list c-trend-rows">
            <Row title="Meals" sub={t.meals.length > 1 ? `${meal.label} is your biggest` : meal.label} value={num(meal.average)} unit="a day" spark={meal.points} onOpen={() => onTopic('meals')} />
            <Row title="Foods" sub={`Most from ${food.name}`} value={percent(food.share)} unit="of calories" onOpen={() => onTopic('foods')} />
            <Row title="Nutrients" sub="Protein, carbs and fat" value={grams(protein.average)} unit="of protein" spark={protein.points} onOpen={() => onTopic('nutrients')} />
        </ul>
    );
};

const Meals = ({ t, range, chosen, onChoose }) => {
    const m = t.meals.find((x) => x.id === chosen) || t.meals[0];
    const gap = Math.abs(m.weekendGap) >= 50 ? ` On weekends it's about ${num(Math.round(Math.abs(m.weekendGap) / 10) * 10)} ${m.weekendGap > 0 ? 'more' : 'less'}.` : '';
    return (
        <>
            {t.meals.length > 1 && <Chips items={t.meals} value={m.id} onPick={onChoose} label="Meal" />}
            <Figure value={num(m.average)} note={`${percent(m.share)} of what you eat.${gap}`}>calories {AT_MEAL[m.id]}</Figure>
            <LineChart points={m.points} ticks={t.ticks} label={`Calories, ${m.label.toLowerCase()}`} format={(v) => `${num(v)} calories`} axis={num} summary={range.hint} />
        </>
    );
};

const Foods = ({ t }) => (
    <>
        <Figure value={percent(t.foods[0].share)}>of your calories came from {t.foods[0].name}</Figure>
        <ul className="c-list c-trend-rows is-plain" aria-label="Foods with the most calories">
            {t.foods.map((f) => <Row key={f.key} title={f.name} sub={plural(f.times, 'time')} value={percent(f.share)} />)}
        </ul>
    </>
);

const Nutrients = ({ t, range, chosen, onChoose, proteinGoal }) => {
    const x = t.nutrients.find((k) => k.id === chosen) || t.nutrients[0];
    const goal = x.id === 'protein' && proteinGoal;
    return (
        <>
            <Chips items={NUTRIENTS} value={x.id} onPick={onChoose} label="Nutrient" />
            <Figure value={grams(x.average)} note={goal && reachedWords(`${goal} g`, x.reached(goal), t.loggedDays)}>
                of {x.label.toLowerCase()} a day on average
            </Figure>
            <LineChart points={x.points} ticks={t.ticks} label={x.label} format={grams} axis={grams} summary={range.hint} />
        </>
    );
};

// ── Body ────────────────────────────────────────────────────

const Body = ({ t, waterGoal, onTopic }) => (
    <ul className="c-list c-trend-rows">
        {t.weight
            ? <Row title="Weight" sub={t.weight.points.length > 1 ? weightWords(t.weight) : 'Weighed once'} value={`${one(t.weight.latest)} kg`} unit="now" spark={t.weight.points} onOpen={() => onTopic('weight')} />
            : <Row title="Weight" sub="No weigh-ins in this time" />}
        {t.water.days
            ? <Row title="Water" sub={`Goal is ${litres(waterGoal)}`} value={`${one(t.water.average / 1000)} L`} unit="a day" spark={t.water.points} onOpen={() => onTopic('water')} />
            : <Row title="Water" sub="None logged in this time" />}
        {t.exercise.trained
            ? <Row title="Exercise" sub={`Trained on ${plural(t.exercise.trained, 'day')}`} value={num(t.exercise.average)} unit="a day" spark={t.exercise.points} onOpen={() => onTopic('exercise')} />
            : <Row title="Exercise" sub="None logged in this time" />}
    </ul>
);

const Weight = ({ w }) => (!w ? <div className="c-empty"><p>No weigh-ins in this time.</p></div> : (
    <>
        <Figure value={`${one(w.latest)} kg`}>{w.points.length > 1 ? `${weightWords(w)} since ${dayMonth(w.since)}` : "Weigh in again to see how it's changing"}</Figure>
        {w.points.length > 1 && (
            <LineChart
                points={w.points.map((p, i) => ({ ...p, tick: dayMonth(i ? p.date : p.since) }))}
                label="Weight"
                format={(v) => `${v.toFixed(1)} kg`}
                summary="Slide along to see a weigh-in"
            />
        )}
    </>
));

const Water = ({ t, range, goal }) => (!t.water.days ? <div className="c-empty"><p>No water logged in this time.</p></div> : (
    <>
        <Figure value={`${one(t.water.average / 1000)} L`} note={reachedWords(litres(goal), t.water.reached(goal), t.water.days, t.water.days < t.days ? ' with water logged' : '')}>
            of water a day on average
        </Figure>
        <LineChart points={t.water.points} ticks={t.ticks} label="Water" format={(v) => `${one(v)} L`} axis={(v) => `${v.toFixed(1)} L`} summary={range.hint} />
    </>
));

const Exercise = ({ t, range }) => (
    <>
        <Figure
            value={num(t.exercise.average)}
            note={t.exercise.trained
                ? `You trained on ${t.exercise.trained} of ${plural(t.days, 'day')}${t.exercise.minutes ? `, ${num(t.exercise.minutes)} minutes in all` : ''}.`
                : `No exercise logged in ${range.name}.`}
        >
            calories burned a day on average
        </Figure>
        {t.exercise.trained > 0 && (
            <LineChart points={t.exercise.points} ticks={t.ticks} label="Calories burned in workouts" format={(v) => `${num(v)} calories`} axis={num} summary={range.hint} />
        )}
    </>
);

// ── The page ────────────────────────────────────────────────

/**
 * Trends: three tabs, and one page per topic. `view` is { tab, range, meal,
 * nutrient }, kept by the parent so it survives opening a day and coming back.
 */
const Trends = ({ cal, now, ranges, logged, view, onView, topic, onTopic, onBack, onOpenDay }) => {
    const { logs, waterLogs, weightLogs, bodyOn, bmrSettings, planToday } = cal;
    const range = ranges.find((r) => r.id === view.range) || ranges[0];
    const today = format(now, 'yyyy-MM-dd');
    const waterGoal = planToday?.water || Number(bmrSettings.water_goal_ml) || 3000;

    const t = useMemo(
        () => range && buildTrends({ logs, waterLogs, weightLogs, bodyOn, range, today: parseISO(today) }),
        [logs, waterLogs, weightLogs, bodyOn, range, today],
    );
    const next = RANGES[ranges.length];

    const body = () => {
        if (topic === 'bmr') return <Bmr body={bodyOn(today)} settings={bmrSettings} />;
        if (topic === 'weight') return <Weight w={t.weight} />;
        if (topic === 'water') return <Water t={t} range={range} goal={waterGoal} />;
        if (topic === 'exercise') return <Exercise t={t} range={range} />;
        if (!topic && view.tab === 'body') return <Body t={t} waterGoal={waterGoal} onTopic={onTopic} />;
        if (!t.loggedDays) return <Empty range={range} onBack={onBack} />;
        if (topic === 'meals') return <Meals t={t} range={range} chosen={view.meal} onChoose={(meal) => onView({ meal })} />;
        if (topic === 'foods') return <Foods t={t} />;
        if (topic === 'nutrients') return <Nutrients t={t} range={range} chosen={view.nutrient} onChoose={(nutrient) => onView({ nutrient })} proteinGoal={planToday?.protein} />;
        if (view.tab === 'food') return <Food t={t} onTopic={onTopic} />;
        return <Energy t={t} range={range} onTopic={onTopic} onOpenDay={onOpenDay} />;
    };

    return (
        <div className="c-page c-trends">
            <header className="c-top">
                <button type="button" className="c-icon" onClick={onBack} aria-label={topic ? 'Back to trends' : 'Back to calories'}><ChevronLeft size={24} /></button>
                <h1>{TOPICS[topic] || 'Trends'}</h1>
            </header>
            {!topic && (
                <div className="c-tabs" role="group" aria-label="Kind of trend">
                    {TABS.map((k) => <button key={k.id} type="button" aria-pressed={k.id === view.tab} onClick={() => onView({ tab: k.id })}>{k.label}</button>)}
                </div>
            )}
            {topic !== 'bmr' && (ranges.length > 1 ? (
                <div className="c-seg" role="group" aria-label="Time range">
                    {ranges.map((r) => <button key={r.id} type="button" aria-pressed={r.id === range.id} onClick={() => onView({ range: r.id })}>{r.label}</button>)}
                </div>
            ) : range && (
                <p className="c-note">The last 7 days. {next.label} opens after {next.needs} days with food logged, and you have {logged}.</p>
            ))}
            {range && body()}
        </div>
    );
};

export default Trends;
