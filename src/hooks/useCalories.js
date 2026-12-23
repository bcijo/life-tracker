import { useState, useEffect, useCallback, useMemo } from 'react';
import { format, subDays } from 'date-fns';
import { supabase } from '../lib/supabase';
import { lookupFoodNutritionPer100g, estimateExerciseBurn } from '../lib/groq';
import { INDIAN_FOOD_SEED, normalizeFoodName, parseNaturalFoodQuery, resolveFoodUnit, isLiquidFood } from '../lib/indianFoodCatalog';
import { movementOf, planOn, targetsFor } from '../lib/plan';
import { useProfile } from './useProfile';
import useCaloriePlan from './useCaloriePlan';
import useInbodyScans from './useInbodyScans';

const LOGS_CACHE_KEY = 'supa_cache_calorie_logs';
const CATALOG_CACHE_KEY = 'supa_cache_food_catalog';
const SETTINGS_CACHE_KEY = 'lifetracker_calorie_settings';
const WEIGHT_LOGS_CACHE_KEY = 'supa_cache_weight_logs';
const WATER_LOGS_CACHE_KEY = 'supa_cache_water_logs';

/**
 * Pure per-100g multiplier calculator
 */
export function calculateFromPer100g(foodItem, gramsInput) {
    const grams = Math.max(0, parseFloat(gramsInput) || 0);
    const multiplier = grams / 100;

    const cal100 = parseFloat(foodItem?.calories_per_100g) || 0;
    const pro100 = parseFloat(foodItem?.protein_per_100g) || 0;
    const carb100 = parseFloat(foodItem?.carbs_per_100g) || 0;
    const fat100 = parseFloat(foodItem?.fat_per_100g) || 0;
    let fib100 = parseFloat(foodItem?.fiber_per_100g) || 0;
    let sug100 = parseFloat(foodItem?.sugar_per_100g) || 0;

    // Intelligent fallback: if fib100 is 0 but food has carbs and is plant-based, estimate realistic fiber
    if (fib100 <= 0 && carb100 > 3) {
        const nameLower = (foodItem?.name || '').toLowerCase();
        const isAnimalOrDairy = /milk|cheese|curd|yogurt|butter|ghee|oil|egg|chicken|mutton|beef|pork|fish|prawn|sugar|water|soda/i.test(nameLower);
        if (!isAnimalOrDairy && !foodItem?.is_liquid) {
            fib100 = Math.round(Math.max(1.2, carb100 * 0.11) * 10) / 10;
        }
    }

    // Intelligent fallback: if sug100 is 0 but food contains natural or added sugars
    if (sug100 <= 0 && carb100 > 0) {
        const nameLower = (foodItem?.name || '').toLowerCase();
        if (/fruit|banana|apple|mango|orange|grape|chikoo|papaya|juice/i.test(nameLower)) {
            sug100 = Math.round(carb100 * 0.65 * 10) / 10;
        } else if (/sweet|mithai|halwa|laddu|ladoo|gulab jamun|jalebi|sugar|cake|pastry|ice cream|chocolate|cookie|biscuit/i.test(nameLower)) {
            sug100 = Math.round(carb100 * 0.70 * 10) / 10;
        } else if (/milk|curd|dahi|tea|chai|coffee|lassi/i.test(nameLower)) {
            sug100 = Math.min(carb100, 4.8);
        } else if (carb100 > 5) {
            sug100 = Math.round(carb100 * 0.05 * 10) / 10;
        }
    }

    return {
        grams: Math.round(grams * 10) / 10,
        multiplier: Math.round(multiplier * 100) / 100,
        calories: Math.round(cal100 * multiplier),
        protein_g: Math.round(pro100 * multiplier * 10) / 10,
        carbs_g: Math.round(carb100 * multiplier * 10) / 10,
        fat_g: Math.round(fat100 * multiplier * 10) / 10,
        fiber_g: Math.round(fib100 * multiplier * 10) / 10,
        sugar_g: Math.round(sug100 * multiplier * 10) / 10,
    };
}

/**
 * Mifflin-St Jeor BMR calculation
 */
export function calculateMifflinBmr({ weight_kg = 70, height_cm = 175, age = 24, gender = 'male', bmr_override = null }) {
    if (bmr_override && Number(bmr_override) > 500) {
        return Math.round(Number(bmr_override));
    }
    const w = Number(weight_kg) || 70;
    const h = Number(height_cm) || 175;
    const a = Number(age) || 24;
    const s = gender === 'female' ? -161 : 5;
    return Math.round(10 * w + 6.25 * h - 5 * a + s);
}

// Merge seed foods with custom DB/cached foods (DB rows take priority over seed rows)
function mergeFoodCatalogs(remoteOrCachedList = []) {
    const map = new Map();
    INDIAN_FOOD_SEED.forEach(item => {
        const key = item.normalized_name || normalizeFoodName(item.name);
        map.set(key, { ...item, normalized_name: key, source: item.source || 'preset' });
    });
    (remoteOrCachedList || []).forEach(item => {
        if (!item || !item.name) return;
        const key = item.normalized_name || normalizeFoodName(item.name);
        map.set(key, {
            ...item,
            normalized_name: key,
            source: item.source || (item.created_by ? 'manual' : 'web'),
            calories_per_100g: Number(item.calories_per_100g) || 0,
            protein_per_100g: Number(item.protein_per_100g) || 0,
            carbs_per_100g: Number(item.carbs_per_100g) || 0,
            fat_per_100g: Number(item.fat_per_100g) || 0,
            fiber_per_100g: Number(item.fiber_per_100g) || 0,
            sugar_per_100g: Number(item.sugar_per_100g) || 0,
        });
    });
    return Array.from(map.values());
}

