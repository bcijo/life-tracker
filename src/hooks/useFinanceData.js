import { useCallback, useEffect, useRef, useState } from 'react';
import { addDays, subDays, parseISO } from 'date-fns';
import { supabase } from '../lib/supabase';
import {
    buildRecentMonthKeys,
    getMonthMeta,
    isRecurringTransaction,
    localDateToNoonIso,
    toLocalDateStr,
} from '../lib/finances';

const TX_COLS = 'id,amount,description,type,category,card_id,subcategory_id,date,created_at';
const TREND_COLS = 'id,amount,date,category,card_id,description,type';

const getSessionUserId = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user?.id) return session.user.id;
    const { data: { user } } = await supabase.auth.getUser();
    return user?.id || null;
};

// Pad UTC bounds by 1 day on each side so local calendar months in IST (+05:30)
// or other timezones never clip boundary entries, then filter accurately client-side.
const paddedBoundsIso = (startDateStr, endDateStr) => {
    const start = subDays(parseISO(startDateStr), 1);
    const end = addDays(parseISO(endDateStr), 2);
    return {
        fromIso: start.toISOString(),
        toIso: end.toISOString(),
    };
};

const sortDesc = (rows) =>
    [...rows].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.created_at || '').localeCompare(String(a.created_at || '')));

/**
 * Lean, on-demand Finances data hook.
 * Avoids downloading the entire transactions table upfront:
 * - Main view queries only the currently viewed month (cached per monthKey)
 * - Trends queries the 6-month window only when Trends is opened (cached)
 * - Search queries Supabase directly with filters only when the user searches
 * - Subcategories load once lazily when Settings or Add/Edit sheet opens
 */
