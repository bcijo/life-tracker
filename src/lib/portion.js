/**
 * Portions, in words people use: "2 pieces", "1½ katori", "150 g".
 *
 * A portion is { mode: 'unit' | 'weight', amount }. Weight is grams, or ml for
 * drinks (treated as 1 g per ml, as everywhere else in the app).
 */
import { resolveFoodUnit, normalizeFoodName } from './indianFoodCatalog';

const FRIENDLY = { fruit: 'piece', white: 'egg white' };
const PLURAL = {
    piece: 'pieces', cup: 'cups', glass: 'glasses', slice: 'slices', egg: 'eggs', 'egg white': 'egg whites',
    omelette: 'omelettes', banana: 'bananas', biscuit: 'biscuits', cookie: 'cookies', bar: 'bars', pack: 'packs',
    scoop: 'scoops', bowl: 'bowls', serving: 'servings', paratha: 'parathas',
};

/** Logged entries store a count in the name ("Roti × 2"). These take it apart. */
export const baseName = (name) => String(name || '').replace(/\s*×\s*\d+(?:\.\d+)?\s*$/, '').trim();
const countIn = (name) => {
    const m = String(name || '').match(/×\s*(\d+(?:\.\d+)?)\s*$/);
    return m ? parseFloat(m[1]) : null;
};

export const foodKey = (nameOrFood) => normalizeFoodName(baseName(typeof nameOrFood === 'string' ? nameOrFood : nameOrFood?.name));

export const unitOf = (food) => {
    const u = resolveFoodUnit(food);
    // "Roti, 2 pieces" rather than "Roti, 2 roti"
    const echoesName = u.isCountable && !u.isLiquid && String(food?.name || '').toLowerCase().includes(u.unitName);
    return {
        name: echoesName ? 'piece' : FRIENDLY[u.unitName] || u.unitName,
        grams: u.gramsPerUnit || 100,
        liquid: Boolean(u.isLiquid || food?.is_liquid),
        whole: u.isCountable && !u.isLiquid, // counted in whole ones (roti, egg)
        natural: u.unitName !== 'serving',
    };
};

export const weightUnit = (food) => (unitOf(food).liquid ? 'ml' : 'g');

export const portionGrams = (portion, food) => (portion.mode === 'unit' ? portion.amount * unitOf(food).grams : portion.amount);

export const defaultPortion = (food, parsed = null) => {
    if (parsed?.mode === 'unit' && parsed.count > 0) return { mode: 'unit', amount: parsed.count };
    if ((parsed?.mode === 'grams' || parsed?.mode === 'ml') && parsed.grams > 0) return { mode: 'weight', amount: parsed.grams };
    return unitOf(food).natural ? { mode: 'unit', amount: 1 } : { mode: 'weight', amount: 100 };
};

const fraction = (n) => {
    const rounded = Math.round(n * 100) / 100;
    const whole = Math.floor(rounded);
    const part = { 0.25: '¼', 0.5: '½', 0.75: '¾' }[Math.round((rounded - whole) * 100) / 100];
    return part ? `${whole || ''}${part}` : String(rounded);
};

export const portionText = (portion, food) => {
    if (portion.mode === 'weight') return `${Math.round(portion.amount * 10) / 10} ${weightUnit(food)}`;
    const { name } = unitOf(food);
    return `${fraction(portion.amount)} ${portion.amount > 1 ? PLURAL[name] || name : name}`;
};

/** One tap on − or +. Returns null when the food should come off the plate. */
export const bumpPortion = (portion, food, dir) => {
    const u = unitOf(food);
    const step = portion.mode === 'unit' ? (u.whole ? 1 : 0.5) : u.liquid ? 50 : 25;
    const amount = Math.round((portion.amount + dir * step) * 100) / 100;
    return amount > 0 ? { ...portion, amount } : null;
};

/** Same quantity, measured the other way. */
export const switchPortion = (portion, food, mode) => {
    if (portion.mode === mode) return portion;
    const grams = portionGrams(portion, food);
    return mode === 'weight'
        ? { mode, amount: Math.round(grams) }
        : { mode, amount: Math.max(0.5, Math.round((grams / unitOf(food).grams) * 2) / 2) };
};

/** The food behind a logged entry: the saved one, or rebuilt from the entry itself. */
export const foodOfEntry = (entry, catalog = []) => {
    const key = foodKey(entry.name);
    const saved = catalog.find((f) => (f.normalized_name || normalizeFoodName(f.name)) === key);
    if (saved) return saved;
    const per100 = (v) => (Number(entry.grams) > 0 ? Math.round(((Number(v) || 0) / entry.grams) * 1000) / 10 : 0);
    return {
        name: baseName(entry.name),
        normalized_name: key,
        calories_per_100g: Number(entry.calories_per_100g) || per100(entry.calories),
        protein_per_100g: per100(entry.protein_g),
        carbs_per_100g: per100(entry.carbs_g),
        fat_per_100g: per100(entry.fat_g),
        fiber_per_100g: per100(entry.fiber_g),
        sugar_per_100g: per100(entry.sugar_g),
    };
};

export const portionOfEntry = (entry) => {
    const count = countIn(entry.name);
    return count ? { mode: 'unit', amount: count } : { mode: 'weight', amount: Math.round(Number(entry.grams) || 0) };
};

/** "2 Roti, Dal Tadka": a meal on one line. */
export const mealLine = (entries) => entries.map((e) => {
    const count = countIn(e.name);
    return count && count !== 1 ? `${fraction(count)} ${baseName(e.name)}` : baseName(e.name);
}).join(', ');
