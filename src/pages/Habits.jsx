import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { format, subDays, addDays, parseISO, startOfWeek, eachDayOfInterval, getDay } from 'date-fns';
import { ChevronLeft, ChevronRight, ChevronDown, ChartNoAxesColumn, SlidersHorizontal, Plus, Check, X } from 'lucide-react';
import useHabits, { parseLocalDate, getLocalDateStr, calculateHabitStreak } from '../hooks/useHabits';
import useMutualHabits from '../hooks/useMutualHabits';
import { useFriends } from '../hooks/useFriends';
import { VITAL_SEVEN } from '../lib/habitPacks';
import { suggestHabitEmojis, hasKeywordEmoji } from '../lib/habitEmoji';
import { suggestHabitEmojisAI } from '../lib/groq';
import { describeDay } from '../lib/dayLabel';
import { computeDuoStreak } from '../utils/duoHabitGamification';
import HabitTrends from '../components/habits/HabitTrends';
import {
    HabitSummarySheet,
    AddHabitSheet,
    HabitDetailMinimalSheet,
    HabitSettingsSheet,
} from '../components/habits/HabitSheets';
import '../styles/habits.css';

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const TRACKING_KEY = 'life_tracker_tracking_start';
const GROUP_KEY = 'lt_habits_group_by_time';

