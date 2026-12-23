import { useCallback } from 'react';
import { format } from 'date-fns';
import useDatedRows from './useDatedRows';
import { planOn } from '../lib/plan';

const COLUMNS = ['goal', 'target_weight_kg', 'calories', 'protein_g', 'water_ml', 'workouts_per_week'];
const PLANS = { table: 'calorie_plans', dateColumn: 'start_date', columns: COLUMNS };
const EMPTY = { goal: null, target_weight_kg: null, calories: null, protein_g: null, water_ml: null, workouts_per_week: 4 };

/**
 * Plans (cut, maintain, bulk), newest first. A change today updates today's
 * row; on another day it starts a new one, so older days keep their own plan.
 */
export default function useCaloriePlan() {
    const { rows: plans, save } = useDatedRows(PLANS);

    const savePlan = useCallback((changes) => save((rows) => {
        const today = format(new Date(), 'yyyy-MM-dd');
        const base = planOn(rows, today) || EMPTY;
        return {
            ...Object.fromEntries(COLUMNS.map((c) => [c, base[c] ?? EMPTY[c]])),
            ...changes,
            start_date: today,
        };
    }), [save]);

    return { plans, savePlan };
}
