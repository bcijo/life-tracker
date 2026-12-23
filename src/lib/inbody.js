/**
 * InBody scans: turning what the image model read into numbers that can be
 * trusted, and comparing one scan with the one before.
 */

export const SCAN_FIELDS = [
    { key: 'weight_kg', label: 'Weight', unit: 'kg', min: 20, max: 300, decimals: 1 },
    { key: 'skeletal_muscle_kg', label: 'Skeletal muscle', unit: 'kg', min: 5, max: 100, decimals: 1 },
    { key: 'body_fat_pct', label: 'Body fat', unit: '%', min: 2, max: 75, decimals: 1 },
    { key: 'bmr', label: 'BMR', unit: 'a day', min: 600, max: 5000, decimals: 0 },
    { key: 'visceral_fat_level', label: 'Visceral fat level', unit: '', min: 1, max: 60, decimals: 1 },
    { key: 'body_water_l', label: 'Body water', unit: 'L', min: 10, max: 120, decimals: 1 },
];
const KG_PER_LB = 0.45359237;

const round = (v, decimals = 1) => Math.round(v * 10 ** decimals) / 10 ** decimals;
const fits = (field, v) => Number.isFinite(v) && v >= field.min && v <= field.max;

/** "32.1 kg" → 32.1, "1,606 kcal" → 1606, "18,5" → 18.5 */
export const toNumber = (value) => {
    if (typeof value === 'number') return value;
    const found = String(value ?? '').match(/\d[\d.,]*/)?.[0].replace(/[.,]$/, '');
    if (!found) return NaN;
    return Number(/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(found) ? found.replace(/,/g, '') : found.replace(',', '.'));
};

const isDay = (text, today) => /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text))
    && new Date(text).toISOString().startsWith(text) && text >= '2000-01-01' && text <= today;

/**
 * Text for the "check these numbers" form from the model's reading. Anything
 * missing or impossible is left empty rather than guessed. `fatKg` is kept to
 * check the other numbers against.
 */
export const readScan = (raw, today) => {
    const mass = /lb/i.test(raw?.mass_unit || '') ? KG_PER_LB : 1;
    const water = /lb/i.test(raw?.water_unit || '') ? KG_PER_LB : 1; // a litre of water weighs a kilo
    const read = {
        weight_kg: toNumber(raw?.weight) * mass,
        skeletal_muscle_kg: toNumber(raw?.skeletal_muscle_mass) * mass,
        body_fat_pct: toNumber(raw?.percent_body_fat),
        bmr: toNumber(raw?.basal_metabolic_rate_kcal),
        visceral_fat_level: toNumber(raw?.visceral_fat_level),
        body_water_l: toNumber(raw?.total_body_water) * water,
    };
    const fatKg = toNumber(raw?.body_fat_mass) * mass;
    if (!Number.isFinite(read.body_fat_pct) && fatKg > 0 && read.weight_kg > 0) read.body_fat_pct = (fatKg / read.weight_kg) * 100;
    const values = Object.fromEntries(SCAN_FIELDS.map((f) => [f.key, fits(f, read[f.key]) ? String(round(read[f.key], f.decimals)) : '']));
    const date = String(raw?.test_date || '').slice(0, 10);
    return {
        date: isDay(date, today) ? date : null,
        values,
        fatKg: fatKg > 0 ? round(fatKg) : null,
        found: Object.values(values).filter(Boolean).length,
    };
};

/** Kilos of fat, worked out so it always matches the weight and the percentage. */
export const fatOf = ({ weight_kg: kg, body_fat_pct: pct }) => (Number(kg) > 0 && Number(pct) > 0 ? round((kg * pct) / 100) : null);

/**
 * One misread digit would throw off the plan, so numbers on a sheet are held
 * against each other. Returns { fieldKey: "what looks off" }.
 */
