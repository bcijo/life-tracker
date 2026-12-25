import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X, Trash2 } from 'lucide-react';
import Modal from '../Modal';
import {
    FINANCE_PALETTE,
    buildRecentMonthKeys,
    fmtINR,
    formatShortDate,
    formatSplitDescription,
    getCategoryForTx,
    getMonthMeta,
    isRecurringTransaction,
    parseSplitDescription,
    resolveFinanceColor,
    sanitizeDecimal,
    sanitizeInt,
    toLocalDateStr,
} from '../../lib/finances';

const SheetHead = ({ title, onBack }) => (
    <div className="f-sheet-head">
        {onBack && (
            <button type="button" className="f-icon" onClick={onBack} aria-label="Back">
                <ChevronLeft size={21} />
            </button>
        )}
        <h2>{title}</h2>
    </div>
);

const SwatchRow = ({ value, onChange, small = false }) => {
    const resolvedVal = resolveFinanceColor(value);
    return (
        <div className="f-swatches" role="radiogroup" aria-label="Color">
            {FINANCE_PALETTE.map((key) => {
                const bg = resolveFinanceColor(key);
                const on = value === key || resolvedVal === bg;
                return (
                    <button
                        key={key}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        aria-label={`Color ${key}`}
                        className={`f-swatch ${small ? 'is-sm' : ''} ${on ? 'is-on' : ''}`}
                        style={{ background: bg }}
                        onClick={() => onChange(key)}
                    />
                );
            })}
        </div>
    );
};

