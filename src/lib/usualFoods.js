/**
 * What this person usually eats, and what they mean when they type a meal.
 */
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { foodKey, foodOfEntry, portionOfEntry, defaultPortion } from './portion';
import { normalizeFoodName } from './indianFoodCatalog';

const isFood = (l) => l.type === 'intake' && l.meal_type !== 'water';

/**
 * Foods ordered by how likely they are at this meal: how often they were
 * eaten, counting this meal three times as much and older days less. Each
 * comes with the portion logged last time.
 */
export const usualFoods = (logs, catalog, meal, date) => {
    const seen = new Map();
    logs.filter(isFood).forEach((l) => {
        const age = differenceInCalendarDays(parseISO(date), parseISO(l.date));
        if (age < 0 || age > 120) return;
        const key = foodKey(l.name);
        if (!key) return;
        const at = seen.get(key) || { score: 0, latest: l };
        at.score += (l.meal_type === meal ? 3 : 1) * 0.5 ** (age / 21);
        // Prefer the portion last used at this meal, then the most recent one
        const better = (l.meal_type === meal) - (at.latest.meal_type === meal)
            || String(l.created_at || l.date).localeCompare(String(at.latest.created_at || at.latest.date));
        if (better > 0) at.latest = l;
        seen.set(key, at);
    });
    return [...seen.entries()]
        .sort((a, b) => b[1].score - a[1].score)
        .map(([key, { latest }]) => ({ key, food: foodOfEntry(latest, catalog), portion: portionOfEntry(latest) }));
};

/** The previous time this meal was logged, before `date`. */
export const lastMeal = (logs, catalog, meal, date) => {
    const before = logs.filter((l) => isFood(l) && l.meal_type === meal && l.date < date);
    if (!before.length) return null;
    const day = before.reduce((m, l) => (l.date > m ? l.date : m), '');
    const entries = before.filter((l) => l.date === day).sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
    return {
        date: day,
        entries,
        calories: entries.reduce((t, l) => t + (Number(l.calories) || 0), 0),
        items: entries.map((l) => ({ key: foodKey(l.name), food: foodOfEntry(l, catalog), portion: portionOfEntry(l) })),
    };
};

const NUMBER_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, half: 0.5 };

// "a bowl of curd" -> "1 curd", "two roti" -> "2 roti"
const tidyPart = (part) => part.trim()
    .replace(/^half\s+an?\b/i, 'half')
    .replace(/^(a|an|one|two|three|four|five|six|half)\b/i, (w) => String(NUMBER_WORDS[w.toLowerCase()]))
    .replace(/^(\d+(?:\.\d+)?)\s*(?:bowls?|katoris?|cups?|glass(?:es)?|plates?|pieces?|slices?|servings?)\s+(?:of\s+)?/i, '$1 ');

// "wraps" -> "wrap". Names are matched by what they contain, so "oat" still finds "Oats"
const singular = (text) => text.replace(/\b([a-z]{2,}[^s\W])s\b/gi, '$1');

/**
 * Reads what was typed. A single food gives { single, results, parsed };
 * several ("2 roti, dal and curd") give { parts: [{ text, item | null }] }.
 */
export const readMeal = (text, search, usualKeys = []) => {
    const rank = (food) => {
        const i = usualKeys.indexOf(food.normalized_name || normalizeFoodName(food.name));
        return i < 0 ? Infinity : i;
    };
    const find = (raw) => {
        const query = tidyPart(raw);
        const { parsedQuery } = search(query);
        const { results } = search(singular(query));
        const typed = normalizeFoodName(parsedQuery.cleanQuery);
        const words = normalizeFoodName(singular(parsedQuery.cleanQuery)).split(' ').filter(Boolean);
        const nameOf = (f) => f.normalized_name || normalizeFoodName(f.name);
        // What follows "with" doesn't make it that food: "milk" isn't "Chai with Milk"
        const headOf = (f) => nameOf(f).split(' with ')[0];
        const full = results.filter((f) => words.length && words.every((w) => headOf(f).includes(w)));
        const exact = full.find((f) => [typed, words.join(' ')].includes(nameOf(f)));
        // Foods eaten often come first; sort is stable, so the search order breaks ties
        const ordered = [...full].sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) - rank(b)));
        return { best: exact || ordered[0] || null, results: [...new Set([...(exact ? [exact] : []), ...ordered, ...results])], parsed: parsedQuery };
    };

    const whole = find(text);
    const pieces = text.split(/\s*(?:,|\+|&|\n|\band\b)\s*/i).filter((p) => p.trim());
    if (pieces.length < 2 || whole.best) {
        return { single: true, matched: Boolean(whole.best), results: whole.results, parsed: whole.parsed, query: whole.parsed.cleanQuery };
    }
    return {
        single: false,
        parts: pieces.map((p) => {
            const { best, parsed } = find(p);
            return {
                text: parsed.cleanQuery || p,
                item: best ? { key: foodKey(best), food: best, portion: defaultPortion(best, parsed), typed: Boolean(parsed.mode) } : null,
            };
        }),
    };
};
