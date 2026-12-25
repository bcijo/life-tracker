import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
    ChartNoAxesColumn,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    Plus,
    Search,
    SlidersHorizontal,
} from 'lucide-react';
import { format } from 'date-fns';
import useExpenseCards from '../hooks/useExpenseCards';
import useBudgets from '../hooks/useBudgets';
import useSupabaseData from '../hooks/useSupabaseData';
import useFinanceData from '../hooks/useFinanceData';
import FinanceTrends from '../components/finances/FinanceTrends';
import {
    BudgetBreakdownSheet,
    BudgetFormSheet,
    ExpenseFormSheet,
    RecurringBillsSheet,
    SearchExpensesSheet,
    SettingsSheet,
} from '../components/finances/FinanceSheets';
import {
    FINANCE_PALETTE,
    buildRecentMonthKeys,
    computeMonthStats,
    fmtINR,
    formatShortDate,
    getCategoryForTx,
    getMonthMeta,
    groupActivityRows,
    parseSplitDescription,
    shiftMonthKey,
    toLocalDateStr,
    txMatchesBudget,
} from '../lib/finances';
import '../styles/finances.css';

const PREFS_KEY = 'lt_finances_prefs';

const readPrefs = () => {
    try {
        const raw = localStorage.getItem(PREFS_KEY);
        if (!raw) return { outlierThreshold: 5000, includeOutliersInPace: false, hideAmounts: false };
        const parsed = JSON.parse(raw);
        return {
            outlierThreshold: typeof parsed.outlierThreshold === 'number' ? parsed.outlierThreshold : 5000,
            includeOutliersInPace: Boolean(parsed.includeOutliersInPace),
            hideAmounts: Boolean(parsed.hideAmounts),
        };
    } catch {
        return { outlierThreshold: 5000, includeOutliersInPace: false, hideAmounts: false };
    }
};

