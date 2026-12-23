import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ArrowUp, ArrowDown, Check } from 'lucide-react';
import { format, subDays, getDay } from 'date-fns';
import Modal from '../Modal';
import { VITAL_SEVEN } from '../../lib/habitPacks';
import { suggestHabitNudgeAI } from '../../lib/groq';
import { getLocalFallbackNudge } from '../../lib/habitTrends';
import { getLocalDateStr, parseLocalDate } from '../../hooks/useHabits';

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const SheetHead = ({ title, onBack }) => (
    <div className="h-sheet-head">
        {onBack && (
            <button type="button" className="h-icon" onClick={onBack} aria-label="Back">
                <ChevronLeft size={21} />
            </button>
        )}
        <h2>{title}</h2>
    </div>
);

const describeDays = (days) => {
    if (days.length === 7) return 'Every day';
    if (days.length === 5 && !days.includes(0) && !days.includes(6)) return 'Weekdays';
    if (days.length === 2 && days.includes(0) && days.includes(6)) return 'Weekends';
    return days.length === 1 ? '1 day a week' : `${days.length} days a week`;
};

const nudgeCache = new Map();

/**
 * Today's / selected day's summary sheet: Morning and Evening progress plus
 * a gentle AI micro nudge for one remaining habit.
 */
export const HabitSummarySheet = ({
    isOpen,
    onClose,
    title,
    activeHabits,
    getDateStatus,
    onCompleteHabit,
}) => {
    const [offset, setOffset] = useState(0);
    const [aiNudge, setAiNudge] = useState(null);
    const requestRef = useRef(0);

    const morning = activeHabits.filter((h) => h.time_of_day !== 'evening');
    const evening = activeHabits.filter((h) => h.time_of_day === 'evening');
    const mDone = morning.filter((h) => getDateStatus(h) === 'completed').length;
    const eDone = evening.filter((h) => getDateStatus(h) === 'completed').length;
    const mPct = morning.length ? Math.round((mDone / morning.length) * 100) : 0;
    const ePct = evening.length ? Math.round((eDone / evening.length) * 100) : 0;
    const pending = activeHabits.filter((h) => getDateStatus(h) !== 'completed');
    const focusHabit = pending.length ? pending[offset % pending.length] : null;
    const variant = pending.length ? Math.floor(offset / pending.length) : 0;
    const fallbackText = focusHabit ? getLocalFallbackNudge(focusHabit.name, variant) : '';

    useEffect(() => {
        if (!isOpen || !focusHabit) {
            setAiNudge(null);
            return;
        }
        const cacheKey = `${focusHabit.id}:${variant}`;
        if (nudgeCache.has(cacheKey)) {
            setAiNudge(nudgeCache.get(cacheKey));
            return;
        }

        setAiNudge(null);
        const reqId = ++requestRef.current;
        suggestHabitNudgeAI(focusHabit.name, {
            timeOfDay: focusHabit.time_of_day || 'morning',
            variant,
        })
            .then((text) => {
                nudgeCache.set(cacheKey, text);
                if (requestRef.current === reqId) setAiNudge(text);
            })
            .catch(() => {
                // Keep quiet local fallback text when offline or unconfigured
            });
    }, [isOpen, focusHabit?.id, focusHabit?.name, focusHabit?.time_of_day, variant]);

    useEffect(() => {
        if (!isOpen) setOffset(0);
    }, [isOpen]);

    return (
        <Modal isOpen={isOpen} onClose={onClose} maxWidth="420px" ariaLabel={title}>
            <div className="h-sheet">
                <SheetHead title={title} />

                <div>
                    {morning.length > 0 && (
                        <div style={{ padding: '6px 0 12px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: 15 }}>
                                <span style={{ fontWeight: 500 }}>Morning</span>
                                <span style={{ color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
                                    {mDone} of {morning.length} done
                                </span>
                            </div>
                            <div className="h-meter is-thin"><span style={{ width: `${mPct}%` }} /></div>
                        </div>
                    )}

                    {evening.length > 0 && (
                        <div style={{ padding: '6px 0 16px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: 15 }}>
                                <span style={{ fontWeight: 500 }}>Evening</span>
                                <span style={{ color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
                                    {eDone} of {evening.length} done
                                </span>
                            </div>
                            <div className="h-meter is-thin"><span style={{ width: `${ePct}%` }} /></div>
                        </div>
                    )}
                </div>

                <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 16 }}>
                    {focusHabit ? (
                        <>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
                                <span className="h-insight-eyebrow">A small push</span>
                                <button
                                    type="button"
                                    className="h-link is-muted"
                                    style={{ minHeight: 'auto', fontSize: 12.5 }}
                                    onClick={() => setOffset((n) => n + 1)}
                                >
                                    Another nudge
                                </button>
                            </div>
                            <div style={{ fontSize: 15.5, fontWeight: 600, marginBottom: 5 }}>{focusHabit.name}</div>
                            <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.55, color: 'var(--text-secondary)' }}>
                                {aiNudge || fallbackText}
                            </p>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 18, marginTop: 14 }}>
                                <button
                                    type="button"
                                    className="h-btn"
                                    style={{ minHeight: 40, padding: '0 16px', fontSize: 14 }}
                                    onClick={() => onCompleteHabit(focusHabit.id)}
                                >
                                    Mark done
                                </button>
                                <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                                    {pending.length} left
                                </span>
                            </div>
                        </>
                    ) : (
                        <p className="h-note" style={{ fontSize: 15 }}>
                            {activeHabits.length === 0
                                ? 'No habits scheduled for this day.'
                                : 'Every habit for this day is crossed off. Take it easy.'}
                        </p>
                    )}
                </div>

                {pending.length > 1 && (
                    <div style={{ marginTop: 18, paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>Still left</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', fontSize: 13.5, color: 'var(--text-secondary)' }}>
                            {pending.map((h) => <span key={h.id}>{h.name}</span>)}
                        </div>
                    </div>
                )}
            </div>
        </Modal>
    );
};

/**
 * Calm Add Habit sheet using underline controls and soft tints.
 */
export const AddHabitSheet = ({ isOpen, onClose, friends = [], onAdd }) => {
    const [name, setName] = useState('');
    const [timeOfDay, setTimeOfDay] = useState('morning');
    const [days, setDays] = useState(ALL_DAYS);
    const [partnerId, setPartnerId] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!isOpen) {
            setName('');
            setTimeOfDay('morning');
            setDays(ALL_DAYS);
            setPartnerId('');
            setSaving(false);
        }
    }, [isOpen]);

    const toggleDay = (d) => {
        setDays((prev) => {
            if (prev.includes(d)) {
                return prev.length > 1 ? prev.filter((x) => x !== d) : prev;
            }
            return [...prev, d].sort((a, b) => a - b);
        });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const trimmed = name.trim();
        if (!trimmed || saving) return;
        setSaving(true);
        try {
            await onAdd({ name: trimmed, timeOfDay, activeDays: days, partnerId });
            onClose();
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} maxWidth="420px" ariaLabel="New habit">
            <form className="h-sheet" onSubmit={handleSubmit} style={{ gap: 22 }}>
                <SheetHead title="New habit" />

                <div>
                    <input
                        className="h-underline-input"
                        type="text"
                        placeholder="What do you want to do?"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        autoFocus
                    />
                </div>

                <div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 4 }}>Time of day</div>
                    <div className="h-tabs">
                        <button type="button" className="h-tab" aria-pressed={timeOfDay === 'morning'} onClick={() => setTimeOfDay('morning')}>
                            Morning
                        </button>
                        <button type="button" className="h-tab" aria-pressed={timeOfDay === 'evening'} onClick={() => setTimeOfDay('evening')}>
                            Evening
                        </button>
                    </div>
                </div>

                <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 }}>
                        <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Days</span>
                        <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{describeDays(days)}</span>
                    </div>
                    <div className="h-day-row">
                        {DAY_LETTERS.map((letter, idx) => (
                            <button
                                key={idx}
                                type="button"
                                className="h-day-btn"
                                aria-pressed={days.includes(idx)}
                                onClick={() => toggleDay(idx)}
                            >
                                {letter}
                            </button>
                        ))}
                    </div>
                </div>

                {friends.length > 0 && (
                    <div>
                        <label style={{ display: 'block', fontSize: 12.5, color: 'var(--text-muted)' }}>
                            Partner (optional)
                            <select
                                className="h-select"
                                value={partnerId}
                                onChange={(e) => setPartnerId(e.target.value)}
                            >
                                <option value="">Just me</option>
                                {friends.map((f) => {
                                    const label = f.display_name?.trim() || f.full_name?.trim() || f.username || 'Friend';
                                    return <option key={f.id} value={f.id}>{label}</option>;
                                })}
                            </select>
                        </label>
                    </div>
                )}

                <button type="submit" className="h-btn is-wide" disabled={!name.trim() || saving}>
                    {saving ? 'Adding...' : 'Add habit'}
                </button>
            </form>
        </Modal>
    );
};