const Habits = () => {
    const {
        habits,
        loading,
        addHabit: addHabitDb,
        updateHabitEmoji,
        updateHabitDays,
        updateHabitTimeOfDay,
        setHabitStatus,
        getStatusForDate,
        deleteHabit: deleteHabitDb,
        markMissedHabits,
        calculateSuccessRate,
        batchUpdateHabitOrders,
        calculateCheckinStreak,
        togglePauseHabit,
        pauseAllHabits,
        unpauseAllHabits,
    } = useHabits();

    const { habitToPactMap, nudges, sendPactInvite, markNudgesAsRead } = useMutualHabits();
    const { friends } = useFriends();

    const [params, setParams] = useSearchParams();
    const navigate = useNavigate();
    const isTrends = params.get('view') === 'trends';

    const today = getLocalDateStr(new Date());
    const [selectedDate, setSelectedDate] = useState(today);
    const [sheet, setSheet] = useState(null); // null | { name: 'summary' | 'add' | 'settings' | 'detail', id? }
    const [showRest, setShowRest] = useState(false);
    const [showVitalPicker, setShowVitalPicker] = useState(false);
    const [selectedVitalKeys, setSelectedVitalKeys] = useState(() => new Set(['wake-early', 'water', 'steps']));
    const [addingStarter, setAddingStarter] = useState(false);

    const [justCompletedId, setJustCompletedId] = useState(null);
    const [heroPulse, setHeroPulse] = useState(null); // null | 'bump' | 'all-done'
    const animTimerRef = useRef(null);

    const [groupByTime, setGroupByTime] = useState(() => {
        try { return localStorage.getItem(GROUP_KEY) !== '0'; } catch { return true; }
    });
    const [trackingStartDate, setTrackingStartDate] = useState(() => {
        try { return localStorage.getItem(TRACKING_KEY) || ''; } catch { return ''; }
    });

    useEffect(() => {
        if (!loading && habits.length > 0) {
            markMissedHabits();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [loading, habits.length]);

    useEffect(() => {
        window.scrollTo(0, 0);
    }, [isTrends]);

    useEffect(() => () => clearTimeout(animTimerRef.current), []);

    const closeSheet = () => setSheet(null);
    const goTo = (d) => { if (d && d <= today) setSelectedDate(d); };
    const dayLabel = describeDay(selectedDate);

    const toggleGroupByTime = () => {
        setGroupByTime((v) => {
            const next = !v;
            try { localStorage.setItem(GROUP_KEY, next ? '1' : '0'); } catch { /* ignore */ }
            return next;
        });
    };

    const saveTrackingStart = (dateStr) => {
        try { localStorage.setItem(TRACKING_KEY, dateStr); } catch { /* ignore */ }
        setTrackingStartDate(dateStr);
    };

    const clearTrackingStart = () => {
        try { localStorage.removeItem(TRACKING_KEY); } catch { /* ignore */ }
        setTrackingStartDate('');
    };

    const calculateStreak = (habit) => calculateHabitStreak(habit, trackingStartDate || null);
    const getDateStatus = (habit) => (habit ? getStatusForDate(habit, selectedDate) : null);
    const isDateActive = (habit) => {
        if (!habit) return false;
        const dow = parseLocalDate(selectedDate).getDay();
        return (habit.active_days || ALL_DAYS).includes(dow);
    };
    const getSuccessRate = (habit) => {
        if (!habit) return null;
        const stats = calculateSuccessRate(habit, trackingStartDate || null);
        return stats ? stats.rate : null;
    };

    const activeForDay = useMemo(
        () => habits.filter((h) => !h.is_paused && isDateActive(h)),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [habits, selectedDate],
    );
    const restForDay = useMemo(
        () => habits.filter((h) => !h.is_paused && !isDateActive(h)),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [habits, selectedDate],
    );
    const pausedHabits = useMemo(() => habits.filter((h) => h.is_paused), [habits]);

    const doneCount = activeForDay.filter((h) => getDateStatus(h) === 'completed').length;
    const totalCount = activeForDay.length;
    const leftCount = totalCount - doneCount;
    const progressPct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

    // 3 column summary figures matching the approved preview
    const checkinStreak = calculateCheckinStreak();
    const { weekPct, perfectDays } = useMemo(() => {
        const now = new Date();
        now.setHours(0, 0, 0, 0);
        const activeList = habits.filter((h) => !h.is_paused);

        const weekStart = startOfWeek(now, { weekStartsOn: 1 });
        const weekDays = eachDayOfInterval({ start: weekStart, end: now });
        let wDone = 0;
        let wExpected = 0;
        weekDays.forEach((d) => {
            const ds = getLocalDateStr(d);
            const dow = getDay(d);
            activeList.forEach((h) => {
                if ((h.active_days || ALL_DAYS).includes(dow)) {
                    wExpected += 1;
                    if (getStatusForDate(h, ds) === 'completed') wDone += 1;
                }
            });
        });

        let perfect = 0;
        for (let i = 0; i <= 365; i += 1) {
            const d = subDays(now, i);
            const ds = getLocalDateStr(d);
            if (trackingStartDate && ds < trackingStartDate) break;
            const dow = getDay(d);
            const scheduled = activeList.filter((h) => (h.active_days || ALL_DAYS).includes(dow));
            if (scheduled.length > 0 && scheduled.every((h) => getStatusForDate(h, ds) === 'completed')) {
                perfect += 1;
            }
        }

        return {
            weekPct: wExpected > 0 ? Math.round((wDone / wExpected) * 100) : 0,
            perfectDays: perfect,
        };
    }, [habits, getStatusForDate, trackingStartDate]);

    const triggerCompleteAnim = (id, willBeZeroLeft) => {
        clearTimeout(animTimerRef.current);
        setJustCompletedId(id);
        setHeroPulse(willBeZeroLeft ? 'all-done' : 'bump');
        animTimerRef.current = setTimeout(() => {
            setJustCompletedId(null);
            setHeroPulse(null);
        }, 720);
    };

    const handleToggle = (habit) => {
        const current = getDateStatus(habit);
        const nextStatus = current === 'completed' ? null : 'completed';
        setHabitStatus(habit.id, selectedDate, nextStatus);
        if (nextStatus === 'completed') {
            const remainingAfter = Math.max(0, leftCount - 1);
            triggerCompleteAnim(habit.id, remainingAfter === 0);
        } else {
            clearTimeout(animTimerRef.current);
            setJustCompletedId(null);
            setHeroPulse(null);
        }
    };

    const handleCompleteFromSummary = (id) => {
        const target = habits.find((h) => h.id === id);
        if (!target) return;
        setHabitStatus(id, selectedDate, 'completed');
        const remainingAfter = Math.max(0, leftCount - 1);
        triggerCompleteAnim(id, remainingAfter === 0);
    };

    const handleAddHabit = async ({ name, timeOfDay, activeDays, partnerId }) => {
        const chosenEmoji = suggestHabitEmojis(name)[0];
        const res = await addHabitDb(name, activeDays, timeOfDay, { emoji: chosenEmoji });
        const created = res?.data;

        if (!hasKeywordEmoji(name) && created?.id) {
            suggestHabitEmojisAI(name)
                .then((emojis) => { if (emojis[0]) updateHabitEmoji(created.id, emojis[0]); })
                .catch(() => {});
        }

        if (partnerId && created?.id) {
            try {
                await sendPactInvite({
                    partnerId,
                    habitName: name,
                    activeDays,
                    timeOfDay,
                    existingHabitId: created.id,
                });
            } catch (err) {
                console.error('Failed to send pact invite:', err);
            }
        }
    };

    const handleAddVitalHabits = async (keys) => {
        const existing = new Set(habits.map((h) => h.pack_key || h.name.trim().toLowerCase()));
        const toAdd = VITAL_SEVEN.habits.filter(
            (v) => keys.includes(v.key) && !existing.has(v.key) && !existing.has(v.name.toLowerCase()),
        );
        for (const def of toAdd) {
            // Keep pack order cleanly
            // eslint-disable-next-line no-await-in-loop
            await addHabitDb(def.name, def.activeDays, def.timeOfDay, { emoji: def.emoji, packKey: def.key });
        }
    };

    if (isTrends) {
        return (
            <HabitTrends
                habits={habits}
                getStatusForDate={getStatusForDate}
                trackingStartDate={trackingStartDate}
                onBack={() => (window.history.state?.idx > 0 ? navigate(-1) : setParams({}, { replace: true }))}
            />
        );
    }

    const renderHabitRow = (habit) => {
        const status = getDateStatus(habit);
        const isDone = status === 'completed';
        const isMissed = status === 'failed';
        const isJustDone = isDone && justCompletedId === habit.id;
        const streak = calculateStreak(habit);
        const rate = getSuccessRate(habit);
        const pactInfo = habitToPactMap[habit.id] || null;
        const duoStreak = pactInfo ? computeDuoStreak(pactInfo.pact, habit, pactInfo.partnerHabit) : 0;
        const partnerName = pactInfo?.partnerProfile?.display_name?.trim()
            || pactInfo?.partnerProfile?.full_name?.trim()
            || pactInfo?.partnerProfile?.username
            || '';

        const parts = [];
        if (habit.is_paused) parts.push('Paused · streak frozen');
        else if (isMissed) parts.push('Missed');
        else if (!isDateActive(habit)) parts.push('Rest day');
        else {
            if (streak > 0) parts.push(`${streak}d streak`);
            if (rate !== null) parts.push(`${rate}%`);
            if (pactInfo && partnerName) {
                parts.push(duoStreak > 0 ? `${partnerName} (${duoStreak}d duo)` : partnerName);
            }
        }

        return (
            <li
                key={habit.id}
                className={`h-row ${isDone ? 'is-done' : ''} ${isJustDone ? 'is-just-done' : ''} ${isMissed ? 'is-missed' : ''}`}
            >
                <button
                    type="button"
                    className="h-row-main"
                    onClick={() => setSheet({ name: 'detail', id: habit.id })}
                >
                    <span className="h-row-text">
                        <span className="h-row-title">
                            <span className="h-row-title-ink">{habit.name}</span>
                        </span>
                        {parts.length > 0 && <span className="h-row-sub">{parts.join(' · ')}</span>}
                    </span>
                </button>
                <button
                    type="button"
                    className={`h-check ${isDone ? 'is-done' : ''} ${isJustDone ? 'is-just-done' : ''} ${isMissed ? 'is-missed' : ''}`}
                    onClick={() => handleToggle(habit)}
                    aria-label={isDone ? `Unmark ${habit.name}` : `Complete ${habit.name}`}
                >
                    <span>
                        {isDone ? <Check size={15} strokeWidth={2.6} /> : isMissed ? <X size={13} strokeWidth={2.4} /> : null}
                    </span>
                </button>
            </li>
        );
    };

    const renderListBlock = (items) => {
        if (!groupByTime) {
            return <ul className="h-list">{items.map(renderHabitRow)}</ul>;
        }
        const morning = items.filter((h) => h.time_of_day !== 'evening');
        const evening = items.filter((h) => h.time_of_day === 'evening');
        return (
            <>
                {morning.length > 0 && (
                    <>
                        <div className="h-group-label">
                            <span>Morning</span>
                            <span>{morning.filter((h) => getDateStatus(h) === 'completed').length}/{morning.length}</span>
                        </div>
                        <ul className="h-list">{morning.map(renderHabitRow)}</ul>
                    </>
                )}
                {evening.length > 0 && (
                    <>
                        <div className="h-group-label">
                            <span>Evening</span>
                            <span>{evening.filter((h) => getDateStatus(h) === 'completed').length}/{evening.length}</span>
                        </div>
                        <ul className="h-list">{evening.map(renderHabitRow)}</ul>
                    </>
                )}
            </>
        );
    };

    const selectedHabit = sheet?.name === 'detail' ? habits.find((h) => h.id === sheet.id) : null;
    const summaryTitle = dayLabel.isToday
        ? "Today's summary"
        : dayLabel.isYesterday
            ? "Yesterday's summary"
            : `${format(parseISO(selectedDate), 'EEE d MMM')} summary`;

    // Newcomer state: zero habits yet — offer own habit first, Vital Seven strictly optional
    if (!loading && habits.length === 0) {
        const toggleVital = (key) => {
            setSelectedVitalKeys((prev) => {
                const next = new Set(prev);
                if (next.has(key)) next.delete(key);
                else next.add(key);
                return next;
            });
        };

        return (
            <div className="h-page">
                <header className="h-top">
                    <div className="h-day"><h1>Today</h1></div>
                    <span className="h-top-space" />
                    <button type="button" className="h-icon" onClick={() => setParams({ view: 'trends' })} aria-label="Trends">
                        <ChartNoAxesColumn size={20} />
                    </button>
                    <button type="button" className="h-icon" onClick={() => setSheet({ name: 'add' })} aria-label="Add habit">
                        <Plus size={21} />
                    </button>
                </header>

                <div style={{ marginTop: 40 }}>
                    <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 30, fontWeight: 600, lineHeight: 1.15, letterSpacing: '-0.02em' }}>
                        Build what matters to you.
                    </h2>
                    <p style={{ margin: '12px 0 0', fontSize: 15, lineHeight: 1.55, color: 'var(--text-secondary)' }}>
                        Add your own habits directly, or choose a few basics from The Vital Seven to start.
                    </p>
                    <div style={{ marginTop: 26, display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <button type="button" className="h-btn is-wide" onClick={() => setSheet({ name: 'add' })}>
                            Add your own habit
                        </button>
                        <button type="button" className="h-btn is-wide is-outline" onClick={() => setShowVitalPicker((v) => !v)}>
                            {showVitalPicker ? 'Hide The Vital Seven' : 'Browse The Vital Seven (optional)'}
                        </button>
                    </div>
                </div>

                {showVitalPicker ? (
                    <div style={{ marginTop: 28 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--text-secondary)', marginBottom: 8 }}>
                            <span>Optional starter pack</span>
                            <span>{selectedVitalKeys.size} of {VITAL_SEVEN.habits.length} selected</span>
                        </div>
                        <div>
                            {VITAL_SEVEN.habits.map((v) => {
                                const on = selectedVitalKeys.has(v.key);
                                return (
                                    <button key={v.key} type="button" className="v-row" onClick={() => toggleVital(v.key)}>
                                        <span className={`v-box ${on ? 'on' : ''}`}>
                                            {on && <Check size={13} strokeWidth={2.6} />}
                                        </span>
                                        <span style={{ flex: 1, minWidth: 0 }}>
                                            <span style={{ display: 'block', fontSize: 15, fontWeight: 500 }}>{v.name}</span>
                                            <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text-secondary)' }}>{v.hint}</span>
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                        <button
                            type="button"
                            className="h-btn is-wide"
                            style={{ marginTop: 16 }}
                            disabled={addingStarter || selectedVitalKeys.size === 0}
                            onClick={async () => {
                                setAddingStarter(true);
                                try {
                                    await handleAddVitalHabits([...selectedVitalKeys]);
                                } finally {
                                    setAddingStarter(false);
                                }
                            }}
                        >
                            {addingStarter ? 'Adding...' : `Add ${selectedVitalKeys.size} ${selectedVitalKeys.size === 1 ? 'habit' : 'habits'}`}
                        </button>
                    </div>
                ) : (
                    <p style={{ marginTop: 28, paddingTop: 18, borderTop: '1px solid var(--border-subtle)', fontSize: 13.5, lineHeight: 1.5, color: 'var(--text-secondary)' }}>
                        Already know your routine? You never need The Vital Seven.
                    </p>
                )}

                <AddHabitSheet
                    isOpen={sheet?.name === 'add'}
                    onClose={closeSheet}
                    friends={friends}
                    onAdd={handleAddHabit}
                />
            </div>
        );
    }

    return (
        <div className="h-page">
            <header className="h-top">
                <label className="h-day">
                    <h1>{dayLabel.isToday || dayLabel.isYesterday ? dayLabel.name : format(parseISO(selectedDate), 'EEE d MMM')}</h1>
                    <ChevronDown size={18} />
                    <input
                        type="date"
                        value={selectedDate}
                        max={today}
                        onChange={(e) => goTo(e.target.value)}
                        onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* fallback to native */ } }}
                        aria-label="Choose a day"
                    />
                </label>
                <button
                    type="button"
                    className="h-icon"
                    data-step=""
                    onClick={() => goTo(getLocalDateStr(subDays(parseISO(selectedDate), 1)))}
                    aria-label="Day before"
                >
                    <ChevronLeft size={20} />
                </button>
                {!dayLabel.isToday && (
                    <button
                        type="button"
                        className="h-icon"
                        data-step=""
                        onClick={() => goTo(getLocalDateStr(addDays(parseISO(selectedDate), 1)))}
                        aria-label="Day after"
                    >
                        <ChevronRight size={20} />
                    </button>
                )}
                <span className="h-top-space" />
                <button type="button" className="h-icon" onClick={() => setParams({ view: 'trends' })} aria-label="Trends">
                    <ChartNoAxesColumn size={20} />
                </button>
                <button type="button" className="h-icon" onClick={() => setSheet({ name: 'settings' })} aria-label="Settings">
                    <SlidersHorizontal size={19} />
                </button>
                <button type="button" className="h-icon" onClick={() => setSheet({ name: 'add' })} aria-label="Add habit">
                    <Plus size={21} />
                </button>
            </header>

            {!dayLabel.isToday && (
                <button type="button" className="h-link h-back-today" onClick={() => setSelectedDate(today)}>
                    Back to today
                </button>
            )}

            <button
                type="button"
                className={`h-hero ${leftCount === 0 && totalCount > 0 ? 'is-done' : ''} ${heroPulse === 'all-done' ? 'is-all-done-pop' : ''}`}
                onClick={() => setSheet({ name: 'summary' })}
            >
                <span className="h-hero-top">
                    <span className={`h-hero-num ${heroPulse === 'bump' ? 'is-bump' : ''}`}>{leftCount}</span>
                    <span className="h-hero-label">
                        {leftCount === 1 ? 'habit left' : 'habits left'}
                        <small>
                            {leftCount === 0 && totalCount > 0
                                ? `All ${totalCount} done ${dayLabel.isToday ? 'today' : dayLabel.isYesterday ? 'yesterday' : ''}`.trim()
                                : `of ${totalCount} ${dayLabel.isToday ? 'today' : dayLabel.isYesterday ? 'yesterday' : ''}`.trim()}
                        </small>
                    </span>
                </span>
                <span className="h-meter"><span style={{ width: `${progressPct}%` }} /></span>
            </button>

            <button type="button" className="h-stats" onClick={() => setSheet({ name: 'summary' })}>
                <span><b>{checkinStreak === 1 ? '1 day' : `${checkinStreak} days`}</b><small>Streak</small></span>
                <span><b>{weekPct}%</b><small>This week</small></span>
                <span><b>{perfectDays}</b><small>Perfect days</small></span>
            </button>

            {nudges && nudges.length > 0 && (
                <div className="h-nudge">
                    <span>{nudges[0].message}</span>
                    <button
                        type="button"
                        className="h-link"
                        style={{ minHeight: 'auto', fontSize: 13 }}
                        onClick={() => markNudgesAsRead(nudges.map((n) => n.id))}
                    >
                        Dismiss
                    </button>
                </div>
            )}

            {activeForDay.length > 0 ? (
                renderListBlock(activeForDay)
            ) : !loading ? (
                <div style={{ marginTop: 16, padding: '18px 0', borderTop: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', fontSize: 14.5 }}>
                    No active habits scheduled for this day.
                </div>
            ) : null}

            {pausedHabits.length > 0 && (
                <p style={{ margin: '14px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
                    {pausedHabits.length} paused · streaks frozen
                </p>
            )}

            {restForDay.length > 0 && (
                <div style={{ marginTop: 16 }}>
                    <button
                        type="button"
                        className="h-fold-row"
                        onClick={() => setShowRest((v) => !v)}
                        aria-expanded={showRest}
                    >
                        <span>{restForDay.length} rest day</span>
                        <ChevronDown
                            size={16}
                            style={{ transform: showRest ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s ease' }}
                        />
                    </button>
                    {showRest && <ul className="h-list">{restForDay.map(renderHabitRow)}</ul>}
                </div>
            )}

            <HabitSummarySheet
                isOpen={sheet?.name === 'summary'}
                onClose={closeSheet}
                title={summaryTitle}
                activeHabits={activeForDay}
                getDateStatus={getDateStatus}
                onCompleteHabit={handleCompleteFromSummary}
            />

            <AddHabitSheet
                isOpen={sheet?.name === 'add'}
                onClose={closeSheet}
                friends={friends}
                onAdd={handleAddHabit}
            />

            <HabitDetailMinimalSheet
                habit={selectedHabit}
                selectedDate={selectedDate}
                streak={selectedHabit ? calculateStreak(selectedHabit) : 0}
                successRate={selectedHabit ? getSuccessRate(selectedHabit) : null}
                getStatusForDate={getStatusForDate}
                onCalendarClick={(id, dateStr) => {
                    const target = habits.find((h) => h.id === id);
                    if (!target) return;
                    const current = getStatusForDate(target, dateStr);
                    const nextStatus = current === null ? 'completed' : current === 'completed' ? 'failed' : null;
                    setHabitStatus(id, dateStr, nextStatus);
                }}
                onTogglePause={togglePauseHabit}
                onDelete={async (id) => {
                    closeSheet();
                    await deleteHabitDb(id);
                }}
                onUpdateDays={updateHabitDays}
                onUpdateTimeOfDay={updateHabitTimeOfDay}
                onClose={closeSheet}
            />

            <HabitSettingsSheet
                isOpen={sheet?.name === 'settings'}
                onClose={closeSheet}
                habits={habits}
                groupByTime={groupByTime}
                onToggleGroup={toggleGroupByTime}
                calculateStreak={calculateStreak}
                onBatchReorder={batchUpdateHabitOrders}
                onTogglePause={togglePauseHabit}
                onPauseAll={pauseAllHabits}
                onUnpauseAll={unpauseAllHabits}
                trackingStartDate={trackingStartDate}
                onSaveTrackingStart={saveTrackingStart}
                onClearTrackingStart={clearTrackingStart}
                onAddVitalHabits={handleAddVitalHabits}
            />
        </div>
    );
};

export default Habits;