export const doubtsAbout = (values, fatKg = null) => {
    const [kg, muscle, pct, bmr] = ['weight_kg', 'skeletal_muscle_kg', 'body_fat_pct', 'bmr'].map((k) => toNumber(values[k]));
    const doubts = {};
    if (!(kg > 0) || !(pct > 0)) return doubts;
    const lean = kg * (1 - pct / 100);
    if (fatKg && Math.abs((kg * pct) / 100 - fatKg) > 0.6) doubts.body_fat_pct = `The sheet says ${fatKg} kg of fat, which doesn't fit this and the weight`;
    if (muscle > 0 && (muscle / lean < 0.42 || muscle / lean > 0.68)) doubts.skeletal_muscle_kg = 'Looks off for this weight and body fat';
    // Lean mass predicts BMR closely (Cunningham), whatever formula the machine uses
    const usual = 370 + 21.6 * lean;
    if (bmr > 0 && Math.abs(bmr - usual) / usual > 0.12) doubts.bmr = 'Looks off for the other numbers';
    return doubts;
};

/** The form as a row to save, or { errors } by field. */
export const checkScan = (values) => {
    const errors = {};
    const scan = {};
    SCAN_FIELDS.forEach((f) => {
        const text = String(values[f.key] ?? '').trim();
        const v = toNumber(text);
        if (!text) scan[f.key] = null;
        else if (!fits(f, v)) errors[f.key] = `Enter ${f.min.toLocaleString('en-IN')} to ${f.max.toLocaleString('en-IN')}`;
        else scan[f.key] = round(v, f.decimals);
    });
    if (!errors.weight_kg && !scan.weight_kg) errors.weight_kg = 'Add the weight';
    if (!Object.keys(errors).length && !scan.skeletal_muscle_kg && !scan.body_fat_pct && !scan.bmr) {
        errors.skeletal_muscle_kg = 'Add muscle, body fat or BMR';
    }
    if (Object.keys(errors).length) return { errors };
    return { scan: { ...scan, body_fat_kg: fatOf(scan) } };
};

/** "32.1 kg muscle, 18.5% fat" */
export const scanLine = (scan) => [
    scan.skeletal_muscle_kg && `${round(Number(scan.skeletal_muscle_kg))} kg muscle`,
    scan.body_fat_pct && `${round(Number(scan.body_fat_pct))}% fat`,
].filter(Boolean).join(', ') || `${round(Number(scan.weight_kg))} kg`;

/** What changed since the scan before, in the units shown. Null where either is missing. */
export const scanChange = (now, before) => before && Object.fromEntries(
    ['weight_kg', 'skeletal_muscle_kg', 'body_fat_pct', 'body_fat_kg', 'bmr', 'visceral_fat_level', 'body_water_l'].map((k) => [
        k, now[k] && before[k] ? round(Number(now[k]) - Number(before[k])) : null,
    ]),
);

const NOTICEABLE = 0.5; // kg; less than this can be the machine or the day

/** One sentence on the change between two scans. */
export const scanNote = (change) => {
    if (!change) return { text: 'Scan again in 6 to 8 weeks to see what changed.', tone: 'plain' };
    const { skeletal_muscle_kg: muscle, body_fat_kg: fat } = change;
    if (muscle === null || fat === null) return null;
    const [m, f] = [muscle, fat].map((v) => (Math.abs(v) < NOTICEABLE ? 0 : Math.sign(v)));
    if (m > 0 && f < 0) return { text: 'You gained muscle and lost fat.', tone: 'good' };
    if (m > 0 && !f) return { text: 'You gained muscle without gaining much fat.', tone: 'good' };
    if (m > 0) {
        return muscle >= fat
            ? { text: 'More of your gain is muscle than fat. Keep this pace.', tone: 'good' }
            : { text: 'More of your gain is fat than muscle. Eating a little less keeps more of it muscle.', tone: 'plain' };
    }
    if (!m && f < 0) return { text: 'You lost fat and kept your muscle.', tone: 'good' };
    if (!m && f > 0) return { text: 'Your fat went up while your muscle stayed about the same. Strength training and protein help.', tone: 'plain' };
    if (!m) return { text: 'About the same as last time. Small changes are normal from day to day.', tone: 'plain' };
    if (f < 0 && fat < muscle) return { text: 'You lost more fat than muscle. Strength training and protein help you keep the muscle.', tone: 'plain' };
    return { text: 'You lost some muscle. Strength training and enough protein help bring it back.', tone: 'plain' };
};