/**
 * Minimal habit detail sheet: Streak, Rate, Time, subtle 21 day circular dot
 * grid, quiet Pause / Delete actions, and an optional Schedule expander.
 */
export const HabitDetailMinimalSheet = ({
    habit,
    selectedDate,
    streak,
    successRate,
    getStatusForDate,
    onCalendarClick,
    onTogglePause,
    onDelete,
    onUpdateDays,
    onUpdateTimeOfDay,
    onClose,
}) => {
    const [showEdit, setShowEdit] = useState(false);

    useEffect(() => {
        setShowEdit(false);
    }, [habit?.id]);

    const days21 = useMemo(() => {
        if (!habit) return [];
        const end = parseLocalDate(selectedDate || getLocalDateStr(new Date()));
        return Array.from({ length: 21 }, (_, i) => {
            const d = subDays(end, 20 - i);
            const dateStr = getLocalDateStr(d);
            return {
                dateStr,
                dayNum: format(d, 'd'),
                dow: getDay(d),
                status: getStatusForDate(habit, dateStr),
                isSelected: i === 20,
            };
        });
    }, [habit, selectedDate, getStatusForDate]);

    const dowHeaders = useMemo(() => {
        if (!days21.length) return DAY_LETTERS;
        const start = days21[0].dow;
        return Array.from({ length: 7 }, (_, i) => DAY_LETTERS[(start + i) % 7]);
    }, [days21]);

    if (!habit) return null;
    const activeDays = habit.active_days || ALL_DAYS;

    const toggleActiveDay = (idx) => {
        const next = activeDays.includes(idx)
            ? (activeDays.length > 1 ? activeDays.filter((x) => x !== idx) : activeDays)
            : [...activeDays, idx].sort((a, b) => a - b);
        onUpdateDays(habit.id, next);
    };

    return (
        <Modal isOpen={Boolean(habit)} onClose={onClose} maxWidth="420px" ariaLabel={habit.name}>
            <div className="h-sheet">
                <SheetHead title={habit.name} />

                <div className="h-detail-stats">
                    <div>
                        <b>{streak}</b>
                        <small>Streak</small>
                    </div>
                    <div>
                        <b>{successRate !== null ? `${successRate}%` : '0%'}</b>
                        <small>Rate</small>
                    </div>
                    <div>
                        <b>{habit.time_of_day || 'morning'}</b>
                        <small>Time</small>
                    </div>
                </div>

                <div style={{ marginTop: 16 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                        <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Last 21 days</span>
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Tap to cycle</span>
                    </div>
                    <div className="h-cal-dow">
                        {dowHeaders.map((letter, idx) => <span key={idx}>{letter}</span>)}
                    </div>
                    <div className="h-cal-dots">
                        {days21.map((d) => (
                            <button
                                key={d.dateStr}
                                type="button"
                                className={`h-cal-dot ${d.status === 'completed' ? 'is-done' : d.status === 'failed' ? 'is-missed' : ''} ${d.isSelected ? 'is-today' : ''}`}
                                onClick={() => onCalendarClick(habit.id, d.dateStr)}
                                aria-label={d.dateStr}
                            >
                                {d.dayNum}
                            </button>
                        ))}
                    </div>
                </div>

                <div style={{ marginTop: 18 }}>
                    <button
                        type="button"
                        className="h-link is-muted"
                        style={{ minHeight: 32, fontSize: 13 }}
                        onClick={() => setShowEdit((v) => !v)}
                    >
                        {showEdit ? 'Hide schedule' : 'Edit schedule'}
                    </button>

                    {showEdit && (
                        <div style={{ marginTop: 10, paddingTop: 12, borderTop: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: 16 }}>
                            <div className="h-tabs">
                                <button
                                    type="button"
                                    className="h-tab"
                                    aria-pressed={(habit.time_of_day || 'morning') === 'morning'}
                                    onClick={() => onUpdateTimeOfDay(habit.id, 'morning')}
                                >
                                    Morning
                                </button>
                                <button
                                    type="button"
                                    className="h-tab"
                                    aria-pressed={habit.time_of_day === 'evening'}
                                    onClick={() => onUpdateTimeOfDay(habit.id, 'evening')}
                                >
                                    Evening
                                </button>
                            </div>
                            <div className="h-day-row">
                                {DAY_LETTERS.map((letter, idx) => (
                                    <button
                                        key={idx}
                                        type="button"
                                        className="h-day-btn"
                                        aria-pressed={activeDays.includes(idx)}
                                        onClick={() => toggleActiveDay(idx)}
                                    >
                                        {letter}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 20, paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
                    <button type="button" className="h-link is-muted" onClick={() => onTogglePause(habit.id)}>
                        {habit.is_paused ? 'Resume habit' : 'Pause habit'}
                    </button>
                    <button type="button" className="h-link is-danger" onClick={() => onDelete(habit.id)}>
                        Delete
                    </button>
                </div>
            </div>
        </Modal>
    );
};

/**
 * Habits Settings sheet with inline back navigation matching Calories Settings.
 */
export const HabitSettingsSheet = ({
    isOpen,
    onClose,
    habits,
    groupByTime,
    onToggleGroup,
    calculateStreak,
    onBatchReorder,
    onTogglePause,
    onPauseAll,
    onUnpauseAll,
    trackingStartDate,
    onSaveTrackingStart,
    onClearTrackingStart,
    onAddVitalHabits,
}) => {
    const [page, setPage] = useState('menu');
    const [pauseFrom, setPauseFrom] = useState(() => getLocalDateStr(new Date()));
    const [dateDraft, setDateDraft] = useState(trackingStartDate || '');
    const [vitalKeys, setVitalKeys] = useState(() => new Set());
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (isOpen) {
            setPage('menu');
            setDateDraft(trackingStartDate || '');
            setPauseFrom(getLocalDateStr(new Date()));
            const existing = new Set(habits.map((h) => h.pack_key || h.name.trim().toLowerCase()));
            setVitalKeys(new Set(
                VITAL_SEVEN.habits
                    .filter((v) => !existing.has(v.key) && !existing.has(v.name.toLowerCase()))
                    .slice(0, 3)
                    .map((v) => v.key),
            ));
        }
    }, [isOpen, trackingStartDate]);

    const pausedCount = habits.filter((h) => h.is_paused).length;
    const allPaused = habits.length > 0 && pausedCount === habits.length;

    const moveHabit = async (index, delta) => {
        const target = index + delta;
        if (target < 0 || target >= habits.length) return;
        const next = [...habits];
        const [item] = next.splice(index, 1);
        next.splice(target, 0, item);
        await onBatchReorder(next.map((h, i) => ({ id: h.id, sort_order: i, time_of_day: h.time_of_day || 'morning' })));
    };

    const toggleVitalKey = (key) => {
        setVitalKeys((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });
    };

    const renderBody = () => {
        if (page === 'reorder') {
            return (
                <>
                    <SheetHead title="Reorder habits" onBack={() => setPage('menu')} />
                    <p className="h-note" style={{ marginBottom: 8 }}>
                        Move habits up or down to change how they appear in your list.
                    </p>
                    <ul className="h-list">
                        {habits.map((h, i) => (
                            <li key={h.id} className="h-row">
                                <div className="h-row-text">
                                    <span className="h-row-title" style={{ fontWeight: 500 }}>{h.name}</span>
                                    <span className="h-row-sub" style={{ textTransform: 'capitalize' }}>{h.time_of_day || 'morning'}</span>
                                </div>
                                <button type="button" className="h-icon" disabled={i === 0} onClick={() => moveHabit(i, -1)} aria-label="Move up">
                                    <ArrowUp size={17} />
                                </button>
                                <button type="button" className="h-icon" disabled={i === habits.length - 1} onClick={() => moveHabit(i, 1)} aria-label="Move down">
                                    <ArrowDown size={17} />
                                </button>
                            </li>
                        ))}
                    </ul>
                </>
            );
        }

        if (page === 'pause') {
            return (
                <>
                    <SheetHead title="Pause / vacation" onBack={() => setPage('menu')} />
                    <p className="h-note" style={{ marginBottom: 14 }}>
                        Streaks stay frozen while habits are paused.
                    </p>
                    {habits.length > 0 && (
                        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 14, paddingBottom: 14, borderBottom: '1px solid var(--border-subtle)' }}>
                            <label style={{ flex: 1, minWidth: 0, fontSize: 12.5, color: 'var(--text-muted)' }}>
                                Pause from
                                <input
                                    className="h-date-input"
                                    type="date"
                                    value={pauseFrom}
                                    max={getLocalDateStr(new Date())}
                                    onChange={(e) => setPauseFrom(e.target.value)}
                                />
                            </label>
                            <button
                                type="button"
                                className="h-link"
                                disabled={busy}
                                onClick={async () => {
                                    setBusy(true);
                                    try {
                                        if (allPaused) await onUnpauseAll();
                                        else await onPauseAll(pauseFrom);
                                    } finally {
                                        setBusy(false);
                                    }
                                }}
                            >
                                {allPaused ? 'Resume all' : 'Pause all'}
                            </button>
                        </div>
                    )}
                    <ul className="h-list">
                        {habits.map((h) => (
                            <li key={h.id} className="h-row">
                                <div className="h-row-text">
                                    <span className="h-row-title" style={{ fontWeight: 500 }}>{h.name}</span>
                                    <span className="h-row-sub">
                                        {h.is_paused ? 'Paused · streak frozen' : `${calculateStreak(h)}d streak`}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    className={`h-link ${h.is_paused ? '' : 'is-muted'}`}
                                    onClick={() => onTogglePause(h.id)}
                                >
                                    {h.is_paused ? 'Resume' : 'Pause'}
                                </button>
                            </li>
                        ))}
                    </ul>
                </>
            );
        }

        if (page === 'tracking') {
            return (
                <>
                    <SheetHead title="Tracking start date" onBack={() => setPage('menu')} />
                    <p className="h-note" style={{ marginBottom: 18 }}>
                        Streaks and success rates ignore days before this date. Leave it blank to count from your first check in.
                    </p>
                    <label style={{ display: 'block', fontSize: 12.5, color: 'var(--text-muted)' }}>
                        Start counting from
                        <input
                            className="h-date-input"
                            type="date"
                            value={dateDraft}
                            max={getLocalDateStr(new Date())}
                            onChange={(e) => setDateDraft(e.target.value)}
                        />
                    </label>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 20 }}>
                        <button
                            type="button"
                            className="h-btn"
                            style={{ minHeight: 42, padding: '0 20px' }}
                            onClick={() => {
                                if (dateDraft) onSaveTrackingStart(dateDraft);
                                setPage('menu');
                            }}
                        >
                            Save
                        </button>
                        {trackingStartDate && (
                            <button
                                type="button"
                                className="h-link is-muted"
                                onClick={() => {
                                    onClearTrackingStart();
                                    setDateDraft('');
                                    setPage('menu');
                                }}
                            >
                                Clear date
                            </button>
                        )}
                    </div>
                </>
            );
        }

        if (page === 'vital') {
            const existing = new Set(habits.map((h) => h.pack_key || h.name.trim().toLowerCase()));
            const remaining = VITAL_SEVEN.habits.filter(
                (v) => !existing.has(v.key) && !existing.has(v.name.toLowerCase()),
            );
            return (
                <>
                    <SheetHead title="The Vital Seven" onBack={() => setPage('menu')} />
                    <p className="h-note" style={{ marginBottom: 12 }}>
                        Optional basics. Pick only the ones you want. You can edit or delete them anytime.
                    </p>
                    {remaining.length === 0 ? (
                        <p className="h-note" style={{ paddingTop: 12 }}>All seven are already in your list.</p>
                    ) : (
                        <>
                            <div>
                                {remaining.map((v) => {
                                    const on = vitalKeys.has(v.key);
                                    return (
                                        <button key={v.key} type="button" className="v-row" onClick={() => toggleVitalKey(v.key)}>
                                            <span className={`v-box ${on ? 'on' : ''}`}>
                                                {on && <Check size={13} strokeWidth={2.6} />}
                                            </span>
                                            <span style={{ flex: 1, minWidth: 0 }}>
                                                <span style={{ display: 'block', fontSize: 14.5, fontWeight: 500 }}>{v.name}</span>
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
                                disabled={busy || vitalKeys.size === 0}
                                onClick={async () => {
                                    setBusy(true);
                                    try {
                                        await onAddVitalHabits(remaining.filter((v) => vitalKeys.has(v.key)).map((v) => v.key));
                                        onClose();
                                    } finally {
                                        setBusy(false);
                                    }
                                }}
                            >
                                Add {vitalKeys.size} selected
                            </button>
                        </>
                    )}
                </>
            );
        }

        return (
            <>
                <SheetHead title="Habits settings" />
                <ul className="h-list">
                    <li className="h-row">
                        <button type="button" className="h-row-main" onClick={onToggleGroup}>
                            <span className="h-row-text">
                                <span className="h-row-title" style={{ fontWeight: 500 }}>Group by time of day</span>
                                <span className="h-row-sub">{groupByTime ? 'Morning and Evening' : 'Single flat list'}</span>
                            </span>
                            <span className="h-row-end">Switch</span>
                        </button>
                    </li>
                    {habits.length > 1 && (
                        <li className="h-row">
                            <button type="button" className="h-row-main" onClick={() => setPage('reorder')}>
                                <span className="h-row-text">
                                    <span className="h-row-title" style={{ fontWeight: 500 }}>Reorder habits</span>
                                    <span className="h-row-sub">Adjust the order in your list</span>
                                </span>
                                <span className="h-row-end"><ChevronRight size={18} /></span>
                            </button>
                        </li>
                    )}
                    {habits.length > 0 && (
                        <li className="h-row">
                            <button type="button" className="h-row-main" onClick={() => setPage('pause')}>
                                <span className="h-row-text">
                                    <span className="h-row-title" style={{ fontWeight: 500 }}>Pause / vacation mode</span>
                                    <span className="h-row-sub">
                                        {pausedCount > 0 ? `${pausedCount} paused` : 'Freeze streaks without breaking them'}
                                    </span>
                                </span>
                                <span className="h-row-end"><ChevronRight size={18} /></span>
                            </button>
                        </li>
                    )}
                    <li className="h-row">
                        <button type="button" className="h-row-main" onClick={() => setPage('tracking')}>
                            <span className="h-row-text">
                                <span className="h-row-title" style={{ fontWeight: 500 }}>Tracking start date</span>
                                <span className="h-row-sub">
                                    {trackingStartDate ? format(parseLocalDate(trackingStartDate), 'd MMM yyyy') : 'Not set'}
                                </span>
                            </span>
                            <span className="h-row-end"><ChevronRight size={18} /></span>
                        </button>
                    </li>
                    <li className="h-row">
                        <button type="button" className="h-row-main" onClick={() => setPage('vital')}>
                            <span className="h-row-text">
                                <span className="h-row-title" style={{ fontWeight: 500 }}>Add starter habits</span>
                                <span className="h-row-sub">Browse The Vital Seven (optional)</span>
                            </span>
                            <span className="h-row-end"><ChevronRight size={18} /></span>
                        </button>
                    </li>
                </ul>
            </>
        );
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} maxWidth="420px" ariaLabel="Habits settings">
            <div className="h-sheet">{renderBody()}</div>
        </Modal>
    );
};