export default function useCalories(selectedDateStr = null) {
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const activeDate = selectedDateStr || todayStr;
    const { profile, updateProfile } = useProfile();
    const { plans, savePlan } = useCaloriePlan();
    const { scans, saveScan, removeScan } = useInbodyScans();

    // 1. Calorie Logs State (Intake + Exercise Burn)
    const [logs, setLogs] = useState(() => {
        try {
            const cached = localStorage.getItem(LOGS_CACHE_KEY);
            return cached ? JSON.parse(cached) : [];
        } catch {
            return [];
        }
    });
    const [loadingLogs, setLoadingLogs] = useState(true);

    // 2. Weight Logs State
    const [weightLogs, setWeightLogs] = useState(() => {
        try {
            const cached = localStorage.getItem(WEIGHT_LOGS_CACHE_KEY);
            return cached ? JSON.parse(cached) : [];
        } catch {
            return [];
        }
    });

    // 3. Water Logs State
    const [waterLogs, setWaterLogs] = useState(() => {
        try {
            const cached = localStorage.getItem(WATER_LOGS_CACHE_KEY);
            return cached ? JSON.parse(cached) : [];
        } catch {
            return [];
        }
    });

    // 3. Food Catalog State (Seed + LocalStorage + Supabase `food_catalog`)
    const [customCatalog, setCustomCatalog] = useState(() => {
        try {
            const cached = localStorage.getItem(CATALOG_CACHE_KEY);
            return cached ? JSON.parse(cached) : [];
        } catch {
            return [];
        }
    });

    // 3. BMR & Body Settings
    const [localSettings, setLocalSettings] = useState(() => {
        let initialWaterGoal = 3000;
        try {
            const wg = localStorage.getItem('cal_water_goal_ml');
            if (wg && Number(wg) > 0) initialWaterGoal = Number(wg);
        } catch {}

        try {
            const cached = localStorage.getItem(SETTINGS_CACHE_KEY);
            if (cached) {
                const parsed = JSON.parse(cached);
                return {
                    ...parsed,
                    water_goal_ml: Number(parsed.water_goal_ml) || initialWaterGoal,
                };
            }
        } catch {}

        return {
            weight_kg: 70,
            height_cm: 175,
            age: 24,
            gender: 'male',
            bmr_override: null,
            calorie_goal: null,
            water_goal_ml: initialWaterGoal,
        };
    });

    // Sync settings from profile when loaded (safely preserving water_goal_ml)
    useEffect(() => {
        if (!profile) return;
        const hasProfileMetrics =
            profile.weight_kg || profile.height_cm || profile.age || profile.bmr_override || profile.calorie_goal || profile.water_goal_ml;
        if (hasProfileMetrics) {
            setLocalSettings(prev => {
                let savedWater = prev?.water_goal_ml;
                if (!savedWater || savedWater === 3000) {
                    try {
                        const ls = localStorage.getItem('cal_water_goal_ml');
                        if (ls && Number(ls) > 0) savedWater = Number(ls);
                    } catch {}
                }

                const merged = {
                    ...prev,
                    weight_kg: Number(profile.weight_kg) || prev.weight_kg || 70,
                    height_cm: Number(profile.height_cm) || prev.height_cm || 175,
                    age: Number(profile.age) || prev.age || 24,
                    gender: profile.gender || prev.gender || 'male',
                    bmr_override: profile.bmr_override ? Number(profile.bmr_override) : prev.bmr_override,
                    calorie_goal: profile.calorie_goal ? Number(profile.calorie_goal) : prev.calorie_goal,
                    water_goal_ml: Number(profile.water_goal_ml) || savedWater || 3000,
                };
                try {
                    localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(merged));
                } catch {}
                return merged;
            });
        }
    }, [profile]);

    // Full merged food catalog
    const foodCatalog = useMemo(() => mergeFoodCatalogs(customCatalog), [customCatalog]);

    // Fetch `food_catalog` and `calorie_logs` from Supabase on mount
    useEffect(() => {
        let cancelled = false;

        const initData = async () => {
            try {
                const { data: { session } } = await supabase.auth.getSession();
                let userId = session?.user?.id;
                if (!userId) {
                    const { data: { user } } = await supabase.auth.getUser();
                    userId = user?.id;
                }
                if (cancelled) return;

                // A. Fetch shared food_catalog
                const { data: catalogData, error: catalogErr } = await supabase
                    .from('food_catalog')
                    .select('*')
                    .order('created_at', { ascending: false })
                    .limit(500);

                if (!catalogErr && Array.isArray(catalogData) && !cancelled) {
                    setCustomCatalog(prev => {
                        // Combine any offline-saved items with remote items
                        const byNorm = new Map();
                        prev.forEach(i => byNorm.set(i.normalized_name || normalizeFoodName(i.name), i));
                        catalogData.forEach(i => byNorm.set(i.normalized_name || normalizeFoodName(i.name), i));
                        const combined = Array.from(byNorm.values());
                        try {
                            localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(combined));
                        } catch {}
                        return combined;
                    });
                }

                // B. Fetch user's calorie_logs
                if (userId) {
                    // The server returns at most 1,000 rows a time, so ask page by page
                    const PAGE = 1000;
                    let logsData = [];
                    let logsErr = null;
                    for (let from = 0; ; from += PAGE) {
                        const { data: rows, error } = await supabase
                            .from('calorie_logs')
                            .select('*')
                            .eq('user_id', userId)
                            .order('created_at', { ascending: false })
                            .order('id')
                            .range(from, from + PAGE - 1);
                        logsErr = error;
                        if (error || !rows) break;
                        logsData = logsData.concat(rows);
                        if (rows.length < PAGE) break;
                    }

                    if (!logsErr && Array.isArray(logsData) && !cancelled) {
                        setLogs(prev => {
                            // Keep any unsynced local-only entries (id starting with 'local-')
                            const localOnly = prev.filter(item => String(item.id).startsWith('local-'));
                            const mergedLogs = [...localOnly, ...logsData];
                            try {
                                localStorage.setItem(LOGS_CACHE_KEY, JSON.stringify(mergedLogs));
                            } catch {}
                            return mergedLogs;
                        });
                    }

                    // C. Fetch user's weight_logs
                    try {
                        const { data: weightData, error: weightErr } = await supabase
                            .from('weight_logs')
                            .select('*')
                            .eq('user_id', userId)
                            .order('date', { ascending: false });

                        if (!weightErr && Array.isArray(weightData) && !cancelled) {
                            setWeightLogs(prev => {
                                const localOnly = prev.filter(item => String(item.id).startsWith('local-'));
                                const byDate = new Map();
                                [...localOnly, ...weightData].forEach(w => byDate.set(w.date, w));
                                const mergedWeights = Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date));
                                try {
                                    localStorage.setItem(WEIGHT_LOGS_CACHE_KEY, JSON.stringify(mergedWeights));
                                } catch {}
                                return mergedWeights;
                            });
                        }
                    } catch (wErr) {
                        console.warn('[useCalories] Using local weight logs:', wErr.message);
                    }

                    // D. Fetch user's water_logs
                    const remoteWaterList = [];
                    try {
                        const { data: waterData, error: waterErr } = await supabase
                            .from('water_logs')
                            .select('*')
                            .eq('user_id', userId)
                            .order('created_at', { ascending: false });

                        if (!waterErr && Array.isArray(waterData)) {
                            remoteWaterList.push(...waterData);
                        }
                    } catch (wErr) {
                        console.warn('[useCalories] Using local water logs:', wErr.message);
                    }

                    // E. Also fetch any water logged in calorie_logs (meal_type = 'water')
                    try {
                        const { data: calWaterData, error: calWaterErr } = await supabase
                            .from('calorie_logs')
                            .select('*')
                            .eq('user_id', userId)
                            .eq('meal_type', 'water')
                            .order('created_at', { ascending: false });

                        if (!calWaterErr && Array.isArray(calWaterData)) {
                            calWaterData.forEach(row => {
                                remoteWaterList.push({
                                    id: row.id,
                                    user_id: row.user_id,
                                    date: row.date,
                                    amount_ml: Math.round(Number(row.grams) || 250),
                                    created_at: row.created_at,
                                    source_table: 'calorie_logs',
                                });
                            });
                        }
                    } catch (calWErr) {
                        console.warn('[useCalories] Water from calorie_logs:', calWErr.message);
                    }

                    if (!cancelled) {
                        setWaterLogs(prev => {
                            const localOnly = prev.filter(item => String(item.id).startsWith('local-'));
                            const byId = new Map();
                            [...localOnly, ...remoteWaterList].forEach(w => byId.set(w.id, w));
                            const mergedWater = Array.from(byId.values()).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
                            try {
                                localStorage.setItem(WATER_LOGS_CACHE_KEY, JSON.stringify(mergedWater));
                            } catch {}
                            return mergedWater;
                        });
                    }
                }
            } catch (err) {
                console.warn('[useCalories] Using cached calorie data:', err.message);
            } finally {
                if (!cancelled) setLoadingLogs(false);
            }
        };

        initData();
        return () => {
            cancelled = true;
        };
    }, []);

    /**
     * Step 1: Search the Database (`food_catalog` + cached + pre-seeded Indian staples)
     * Also parses natural queries like "2 rotis" or "3 boiled eggs"
     */
    const searchFoodDatabase = useCallback((rawQuery) => {
        const parsedQuery = parseNaturalFoodQuery(rawQuery);
        const q = normalizeFoodName(parsedQuery.cleanQuery);
        if (!q) {
            return {
                results: [],
                hasExactMatch: false,
                parsedQuery,
            };
        }

        const tokens = q.split(' ').filter(Boolean);
        const scored = [];
        let hasExactMatch = false;

        for (const item of foodCatalog) {
            const norm = item.normalized_name || normalizeFoodName(item.name);
            if (norm === q) {
                hasExactMatch = true;
                scored.push({ item, score: 100 });
                continue;
            }
            if (norm.startsWith(q)) {
                scored.push({ item, score: 85 });
                continue;
            }
            if (norm.includes(q)) {
                scored.push({ item, score: 70 });
                continue;
            }
            const matchedTokens = tokens.filter(t => norm.includes(t));
            if (matchedTokens.length === tokens.length && tokens.length > 0) {
                scored.push({ item, score: 60 });
            } else if (matchedTokens.length > 0 && tokens.some(t => t.length >= 3 && norm.includes(t))) {
                scored.push({ item, score: 30 * (matchedTokens.length / tokens.length) });
            }
        }

        scored.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));

        return {
            results: scored.slice(0, 10).map(s => s.item),
            hasExactMatch,
            parsedQuery,
        };
    }, [foodCatalog]);

    /**
     * Step 2: Automated Web Search Fallback -> Save to Database (`food_catalog`)
     * Checks Supabase DB first; if not found, runs one web search via Groq and saves to DB permanently.
     */
    const lookupAndCacheFood = useCallback(async (foodQuery) => {
        const parsedQuery = parseNaturalFoodQuery(foodQuery);
        const cleanQuery = String(parsedQuery.cleanQuery || foodQuery || '').trim();
        const normQuery = normalizeFoodName(cleanQuery);
        if (!normQuery) throw new Error('Please enter a food name');

        // 1. Check local merged catalog first for exact match
        const existingLocal = foodCatalog.find(
            item => (item.normalized_name || normalizeFoodName(item.name)) === normQuery
        );
        if (existingLocal) {
            return { food: existingLocal, fromCache: true, parsedQuery };
        }

        // 2. Check remote Supabase `food_catalog` in case it was added previously
        try {
            const { data: remoteMatch } = await supabase
                .from('food_catalog')
                .select('*')
                .or(`normalized_name.eq.${normQuery},name.ilike.%${cleanQuery}%`)
                .limit(1)
                .maybeSingle();

            if (remoteMatch && normalizeFoodName(remoteMatch.name) === normQuery) {
                setCustomCatalog(prev => {
                    const next = [remoteMatch, ...prev.filter(i => i.normalized_name !== remoteMatch.normalized_name)];
                    try {
                        localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(next));
                    } catch {}
                    return next;
                });
                return { food: remoteMatch, fromCache: true, parsedQuery };
            }
        } catch {
            // Ignore if table not created yet
        }

        // 3. Not in DB -> Perform ONE Web Search via Groq `browser_search`
        const webFood = await lookupFoodNutritionPer100g(cleanQuery);
        const normalizedName = normalizeFoodName(webFood.name || cleanQuery);
        const unitInfo = resolveFoodUnit({
            name: webFood.name || cleanQuery,
            unit_name: webFood.unit_name,
            grams_per_unit: webFood.grams_per_unit,
        });

        const newCatalogEntry = {
            id: 'food-' + Date.now(),
            name: webFood.name || cleanQuery,
            normalized_name: normalizedName,
            category: webFood.category || 'Indian Dish',
            calories_per_100g: webFood.calories_per_100g,
            protein_per_100g: webFood.protein_per_100g,
            carbs_per_100g: webFood.carbs_per_100g,
            fat_per_100g: webFood.fat_per_100g,
            fiber_per_100g: webFood.fiber_per_100g || 0,
            sugar_per_100g: webFood.sugar_per_100g || 0,
            unit_name: unitInfo.unitName,
            grams_per_unit: unitInfo.gramsPerUnit,
            source: 'web',
            created_at: new Date().toISOString(),
        };

        // 4. Save to Supabase `food_catalog` permanently so future searches hit DB first
        try {
            const { data: { session } } = await supabase.auth.getSession();
            const userId = session?.user?.id || null;

            const baseRow = {
                name: newCatalogEntry.name,
                normalized_name: newCatalogEntry.normalized_name,
                category: newCatalogEntry.category,
                calories_per_100g: newCatalogEntry.calories_per_100g,
                protein_per_100g: newCatalogEntry.protein_per_100g,
                carbs_per_100g: newCatalogEntry.carbs_per_100g,
                fat_per_100g: newCatalogEntry.fat_per_100g,
                source: 'web',
                created_by: userId,
            };

            let savedRow = null;
            let saveErr = null;

            const res = await supabase
                .from('food_catalog')
                .upsert([{ ...baseRow, fiber_per_100g: newCatalogEntry.fiber_per_100g, sugar_per_100g: newCatalogEntry.sugar_per_100g }], { onConflict: 'normalized_name' })
                .select()
                .single();
            savedRow = res.data;
            saveErr = res.error;

            // If Supabase table does not yet have sugar_per_100g or fiber_per_100g columns, retry gracefully
            if (saveErr && (saveErr.message?.includes('sugar') || saveErr.message?.includes('fiber') || saveErr.code === 'PGRST204')) {
                const retryFiberOnly = await supabase
                    .from('food_catalog')
                    .upsert([{ ...baseRow, fiber_per_100g: newCatalogEntry.fiber_per_100g }], { onConflict: 'normalized_name' })
                    .select()
                    .single();
                if (!retryFiberOnly.error && retryFiberOnly.data) {
                    savedRow = retryFiberOnly.data;
                    saveErr = null;
                } else {
                    const retryBase = await supabase
                        .from('food_catalog')
                        .upsert([baseRow], { onConflict: 'normalized_name' })
                        .select()
                        .single();
                    savedRow = retryBase.data;
                    saveErr = retryBase.error;
                }
            }

            if (!saveErr && savedRow) {
                newCatalogEntry.id = savedRow.id;
            }
        } catch (dbErr) {
            console.warn('[useCalories] Cached food locally (run calories_schema.sql to persist in Supabase):', dbErr.message);
        }

        // Also store under the user's exact searched normalized query if different from canonical name
        setCustomCatalog(prev => {
            const filtered = prev.filter(
                i => i.normalized_name !== newCatalogEntry.normalized_name && i.normalized_name !== normQuery
            );
            const next = [newCatalogEntry, ...filtered];
            try {
                localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(next));
            } catch {}
            return next;
        });

        return { food: newCatalogEntry, fromCache: false, parsedQuery };
    }, [foodCatalog]);

    /**
     * Add a Custom Food Manually to the Database (`food_catalog`)
     * Stores source: 'manual'
     */
    const addCustomFood = useCallback(async ({
        name,
        calories_per_100g,
        protein_per_100g = 0,
        carbs_per_100g = 0,
        fat_per_100g = 0,
        fiber_per_100g = 0,
        sugar_per_100g = 0,
        category = 'Custom',
        unit_name = null,
        grams_per_unit = null,
        is_liquid = false,
        source = 'manual',
    }) => {
        const cleanName = String(name || '').trim();
        if (!cleanName) throw new Error('Please enter a food name');
        const cal = Math.max(0, parseFloat(calories_per_100g) || 0);
        const pro = Math.max(0, parseFloat(protein_per_100g) || 0);
        const carb = Math.max(0, parseFloat(carbs_per_100g) || 0);
        const fat = Math.max(0, parseFloat(fat_per_100g) || 0);
        const fib = Math.max(0, parseFloat(fiber_per_100g) || 0);
        const sug = Math.max(0, parseFloat(sugar_per_100g) || 0);

        const normalizedName = normalizeFoodName(cleanName);
        const unitInfo = resolveFoodUnit({
            name: cleanName,
            unit_name: unit_name || (is_liquid ? 'glass' : undefined),
            grams_per_unit: grams_per_unit ? Number(grams_per_unit) : (is_liquid ? 200 : undefined),
            is_liquid: Boolean(is_liquid),
        });

        const newEntry = {
            id: 'food-manual-' + Date.now(),
            name: cleanName,
            normalized_name: normalizedName,
            category: category || (is_liquid ? 'Beverage' : 'Custom'),
            calories_per_100g: cal,
            protein_per_100g: pro,
            carbs_per_100g: carb,
            fat_per_100g: fat,
            fiber_per_100g: fib,
            sugar_per_100g: sug,
            unit_name: unitInfo.unitName,
            grams_per_unit: unitInfo.gramsPerUnit,
            is_liquid: Boolean(is_liquid || unitInfo.isLiquid),
            source: source || 'manual',
            created_at: new Date().toISOString(),
        };

        // Save to Supabase food_catalog
        try {
            const { data: { session } } = await supabase.auth.getSession();
            const userId = session?.user?.id || null;

            const baseRow = {
                name: newEntry.name,
                normalized_name: newEntry.normalized_name,
                category: newEntry.category,
                calories_per_100g: newEntry.calories_per_100g,
                protein_per_100g: newEntry.protein_per_100g,
                carbs_per_100g: newEntry.carbs_per_100g,
                fat_per_100g: newEntry.fat_per_100g,
                source: newEntry.source,
                created_by: userId,
            };

            let savedRow = null;
            let saveErr = null;

            const res = await supabase
                .from('food_catalog')
                .upsert([{ ...baseRow, fiber_per_100g: newEntry.fiber_per_100g, sugar_per_100g: newEntry.sugar_per_100g }], { onConflict: 'normalized_name' })
                .select()
                .single();
            savedRow = res.data;
            saveErr = res.error;

            if (saveErr && (saveErr.message?.includes('sugar') || saveErr.message?.includes('fiber') || saveErr.code === 'PGRST204')) {
                const retryFiber = await supabase
                    .from('food_catalog')
                    .upsert([{ ...baseRow, fiber_per_100g: newEntry.fiber_per_100g }], { onConflict: 'normalized_name' })
                    .select()
                    .single();
                if (!retryFiber.error && retryFiber.data) {
                    savedRow = retryFiber.data;
                } else {
                    const retryRes = await supabase
                        .from('food_catalog')
                        .upsert([baseRow], { onConflict: 'normalized_name' })
                        .select()
                        .single();
                    savedRow = retryRes.data;
                }
            }

            if (savedRow?.id) {
                newEntry.id = savedRow.id;
            }
        } catch (dbErr) {
            console.warn('[useCalories] Saved manual food locally:', dbErr.message);
        }

        // Save to customCatalog and local cache
        setCustomCatalog(prev => {
            const filtered = prev.filter(i => i.normalized_name !== newEntry.normalized_name);
            const next = [newEntry, ...filtered];
            try {
                localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(next));
            } catch {}
            return next;
        });

        return newEntry;
    }, []);

    /**
     * Edit a saved food (per-100g values, name, unit). Presets become a saved override.
     */
    const updateSavedFood = useCallback(async (original, changes) => {
        const cleanName = String(changes.name ?? original.name ?? '').trim();
        if (!cleanName) throw new Error('Please enter a food name');
        const num = (v) => Math.max(0, parseFloat(v) || 0);
        const isLiquid = Boolean(changes.is_liquid ?? original.is_liquid);
        const unitInfo = resolveFoodUnit({
            name: cleanName,
            unit_name: changes.unit_name || undefined,
            grams_per_unit: changes.grams_per_unit ? Number(changes.grams_per_unit) : undefined,
            is_liquid: isLiquid,
        });
        const normalizedName = normalizeFoodName(cleanName);
        const oldNorm = original.normalized_name || normalizeFoodName(original.name);
        const wasPreset = original.source === 'preset';

        const updated = {
            ...original,
            name: cleanName,
            normalized_name: normalizedName,
            calories_per_100g: num(changes.calories_per_100g),
            protein_per_100g: num(changes.protein_per_100g),
            carbs_per_100g: num(changes.carbs_per_100g),
            fat_per_100g: num(changes.fat_per_100g),
            fiber_per_100g: num(changes.fiber_per_100g),
            sugar_per_100g: num(changes.sugar_per_100g),
            unit_name: unitInfo.unitName,
            grams_per_unit: unitInfo.gramsPerUnit,
            is_liquid: isLiquid,
            source: wasPreset ? 'manual' : original.source,
        };

        try {
            const { data: { session } } = await supabase.auth.getSession();
            const userId = session?.user?.id || null;
            const baseRow = {
                name: updated.name,
                normalized_name: updated.normalized_name,
                category: updated.category || 'Custom',
                calories_per_100g: updated.calories_per_100g,
                protein_per_100g: updated.protein_per_100g,
                carbs_per_100g: updated.carbs_per_100g,
                fat_per_100g: updated.fat_per_100g,
                source: updated.source,
                created_by: original.created_by || userId,
            };
            const isRemoteId = original.id && !String(original.id).startsWith('food-') && !wasPreset;
            const run = (row) => (isRemoteId
                ? supabase.from('food_catalog').update(row).eq('id', original.id).select().single()
                : supabase.from('food_catalog').upsert([row], { onConflict: 'normalized_name' }).select().single());

            let res = await run({ ...baseRow, fiber_per_100g: updated.fiber_per_100g, sugar_per_100g: updated.sugar_per_100g });
            if (res.error) res = await run({ ...baseRow, fiber_per_100g: updated.fiber_per_100g });
            if (res.error) res = await run(baseRow);
            if (res.data?.id) updated.id = res.data.id;
        } catch (dbErr) {
            console.warn('[useCalories] Updated food locally:', dbErr.message);
        }

        setCustomCatalog(prev => {
            const filtered = prev.filter(i => {
                const n = i.normalized_name || normalizeFoodName(i.name);
                return n !== oldNorm && n !== normalizedName;
            });
            const next = [updated, ...filtered];
            try {
                localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(next));
            } catch {}
            return next;
        });
        return updated;
    }, []);

    /**
     * Add a Food Intake Log (strictly grams * per-100g multiplier, with optional piece count)
     */
    const addFoodIntake = useCallback(async ({ foodItem, grams, count = null, unit = null, mealType = 'lunch', date = activeDate }) => {
        const computed = calculateFromPer100g(foodItem, grams);
        if (computed.grams <= 0) return { error: 'Enter a valid weight in grams' };

        const { data: { session } } = await supabase.auth.getSession();
        const userId = session?.user?.id;

        const numCount = count !== null ? Number(count) : null;
        const displayName = numCount && numCount > 0
            ? `${foodItem.name} × ${numCount}`
            : foodItem.name;

        const tempId = 'local-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
        const newEntry = {
            id: tempId,
            user_id: userId,
            date,
            type: 'intake',
            meal_type: mealType,
            name: displayName,
            grams: computed.grams,
            unit: unit || (foodItem?.is_liquid || isLiquidFood(foodItem) ? 'ml' : 'g'),
            calories_per_100g: Number(foodItem.calories_per_100g) || 0,
            duration_mins: null,
            calories: computed.calories,
            protein_g: computed.protein_g,
            carbs_g: computed.carbs_g,
            fat_g: computed.fat_g,
            fiber_g: computed.fiber_g || 0,
            sugar_g: computed.sugar_g || 0,
            created_at: new Date().toISOString(),
        };

        // Optimistic update
        setLogs(prev => {
            const next = [newEntry, ...prev];
            try {
                localStorage.setItem(LOGS_CACHE_KEY, JSON.stringify(next));
            } catch {}
            return next;
        });

        // Persist to Supabase `calorie_logs`
        if (userId) {
            try {
                const { id, ...dbPayload } = newEntry;
                let inserted = null;
                let error = null;

                const res = await supabase
                    .from('calorie_logs')
                    .insert([dbPayload])
                    .select()
                    .single();
                inserted = res.data;
                error = res.error;

                // If Supabase table does not yet have sugar_g, fiber_g or unit column, retry without them
                if (error && (error.message?.includes('sugar') || error.message?.includes('fiber') || error.message?.includes('unit') || error.code === 'PGRST204')) {
                    const fallbackPayload = { ...dbPayload };
                    delete fallbackPayload.sugar_g;
                    const retryRes = await supabase
                        .from('calorie_logs')
                        .insert([fallbackPayload])
                        .select()
                        .single();
                    if (!retryRes.error && retryRes.data) {
                        inserted = retryRes.data;
                        error = null;
                    } else {
                        delete fallbackPayload.fiber_g;
                        delete fallbackPayload.unit;
                        const retryRes2 = await supabase
                            .from('calorie_logs')
                            .insert([fallbackPayload])
                            .select()
                            .single();
                        inserted = retryRes2.data;
                        error = retryRes2.error;
                    }
                }

                if (!error && inserted) {
                    setLogs(prev => {
                        const next = prev.map(item => (item.id === tempId ? { ...inserted, fiber_g: item.fiber_g || inserted.fiber_g || 0, sugar_g: item.sugar_g || inserted.sugar_g || 0 } : item));
                        try {
                            localStorage.setItem(LOGS_CACHE_KEY, JSON.stringify(next));
                        } catch {}
                        return next;
                    });
                    return { data: inserted, error: null };
                }
            } catch (err) {
                console.warn('[useCalories] Saved intake locally:', err.message);
            }
        }

        return { data: newEntry, error: null };
    }, [activeDate]);

    /**
     * Add an Exercise Burn Log (added on top of expected daily BMR)
     */
    const addExerciseBurn = useCallback(async ({ name, caloriesBurned, durationMins = null, date = activeDate }) => {
        const cals = Math.round(parseFloat(caloriesBurned) || 0);
        if (cals <= 0) return { error: 'Calories burned must be greater than 0' };

        const { data: { session } } = await supabase.auth.getSession();
        const userId = session?.user?.id;

        const tempId = 'local-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
        const newEntry = {
            id: tempId,
            user_id: userId,
            date,
            type: 'burn',
            meal_type: 'exercise',
            name: String(name || 'Exercise').trim(),
            grams: null,
            calories_per_100g: null,
            duration_mins: durationMins ? Math.round(Number(durationMins)) : null,
            calories: cals,
            protein_g: 0,
            carbs_g: 0,
            fat_g: 0,
            created_at: new Date().toISOString(),
        };

        setLogs(prev => {
            const next = [newEntry, ...prev];
            try {
                localStorage.setItem(LOGS_CACHE_KEY, JSON.stringify(next));
            } catch {}
            return next;
        });

        if (userId) {
            try {
                const { id, ...dbPayload } = newEntry;
                const { data: inserted, error } = await supabase
                    .from('calorie_logs')
                    .insert([dbPayload])
                    .select()
                    .single();

                if (!error && inserted) {
                    setLogs(prev => {
                        const next = prev.map(item => (item.id === tempId ? inserted : item));
                        try {
                            localStorage.setItem(LOGS_CACHE_KEY, JSON.stringify(next));
                        } catch {}
                        return next;
                    });
                    return { data: inserted, error: null };
                }
            } catch (err) {
                console.warn('[useCalories] Saved exercise locally:', err.message);
            }
        }

        return { data: newEntry, error: null };
    }, [activeDate]);

    /**
     * Delete a calorie log entry
     */
    const deleteCalorieLog = useCallback(async (id) => {
        setLogs(prev => {
            const next = prev.filter(item => item.id !== id);
            try {
                localStorage.setItem(LOGS_CACHE_KEY, JSON.stringify(next));
            } catch {}
            return next;
        });

        if (!String(id).startsWith('local-')) {
            try {
                await supabase.from('calorie_logs').delete().eq('id', id);
            } catch (err) {
                console.warn('[useCalories] Error deleting remote log:', err.message);
            }
        }
    }, []);

    /**
     * Log or update daily body weight
     */
    const logDailyWeight = useCallback(async ({ weight_kg, date = activeDate, note = '' }) => {
        const num = Math.round(parseFloat(weight_kg) * 10) / 10;
        if (!num || num < 20 || num > 300) {
            return { error: 'Please enter a valid weight between 20 and 300 kg' };
        }

        const { data: { session } } = await supabase.auth.getSession();
        const userId = session?.user?.id;

        const tempId = 'local-' + Date.now();
        const newEntry = {
            id: tempId,
            user_id: userId,
            date,
            weight_kg: num,
            note: note || null,
            created_at: new Date().toISOString(),
        };

        // Optimistically update weightLogs
        setWeightLogs(prev => {
            const filtered = prev.filter(w => w.date !== date);
            const next = [newEntry, ...filtered].sort((a, b) => b.date.localeCompare(a.date));
            try {
                localStorage.setItem(WEIGHT_LOGS_CACHE_KEY, JSON.stringify(next));
            } catch {}
            return next;
        });

        // Also update current profile & BMR settings if this log is for today or the most recent date
        const todayStr = format(new Date(), 'yyyy-MM-dd');
        if (date >= todayStr || !localSettings.weight_kg) {
            const updatedSettings = { ...localSettings, weight_kg: num };
            setLocalSettings(updatedSettings);
            try {
                localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(updatedSettings));
                updateProfile({ weight_kg: num });
            } catch {}
        }

        // Persist to Supabase weight_logs
        if (userId) {
            try {
                const { id, ...dbPayload } = newEntry;
                const { data: inserted, error } = await supabase
                    .from('weight_logs')
                    .upsert([dbPayload], { onConflict: 'user_id,date' })
                    .select()
                    .single();

                if (!error && inserted) {
                    setWeightLogs(prev => {
                        const next = prev.map(w => (w.date === date ? inserted : w));
                        try {
                            localStorage.setItem(WEIGHT_LOGS_CACHE_KEY, JSON.stringify(next));
                        } catch {}
                        return next;
                    });
                    return { data: inserted, error: null };
                }
            } catch (err) {
                console.warn('[useCalories] Saved weight locally (run calories_schema.sql to sync in Supabase):', err.message);
            }
        }

        return { data: newEntry, error: null };
    }, [activeDate, localSettings, updateProfile]);

    /**
     * Delete a daily weight entry
     */
    const deleteDailyWeight = useCallback(async (date) => {
        setWeightLogs(prev => {
            const next = prev.filter(w => w.date !== date);
            try {
                localStorage.setItem(WEIGHT_LOGS_CACHE_KEY, JSON.stringify(next));
            } catch {}
            return next;
        });

        try {
            const { data: { session } } = await supabase.auth.getSession();
            const userId = session?.user?.id;
            if (userId) {
                await supabase.from('weight_logs').delete().match({ user_id: userId, date });
            }
        } catch (err) {
            console.warn('[useCalories] Error deleting remote weight log:', err.message);
        }
    }, []);

    /**
     * Add Water Intake (in ml)
     */
    const addWater = useCallback(async (amountMl, date = activeDate) => {
        const ml = Math.round(Number(amountMl));
        if (!ml || ml <= 0) return { error: 'Please enter a valid amount in ml' };

        const { data: { session } } = await supabase.auth.getSession();
        const userId = session?.user?.id;

        const tempId = 'local-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
        const newEntry = {
            id: tempId,
            user_id: userId,
            date,
            amount_ml: ml,
            created_at: new Date().toISOString(),
        };

        setWaterLogs(prev => {
            const next = [newEntry, ...prev];
            try {
                localStorage.setItem(WATER_LOGS_CACHE_KEY, JSON.stringify(next));
            } catch {}
            return next;
        });

        if (userId) {
            try {
                const { id, ...dbPayload } = newEntry;
                // Attempt 1: dedicated water_logs table
                const { data: inserted, error: waterErr } = await supabase
                    .from('water_logs')
                    .insert([dbPayload])
                    .select()
                    .single();

                if (!waterErr && inserted) {
                    setWaterLogs(prev => {
                        const next = prev.map(item => (item.id === tempId ? inserted : item));
                        try {
                            localStorage.setItem(WATER_LOGS_CACHE_KEY, JSON.stringify(next));
                        } catch {}
                        return next;
                    });
                    return { data: inserted, error: null };
                }

                // Attempt 2: fallback to calorie_logs table with meal_type='water'
                // This ensures water progress is ALWAYS persisted in Supabase database
                const fallbackCalPayload = {
                    user_id: userId,
                    date,
                    type: 'intake',
                    meal_type: 'water',
                    name: `${ml >= 1000 ? `${(ml / 1000).toFixed(1)} L` : `${ml} ml`} Water`,
                    grams: ml,
                    calories: 0,
                    protein_g: 0,
                    carbs_g: 0,
                    fat_g: 0,
                    fiber_g: 0,
                };
                const { data: calIns, error: calErr } = await supabase
                    .from('calorie_logs')
                    .insert([fallbackCalPayload])
                    .select()
                    .single();

                if (!calErr && calIns) {
                    const mappedWater = {
                        id: calIns.id,
                        user_id: calIns.user_id,
                        date: calIns.date,
                        amount_ml: ml,
                        created_at: calIns.created_at,
                        source_table: 'calorie_logs',
                    };
                    setWaterLogs(prev => {
                        const next = prev.map(item => (item.id === tempId ? mappedWater : item));
                        try {
                            localStorage.setItem(WATER_LOGS_CACHE_KEY, JSON.stringify(next));
                        } catch {}
                        return next;
                    });
                    return { data: mappedWater, error: null };
                }
            } catch (err) {
                console.warn('[useCalories] Saved water locally:', err.message);
            }
        }

        return { data: newEntry, error: null };
    }, [activeDate]);

    /**
     * Delete a single water log
     */
    const deleteWaterLog = useCallback(async (id) => {
        setWaterLogs(prev => {
            const next = prev.filter(item => item.id !== id);
            try {
                localStorage.setItem(WATER_LOGS_CACHE_KEY, JSON.stringify(next));
            } catch {}
            return next;
        });

        if (!String(id).startsWith('local-')) {
            try {
                await supabase.from('water_logs').delete().eq('id', id);
            } catch {}
            try {
                await supabase.from('calorie_logs').delete().eq('id', id);
            } catch {}
        }
    }, []);

    /**
     * Undo the most recent water log for date
     */
    const undoLastWater = useCallback(async (date = activeDate) => {
        const dayWater = waterLogs.filter(w => w.date === date);
        if (dayWater.length > 0) {
            const latest = dayWater[0];
            await deleteWaterLog(latest.id);
            return latest;
        }
        return null;
    }, [waterLogs, activeDate, deleteWaterLog]);

    /**
     * Change a logged food: a new amount (nutrition scales with it), a new
     * count in its name, or another meal.
     */
    const updateFoodLog = useCallback(async (entry, { grams = entry.grams, name = entry.name, mealType = entry.meal_type }) => {
        const factor = Number(entry.grams) > 0 ? Number(grams) / Number(entry.grams) : 1;
        const scale = (v) => Math.round((Number(v) || 0) * factor * 10) / 10;
        const changes = {
            name,
            meal_type: mealType,
            grams: Math.round(Number(grams) * 10) / 10,
            calories: Math.round((Number(entry.calories) || 0) * factor),
            protein_g: scale(entry.protein_g),
            carbs_g: scale(entry.carbs_g),
            fat_g: scale(entry.fat_g),
            fiber_g: scale(entry.fiber_g),
            sugar_g: scale(entry.sugar_g),
        };
        const write = (patch) => setLogs(prev => {
            const next = prev.map(l => (l.id === entry.id ? { ...l, ...patch } : l));
            try {
                localStorage.setItem(LOGS_CACHE_KEY, JSON.stringify(next));
            } catch {}
            return next;
        });
        write(changes);
        if (String(entry.id).startsWith('local-')) return { error: null };

        const save = (row) => supabase.from('calorie_logs').update(row).eq('id', entry.id);
        let { error } = await save(changes);
        if (error) {
            // Older tables have no sugar_g / fiber_g columns
            const { sugar_g, ...noSugar } = changes;
            ({ error } = await save(noSugar));
            if (error) {
                const { fiber_g, ...basic } = noSugar;
                ({ error } = await save(basic));
            }
        }
        if (error) write(entry); // put it back as it was
        return { error: error?.message || null };
    }, []);

    /**
     * Take a food, exercise or water entry off the screen without deleting it
     * yet. Returns `commit` (delete it for good) and `restore` (put it back),
     * so the caller can offer an Undo. Returns null if the entry isn't found.
     */
    const stashLog = useCallback((id) => {
        // Water can be held in either list, or both
        const fromLogs = logs.find(x => x.id === id);
        const fromWater = waterLogs.find(x => x.id === id);
        if (!fromLogs && !fromWater) return null;

        const apply = (setter, cacheKey, change) => setter(prev => {
            const next = change(prev);
            try {
                localStorage.setItem(cacheKey, JSON.stringify(next));
            } catch {}
            return next;
        });
        const without = (prev) => prev.filter(x => x.id !== id);
        const putBack = (entry) => (prev) => (prev.some(x => x.id === id)
            ? prev
            : [entry, ...prev].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))));

        if (fromLogs) apply(setLogs, LOGS_CACHE_KEY, without);
        if (fromWater) apply(setWaterLogs, WATER_LOGS_CACHE_KEY, without);

        return {
            commit: () => (fromWater ? deleteWaterLog(id) : deleteCalorieLog(id)),
            restore: () => {
                if (fromLogs) apply(setLogs, LOGS_CACHE_KEY, putBack(fromLogs));
                if (fromWater) apply(setWaterLogs, WATER_LOGS_CACHE_KEY, putBack(fromWater));
            },
        };
    }, [logs, waterLogs, deleteCalorieLog, deleteWaterLog]);

    /**
     * Save BMR & Body Settings
     */
    const saveBmrSettings = useCallback(async (newSettings) => {
        const waterGoal = newSettings.water_goal_ml ? Number(newSettings.water_goal_ml) : (localSettings.water_goal_ml || 3000);
        try {
            localStorage.setItem('cal_water_goal_ml', String(waterGoal));
        } catch {}

        const updated = {
            ...localSettings,
            weight_kg: Number(newSettings.weight_kg) || 70,
            height_cm: Number(newSettings.height_cm) || 175,
            age: Number(newSettings.age) || 24,
            gender: newSettings.gender || 'male',
            bmr_override: newSettings.bmr_override ? Number(newSettings.bmr_override) : null,
            calorie_goal: newSettings.calorie_goal ? Number(newSettings.calorie_goal) : null,
            water_goal_ml: waterGoal,
        };

        setLocalSettings(updated);
        try {
            localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(updated));
        } catch {}

        // Separate core profile columns to prevent "column profiles.water_goal_ml does not exist" error rollback
        const profilePayload = {
            weight_kg: updated.weight_kg,
            height_cm: updated.height_cm,
            age: updated.age,
            gender: updated.gender,
            bmr_override: updated.bmr_override,
            calorie_goal: updated.calorie_goal,
        };

        try {
            await updateProfile(profilePayload);
        } catch (err) {
            console.warn('[useCalories] Saved BMR settings locally:', err.message);
        }

        return updated;
    }, [localSettings, updateProfile]);

    /**
     * Directly update daily water goal
     */
    const saveWaterGoal = useCallback(async (newGoalMl) => {
        const goal = Math.max(250, Math.min(10000, Number(newGoalMl) || 3000));
        try {
            localStorage.setItem('cal_water_goal_ml', String(goal));
        } catch {}

        const updated = {
            ...localSettings,
            water_goal_ml: goal,
        };

        setLocalSettings(updated);
        try {
            localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(updated));
        } catch {}
        // On its own, so an older profiles table without this column loses nothing else
        await updateProfile({ water_goal_ml: goal });

        return updated;
    }, [localSettings, updateProfile]);

    // The body on a given day: the latest weigh-in up to then, and the BMR that goes with it
    const bodyOn = useCallback((date) => {
        const kg = Number(weightLogs.find(w => w.date <= date)?.weight_kg) || Number(localSettings.weight_kg) || 70;
        // A number typed in comes first, then the latest InBody scan, then the formula
        const own = Number(localSettings.bmr_override) > 500;
        const scan = own ? null : scans.find(s => s.scan_date <= date && Number(s.bmr) > 0) || null;
        return { kg, scan, bmr: scan ? Number(scan.bmr) : calculateMifflinBmr({ ...localSettings, weight_kg: kg }) };
    }, [weightLogs, localSettings, scans]);

    /**
     * Saves a scan: its weight joins the weight log for that day, and the BMR
     * of the newest scan replaces one typed in earlier.
     */
    const saveInbodyScan = useCallback(async (scan, before = null) => {
        const newest = !scans.some(s => s !== before && s.scan_date > scan.scan_date);
        await saveScan(scan, before);
        await logDailyWeight({ weight_kg: scan.weight_kg, date: scan.scan_date });
        if (scan.bmr && newest && localSettings.bmr_override) {
            const isToday = scan.scan_date === format(new Date(), 'yyyy-MM-dd');
            await saveBmrSettings({ ...localSettings, ...(isToday ? { weight_kg: scan.weight_kg } : {}), bmr_override: null });
        }
    }, [scans, saveScan, logDailyWeight, saveBmrSettings, localSettings]);

    // Expected Daily BMR
    const expectedBmr = useMemo(() => bodyOn(activeDate).bmr, [bodyOn, activeDate]);

    // The targets in force on the active day, or null before a goal was picked
    const targets = useMemo(() => targetsFor(planOn(plans, activeDate), bodyOn(activeDate)), [plans, activeDate, bodyOn]);

    const planToday = useMemo(() => targetsFor(planOn(plans, todayStr), bodyOn(todayStr)), [plans, todayStr, bodyOn]);

    // Calories to eat on any day, before exercise is added
    const goalOn = useCallback((date) => {
        const body = bodyOn(date);
        return targetsFor(planOn(plans, date), body)?.calories || Number(localSettings.calorie_goal) || body.bmr;
    }, [plans, bodyOn, localSettings.calorie_goal]);

    // Active day's logged weight & most recent weight
    const todayWeightLog = useMemo(() => {
        return weightLogs.find(w => w.date === activeDate) || null;
    }, [weightLogs, activeDate]);

    const currentWeight = useMemo(() => {
        if (weightLogs.length > 0) return Number(weightLogs[0].weight_kg);
        return Number(localSettings.weight_kg) || 70;
    }, [weightLogs, localSettings]);

    // Summary for the active selected date
    const dailySummary = useMemo(() => {
        const dayLogs = logs.filter(l => l.date === activeDate);
        const intakeLogs = dayLogs.filter(l => l.type === 'intake' && l.meal_type !== 'water');
        const burnLogs = dayLogs.filter(l => l.type === 'burn');

        const totalIntake = Math.round(
            intakeLogs.reduce((sum, l) => sum + (parseFloat(l.calories) || 0), 0)
        );
        const totalProtein = Math.round(
            intakeLogs.reduce((sum, l) => sum + (parseFloat(l.protein_g) || 0), 0) * 10
        ) / 10;
        const totalCarbs = Math.round(
            intakeLogs.reduce((sum, l) => sum + (parseFloat(l.carbs_g) || 0), 0) * 10
        ) / 10;
        const totalFat = Math.round(
            intakeLogs.reduce((sum, l) => sum + (parseFloat(l.fat_g) || 0), 0) * 10
        ) / 10;
        const totalFiber = Math.round(
            intakeLogs.reduce((sum, l) => sum + (parseFloat(l.fiber_g) || 0), 0) * 10
        ) / 10;
        const totalSugar = Math.round(
            intakeLogs.reduce((sum, l) => sum + (parseFloat(l.sugar_g) || 0), 0) * 10
        ) / 10;

        const exerciseBurn = Math.round(
            burnLogs.reduce((sum, l) => sum + (parseFloat(l.calories) || 0), 0)
        );

        const movementBurn = movementOf(expectedBmr);
        const totalBurn = expectedBmr + movementBurn + exerciseBurn;
        const netBalance = totalIntake - totalBurn; // Negative = Deficit, Positive = Surplus

        // Hydration calculation: combine water_logs and any water in calorie_logs
        const directDayWater = waterLogs.filter(w => w.date === activeDate);
        const calDayWater = dayLogs.filter(l => l.meal_type === 'water').map(l => ({
            id: l.id,
            user_id: l.user_id,
            date: l.date,
            amount_ml: Math.round(Number(l.grams) || 250),
            created_at: l.created_at,
            source_table: 'calorie_logs',
        }));
        const waterMap = new Map();
        [...directDayWater, ...calDayWater].forEach(w => waterMap.set(w.id, w));
        const dayWaterLogs = Array.from(waterMap.values()).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

        const totalWaterMl = dayWaterLogs.reduce((sum, w) => sum + (Number(w.amount_ml) || 0), 0);
        const waterGoalMl = targets?.water || Number(localSettings.water_goal_ml) || 3000;
        const waterPct = Math.min(100, Math.round((totalWaterMl / waterGoalMl) * 100));

        return {
            date: activeDate,
            plan: targets,
            intakeLogs,
            burnLogs,
            waterLogs: dayWaterLogs,
            totalWaterMl,
            waterGoalMl,
            waterPct,
            totalIntake,
            totalProtein,
            totalCarbs,
            totalFat,
            totalFiber,
            totalSugar,
            expectedBmr,
            movementBurn,
            exerciseBurn,
            totalBurn,
            netBalance,
            isDeficit: netBalance <= 0,
            deficitOrSurplusAmount: Math.abs(netBalance),
        };
    }, [logs, waterLogs, activeDate, expectedBmr, targets, localSettings.water_goal_ml]);

    // 7-day trend data for charts (Calories + Macros + Weight + Water)
    const weeklyTrend = useMemo(() => {
        const days = [];
        for (let i = 6; i >= 0; i--) {
            const d = subDays(new Date(), i);
            const dStr = format(d, 'yyyy-MM-dd');
            const dayLogs = logs.filter(l => l.date === dStr);
            const dayIntake = dayLogs.filter(l => l.type === 'intake' && l.meal_type !== 'water');
            const dayWeight = weightLogs.find(w => w.date === dStr);

            // Compute water from both sources
            const directW = waterLogs.filter(w => w.date === dStr);
            const calW = dayLogs.filter(l => l.meal_type === 'water').map(l => ({
                id: l.id,
                amount_ml: Math.round(Number(l.grams) || 250),
            }));
            const dayWaterMap = new Map();
            [...directW, ...calW].forEach(w => dayWaterMap.set(w.id, Number(w.amount_ml) || 0));
            const dayWater = Array.from(dayWaterMap.values()).reduce((s, v) => s + v, 0);

            const intake = Math.round(
                dayIntake.reduce((s, l) => s + (parseFloat(l.calories) || 0), 0)
            );
            const protein = Math.round(
                dayIntake.reduce((s, l) => s + (parseFloat(l.protein_g) || 0), 0) * 10
            ) / 10;
            const carbs = Math.round(
                dayIntake.reduce((s, l) => s + (parseFloat(l.carbs_g) || 0), 0) * 10
            ) / 10;
            const fat = Math.round(
                dayIntake.reduce((s, l) => s + (parseFloat(l.fat_g) || 0), 0) * 10
            ) / 10;
            const fiber = Math.round(
                dayIntake.reduce((s, l) => s + (parseFloat(l.fiber_g) || 0), 0) * 10
            ) / 10;
            const sugar = Math.round(
                dayIntake.reduce((s, l) => s + (parseFloat(l.sugar_g) || 0), 0) * 10
            ) / 10;

            const exBurn = Math.round(
                dayLogs.filter(l => l.type === 'burn').reduce((s, l) => s + (parseFloat(l.calories) || 0), 0)
            );
            const totalBurn = expectedBmr + movementOf(expectedBmr) + exBurn;
            days.push({
                date: dStr,
                dayLabel: format(d, 'EEE'),
                dayNumber: format(d, 'd'),
                intake,
                exerciseBurn: exBurn,
                bmr: expectedBmr,
                totalBurn,
                net: intake - totalBurn,
                protein,
                carbs,
                fat,
                fiber,
                sugar,
                weight: dayWeight ? Number(dayWeight.weight_kg) : null,
                hasWeight: Boolean(dayWeight),
                waterMl: dayWater,
                waterL: Math.round((dayWater / 1000) * 10) / 10,
            });
        }
        return days;
    }, [logs, weightLogs, waterLogs, expectedBmr]);

    // 7-day weight statistics (change, min, max)
    const weekWeightStats = useMemo(() => {
        const loggedInWeek = weeklyTrend.filter(d => d.weight !== null);
        if (loggedInWeek.length === 0) {
            return {
                count: 0,
                startWeight: null,
                latestWeight: null,
                change: 0,
                min: null,
                max: null,
            };
        }
        const weights = loggedInWeek.map(d => d.weight);
        const startWeight = loggedInWeek[0].weight;
        const latestWeight = loggedInWeek[loggedInWeek.length - 1].weight;
        const change = Math.round((latestWeight - startWeight) * 10) / 10;
        const min = Math.min(...weights);
        const max = Math.max(...weights);
        return {
            count: loggedInWeek.length,
            startWeight,
            latestWeight,
            change,
            min,
            max,
        };
    }, [weeklyTrend]);

    return {
        logs,
        loadingLogs,
        foodCatalog,
        bmrSettings: localSettings,
        expectedBmr,
        targets,
        planToday,
        goalOn,
        bodyOn,
        savePlan,
        scans,
        saveInbodyScan,
        removeScan,
        userId: profile?.id || null,
        dailySummary,
        weeklyTrend,
        weightLogs,
        waterLogs,
        todayWeightLog,
        currentWeight,
        weekWeightStats,
        searchFoodDatabase,
        lookupAndCacheFood,
        addCustomFood,
        updateSavedFood,
        addFoodIntake,
        addExerciseBurn,
        deleteCalorieLog,
        stashLog,
        updateFoodLog,
        addWater,
        deleteWaterLog,
        undoLastWater,
        logDailyWeight,
        deleteDailyWeight,
        saveBmrSettings,
        saveWaterGoal,
        estimateExerciseBurn,
    };
}
