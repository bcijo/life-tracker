import React, { useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { ChevronLeft } from 'lucide-react';
import { BarChart, LineChart } from './Charts';
import { num, one, litres } from './parts';
import { RANGES, NUTRIENTS, buildTrends, toBars } from '../../lib/trends';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const listOf = (range) => (range.days > 31 ? 'week' : 'day');

/**
 * The analytics page. Each section says the answer in words first, then shows
 * the chart it came from.
 */
const Trends = ({ cal, onBack, onOpenDay }) => {
    const [rangeId, setRangeId] = useState('week');
    const [nutrient, setNutrient] = useState('protein');
    const range = RANGES.find((r) => r.id === rangeId);
    const { logs, waterLogs, weightLogs, expectedBmr, bmrSettings, dailySummary } = cal;
    const goal = Number(bmrSettings.calorie_goal) || null;
    const waterGoal = dailySummary.waterGoalMl;

    const t = useMemo(
        () => buildTrends({ logs, waterLogs, weightLogs, restingBurn: expectedBmr, goal, waterGoal, range }),
        [logs, waterLogs, weightLogs, expectedBmr, goal, waterGoal, range],
    );
    const per = listOf(range);
    const gap = t.limit - t.eaten;
    const openDay = (bar) => bar.date && <button type="button" className="c-link" onClick={() => onOpenDay(bar.date)}>Open day</button>;

    const lead = [];
    if (t.loggedDays) {
        lead.push(Math.abs(gap) < 25 ? 'Right at your limit.' : `${num(Math.abs(gap))} ${gap > 0 ? 'under' : 'over'} your limit.`);
        if (t.loggedDays > 1) lead.push(`You stayed within it on ${t.daysUnder} of ${t.loggedDays} days.`);
        if (t.change !== null && Math.abs(t.change) >= 25) lead.push(`You ate ${num(Math.abs(t.change))} ${t.change < 0 ? 'less' : 'more'} a day than ${range.before}.`);
    }

    const nutrientInfo = t.nutrients.find((n) => n.id === nutrient);
    const maxMeal = Math.max(1, ...t.meals.map((m) => m.average));
    const maxFood = Math.max(1, ...t.foods.map((f) => f.calories));
    const eatenBars = toBars(t.days, (d) => d.eaten);
    const anyOver = eatenBars.some((b) => b.value > b.limit);

    return (
        <div className="c-page c-trends">
            <header className="c-top">
                <button type="button" className="c-icon" onClick={onBack} aria-label="Back to calories"><ChevronLeft size={24} /></button>
                <h1>Trends</h1>
            </header>
            <div className="c-seg" role="group" aria-label="Time range">
                {RANGES.map((r) => (
                    <button key={r.id} type="button" aria-pressed={r.id === rangeId} onClick={() => setRangeId(r.id)}>{r.label}</button>
                ))}
            </div>

            {!t.loggedDays ? (
                <div className="c-empty">
                    <p>No food logged in this time. Add a meal or two and your averages, biggest meals and most eaten foods show up here.</p>
                    <button type="button" className="c-btn" onClick={onBack}>Add a meal</button>
                </div>
            ) : (
                <>
                    <section className="c-lead" aria-label="Calories">
                        <b>{num(t.eaten)}</b>
                        <span>calories a day on average</span>
                        <p>{lead.join(' ')}</p>
                        <BarChart
                            bars={eatenBars}
                            label={`Calories each ${per}`}
                            showLimit
                            format={(v) => `${num(v)} calories`}
                            summary={per === 'week' ? 'Each bar is an average day that week' : 'Tap a day to see it'}
                            pickNote={(b) => (b.value > b.limit ? `${num(b.value - b.limit)} over` : `${num(b.limit - b.value)} under`)}
                            action={openDay}
                        />
                        <div className="c-key">
                            <span><i />Within limit</span>
                            {anyOver && <span><i className="is-over" />Over</span>}
                            <span><i className="is-limit" />Your limit, exercise included</span>
                        </div>
                    </section>

                    <section className="c-block" aria-label="Meals">
                        <h2>{t.meals.length > 1 ? `${t.meals[0].label} is your biggest meal` : 'Your meals'}</h2>
                        <p className="c-note">Average calories a day{t.weekendGap !== null && Math.abs(t.weekendGap) >= 100 ? `. On weekends you eat ${num(Math.abs(t.weekendGap))} ${t.weekendGap > 0 ? 'more' : 'less'} than on weekdays` : ''}.</p>
                        <ul className="c-shares">
                            {t.meals.map((m) => (
                                <li key={m.id}>
                                    <div className="c-share-top"><span>{m.label}</span><span>{num(m.average)} <small>{Math.round(m.share * 100)}%</small></span></div>
                                    <div className="c-share-bar" style={{ width: `${(m.average / maxMeal) * 100}%` }} />
                                </li>
                            ))}
                        </ul>
                    </section>

                    <section className="c-block" aria-label="Foods">
                        <h2>Where your calories come from</h2>
                        <p className="c-note">The foods that added the most.</p>
                        <ul className="c-shares">
                            {t.foods.map((f) => (
                                <li key={f.key}>
                                    <div className="c-share-top"><span>{f.name} <small>{plural(f.times, 'time')}</small></span><span>{num(f.calories)} <small>{Math.round(f.share * 100)}%</small></span></div>
                                    <div className="c-share-bar" style={{ width: `${(f.calories / maxFood) * 100}%` }} />
                                </li>
                            ))}
                        </ul>
                    </section>

                    <section className="c-block" aria-label="Nutrients">
                        <h2>{one(nutrientInfo.average)} g of {nutrientInfo.label.toLowerCase()} a day</h2>
                        <div className="c-chip-row" role="group" aria-label="Nutrient">
                            {NUTRIENTS.map((n) => (
                                <button key={n.id} type="button" className="c-chip" aria-pressed={n.id === nutrient} onClick={() => setNutrient(n.id)}>{n.label}</button>
                            ))}
                        </div>
                        <BarChart
                            key={nutrient}
                            bars={toBars(t.days, (d) => d[nutrient])}
                            label={`${nutrientInfo.label} each ${per}`}
                            format={(v) => `${one(v)} g`}
                            summary={per === 'week' ? 'Each bar is an average day that week' : 'Tap a day to see it'}
                            action={openDay}
                        />
                    </section>
                </>
            )}

            {t.weight && (
                <section className="c-block" aria-label="Weight">
                    <h2>{t.weight.points.length < 2 || Math.abs(t.weight.change) < 0.1
                        ? `${one(t.weight.latest)} kg`
                        : `${one(Math.abs(t.weight.change))} kg ${t.weight.change < 0 ? 'lighter' : 'heavier'}`}
                    </h2>
                    {t.weight.points.length > 1 ? (
                        <LineChart
                            points={t.weight.points.map((d) => ({ date: d.date, value: d.weight, title: format(parseISO(d.date), 'EEE d MMM'), tick: format(parseISO(d.date), 'd MMM') }))}
                            label="Weight"
                            format={(v) => `${v.toFixed(1)} kg`}
                            summary={`${one(t.weight.latest)} kg now, ${one(t.weight.points[0].weight)} kg on ${format(parseISO(t.weight.points[0].date), 'd MMM')}`}
                        />
                    ) : <p className="c-note">Weigh in again to see how it's changing.</p>}
                </section>
            )}

            {t.water.any && (
                <section className="c-block" aria-label="Water">
                    <h2>{t.water.average ? `${litres(t.water.average)} of water a day` : 'Water'}</h2>
                    <p className="c-note" style={{ marginBottom: 0 }}>{`You reached ${litres(waterGoal)} on ${t.water.daysMet} of ${t.water.days} days.`}</p>
                    <BarChart
                        bars={toBars(t.days, (d) => d.water)}
                        label={`Water each ${per}`}
                        goal={waterGoal}
                        format={litres}
                        summary={per === 'week' ? 'Each bar is an average day that week' : 'Tap a day to see it'}
                    />
                    <div className="c-key"><span><i className="is-limit" />Your goal</span></div>
                </section>
            )}

            {t.exercise.sessions > 0 && (
                <section className="c-block" aria-label="Exercise">
                    <h2>{plural(t.exercise.sessions, 'workout')}</h2>
                    <p className="c-note" style={{ marginBottom: 0 }}>{t.exercise.minutes ? `${num(t.exercise.minutes)} minutes and ` : ''}{num(t.exercise.calories)} calories burned.</p>
                    <BarChart
                        bars={toBars(t.days, (d) => d.exercise, { sum: true })}
                        label={`Calories burned each ${per}`}
                        format={(v) => `${num(v)} calories`}
                        summary={per === 'week' ? 'Each bar is a week' : 'Tap a day to see it'}
                    />
                </section>
            )}

            {t.days.some((d) => d.logged || d.water || d.exercise || d.weight !== null) && <details className="c-days">
                <summary>See every day in a table</summary>
                <div className="c-table-wrap">
                    <table>
                        <thead><tr><th scope="col">Day</th><th scope="col">Eaten</th><th scope="col">Limit</th><th scope="col">Protein</th><th scope="col">Water</th><th scope="col">Weight</th></tr></thead>
                        <tbody>
                            {[...t.days].reverse().filter((d) => d.logged || d.water || d.exercise || d.weight !== null).map((d) => (
                                <tr key={d.date}>
                                    <td>{d.isToday ? 'Today' : format(parseISO(d.date), 'EEE d MMM')}</td>
                                    <td>{d.logged ? num(d.eaten) : ''}</td>
                                    <td>{num(d.limit)}</td>
                                    <td>{d.logged ? `${num(d.protein)} g` : ''}</td>
                                    <td>{d.water ? litres(d.water) : ''}</td>
                                    <td>{d.weight !== null ? `${one(d.weight)} kg` : ''}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </details>}
        </div>
    );
};

export default Trends;
