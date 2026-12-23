import { useCallback, useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import { supabase } from '../lib/supabase';
import { planOn } from '../lib/plan';

const CACHE_KEY = 'supa_cache_calorie_plans';
const COLUMNS = ['goal', 'target_weight_kg', 'calories', 'protein_g', 'water_ml', 'workouts_per_week'];
const EMPTY = { goal: null, target_weight_kg: null, calories: null, protein_g: null, water_ml: null, workouts_per_week: 4 };

const readCache = () => {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || []; } catch { return []; }
};
const newestFirst = (rows) => [...rows].sort((a, b) => b.start_date.localeCompare(a.start_date));
const rowFor = (plan, userId) => ({
    user_id: userId,
    start_date: plan.start_date,
    ...Object.fromEntries(COLUMNS.map((c) => [c, plan[c] ?? null])),
    updated_at: new Date().toISOString(),
});
const upsert = (plan, userId) => supabase.from('calorie_plans').upsert([rowFor(plan, userId)], { onConflict: 'user_id,start_date' });

/**
 * Plans (cut, maintain, bulk), newest first. A change today updates today's
 * row; on another day it starts a new one, so older days keep their own plan.
 *
 * Changes are kept on this device first and marked `unsynced` until Supabase
 * has them, so the plan also works before calorie_plan_migration.sql is run.
 */
export default function useCaloriePlan() {
    const [plans, setPlans] = useState(() => newestFirst(readCache()));
    const latest = useRef(plans); // edits made quickly after each other build on one another
    const saving = useRef(Promise.resolve()); // and reach Supabase in order

    const write = useCallback((next) => {
        latest.current = newestFirst(next);
        setPlans(latest.current);
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(latest.current)); } catch { /* storage is full or blocked */ }
    }, []);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const { data: { session } } = await supabase.auth.getSession();
                const userId = session?.user?.id;
                if (!userId || cancelled) return;
                // Someone else may have used the app on this device before
                write(latest.current.filter((p) => !p.user_id || p.user_id === userId));
                const { data, error } = await supabase.from('calorie_plans').select('*').eq('user_id', userId).order('start_date', { ascending: false });
                if (error || !Array.isArray(data) || cancelled) return; // not set up yet, or offline: keep what's on this device
                const waiting = latest.current.filter((p) => p.unsynced);
                const days = new Set(waiting.map((p) => p.start_date));
                write([...waiting, ...data.filter((p) => !days.has(p.start_date))]);
                for (const plan of waiting) {
                    // eslint-disable-next-line no-await-in-loop
                    const { error: failed } = await upsert(plan, userId);
                    if (!failed && !cancelled) write(latest.current.map((p) => (p === plan ? { ...p, unsynced: false } : p)));
                }
            } catch (err) {
                console.warn('[useCaloriePlan] Using the plan on this device:', err.message);
            }
        })();
        return () => { cancelled = true; };
    }, [write]);

    const savePlan = useCallback(async (changes) => {
        const today = format(new Date(), 'yyyy-MM-dd');
        const { data: { session } } = await supabase.auth.getSession();
        const userId = session?.user?.id;
        const base = planOn(latest.current, today) || EMPTY;
        const plan = {
            ...Object.fromEntries(COLUMNS.map((c) => [c, base[c] ?? EMPTY[c]])),
            ...changes,
            start_date: today,
            user_id: userId,
            unsynced: true,
        };
        write([plan, ...latest.current.filter((p) => p.start_date !== today)]);
        if (!userId) return;
        saving.current = saving.current.then(async () => {
            try {
                const { error } = await upsert(plan, userId);
                if (error) throw error;
                write(latest.current.map((p) => (p === plan ? { ...p, unsynced: false } : p)));
            } catch (err) {
                console.warn('[useCaloriePlan] Kept on this device for now:', err.message);
            }
        });
        await saving.current;
    }, [write]);

    return { plans, savePlan };
}