export default function useFinanceData(monthKey, todayStr) {
    const [monthRows, setMonthRows] = useState([]);
    const [loadingMonth, setLoadingMonth] = useState(true);
    const [monthError, setMonthError] = useState(null);
    const [hasAnyExpense, setHasAnyExpense] = useState(null); // null while unknown

    const [subcategories, setSubcategories] = useState([]);
    const [subsLoaded, setSubsLoaded] = useState(false);

    const [trendsRows, setTrendsRows] = useState([]);
    const [loadingTrends, setLoadingTrends] = useState(false);
    const [trendsError, setTrendsError] = useState(null);

    const userIdRef = useRef(null);
    const monthCacheRef = useRef(new Map());
    const trendsCacheRef = useRef(new Map());
    const subsLoadedRef = useRef(false);
    const activeMonthRef = useRef(monthKey);
    activeMonthRef.current = monthKey;

    const resolveUserId = useCallback(async () => {
        if (userIdRef.current) return userIdRef.current;
        const id = await getSessionUserId();
        userIdRef.current = id;
        return id;
    }, []);

    // Load a single month (cached in memory for instant flipping back & forth)
    const fetchMonth = useCallback(async (targetMonthKey, { force = false } = {}) => {
        if (!force && monthCacheRef.current.has(targetMonthKey)) {
            const cached = monthCacheRef.current.get(targetMonthKey);
            if (activeMonthRef.current === targetMonthKey) {
                setMonthRows(cached);
                setLoadingMonth(false);
                setMonthError(null);
            }
            return cached;
        }

        if (activeMonthRef.current === targetMonthKey) {
            setLoadingMonth(true);
            setMonthError(null);
        }

        try {
            const userId = await resolveUserId();
            if (!userId) {
                if (activeMonthRef.current === targetMonthKey) {
                    setMonthRows([]);
                    setLoadingMonth(false);
                }
                return [];
            }

            const meta = getMonthMeta(targetMonthKey, todayStr);
            const { fromIso, toIso } = paddedBoundsIso(meta.startDateStr, meta.endDateStr);

            const { data, error } = await supabase
                .from('transactions')
                .select(TX_COLS)
                .eq('user_id', userId)
                .eq('type', 'expense')
                .gte('date', fromIso)
                .lte('date', toIso)
                .order('date', { ascending: false });

            if (error) throw error;

            const filtered = sortDesc((data || []).filter((t) => toLocalDateStr(t.date).startsWith(targetMonthKey)));
            monthCacheRef.current.set(targetMonthKey, filtered);

            if (filtered.length > 0) setHasAnyExpense(true);
            if (activeMonthRef.current === targetMonthKey) {
                setMonthRows(filtered);
                setMonthError(null);
            }
            return filtered;
        } catch (err) {
            console.error('Error loading month expenses:', err);
            if (activeMonthRef.current === targetMonthKey) {
                setMonthError(err.message || 'Could not load expenses');
            }
            return [];
        } finally {
            if (activeMonthRef.current === targetMonthKey) {
                setLoadingMonth(false);
            }
        }
    }, [resolveUserId, todayStr]);

    // Initial month load + lightweight head-only check if current month is empty
    useEffect(() => {
        let cancelled = false;
        fetchMonth(monthKey).then(async (rows) => {
            if (cancelled) return;
            if (rows.length > 0) {
                setHasAnyExpense(true);
                return;
            }
            if (hasAnyExpense === null) {
                try {
                    const userId = await resolveUserId();
                    if (!userId || cancelled) return;
                    const { count } = await supabase
                        .from('transactions')
                        .select('id', { count: 'exact', head: true })
                        .eq('user_id', userId)
                        .eq('type', 'expense');
                    if (!cancelled) setHasAnyExpense((count || 0) > 0);
                } catch {
                    if (!cancelled) setHasAnyExpense(false);
                }
            }
        });
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [monthKey, fetchMonth]);

    // Lazy Trends loader (only called when Trends view opens)
    const loadTrends = useCallback(async (endMonthKey, { force = false } = {}) => {
        const cacheKey = `${endMonthKey}:6m`;
        if (!force && trendsCacheRef.current.has(cacheKey)) {
            const cached = trendsCacheRef.current.get(cacheKey);
            setTrendsRows(cached);
            return cached;
        }

        setLoadingTrends(true);
        setTrendsError(null);
        try {
            const userId = await resolveUserId();
            if (!userId) return [];
            const keys = buildRecentMonthKeys(endMonthKey, 6);
            const firstMeta = getMonthMeta(keys[0], todayStr);
            const lastMeta = getMonthMeta(keys[keys.length - 1], todayStr);
            const { fromIso, toIso } = paddedBoundsIso(firstMeta.startDateStr, lastMeta.endDateStr);

            const { data, error } = await supabase
                .from('transactions')
                .select(TREND_COLS)
                .eq('user_id', userId)
                .eq('type', 'expense')
                .gte('date', fromIso)
                .lte('date', toIso)
                .order('date', { ascending: false });

            if (error) throw error;
            const rows = (data || []).filter((t) => {
                const mk = toLocalDateStr(t.date).slice(0, 7);
                return keys.includes(mk) && !isRecurringTransaction(t);
            });
            trendsCacheRef.current.set(cacheKey, rows);
            setTrendsRows(rows);
            return rows;
        } catch (err) {
            console.error('Error loading finance trends:', err);
            setTrendsError(err.message || 'Could not load trends');
            return [];
        } finally {
            setLoadingTrends(false);
        }
    }, [resolveUserId, todayStr]);

    // Global server-side search across ALL months and ANY day
    const searchExpenses = useCallback(async ({ query = '', monthFilter = 'all', exactDate = '', card = null }) => {
        const userId = await resolveUserId();
        if (!userId) return [];

        let q = supabase
            .from('transactions')
            .select(TX_COLS)
            .eq('user_id', userId)
            .eq('type', 'expense')
            .order('date', { ascending: false })
            .limit(80);

        if (exactDate) {
            const { fromIso, toIso } = paddedBoundsIso(exactDate, exactDate);
            q = q.gte('date', fromIso).lte('date', toIso);
        } else if (monthFilter && monthFilter !== 'all') {
            const meta = getMonthMeta(monthFilter, todayStr);
            const { fromIso, toIso } = paddedBoundsIso(meta.startDateStr, meta.endDateStr);
            q = q.gte('date', fromIso).lte('date', toIso);
        }

        const trimmed = query.replace(/[,()*%]/g, ' ').trim();
        if (trimmed) {
            q = q.or(`description.ilike.%${trimmed}%,category.ilike.%${trimmed}%`);
        }

        if (card?.id) {
            const legacyIds = Array.isArray(card.category_ids)
                ? card.category_ids.map((cid) => String(cid || '').trim()).filter(Boolean)
                : [];
            if (legacyIds.length > 0) {
                const ors = [
                    `card_id.eq.${card.id}`,
                    ...legacyIds.map((cid) => `category.eq."${cid.replace(/"/g, '\\"')}"`),
                ];
                q = q.or(ors.join(','));
            } else {
                q = q.eq('card_id', card.id);
            }
        }

        const { data, error } = await q;
        if (error) throw error;

        let rows = data || [];
        if (exactDate) {
            rows = rows.filter((t) => toLocalDateStr(t.date) === exactDate);
        } else if (monthFilter && monthFilter !== 'all') {
            rows = rows.filter((t) => toLocalDateStr(t.date).startsWith(monthFilter));
        }
        return sortDesc(rows);
    }, [resolveUserId, todayStr]);

    // Lazily load all subcategories once when Settings or Add/Edit sheet opens
    const ensureSubcategories = useCallback(async ({ force = false } = {}) => {
        if (subsLoadedRef.current && !force) return subcategories;
        try {
            const { data, error } = await supabase
                .from('expense_subcategories')
                .select('id,card_id,name')
                .order('name');
            if (error) throw error;
            subsLoadedRef.current = true;
            setSubsLoaded(true);
            setSubcategories(data || []);
            return data || [];
        } catch (err) {
            console.error('Error fetching subcategories:', err);
            return [];
        }
    }, [subcategories]);

    const addSubcategory = useCallback(async (cardId, name) => {
        const trimmed = String(name || '').trim();
        if (!cardId || !trimmed) return null;
        try {
            const { data, error } = await supabase
                .from('expense_subcategories')
                .insert([{ card_id: cardId, name: trimmed }])
                .select('id,card_id,name')
                .single();
            if (error) throw error;
            if (data) {
                setSubcategories((cur) => [...cur, data].sort((a, b) => a.name.localeCompare(b.name)));
            }
            return data;
        } catch (err) {
            console.error('Error adding subcategory:', err);
            return null;
        }
    }, []);

    const removeSubcategory = useCallback(async (subId) => {
        if (!subId) return false;
        const prev = subcategories;
        setSubcategories((cur) => cur.filter((s) => s.id !== subId));
        try {
            const { error } = await supabase
                .from('expense_subcategories')
                .delete()
                .eq('id', subId);
            if (error) throw error;
            return true;
        } catch (err) {
            console.error('Error deleting subcategory:', err);
            setSubcategories(prev);
            return false;
        }
    }, [subcategories]);

    // Sync any write cleanly across cached months & trends without refetching all data
    const syncCachesOnInsert = (row) => {
        const mk = toLocalDateStr(row.date).slice(0, 7);
        if (monthCacheRef.current.has(mk)) {
            const next = sortDesc([row, ...monthCacheRef.current.get(mk).filter((r) => r.id !== row.id)]);
            monthCacheRef.current.set(mk, next);
            if (activeMonthRef.current === mk) setMonthRows(next);
        }
        trendsCacheRef.current.clear();
        setHasAnyExpense(true);
    };

    const syncCachesOnUpdate = (id, updatedRow) => {
        const newMk = toLocalDateStr(updatedRow.date).slice(0, 7);
        for (const [mk, list] of monthCacheRef.current.entries()) {
            const had = list.some((r) => r.id === id);
            if (mk === newMk) {
                const next = sortDesc(had ? list.map((r) => (r.id === id ? updatedRow : r)) : [updatedRow, ...list]);
                monthCacheRef.current.set(mk, next);
                if (activeMonthRef.current === mk) setMonthRows(next);
            } else if (had) {
                const next = list.filter((r) => r.id !== id);
                monthCacheRef.current.set(mk, next);
                if (activeMonthRef.current === mk) setMonthRows(next);
            }
        }
        trendsCacheRef.current.clear();
    };

    const syncCachesOnDelete = (id) => {
        for (const [mk, list] of monthCacheRef.current.entries()) {
            if (list.some((r) => r.id === id)) {
                const next = list.filter((r) => r.id !== id);
                monthCacheRef.current.set(mk, next);
                if (activeMonthRef.current === mk) setMonthRows(next);
            }
        }
        trendsCacheRef.current.clear();
    };

    const addExpense = useCallback(async ({ amount, description, category, cardId, subcategoryId, dateStr }) => {
        const userId = await resolveUserId();
        if (!userId) return { data: null, error: 'Not signed in' };

        const payload = {
            user_id: userId,
            amount: parseFloat(amount),
            description,
            type: 'expense',
            category: category || 'general',
            card_id: cardId || null,
            subcategory_id: subcategoryId || null,
            date: localDateToNoonIso(dateStr),
            created_at: new Date().toISOString(),
        };

        const { data, error } = await supabase
            .from('transactions')
            .insert([payload])
            .select(TX_COLS)
            .single();

        if (error) return { data: null, error: error.message };
        if (data) syncCachesOnInsert(data);
        return { data, error: null };
    }, [resolveUserId]);

    const updateExpense = useCallback(async (id, { amount, description, category, cardId, subcategoryId, dateStr }) => {
        const updates = {
            amount: parseFloat(amount),
            description,
            category: category || 'general',
            card_id: cardId || null,
            subcategory_id: subcategoryId || null,
            date: localDateToNoonIso(dateStr),
        };

        const { data, error } = await supabase
            .from('transactions')
            .update(updates)
            .eq('id', id)
            .select(TX_COLS)
            .single();

        if (error) return { data: null, error: error.message };
        if (data) syncCachesOnUpdate(id, data);
        return { data, error: null };
    }, []);

    const deleteExpense = useCallback(async (id) => {
        const { error } = await supabase
            .from('transactions')
            .delete()
            .eq('id', id);

        if (error) return { error: error.message };
        syncCachesOnDelete(id);
        return { error: null };
    }, []);

    return {
        monthRows,
        loadingMonth,
        monthError,
        hasAnyExpense,
        fetchMonth,
        trendsRows,
        loadingTrends,
        trendsError,
        loadTrends,
        searchExpenses,
        subcategories,
        subsLoaded,
        ensureSubcategories,
        addSubcategory,
        removeSubcategory,
        addExpense,
        updateExpense,
        deleteExpense,
    };
}
