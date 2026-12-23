import { useCallback, useEffect, useRef, useState } from 'react';
import { writeAdvice } from '../lib/groq';
import { checkWords, factsForAI, isEmptyDay, ownWords, whatsNew } from '../lib/advice';

const STORE = 'cal_day_update';
const HOUR = 60 * 60 * 1000;
const PATIENCE = 12 * 1000;

const readSaved = () => {
    try { return JSON.parse(localStorage.getItem(STORE)); } catch { return null; }
};

/** The AI's words when they arrive in time and hold up, otherwise the app's own. */
const wordsFor = async (kind, facts) => {
    const own = ownWords(kind, facts);
    // Nothing to talk about yet, so there's nothing to send
    if ((kind === 'day' && facts.empty) || (kind === 'weight' && facts.weight.change === null)) return { words: own, byAI: true };
    let timer;
    try {
        const told = factsForAI(kind, facts);
        const answer = await Promise.race([
            writeAdvice(kind, told),
            new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('took too long')), PATIENCE); }),
        ]);
        const words = checkWords(kind, answer, told);
        if (words) return { words, byAI: true };
        console.warn('[useAdvice] Using the app\'s own words: the answer didn\'t match the numbers');
    } catch (err) {
        console.warn('[useAdvice] Using the app\'s own words:', err.message);
    } finally {
        clearTimeout(timer);
    }
    return { words: own, byAI: false };
};

/**
 * Advice on request, and from 7 pm today's update, ready before it's asked for.
 *
 * The update is written once, then checked every hour while the page is open:
 * it's rewritten when something was logged and left alone otherwise. Opening it
 * after logging something rewrites it straight away, so it's never out of date.
 */
export default function useAdvice({ ready, evening, now, today, userId, snapshot, getFacts }) {
    const key = JSON.stringify(snapshot);
    const [saved, setSaved] = useState(readSaved);
    const [answers, setAnswers] = useState({}); // now and weight, while the page is open
    const [writing, setWriting] = useState({});
    const busy = useRef({});
    const update = saved?.date === today && saved.userId === userId ? saved : null;

    const latest = useRef();
    latest.current = { key, update, snapshot, today, userId, getFacts };

    const write = useCallback(async (kind) => {
        if (busy.current[kind]) return;
        busy.current[kind] = true;
        setWriting((w) => ({ ...w, [kind]: true }));
        const started = latest.current;
        const { words, byAI } = await wordsFor(kind, started.getFacts());
        if (kind === 'day') {
            const { update: old } = started;
            const at = new Date().toISOString();
            const same = old?.key === started.key;
            const next = same && !byAI
                ? { ...old, checkedAt: at } // still no AI: keep what's there and try again in an hour
                : {
                    date: started.today, userId: started.userId, key: started.key, snapshot: started.snapshot, words, byAI, at, checkedAt: at,
                    news: old && !same ? whatsNew(old.snapshot, started.snapshot) : old?.news || null,
                };
            setSaved(next);
            try { localStorage.setItem(STORE, JSON.stringify(next)); } catch { /* storage is full or blocked */ }
        } else {
            setAnswers((a) => ({ ...a, [kind]: { key: started.key, words } }));
        }
        busy.current[kind] = false;
        setWriting((w) => ({ ...w, [kind]: false }));
    }, []);

    useEffect(() => {
        if (!ready || !evening || isEmptyDay(snapshot)) return;
        const changed = update && (update.key !== key || !update.byAI);
        if (!update || (changed && now - new Date(update.checkedAt) >= HOUR)) write('day');
        // `snapshot` is covered by `key`
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ready, evening, key, now, update, write]);

    /** Called when the sheet opens: writes only if what's there is missing or out of date. */
    const ask = (kind) => {
        const has = kind === 'day' ? update : answers[kind];
        if (has?.key !== key) write(kind);
    };

    return { update, answers, writing, ask };
}
