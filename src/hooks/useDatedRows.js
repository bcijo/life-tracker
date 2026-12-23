import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';

const MISSING_TABLE = ['PGRST205', '42P01'];

/**
 * Rows a person has at most one of per day (plans, InBody scans), newest first.
 *
 * Changes are kept on this device first and marked `unsynced` until Supabase
 * has them, so this also works offline and before the table has been created.
 * `config` is { table, dateColumn, columns } and must not change between renders.
 */
export default function useDatedRows(config) {
    const { table, dateColumn, columns } = config;
    const cacheKey = `supa_cache_${table}`;
    const newestFirst = (rows) => [...rows].sort((a, b) => b[dateColumn].localeCompare(a[dateColumn]));

    const [rows, setRows] = useState(() => {
        try { return newestFirst(JSON.parse(localStorage.getItem(cacheKey)) || []); } catch { return []; }
    });
    const latest = useRef(rows);
    const saving = useRef(Promise.resolve()); // changes reach Supabase in the order they were made
    const removed = useRef(new Set()); // so a slow first load can't bring a removed row back

    const write = useCallback((next) => {
        latest.current = newestFirst(next);
        setRows(latest.current);
        try { localStorage.setItem(cacheKey, JSON.stringify(latest.current)); } catch { /* storage is full or blocked */ }
        // newestFirst only depends on the config
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cacheKey]);

    const upsert = useCallback((row, userId) => supabase.from(table).upsert([{
        user_id: userId,
        [dateColumn]: row[dateColumn],
        ...Object.fromEntries(columns.map((c) => [c, row[c] ?? null])),
        updated_at: new Date().toISOString(),
    }], { onConflict: `user_id,${dateColumn}` }), [table, dateColumn, columns]);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const { data: { session } } = await supabase.auth.getSession();
                const userId = session?.user?.id;
                if (!userId || cancelled) return;
                // Someone else may have used the app on this device before
                write(latest.current.filter((r) => !r.user_id || r.user_id === userId));
                const { data, error } = await supabase.from(table).select('*').eq('user_id', userId).order(dateColumn, { ascending: false });
                if (error || !Array.isArray(data) || cancelled) return; // not set up yet, or offline: keep what's on this device
                const waiting = latest.current.filter((r) => r.unsynced);
                const skip = new Set([...waiting.map((r) => r[dateColumn]), ...removed.current]);
                write([...waiting, ...data.filter((r) => !skip.has(r[dateColumn]))]);
                for (const row of waiting) {
                    // eslint-disable-next-line no-await-in-loop
                    const { error: failed } = await upsert(row, userId);
                    if (!failed && !cancelled) write(latest.current.map((r) => (r === row ? { ...r, unsynced: false } : r)));
                }
            } catch (err) {
                console.warn(`[${table}] Using what's on this device:`, err.message);
            }
        })();
        return () => { cancelled = true; };
    }, [write, upsert, table, dateColumn]);

    /**
     * Saves a row, replacing the one for the same day. `make` gets the rows as
     * they are at that moment, so quick edits build on one another.
     */
    const save = useCallback(async (make) => {
        const { data: { session } } = await supabase.auth.getSession();
        const userId = session?.user?.id;
        const row = { ...make(latest.current), user_id: userId, unsynced: true };
        removed.current.delete(row[dateColumn]);
        write([row, ...latest.current.filter((r) => r[dateColumn] !== row[dateColumn])]);
        if (!userId) return;
        saving.current = saving.current.then(async () => {
            try {
                const { error } = await upsert(row, userId);
                if (error) throw error;
                write(latest.current.map((r) => (r === row ? { ...r, unsynced: false } : r)));
            } catch (err) {
                console.warn(`[${table}] Kept on this device for now:`, err.message);
            }
        });
        await saving.current;
    }, [write, upsert, table, dateColumn]);

    /** Removes a day's row. False when Supabase couldn't, and the row is back. */
    const remove = useCallback(async (row) => {
        const day = row[dateColumn];
        removed.current.add(day);
        write(latest.current.filter((r) => r[dateColumn] !== day));
        const done = saving.current.then(async () => {
            try {
                const { data: { session } } = await supabase.auth.getSession();
                if (!session?.user?.id) return true;
                const { error } = await supabase.from(table).delete().eq('user_id', session.user.id).eq(dateColumn, day);
                if (error && !MISSING_TABLE.includes(error.code)) throw error;
                return true;
            } catch (err) {
                console.warn(`[${table}] Couldn't remove a row:`, err.message);
                removed.current.delete(day);
                if (!latest.current.some((r) => r[dateColumn] === day)) write([row, ...latest.current]);
                return false;
            }
        });
        saving.current = done.then(() => {});
        return done;
    }, [write, table, dateColumn]);

    return { rows, save, remove };
}