/** Global all-history search across ANY month and ANY day (queries Supabase only on demand). */
export const SearchExpensesSheet = ({
    isOpen,
    onClose,
    todayStr,
    categories,
    subcategories,
    hideAmounts,
    outlierThreshold,
    onSearch,
    onEditExpense,
}) => {
    const [query, setQuery] = useState('');
    const [monthFilter, setMonthFilter] = useState('all');
    const [exactDate, setExactDate] = useState('');
    const [catId, setCatId] = useState('all');
    const [results, setResults] = useState([]);
    const [searching, setSearching] = useState(false);
    const [err, setErr] = useState('');
    const reqRef = useRef(0);

    const monthKeys = useMemo(() => buildRecentMonthKeys(todayStr.slice(0, 7), 6).reverse(), [todayStr]);
    const hasCriteria = Boolean(query.trim() || monthFilter !== 'all' || exactDate || catId !== 'all');

    useEffect(() => {
        if (!isOpen) return;
        setErr('');
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen || !hasCriteria) {
            setResults([]);
            setSearching(false);
            return undefined;
        }

        const reqId = ++reqRef.current;
        const timer = setTimeout(async () => {
            setSearching(true);
            setErr('');
            try {
                const card = catId !== 'all' ? categories.find((c) => c.id === catId) || null : null;
                const rows = await onSearch({ query, monthFilter, exactDate, card });
                if (reqRef.current === reqId) setResults(rows || []);
            } catch (e) {
                if (reqRef.current === reqId) setErr(e?.message || 'Search failed');
            } finally {
                if (reqRef.current === reqId) setSearching(false);
            }
        }, 220);

        return () => clearTimeout(timer);
    }, [isOpen, hasCriteria, query, monthFilter, exactDate, catId, categories, onSearch]);

    const subMap = useMemo(() => {
        const m = new Map();
        subcategories.forEach((s) => m.set(s.id, s.name));
        return m;
    }, [subcategories]);

    const total = results.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);

    const clearAll = () => {
        setQuery('');
        setMonthFilter('all');
        setExactDate('');
        setCatId('all');
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} maxWidth="500px" fill ariaLabel="Search all expenses">
            <div className="f-sheet" style={{ flex: 1 }}>
                <SheetHead title="Search all expenses" />

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingBottom: 12, borderBottom: '1px solid var(--border-subtle)', flexShrink: 0 }}>
                    <input
                        type="search"
                        className="f-underline-input"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Note or category (e.g. flight, coffee, Blinkit)..."
                        aria-label="Search expenses"
                    />

                    <div className="f-chip-scroll">
                        <button
                            type="button"
                            className={`f-chip ${monthFilter === 'all' && !exactDate ? 'is-on' : ''}`}
                            onClick={() => { setMonthFilter('all'); setExactDate(''); }}
                        >
                            All months
                        </button>
                        {monthKeys.map((mk) => {
                            const m = getMonthMeta(mk, todayStr);
                            return (
                                <button
                                    key={mk}
                                    type="button"
                                    className={`f-chip ${monthFilter === mk && !exactDate ? 'is-on' : ''}`}
                                    onClick={() => { setMonthFilter(mk); setExactDate(''); }}
                                >
                                    {m.short}
                                </button>
                            );
                        })}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--text-muted)' }}>
                            <span>Exact day</span>
                            <input
                                type="date"
                                value={exactDate}
                                max={todayStr}
                                onChange={(e) => {
                                    setExactDate(e.target.value);
                                    if (e.target.value) setMonthFilter('all');
                                }}
                                style={{
                                    background: 'transparent',
                                    border: 'none',
                                    borderBottom: '1px solid var(--surface-input-border)',
                                    color: 'var(--text-primary)',
                                    font: 'inherit',
                                    fontSize: 13.5,
                                    padding: '2px 0',
                                    outline: 'none',
                                }}
                            />
                        </label>
                        {hasCriteria && (
                            <button type="button" className="f-link-inline" onClick={clearAll}>
                                Clear filters
                            </button>
                        )}
                    </div>

                    {categories.length > 0 && (
                        <div className="f-chip-scroll">
                            <button
                                type="button"
                                className={`f-chip ${catId === 'all' ? 'is-on' : ''}`}
                                onClick={() => setCatId('all')}
                            >
                                Any category
                            </button>
                            {categories.map((c) => (
                                <button
                                    key={c.id}
                                    type="button"
                                    className={`f-chip ${catId === c.id ? 'is-on' : ''}`}
                                    onClick={() => setCatId(c.id)}
                                >
                                    {c.name.split(' ')[0]}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                <div className="f-search-scroll">
                    {!hasCriteria ? (
                        <p style={{ margin: '26px 0', textAlign: 'center', fontSize: 13.5, color: 'var(--text-muted)' }}>
                            Type a note, category, or pick any month or exact day to search your entire history.
                        </p>
                    ) : searching ? (
                        <p style={{ margin: '26px 0', textAlign: 'center', fontSize: 13.5, color: 'var(--text-muted)' }}>
                            Searching…
                        </p>
                    ) : err ? (
                        <p className="f-error" style={{ textAlign: 'center', marginTop: 20 }}>{err}</p>
                    ) : results.length === 0 ? (
                        <p style={{ margin: '26px 0', textAlign: 'center', fontSize: 13.5, color: 'var(--text-muted)' }}>
                            No matching expenses found.
                        </p>
                    ) : (
                        <>
                            <div className="f-group-head">
                                <span>{results.length} {results.length === 1 ? 'result' : 'results'}{results.length === 80 ? ' (latest 80)' : ''}</span>
                                <span className={hideAmounts ? 'f-blur' : ''} style={{ color: 'var(--text-primary)' }}>{fmtINR(total)}</span>
                            </div>
                            <ul className="f-list">
                                {results.map((tx) => {
                                    const cat = getCategoryForTx(tx, categories);
                                    const { cleanDesc, splitBetween } = parseSplitDescription(tx.description);
                                    const subName = tx.subcategory_id ? subMap.get(tx.subcategory_id) : '';
                                    const parts = [cat?.name || tx.category || 'Other'];
                                    if (subName) parts.push(subName);
                                    parts.push(formatShortDate(toLocalDateStr(tx.date), true));
                                    if (splitBetween > 1) parts.push(`Between ${splitBetween}`);
                                    if (isRecurringTransaction(tx)) parts.push('Fixed bill');
                                    else if (outlierThreshold > 0 && (parseFloat(tx.amount) || 0) >= outlierThreshold) parts.push('Big one-off');

                                    return (
                                        <li key={tx.id} className="f-row">
                                            <button type="button" className="f-row-btn" onClick={() => onEditExpense(tx)}>
                                                <i className="f-dot" style={{ background: resolveFinanceColor(cat?.color, null) }} />
                                                <span className="f-row-main">
                                                    <span className="f-row-title" style={{ fontWeight: 500, fontSize: 15 }}>{cleanDesc || tx.description}</span>
                                                    <span className="f-row-sub">{parts.join(' · ')}</span>
                                                </span>
                                                <span className={`f-row-end ${hideAmounts ? 'f-blur' : ''}`}>
                                                    <b>{fmtINR(tx.amount)}</b>
                                                </span>
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        </>
                    )}
                </div>
            </div>
        </Modal>
    );
};

/** Breakdown sheet opened by tapping the hero figure or 3-column strip. */
export const BudgetBreakdownSheet = ({
    isOpen,
    onClose,
    stats,
    fixedTotal,
    outlierThreshold,
    includeOutliersInPace,
    hideAmounts,
    onOpenSettings,
}) => {
    if (!stats) return null;
    const { meta, total, budgetTotal, left, isOver, dailyPace, safePerDay } = stats;

    return (
        <Modal isOpen={isOpen} onClose={onClose} maxWidth="430px" ariaLabel={`${meta.label} breakdown`}>
            <div className="f-sheet">
                <SheetHead title={`${meta.label} breakdown`} />

                <div style={{ marginBottom: 14 }}>
                    <div
                        className={hideAmounts ? 'f-blur' : ''}
                        style={{
                            fontFamily: 'var(--font-display)',
                            fontSize: 42,
                            fontWeight: 600,
                            lineHeight: 1,
                            color: isOver ? 'var(--f-over)' : 'var(--text-primary)',
                        }}
                    >
                        {fmtINR(meta.isCurrent ? Math.abs(left) : total)}
                    </div>
                    <div style={{ marginTop: 6, fontSize: 14, color: 'var(--text-secondary)' }}>
                        {meta.isCurrent
                            ? (isOver ? 'over your combined monthly budgets' : 'left to spend this month')
                            : `total spent in ${meta.label}`}
                    </div>
                </div>

                <dl className="f-lines">
                    <div>
                        <dt>Combined budgets</dt>
                        <dd className={hideAmounts ? 'f-blur' : ''}>{budgetTotal > 0 ? fmtINR(budgetTotal) : 'Not set'}</dd>
                    </div>
                    <div>
                        <dt>Spent this month (excl. fixed)</dt>
                        <dd className={hideAmounts ? 'f-blur' : ''}>{fmtINR(total)}</dd>
                    </div>
                    <div>
                        <dt>
                            Daily average
                            {!includeOutliersInPace && outlierThreshold > 0 ? ` (excl. ≥${fmtINR(outlierThreshold)})` : ''}
                        </dt>
                        <dd className={hideAmounts ? 'f-blur' : ''}>{fmtINR(dailyPace)}/day</dd>
                    </div>
                    {meta.isCurrent && budgetTotal > 0 && !isOver && (
                        <div>
                            <dt>Safe per day</dt>
                            <dd className={hideAmounts ? 'f-blur' : ''} style={{ color: 'var(--f-good)' }}>{fmtINR(safePerDay)}/day</dd>
                        </div>
                    )}
                    <div>
                        <dt>Fixed bills (separate)</dt>
                        <dd className={hideAmounts ? 'f-blur' : ''}>{fmtINR(fixedTotal)}</dd>
                    </div>
                    <div>
                        <dt style={{ fontWeight: 600, color: 'var(--text-primary)' }}>All money out</dt>
                        <dd className={hideAmounts ? 'f-blur' : ''}>{fmtINR(total + fixedTotal)}</dd>
                    </div>
                </dl>

                <div className="f-actions">
                    <button type="button" className="f-btn is-soft" style={{ flex: 1 }} onClick={onOpenSettings}>
                        Settings &amp; categories
                    </button>
                    <button type="button" className="f-btn is-outline" onClick={onClose}>
                        Done
                    </button>
                </div>
            </div>
        </Modal>
    );
};

/** Create or edit a named budget (e.g. Needs, Wants, Travel). No autofocus blinker or ▲/▼ arrows. */
export const BudgetFormSheet = ({
    isOpen,
    onClose,
    budget,
    categories,
    canDelete,
    onSave,
    onDelete,
}) => {
    const [name, setName] = useState('');
    const [amount, setAmount] = useState('');
    const [color, setColor] = useState(FINANCE_PALETTE[0]);
    const [selectedCats, setSelectedCats] = useState([]);

    useEffect(() => {
        if (!isOpen) return;
        if (budget) {
            setName(budget.name || '');
            setAmount(budget.amount ? String(budget.amount) : '');
            setColor(budget.color || FINANCE_PALETTE[0]);
            setSelectedCats(Array.isArray(budget.category_ids) ? budget.category_ids : []);
        } else {
            setName('');
            setAmount('');
            setColor(FINANCE_PALETTE[0]);
            setSelectedCats([]);
        }
    }, [isOpen, budget]);

    const toggleCat = (id) => {
        setSelectedCats((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        const num = parseFloat(amount);
        if (!name.trim() || !num || num <= 0) return;
        onSave({ id: budget?.id || null, name: name.trim(), amount: num, categoryIds: selectedCats, color });
        onClose();
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} maxWidth="440px" ariaLabel={budget ? 'Edit budget' : 'New budget'}>
            <form className="f-sheet" onSubmit={handleSubmit}>
                <SheetHead title={budget ? 'Edit budget' : 'New budget'} />

                <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                    <div>
                        <label className="f-field-label" htmlFor="f-budget-name">Budget name</label>
                        <input
                            id="f-budget-name"
                            type="text"
                            className="f-underline-input"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="e.g. Needs, Wants, Travel"
                            required
                        />
                    </div>

                    <div>
                        <label className="f-field-label" htmlFor="f-budget-amt">Monthly limit (₹)</label>
                        <input
                            id="f-budget-amt"
                            type="text"
                            inputMode="decimal"
                            className="f-underline-input"
                            style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 600 }}
                            value={amount}
                            onChange={(e) => setAmount(sanitizeDecimal(e.target.value))}
                            placeholder="15000"
                            autoComplete="off"
                            required
                        />
                    </div>

                    <div>
                        <span className="f-field-label">Color dot</span>
                        <SwatchRow value={color} onChange={setColor} />
                    </div>

                    {categories.length > 0 && (
                        <div>
                            <span className="f-field-label">Included categories</span>
                            <div className="f-chip-wrap">
                                {categories.map((c) => (
                                    <button
                                        key={c.id}
                                        type="button"
                                        className={`f-chip ${selectedCats.includes(c.id) ? 'is-on' : ''}`}
                                        onClick={() => toggleCat(c.id)}
                                    >
                                        {c.name}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                <div className="f-actions">
                    {budget && canDelete && (
                        <button
                            type="button"
                            className="f-btn is-danger"
                            onClick={() => { onDelete(budget.id); onClose(); }}
                        >
                            Delete
                        </button>
                    )}
                    <button type="submit" className="f-btn" style={{ flex: 1 }}>
                        {budget ? 'Save budget' : 'Create budget'}
                    </button>
                </div>
            </form>
        </Modal>
    );
};

/** Fixed bills & subscriptions sheet (kept separate from daily budget). */
export const RecurringBillsSheet = ({
    isOpen,
    onClose,
    bills,
    hideAmounts,
    onAdd,
    onToggleActive,
    onDelete,
}) => {
    const [name, setName] = useState('');
    const [amount, setAmount] = useState('');
    const [day, setDay] = useState('1');

    const total = bills.filter((b) => b.is_active !== false).reduce((s, b) => s + (parseFloat(b.amount) || 0), 0);

    const handleAdd = async (e) => {
        e.preventDefault();
        const num = parseFloat(amount);
        if (!name.trim() || !num || num <= 0) return;
        const dom = Math.min(31, Math.max(1, parseInt(day, 10) || 1));
        await onAdd(name.trim(), num, dom);
        setName('');
        setAmount('');
        setDay('1');
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} maxWidth="440px" ariaLabel="Fixed bills">
            <div className="f-sheet">
                <SheetHead title="Fixed bills" />

                <p style={{ margin: '0 0 12px', fontSize: 13.5, color: 'var(--text-secondary)' }}>
                    Total:{' '}
                    <strong className={hideAmounts ? 'f-blur' : ''} style={{ color: 'var(--text-primary)' }}>
                        {fmtINR(total)}/month
                    </strong>
                    . Tracked separately from daily spending.
                </p>

                {bills.length === 0 ? (
                    <p style={{ margin: '10px 0', fontSize: 13.5, color: 'var(--text-muted)' }}>
                        No fixed bills yet. Add rent, Wi-Fi, or subscriptions below.
                    </p>
                ) : (
                    <ul className="f-list">
                        {bills.map((b) => {
                            const active = b.is_active !== false;
                            return (
                                <li key={b.id} className="f-row" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                    <button
                                        type="button"
                                        className="f-row-btn"
                                        style={{ flex: 1, opacity: active ? 1 : 0.45 }}
                                        onClick={() => onToggleActive(b.id, !active)}
                                    >
                                        <span className="f-row-main">
                                            <span className="f-row-title" style={{ fontSize: 15 }}>{b.name}</span>
                                            <span className="f-row-sub">Day {b.day_of_month || 1} · {active ? 'Active' : 'Paused'}</span>
                                        </span>
                                        <span className={`f-row-end ${hideAmounts ? 'f-blur' : ''}`}>
                                            <b>{fmtINR(b.amount)}</b>
                                        </span>
                                    </button>
                                    <button
                                        type="button"
                                        className="f-icon"
                                        style={{ width: 32, height: 32 }}
                                        aria-label={`Remove ${b.name}`}
                                        onClick={() => onDelete(b.id)}
                                    >
                                        <Trash2 size={15} />
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                )}

                <form
                    onSubmit={handleAdd}
                    style={{
                        marginTop: 14,
                        paddingTop: 14,
                        borderTop: '1px solid var(--border-subtle)',
                        display: 'grid',
                        gridTemplateColumns: '1fr 84px 52px auto',
                        gap: 8,
                        alignItems: 'end',
                    }}
                >
                    <input
                        type="text"
                        className="f-underline-input"
                        style={{ fontSize: 14.5 }}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Add bill (e.g. Wi-Fi)"
                        required
                    />
                    <input
                        type="text"
                        inputMode="decimal"
                        className="f-underline-input"
                        style={{ fontSize: 14.5, textAlign: 'right' }}
                        value={amount}
                        onChange={(e) => setAmount(sanitizeDecimal(e.target.value))}
                        placeholder="₹"
                        autoComplete="off"
                        required
                    />
                    <input
                        type="text"
                        inputMode="numeric"
                        className="f-underline-input"
                        style={{ fontSize: 14.5, textAlign: 'center' }}
                        value={day}
                        onChange={(e) => setDay(sanitizeInt(e.target.value).slice(0, 2))}
                        placeholder="Day"
                        aria-label="Day of month"
                    />
                    <button type="submit" className="f-btn is-soft" style={{ minHeight: 38, padding: '0 14px' }}>
                        Add
                    </button>
                </form>
            </div>
        </Modal>
    );
};

/** Add / Edit expense sheet: no autofocus blinker, no ▲/▼ arrows, natural split chips, inline + New category & + Sub. */
export const ExpenseFormSheet = ({
    isOpen,
    onClose,
    expense,
    todayStr,
    defaultDateStr,
    categories,
    subcategories,
    onAddCategory,
    onAddSubcategory,
    onSave,
    onDelete,
}) => {
    const [amount, setAmount] = useState('');
    const [desc, setDesc] = useState('');
    const [catId, setCatId] = useState('');
    const [subId, setSubId] = useState('');
    const [splitMode, setSplitMode] = useState('1'); // '1' | '2' | '3' | '4' | 'custom'
    const [customSplit, setCustomSplit] = useState('');
    const [dateStr, setDateStr] = useState(defaultDateStr || todayStr);
    const [showNewCat, setShowNewCat] = useState(false);
    const [newCatName, setNewCatName] = useState('');
    const [newCatColor, setNewCatColor] = useState(FINANCE_PALETTE[3]);
    const [showNewSub, setShowNewSub] = useState(false);
    const [newSubName, setNewSubName] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!isOpen) return;
        setError('');
        setShowNewCat(false);
        setShowNewSub(false);
        setNewCatName('');
        setNewSubName('');

        if (expense) {
            const { cleanDesc, splitBetween } = parseSplitDescription(expense.description);
            const matchedCat = getCategoryForTx(expense, categories);
            setAmount(expense.amount != null ? String(expense.amount) : '');
            setDesc(cleanDesc);
            setCatId(matchedCat?.id || categories[0]?.id || '');
            setSubId(expense.subcategory_id || '');
            setSplitMode(splitBetween <= 4 ? String(splitBetween) : 'custom');
            setCustomSplit(splitBetween > 4 ? String(splitBetween) : '');
            setDateStr(toLocalDateStr(expense.date) || todayStr);
        } else {
            setAmount('');
            setDesc('');
            setCatId(categories[0]?.id || '');
            setSubId('');
            setSplitMode('1');
            setCustomSplit('');
            setDateStr(defaultDateStr || todayStr);
        }
    }, [isOpen, expense, categories, defaultDateStr, todayStr]);

    const selectedCat = categories.find((c) => c.id === catId) || categories[0] || null;
    const catSubs = useMemo(
        () => (selectedCat ? subcategories.filter((s) => s.card_id === selectedCat.id) : []),
        [selectedCat, subcategories],
    );

    const people = splitMode === 'custom'
        ? Math.max(1, parseInt(customSplit, 10) || 1)
        : Math.max(1, parseInt(splitMode, 10) || 1);
    const rawTotal = parseFloat(amount) || 0;
    const sharePreview = people > 1 && rawTotal > 0 ? `${fmtINR(rawTotal / people)} each` : '';

    const handleCreateCat = async () => {
        const trimmed = newCatName.trim();
        if (!trimmed) return;
        const res = await onAddCategory(trimmed, newCatColor);
        const created = res?.data || res;
        if (created?.id) {
            setCatId(created.id);
            setSubId('');
        }
        setNewCatName('');
        setShowNewCat(false);
    };

    const handleCreateSub = async () => {
        const trimmed = newSubName.trim();
        if (!trimmed || !selectedCat?.id) return;
        const created = await onAddSubcategory(selectedCat.id, trimmed);
        if (created?.id) setSubId(created.id);
        setNewSubName('');
        setShowNewSub(false);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (rawTotal <= 0 || saving) {
            if (rawTotal <= 0) setError('Enter an amount greater than 0.');
            return;
        }
        setSaving(true);
        setError('');
        try {
            const shareAmt = Math.round((rawTotal / people) * 100) / 100;
            const finalDesc = formatSplitDescription(desc.trim() || selectedCat?.name || 'Expense', people, rawTotal);
            const legacyCat = selectedCat?.category_ids?.[0] || selectedCat?.name?.toLowerCase() || 'general';
            const res = await onSave({
                id: expense?.id || null,
                amount: shareAmt,
                description: finalDesc,
                category: legacyCat,
                cardId: selectedCat?.id || null,
                subcategoryId: subId || null,
                dateStr: dateStr || todayStr,
            });
            if (res?.error) {
                setError(res.error);
                return;
            }
            onClose();
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} maxWidth="450px" ariaLabel={expense ? 'Edit expense' : 'Add expense'}>
            <form className="f-sheet" onSubmit={handleSubmit}>
                <SheetHead title={expense ? 'Edit expense' : 'Add expense'} />

                {/* Hero amount: NO autofocus blinker, NO browser ▲/▼ arrows */}
                <div className="f-amount-box">
                    <div className="f-amount-line">
                        <span className="f-amount-curr">₹</span>
                        <input
                            type="text"
                            inputMode="decimal"
                            className="f-amount-input"
                            value={amount}
                            onChange={(e) => setAmount(sanitizeDecimal(e.target.value))}
                            placeholder="0"
                            autoComplete="off"
                            aria-label="Amount in rupees"
                        />
                    </div>
                    <div className="f-share-note">{sharePreview}</div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div>
                        <label className="f-field-label" htmlFor="f-tx-desc">What was it for?</label>
                        <input
                            id="f-tx-desc"
                            type="text"
                            className="f-underline-input"
                            value={desc}
                            onChange={(e) => setDesc(e.target.value)}
                            placeholder="Coffee, groceries, Uber..."
                            required
                        />
                    </div>

                    <div>
                        <span className="f-field-label">Category</span>
                        <div className="f-chip-wrap">
                            {categories.map((c) => (
                                <button
                                    key={c.id}
                                    type="button"
                                    className={`f-chip ${selectedCat?.id === c.id ? 'is-on' : ''}`}
                                    onClick={() => { setCatId(c.id); setSubId(''); setShowNewCat(false); setShowNewSub(false); }}
                                >
                                    {c.name}
                                </button>
                            ))}
                            <button
                                type="button"
                                className="f-chip is-dashed"
                                onClick={() => setShowNewCat((v) => !v)}
                            >
                                + New
                            </button>
                        </div>

                        {showNewCat && (
                            <div className="f-inline-box">
                                <input
                                    type="text"
                                    className="f-underline-input"
                                    style={{ fontSize: 14.5, padding: '4px 0' }}
                                    value={newCatName}
                                    onChange={(e) => setNewCatName(e.target.value)}
                                    placeholder="Category name (e.g. Pets)"
                                />
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                                    <SwatchRow value={newCatColor} onChange={setNewCatColor} small />
                                    <button type="button" className="f-btn is-soft" style={{ minHeight: 36, padding: '0 14px', fontSize: 13 }} onClick={handleCreateCat}>
                                        Create
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>

                    {selectedCat && (
                        <div>
                            <span className="f-field-label">Subcategory (optional)</span>
                            <div className="f-chip-wrap">
                                <button
                                    type="button"
                                    className={`f-chip ${!subId ? 'is-on' : ''}`}
                                    onClick={() => setSubId('')}
                                >
                                    None
                                </button>
                                {catSubs.map((s) => (
                                    <button
                                        key={s.id}
                                        type="button"
                                        className={`f-chip ${subId === s.id ? 'is-on' : ''}`}
                                        onClick={() => setSubId(s.id)}
                                    >
                                        {s.name}
                                    </button>
                                ))}
                                <button
                                    type="button"
                                    className="f-chip is-dashed"
                                    onClick={() => setShowNewSub((v) => !v)}
                                >
                                    + Sub
                                </button>
                            </div>

                            {showNewSub && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 }}>
                                    <input
                                        type="text"
                                        className="f-underline-input"
                                        style={{ fontSize: 14.5, padding: '4px 0', flex: 1 }}
                                        value={newSubName}
                                        onChange={(e) => setNewSubName(e.target.value)}
                                        placeholder="New subcategory (e.g. Tea)"
                                    />
                                    <button type="button" className="f-btn is-soft" style={{ minHeight: 36, padding: '0 14px', fontSize: 13 }} onClick={handleCreateSub}>
                                        Add
                                    </button>
                                </div>
                            )}
                        </div>
                    )}

                    <div>
                        <span className="f-field-label">Split</span>
                        <div className="f-chip-wrap">
                            {[['1', 'Just me'], ['2', 'Between 2'], ['3', 'Between 3'], ['4', 'Between 4'], ['custom', 'Custom']].map(([val, label]) => (
                                <button
                                    key={val}
                                    type="button"
                                    className={`f-chip ${splitMode === val ? 'is-on' : ''}`}
                                    onClick={() => setSplitMode(val)}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                        {splitMode === 'custom' && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10 }}>
                                <span style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>Between</span>
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    className="f-underline-input"
                                    style={{ width: 68, textAlign: 'center', padding: '4px 0', fontSize: 15 }}
                                    value={customSplit}
                                    onChange={(e) => setCustomSplit(sanitizeInt(e.target.value).slice(0, 3))}
                                    placeholder="5"
                                    aria-label="Number of people"
                                />
                                <span style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>people</span>
                            </div>
                        )}
                    </div>

                    <div>
                        <label className="f-field-label" htmlFor="f-tx-date">Date</label>
                        <input
                            id="f-tx-date"
                            type="date"
                            className="f-underline-input"
                            style={{ fontSize: 14.5 }}
                            value={dateStr}
                            max={todayStr}
                            onChange={(e) => setDateStr(e.target.value)}
                        />
                    </div>
                </div>

                {error && <p className="f-error">{error}</p>}

                <div className="f-actions">
                    {expense && (
                        <button
                            type="button"
                            className="f-btn is-danger"
                            disabled={saving}
                            onClick={async () => {
                                setSaving(true);
                                const res = await onDelete(expense.id);
                                setSaving(false);
                                if (!res?.error) onClose();
                                else setError(res.error);
                            }}
                        >
                            Delete
                        </button>
                    )}
                    <button type="submit" className="f-btn" style={{ flex: 1 }} disabled={saving}>
                        {saving ? 'Saving…' : expense ? 'Save changes' : 'Add expense'}
                    </button>
                </div>
            </form>
        </Modal>
    );
};

/** Settings sheet with nested Category & Subcategory editor. */
export const SettingsSheet = ({
    isOpen,
    onClose,
    categories,
    subcategories,
    outlierThreshold,
    hideAmounts,
    onChangeThreshold,
    onToggleHideAmounts,
    onAddCategory,
    onUpdateCategory,
    onDeleteCategory,
    onAddSubcategory,
    onDeleteSubcategory,
}) => {
    const [editingCatId, setEditingCatId] = useState(null);
    const [showNewCat, setShowNewCat] = useState(false);
    const [newCatName, setNewCatName] = useState('');
    const [newCatColor, setNewCatColor] = useState(FINANCE_PALETTE[3]);

    // Inside EditCategory view
    const [editName, setEditName] = useState('');
    const [editColor, setEditColor] = useState(FINANCE_PALETTE[0]);
    const [newSubName, setNewSubName] = useState('');

    useEffect(() => {
        if (!isOpen) {
            setEditingCatId(null);
            setShowNewCat(false);
            setNewCatName('');
            setNewSubName('');
        }
    }, [isOpen]);

    const activeCat = useMemo(
        () => (editingCatId ? categories.find((c) => c.id === editingCatId) || null : null),
        [editingCatId, categories],
    );

    useEffect(() => {
        if (activeCat) {
            setEditName(activeCat.name || '');
            setEditColor(activeCat.color || FINANCE_PALETTE[0]);
            setNewSubName('');
        }
    }, [activeCat]);

    const handleCreateCat = async (e) => {
        e.preventDefault();
        const trimmed = newCatName.trim();
        if (!trimmed) return;
        const res = await onAddCategory(trimmed, newCatColor);
        const created = res?.data || res;
        setNewCatName('');
        setShowNewCat(false);
        if (created?.id) setEditingCatId(created.id); // Jump right into subcategory view
    };

    const handleSaveCatAndBack = async () => {
        if (activeCat) {
            const trimmed = editName.trim();
            if (trimmed && (trimmed !== activeCat.name || editColor !== activeCat.color)) {
                await onUpdateCategory(activeCat.id, { name: trimmed, color: editColor });
            }
        }
        setEditingCatId(null);
    };

    const handleAddSub = async (e) => {
        e.preventDefault();
        if (!activeCat || !newSubName.trim()) return;
        await onAddSubcategory(activeCat.id, newSubName.trim());
        setNewSubName('');
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} maxWidth="440px" ariaLabel={activeCat ? activeCat.name : 'Settings'}>
            {activeCat ? (
                <div className="f-sheet">
                    <SheetHead title={activeCat.name} onBack={handleSaveCatAndBack} />

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                        <div>
                            <label className="f-field-label" htmlFor="f-edit-cat-name">Category name</label>
                            <input
                                id="f-edit-cat-name"
                                type="text"
                                className="f-underline-input"
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                            />
                        </div>

                        <div>
                            <span className="f-field-label">Color dot</span>
                            <SwatchRow
                                value={editColor}
                                onChange={(hex) => {
                                    setEditColor(hex);
                                    onUpdateCategory(activeCat.id, { color: hex });
                                }}
                            />
                        </div>

                        <div>
                            {(() => {
                                const subs = subcategories.filter((s) => s.card_id === activeCat.id);
                                return (
                                    <>
                                        <span className="f-sec-title" style={{ display: 'block', marginBottom: 6 }}>
                                            Subcategories ({subs.length})
                                        </span>
                                        {subs.length === 0 ? (
                                            <p style={{ margin: '6px 0', fontSize: 13.5, color: 'var(--text-muted)' }}>
                                                No subcategories yet. Add one below.
                                            </p>
                                        ) : (
                                            <ul className="f-list">
                                                {subs.map((s) => (
                                                    <li
                                                        key={s.id}
                                                        className="f-row"
                                                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 0', gap: 8 }}
                                                    >
                                                        <span style={{ fontSize: 14.5 }}>{s.name}</span>
                                                        <button
                                                            type="button"
                                                            className="f-icon"
                                                            style={{ width: 32, height: 32 }}
                                                            aria-label={`Remove ${s.name}`}
                                                            onClick={() => onDeleteSubcategory(s.id)}
                                                        >
                                                            <X size={16} />
                                                        </button>
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                    </>
                                );
                            })()}

                            <form onSubmit={handleAddSub} style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 }}>
                                <input
                                    type="text"
                                    className="f-underline-input"
                                    style={{ fontSize: 14.5, padding: '6px 0', flex: 1 }}
                                    value={newSubName}
                                    onChange={(e) => setNewSubName(e.target.value)}
                                    placeholder="Add subcategory (e.g. Bakery)"
                                    required
                                />
                                <button type="submit" className="f-btn is-soft" style={{ minHeight: 38, padding: '0 16px' }}>
                                    Add
                                </button>
                            </form>
                        </div>
                    </div>

                    <div className="f-actions">
                        {categories.length > 1 && (
                            <button
                                type="button"
                                className="f-btn is-danger"
                                onClick={async () => {
                                    await onDeleteCategory(activeCat.id);
                                    setEditingCatId(null);
                                }}
                            >
                                Delete
                            </button>
                        )}
                        <button type="button" className="f-btn" style={{ flex: 1 }} onClick={handleSaveCatAndBack}>
                            Done
                        </button>
                    </div>
                </div>
            ) : (
                <div className="f-sheet">
                    <SheetHead title="Settings" />

                    <div>
                        <div className="f-band-head" style={{ marginBottom: 4 }}>
                            <span className="f-sec-title">Categories ({categories.length})</span>
                            <button
                                type="button"
                                className="f-link-inline"
                                onClick={() => setShowNewCat((v) => !v)}
                            >
                                {showNewCat ? 'Cancel' : '+ Add category'}
                            </button>
                        </div>
                        <p style={{ margin: '0 0 8px', fontSize: 12.5, color: 'var(--text-muted)' }}>
                            Tap a category to add or remove subcategories.
                        </p>

                        {showNewCat && (
                            <form className="f-inline-box" style={{ marginBottom: 12 }} onSubmit={handleCreateCat}>
                                <input
                                    type="text"
                                    className="f-underline-input"
                                    style={{ fontSize: 14.5, padding: '4px 0' }}
                                    value={newCatName}
                                    onChange={(e) => setNewCatName(e.target.value)}
                                    placeholder="Category name (e.g. Subscriptions)"
                                    required
                                />
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                                    <SwatchRow value={newCatColor} onChange={setNewCatColor} small />
                                    <button type="submit" className="f-btn" style={{ minHeight: 36, padding: '0 14px', fontSize: 13 }}>
                                        Add
                                    </button>
                                </div>
                            </form>
                        )}

                        <ul className="f-list">
                            {categories.map((c) => {
                                const subCount = subcategories.filter((s) => s.card_id === c.id).length;
                                return (
                                    <li key={c.id} className="f-row">
                                        <button
                                            type="button"
                                            className="f-row-btn"
                                            onClick={() => setEditingCatId(c.id)}
                                        >
                                            <i className="f-dot" style={{ background: resolveFinanceColor(c.color, categories.indexOf(c)), width: 10, height: 10 }} />
                                            <span className="f-row-main">
                                                <span className="f-row-title" style={{ fontSize: 15, fontWeight: 500 }}>{c.name}</span>
                                            </span>
                                            <span className="f-row-end-inline" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                                                <span>{subCount} {subCount === 1 ? 'sub' : 'subs'}</span>
                                                <ChevronRight size={16} />
                                            </span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>

                    <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--border-subtle)' }}>
                        <div style={{ fontSize: 15, fontWeight: 600 }}>Ignore big one-offs in daily pace</div>
                        <p style={{ margin: '3px 0 10px', fontSize: 12.5, color: 'var(--text-muted)' }}>
                            Prevents a flight or repair from skewing your normal daily spend.
                        </p>
                        <div className="f-chip-wrap">
                            {[[0, 'Off'], [2000, '≥ ₹2k'], [3000, '≥ ₹3k'], [5000, '≥ ₹5k']].map(([val, lbl]) => (
                                <button
                                    key={val}
                                    type="button"
                                    className={`f-chip ${outlierThreshold === val ? 'is-on' : ''}`}
                                    onClick={() => onChangeThreshold(val)}
                                >
                                    {lbl}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div
                        style={{
                            marginTop: 18,
                            paddingTop: 14,
                            borderTop: '1px solid var(--border-subtle)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 12,
                        }}
                    >
                        <div>
                            <div style={{ fontSize: 15, fontWeight: 600 }}>Hide amounts</div>
                            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Blur figures when checking in public</div>
                        </div>
                        <button
                            type="button"
                            className={`f-chip ${hideAmounts ? 'is-on' : ''}`}
                            onClick={onToggleHideAmounts}
                        >
                            {hideAmounts ? 'Hidden' : 'Visible'}
                        </button>
                    </div>

                    <div className="f-actions">
                        <button type="button" className="f-btn is-wide" onClick={onClose}>
                            Done
                        </button>
                    </div>
                </div>
            )}
        </Modal>
    );
};