const Finances = () => {
    const [params, setParams] = useSearchParams();
    const navigate = useNavigate();
    const isTrends = params.get('view') === 'trends';

    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const currentMonthKey = todayStr.slice(0, 7);

    const [monthKey, setMonthKey] = useState(currentMonthKey);
    const [prefs, setPrefs] = useState(readPrefs);
    const [expandedMonths, setExpandedMonths] = useState({});
    const [scrolled, setScrolled] = useState(false);

    // Active sheet: null | { name: 'search' | 'breakdown' | 'budgetForm' | 'recurring' | 'expense' | 'settings', id?, expense?, budget? }
    const [sheet, setSheet] = useState(null);

    // Minimal hooks: NO useTransactions() or useRecurringExpenses() so we never pull the full transactions table
    const {
        cards: categories,
        loading: cardsLoading,
        addCard,
        updateCard,
        deleteCard,
        initializeDefaults,
    } = useExpenseCards();
    const { budgets, addBudget, updateBudget, deleteBudget, replaceBudgets } = useBudgets();
    const {
        data: recurringBills,
        insert: insertRecurring,
        update: updateRecurring,
        remove: removeRecurring,
    } = useSupabaseData('recurring_expenses');

    const {
        monthRows,
        loadingMonth,
        monthError,
        hasAnyExpense,
        trendsRows,
        loadingTrends,
        trendsError,
        loadTrends,
        searchExpenses,
        subcategories,
        ensureSubcategories,
        addSubcategory,
        removeSubcategory,
        addExpense,
        updateExpense,
        deleteExpense,
    } = useFinanceData(monthKey, todayStr);

    const defaultsInitRef = useRef(false);
    useEffect(() => {
        if (!cardsLoading && categories.length === 0 && !defaultsInitRef.current) {
            defaultsInitRef.current = true;
            initializeDefaults();
        }
    }, [cardsLoading, categories.length, initializeDefaults]);

    useEffect(() => {
        try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* ignore */ }
    }, [prefs]);

    useEffect(() => {
        window.scrollTo(0, 0);
    }, [isTrends]);

    useEffect(() => {
        const scroller = document.querySelector('.main-content-area');
        const onScroll = () => {
            const top = Math.max(window.scrollY || 0, scroller?.scrollTop || 0);
            setScrolled(top > 16);
        };
        window.addEventListener('scroll', onScroll, { passive: true });
        scroller?.addEventListener('scroll', onScroll, { passive: true });
        return () => {
            window.removeEventListener('scroll', onScroll);
            scroller?.removeEventListener('scroll', onScroll);
        };
    }, []);

    const updatePrefs = (patch) => setPrefs((p) => ({ ...p, ...patch }));
    const closeSheet = () => setSheet(null);

    const openSearch = () => { ensureSubcategories(); setSheet({ name: 'search' }); };
    const openSettings = () => { ensureSubcategories(); setSheet({ name: 'settings' }); };
    const openAddExpense = () => { ensureSubcategories(); setSheet({ name: 'expense', expense: null }); };
    const openEditExpense = (tx) => { ensureSubcategories(); setSheet({ name: 'expense', expense: tx }); };

    // Stats computed only from the viewed month
    const stats = useMemo(() => computeMonthStats({
        monthKey,
        todayStr,
        transactions: monthRows,
        budgets,
        outlierThreshold: prefs.outlierThreshold,
        includeOutliersInPace: prefs.includeOutliersInPace,
    }), [monthKey, todayStr, monthRows, budgets, prefs.outlierThreshold, prefs.includeOutliersInPace]);

    const fixedTotal = useMemo(
        () => recurringBills.filter((b) => b.is_active !== false).reduce((s, b) => s + (parseFloat(b.amount) || 0), 0),
        [recurringBills],
    );
    const activeBillsCount = useMemo(
        () => recurringBills.filter((b) => b.is_active !== false).length,
        [recurringBills],
    );

    const subMap = useMemo(() => {
        const m = new Map();
        subcategories.forEach((s) => m.set(s.id, s.name));
        return m;
    }, [subcategories]);

    // Last 12 months in the quick header picker dropdown
    const pickerMonths = useMemo(() => buildRecentMonthKeys(currentMonthKey, 12).reverse(), [currentMonthKey]);

    // Category CRUD wrappers
    const handleAddCategory = useCallback(async (name, color) => {
        const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || name.toLowerCase();
        return addCard(name, color || FINANCE_PALETTE[0], [slug], 'wallet', null);
    }, [addCard]);

    const handleDeleteCategory = useCallback(async (catId) => {
        await deleteCard(catId);
        budgets.forEach((b) => {
            if (Array.isArray(b.category_ids) && b.category_ids.includes(catId)) {
                updateBudget(b.id, { category_ids: b.category_ids.filter((x) => x !== catId) });
            }
        });
    }, [deleteCard, budgets, updateBudget]);

    const handleSaveBudget = ({ id, name, amount, categoryIds, color }) => {
        if (id) updateBudget(id, { name, amount, category_ids: categoryIds, color });
        else addBudget(name, amount, categoryIds, null, color);
    };

    const handleAddNeedsAndWants = () => {
        const onlyDefaultPlaceholder = budgets.length === 1 && budgets[0].id === 'default-1' && !(budgets[0].category_ids?.length);
        if (budgets.length > 0 && !onlyDefaultPlaceholder) {
            setSheet({ name: 'budgetForm', budget: null });
            return;
        }
        const needIds = categories
            .filter((c) => /grocer|transport|travel|fuel|health|medical|bill|util|rent/i.test(c.name))
            .map((c) => c.id);
        const wantIds = categories.filter((c) => !needIds.includes(c.id)).map((c) => c.id);
        const nowIso = new Date().toISOString();
        const base = Date.now();
        replaceBudgets([
            { id: `${base}-needs`, name: 'Needs', amount: 18000, category_ids: needIds, account_id: null, color: FINANCE_PALETTE[1], created_at: nowIso },
            { id: `${base}-wants`, name: 'Wants', amount: 12000, category_ids: wantIds, account_id: null, color: FINANCE_PALETTE[5], created_at: nowIso },
        ]);
        openSettings();
    };

    const handleAddRecurring = async (name, amount, dayOfMonth) => {
        await insertRecurring({
            name,
            amount,
            category: 'bills',
            day_of_month: dayOfMonth,
            is_active: true,
            last_processed: null,
        });
    };

    const handleSaveExpense = async (payload) => {
        const res = payload.id
            ? await updateExpense(payload.id, payload)
            : await addExpense(payload);
        if (!res?.error && payload.dateStr) {
            const targetMk = payload.dateStr.slice(0, 7);
            if (!payload.id && targetMk !== monthKey && targetMk <= currentMonthKey) {
                setMonthKey(targetMk);
            }
        }
        return res;
    };

    // Trends view
    if (isTrends) {
        return (
            <FinanceTrends
                todayStr={todayStr}
                activeMonthKey={monthKey}
                budgetTotal={stats.budgetTotal}
                categories={categories}
                hideAmounts={prefs.hideAmounts}
                trendsRows={trendsRows}
                loadingTrends={loadingTrends}
                trendsError={trendsError}
                onLoadTrends={loadTrends}
                onOpenMonth={(mk) => {
                    setMonthKey(mk);
                    setParams({}, { replace: true });
                }}
                onBack={() => (window.history.state?.idx > 0 ? navigate(-1) : setParams({}, { replace: true }))}
            />
        );
    }

    const { meta } = stats;
    const isExpanded = Boolean(expandedMonths[monthKey]);
    const shownTxs = isExpanded ? stats.expenses : (meta.isCurrent ? stats.todayTxs : []);
    const hiddenCount = Math.max(0, stats.expenses.length - shownTxs.length);
    const groups = groupActivityRows(shownTxs, monthKey, todayStr);

    // Hero readout: Spent today (current month) or Spent in <Month> (past month)
    const heroNum = meta.isCurrent ? stats.spentToday : stats.total;
    const heroOverToday = meta.isCurrent && !stats.isOver && stats.safePerDay !== null && stats.spentToday > stats.safePerDay;
    const heroIsOver = meta.isCurrent ? (stats.isOver || heroOverToday) : stats.isOver;
    const heroLabel = meta.isCurrent ? 'spent today' : `spent in ${meta.short}`;
    const heroSub = meta.isCurrent
        ? (stats.budgetTotal <= 0
            ? 'no budget set yet'
            : stats.isOver
                ? 'monthly budget exceeded'
                : `of ${prefs.hideAmounts ? '₹••••' : fmtINR(stats.safePerDay)} safe today`)
        : (stats.budgetTotal <= 0
            ? `${stats.expenses.length} ${stats.expenses.length === 1 ? 'expense' : 'expenses'}`
            : stats.isOver
                ? `${prefs.hideAmounts ? '₹••••' : fmtINR(Math.abs(stats.left))} over ${prefs.hideAmounts ? '₹••••' : fmtINR(stats.budgetTotal)}`
                : `${prefs.hideAmounts ? '₹••••' : fmtINR(stats.left)} under ${prefs.hideAmounts ? '₹••••' : fmtINR(stats.budgetTotal)}`);

    const isNewcomer = !loadingMonth && hasAnyExpense === false && meta.isCurrent;
    const defaultAddDate = meta.isCurrent ? todayStr : meta.endDateStr;

    const renderTxRow = (tx) => {
        const cat = getCategoryForTx(tx, categories);
        const { cleanDesc, splitBetween } = parseSplitDescription(tx.description);
        const subName = tx.subcategory_id ? subMap.get(tx.subcategory_id) : '';
        const isBig = prefs.outlierThreshold > 0 && (parseFloat(tx.amount) || 0) >= prefs.outlierThreshold;

        const parts = [cat?.name || tx.category || 'Other'];
        if (subName) parts.push(subName);
        parts.push(formatShortDate(toLocalDateStr(tx.date)));
        if (splitBetween > 1) parts.push(`Between ${splitBetween}`);
        if (isBig) parts.push('Big one-off');

        return (
            <li key={tx.id} className="f-row">
                <button type="button" className="f-row-btn" onClick={() => openEditExpense(tx)}>
                    <i className="f-dot" style={{ background: cat?.color || '#94a3b8' }} />
                    <span className="f-row-main">
                        <span className="f-row-title" style={{ fontWeight: 500, fontSize: 15 }}>
                            {cleanDesc || tx.description}
                        </span>
                        <span className="f-row-sub">{parts.join(' · ')}</span>
                    </span>
                    <span className={`f-row-end ${prefs.hideAmounts ? 'f-blur' : ''}`}>
                        <b>{fmtINR(tx.amount)}</b>
                    </span>
                </button>
            </li>
        );
    };

    return (
        <div className="f-page f-fade-in">
            {/* Sticky Quiet Top Bar — + Add stays cleanly pinned at the top right */}
            <header className={`f-top ${scrolled ? 'is-scrolled' : ''}`}>
                <label className="f-month" aria-label="Choose month">
                    <h1>{meta.label}</h1>
                    <ChevronDown size={17} />
                    <select
                        value={pickerMonths.includes(monthKey) ? monthKey : ''}
                        onChange={(e) => { if (e.target.value) setMonthKey(e.target.value); }}
                        aria-label="Select month"
                    >
                        {!pickerMonths.includes(monthKey) && (
                            <option value="">{meta.label} {meta.year}</option>
                        )}
                        {pickerMonths.map((mk) => {
                            const m = getMonthMeta(mk, todayStr);
                            return (
                                <option key={mk} value={mk}>
                                    {m.label} {m.year}
                                </option>
                            );
                        })}
                    </select>
                </label>

                <button
                    type="button"
                    className="f-icon is-step"
                    onClick={() => setMonthKey((k) => shiftMonthKey(k, -1))}
                    aria-label="Previous month"
                >
                    <ChevronLeft size={20} />
                </button>
                {!meta.isCurrent && (
                    <button
                        type="button"
                        className="f-icon is-step"
                        onClick={() => setMonthKey((k) => {
                            const next = shiftMonthKey(k, 1);
                            return next <= currentMonthKey ? next : k;
                        })}
                        aria-label="Next month"
                    >
                        <ChevronRight size={19} />
                    </button>
                )}

                <span className="f-top-space" />

                <button type="button" className="f-icon" onClick={openSearch} aria-label="Search all expenses" title="Search all months">
                    <Search size={18} />
                </button>
                <button type="button" className="f-icon" onClick={() => setParams({ view: 'trends' })} aria-label="Trends" title="Trends">
                    <ChartNoAxesColumn size={19} />
                </button>
                <button type="button" className="f-icon" onClick={openSettings} aria-label="Settings" title="Settings & categories">
                    <SlidersHorizontal size={18} />
                </button>
                <button type="button" className="f-icon is-add" onClick={openAddExpense} aria-label="Add expense" title="Add expense">
                    <Plus size={20} />
                </button>
            </header>

            {isNewcomer ? (
                <>
                    <div className="f-empty">
                        <h2>Know where your money goes.</h2>
                        <p>
                            Set a simple budget — like Needs and Wants — or just log your first expense. Trends and older history stay out of the way until you ask.
                        </p>
                        <div style={{ marginTop: 26, display: 'flex', flexDirection: 'column', gap: 10 }}>
                            <button type="button" className="f-btn is-wide" onClick={handleAddNeedsAndWants}>
                                Set up Needs &amp; Wants budgets
                            </button>
                            <button type="button" className="f-btn is-wide is-outline" onClick={openAddExpense}>
                                Log your first expense
                            </button>
                        </div>
                    </div>

                    <section className="f-band" style={{ marginTop: 32 }}>
                        <h2 className="f-sec-title" style={{ marginBottom: 6 }}>Built to stay fast &amp; calm</h2>
                        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: 'var(--text-secondary)' }}>
                            Fixed bills stay separate from daily spending, and older transactions only load when you tap to view them.
                        </p>
                    </section>
                </>
            ) : (
                <>
                    {!meta.isCurrent && (
                        <button type="button" className="f-back-link" onClick={() => setMonthKey(currentMonthKey)}>
                            Back to {getMonthMeta(currentMonthKey, todayStr).label}
                        </button>
                    )}

                    {/* Hero: Spent today + Monthly budget progress bar */}
                    <button
                        type="button"
                        className={`f-hero ${heroIsOver ? 'is-over' : ''}`}
                        onClick={() => setSheet({ name: 'breakdown' })}
                    >
                        <span className="f-hero-top">
                            <span className={`f-hero-num ${prefs.hideAmounts ? 'f-blur' : ''}`}>
                                {fmtINR(heroNum)}
                            </span>
                            <span className="f-hero-label">
                                {heroLabel}
                                <small className={prefs.hideAmounts ? 'f-blur' : ''}>{heroSub}</small>
                            </span>
                        </span>

                        {stats.budgetTotal > 0 && (
                            <span className={`f-meter ${stats.isOver ? 'is-over' : ''}`}>
                                <span style={{ width: `${stats.pct}%` }} />
                                {meta.isCurrent && (
                                    <i
                                        className="f-pace-tick"
                                        style={{ left: `${stats.expectedPacePct}%` }}
                                        title={`Today (${Math.round(stats.expectedPacePct)}% through ${meta.label})`}
                                    />
                                )}
                            </span>
                        )}
                    </button>

                    {monthError && <p className="f-error">{monthError}</p>}

                    {stats.statusText && (
                        <p className={`f-status ${stats.statusTone === 'over' ? 'is-over' : stats.statusTone === 'good' ? 'is-good' : ''} ${prefs.hideAmounts ? 'f-blur' : ''}`}>
                            {stats.statusText}
                        </p>
                    )}

                    {/* 3-Column Strip */}
                    <button type="button" className="f-stats" onClick={() => setSheet({ name: 'breakdown' })}>
                        {meta.isCurrent ? (
                            <>
                                <span>
                                    <b className={`${stats.isOver ? 'is-over' : ''} ${prefs.hideAmounts ? 'f-blur' : ''}`}>
                                        {stats.budgetTotal > 0 ? fmtINR(Math.abs(stats.left)) : '—'}
                                    </b>
                                    <small>{stats.isOver ? 'Over budget' : 'Left to spend'}</small>
                                </span>
                                <span>
                                    <b className={prefs.hideAmounts ? 'f-blur' : ''}>
                                        {stats.budgetTotal > 0 ? (stats.isOver ? '₹0' : fmtINR(stats.safePerDay)) : fmtINR(stats.dailyPace)}
                                    </b>
                                    <small>{stats.budgetTotal > 0 ? 'Safe per day' : 'Spent a day'}</small>
                                </span>
                                <span>
                                    <b>{stats.remainingDays} {stats.remainingDays === 1 ? 'day' : 'days'}</b>
                                    <small>Left in {meta.short}</small>
                                </span>
                            </>
                        ) : (
                            <>
                                <span>
                                    <b className={prefs.hideAmounts ? 'f-blur' : ''}>{fmtINR(stats.dailyPace)}</b>
                                    <small>Spent a day</small>
                                </span>
                                <span>
                                    <b className={prefs.hideAmounts ? 'f-blur' : ''}>{fmtINR(stats.total + fixedTotal)}</b>
                                    <small>Incl. fixed bills</small>
                                </span>
                                <span>
                                    <b>{meta.days} days</b>
                                    <small>In {meta.short}</small>
                                </span>
                            </>
                        )}
                    </button>

                    {stats.bigOneOffs.length > 0 && (
                        <div className="f-outlier-line">
                            <span>
                                {stats.bigOneOffs.length} big {stats.bigOneOffs.length === 1 ? 'one-off' : 'one-offs'} (
                                <span className={prefs.hideAmounts ? 'f-blur' : ''}>{fmtINR(stats.bigSum)}</span>)
                                {' '}{prefs.includeOutliersInPace ? 'included in' : 'excluded from'} daily pace
                            </span>
                            <button
                                type="button"
                                className="f-link-inline"
                                onClick={() => updatePrefs({ includeOutliersInPace: !prefs.includeOutliersInPace })}
                            >
                                {prefs.includeOutliersInPace ? 'Exclude' : 'Include'}
                            </button>
                        </div>
                    )}

                    {/* Soft Band 1: Multiple Budgets (Needs, Wants, etc.) + Fixed bills */}
                    <section className="f-band" aria-label="Budgets">
                        <div className="f-band-head">
                            <h2 className="f-sec-title">Budgets</h2>
                            <button
                                type="button"
                                className="f-link-inline"
                                onClick={() => setSheet({ name: 'budgetForm', budget: null })}
                            >
                                + Add budget
                            </button>
                        </div>

                        <ul className="f-list">
                            {budgets.length === 0 ? (
                                <li className="f-row" style={{ padding: '8px 0' }}>
                                    <span style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
                                        No budgets set yet.{' '}
                                        <button type="button" className="f-link-inline" onClick={handleAddNeedsAndWants}>
                                            Add Needs &amp; Wants
                                        </button>
                                    </span>
                                </li>
                            ) : (
                                budgets.map((b, idx) => {
                                    const spent = stats.expenses
                                        .filter((t) => txMatchesBudget(t, b, categories))
                                        .reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
                                    const limit = parseFloat(b.amount) || 0;
                                    const rem = limit - spent;
                                    const over = limit > 0 && rem < 0;
                                    const pct = limit > 0 ? Math.min(100, (spent / limit) * 100) : 0;
                                    const color = b.color || FINANCE_PALETTE[idx % FINANCE_PALETTE.length];
                                    const linkedNames = (b.category_ids || [])
                                        .map((cid) => categories.find((c) => c.id === cid)?.name?.split(' ')[0])
                                        .filter(Boolean)
                                        .join(', ');

                                    return (
                                        <li key={b.id} className="f-row">
                                            <button
                                                type="button"
                                                className="f-row-btn"
                                                onClick={() => setSheet({ name: 'budgetForm', budget: b })}
                                            >
                                                <span className="f-row-main">
                                                    <span className="f-row-title-line">
                                                        <i className="f-dot" style={{ background: color }} />
                                                        <span className="f-row-title">{b.name}</span>
                                                    </span>
                                                    <span className="f-row-bar">
                                                        <span style={{ width: `${pct}%`, background: over ? 'var(--f-over)' : color }} />
                                                    </span>
                                                    <span className="f-row-sub">
                                                        {linkedNames || 'All daily expenses'}
                                                    </span>
                                                </span>
                                                <span className={`f-row-end ${prefs.hideAmounts ? 'f-blur' : ''}`}>
                                                    <b className={over ? 'is-over' : ''}>
                                                        {over ? `${fmtINR(Math.abs(rem))} over` : `${fmtINR(rem)} left`}
                                                    </b>
                                                    <small>of {fmtINR(limit)}</small>
                                                </span>
                                            </button>
                                        </li>
                                    );
                                })
                            )}

                            <li className="f-row">
                                <button
                                    type="button"
                                    className="f-row-btn"
                                    onClick={() => setSheet({ name: 'recurring' })}
                                >
                                    <span className="f-row-main">
                                        <span className="f-row-title is-soft">Fixed bills &amp; subscriptions</span>
                                        <span className="f-row-sub">{activeBillsCount} monthly · tracked separately</span>
                                    </span>
                                    <span className="f-row-end-inline">
                                        <span className={prefs.hideAmounts ? 'f-blur' : ''}>{fmtINR(fixedTotal)}</span>
                                        <ChevronRight size={16} />
                                    </span>
                                </button>
                            </li>
                        </ul>
                    </section>

                    {/* Soft Band 2: Activity (single clean Show/Hide toggle + Search all) */}
                    <section className="f-band" aria-label="Activity">
                        <div className="f-band-head">
                            <h2 className="f-sec-title">
                                {meta.isCurrent && !isExpanded ? 'Today' : `${meta.label} activity`}
                            </h2>
                            <button type="button" className="f-link-inline" onClick={openSearch}>
                                Search all
                            </button>
                        </div>

                        {loadingMonth && monthRows.length === 0 ? (
                            <p style={{ margin: '12px 0', fontSize: 13.5, color: 'var(--text-muted)', textAlign: 'center' }}>
                                Loading {meta.label}…
                            </p>
                        ) : shownTxs.length === 0 ? (
                            <div style={{ padding: '10px 0 4px', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 10 }}>
                                <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-muted)' }}>
                                    {stats.expenses.length === 0
                                        ? `No expenses logged in ${meta.label}.`
                                        : meta.isCurrent
                                            ? 'Nothing spent today yet.'
                                            : `${meta.label} has ${stats.expenses.length} ${stats.expenses.length === 1 ? 'entry' : 'entries'} — not shown until you open them.`}
                                </p>
                                {stats.expenses.length > 0 && (
                                    <button
                                        type="button"
                                        className="f-btn is-soft is-wide"
                                        onClick={() => setExpandedMonths((m) => ({ ...m, [monthKey]: true }))}
                                    >
                                        {meta.isCurrent
                                            ? `Show earlier in ${meta.label} (${hiddenCount})`
                                            : `Show ${meta.label} activity (${stats.expenses.length})`}
                                    </button>
                                )}
                            </div>
                        ) : (
                            <>
                                {groups.map((g) => (
                                    <div key={g.title}>
                                        {(isExpanded || !meta.isCurrent) && (
                                            <div className="f-group-head">
                                                <span>{g.title}</span>
                                                <span className={prefs.hideAmounts ? 'f-blur' : ''}>{fmtINR(g.total)}</span>
                                            </div>
                                        )}
                                        <ul className="f-list">
                                            {g.items.map(renderTxRow)}
                                        </ul>
                                    </div>
                                ))}

                                {hiddenCount > 0 ? (
                                    <div className="f-activity-footer">
                                        <button
                                            type="button"
                                            className="f-btn is-soft is-wide"
                                            onClick={() => setExpandedMonths((m) => ({ ...m, [monthKey]: true }))}
                                        >
                                            Show earlier in {meta.label} ({hiddenCount})
                                        </button>
                                    </div>
                                ) : isExpanded ? (
                                    <div className="f-activity-footer">
                                        <button
                                            type="button"
                                            className="f-activity-hide"
                                            onClick={() => setExpandedMonths((m) => ({ ...m, [monthKey]: false }))}
                                        >
                                            {meta.isCurrent ? 'Show today only' : `Hide ${meta.label} activity`}
                                        </button>
                                    </div>
                                ) : null}
                            </>
                        )}
                    </section>
                </>
            )}

            {/* Sheets */}
            <SearchExpensesSheet
                isOpen={sheet?.name === 'search'}
                onClose={closeSheet}
                todayStr={todayStr}
                categories={categories}
                subcategories={subcategories}
                hideAmounts={prefs.hideAmounts}
                outlierThreshold={prefs.outlierThreshold}
                onSearch={searchExpenses}
                onEditExpense={openEditExpense}
            />

            <BudgetBreakdownSheet
                isOpen={sheet?.name === 'breakdown'}
                onClose={closeSheet}
                stats={stats}
                fixedTotal={fixedTotal}
                outlierThreshold={prefs.outlierThreshold}
                includeOutliersInPace={prefs.includeOutliersInPace}
                hideAmounts={prefs.hideAmounts}
                onOpenSettings={openSettings}
            />

            <BudgetFormSheet
                isOpen={sheet?.name === 'budgetForm'}
                onClose={closeSheet}
                budget={sheet?.budget || null}
                categories={categories}
                canDelete={budgets.length > 0}
                onSave={handleSaveBudget}
                onDelete={deleteBudget}
            />

            <RecurringBillsSheet
                isOpen={sheet?.name === 'recurring'}
                onClose={closeSheet}
                bills={recurringBills}
                hideAmounts={prefs.hideAmounts}
                onAdd={handleAddRecurring}
                onToggleActive={(id, active) => updateRecurring(id, { is_active: active })}
                onDelete={(id) => removeRecurring(id)}
            />

            <ExpenseFormSheet
                isOpen={sheet?.name === 'expense'}
                onClose={closeSheet}
                expense={sheet?.expense || null}
                todayStr={todayStr}
                defaultDateStr={defaultAddDate}
                categories={categories}
                subcategories={subcategories}
                onAddCategory={handleAddCategory}
                onAddSubcategory={addSubcategory}
                onSave={handleSaveExpense}
                onDelete={deleteExpense}
            />

            <SettingsSheet
                isOpen={sheet?.name === 'settings'}
                onClose={closeSheet}
                categories={categories}
                subcategories={subcategories}
                outlierThreshold={prefs.outlierThreshold}
                hideAmounts={prefs.hideAmounts}
                onChangeThreshold={(val) => updatePrefs({ outlierThreshold: val })}
                onToggleHideAmounts={() => updatePrefs({ hideAmounts: !prefs.hideAmounts })}
                onAddCategory={handleAddCategory}
                onUpdateCategory={(id, updates) => updateCard(id, updates)}
                onDeleteCategory={handleDeleteCategory}
                onAddSubcategory={addSubcategory}
                onDeleteSubcategory={removeSubcategory}
            />
        </div>
    );
};

export default Finances;
