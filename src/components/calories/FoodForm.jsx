import React, { useEffect, useRef, useState } from 'react';
import { SheetHead } from './parts';
import { parseNutritionLabelImage, compressImageFile } from '../../lib/groq';
import { isLiquidFood, resolveFoodUnit } from '../../lib/indianFoodCatalog';

const PER_100 = [
    ['calories_per_100g', 'Calories'],
    ['protein_per_100g', 'Protein (g)'],
    ['carbs_per_100g', 'Carbs (g)'],
    ['fat_per_100g', 'Fat (g)'],
    ['fiber_per_100g', 'Fibre (g)'],
    ['sugar_per_100g', 'Sugar (g)'],
];

const startWith = (food, name) => {
    if (food) {
        const unit = resolveFoodUnit(food);
        return {
            name: food.name,
            ...Object.fromEntries(PER_100.map(([k]) => [k, String(food[k] ?? 0)])),
            is_liquid: Boolean(unit.isLiquid || food.is_liquid),
            unit_name: unit.unitName,
            grams_per_unit: String(unit.gramsPerUnit),
        };
    }
    const liquid = isLiquidFood({ name });
    return {
        name,
        ...Object.fromEntries(PER_100.map(([k]) => [k, ''])),
        is_liquid: liquid,
        unit_name: liquid ? 'glass' : '',
        grams_per_unit: liquid ? '200' : '',
    };
};

/**
 * Create a food, edit a saved one (`food`), or read one from a photo of its
 * nutrition label (`photo`). `onSave(form)` stores it.
 */
const FoodForm = ({ food = null, name = '', photo = null, onSave, onBack, saveLabel }) => {
    const [form, setForm] = useState(() => startWith(food, name));
    const [scan, setScan] = useState({ state: 'idle' }); // idle | reading | done | failed
    const [preview, setPreview] = useState(null);
    const [scanned, setScanned] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const fileRef = useRef(null);
    const latest = useRef(0);

    const set = (key) => (e) => {
        const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
        setForm((f) => ({ ...f, [key]: value }));
    };

    const read = async (file) => {
        if (!file) return;
        const run = ++latest.current;
        setPreview((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(file); });
        setScan({ state: 'reading' });
        setError('');
        try {
            const image = await compressImageFile(file, 1100, 0.8);
            const label = await parseNutritionLabelImage(image, form.name);
            if (run !== latest.current) return;
            setForm((f) => ({
                ...f,
                name: f.name || label.name,
                ...Object.fromEntries(PER_100.filter(([k]) => label[k] !== undefined).map(([k]) => [k, String(label[k])])),
                is_liquid: Boolean(label.is_liquid),
                unit_name: label.unit_name || f.unit_name,
                grams_per_unit: label.grams_per_unit ? String(label.grams_per_unit) : f.grams_per_unit,
            }));
            setScanned(true);
            setScan({ state: 'done' });
        } catch (err) {
            console.error('Label scan failed:', err);
            if (run === latest.current) setScan({ state: 'failed' });
        }
    };

    useEffect(() => {
        if (photo) read(photo);
        return () => { latest.current += 1; };
        // Only the photo the form was opened with
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

    const submit = async (e) => {
        e.preventDefault();
        if (!form.name.trim()) return setError('Give the food a name.');
        if (form.calories_per_100g === '' || !(Number(form.calories_per_100g) >= 0)) return setError('Add the calories per 100 g.');
        setSaving(true);
        setError('');
        try {
            await onSave({ ...form, name: form.name.trim(), source: scanned ? 'scan' : 'manual' });
        } catch (err) {
            setError(err.message || "That didn't save. Try again.");
            setSaving(false);
        }
        return undefined;
    };

    const unit = form.is_liquid ? 'ml' : 'g';
    return (
        <form className="c-sheet" onSubmit={submit} noValidate>
            <SheetHead title={food ? 'Edit food' : photo ? 'From the label' : 'New food'} onBack={onBack} />
            <div className="c-scroll is-tall">
                {preview && <img className={`c-photo ${scan.state === 'reading' ? 'is-reading' : ''}`} src={preview} alt="The label you photographed" />}
                <div role="status">
                    {scan.state === 'reading' && <p className="c-note">Reading the label…</p>}
                    {scan.state === 'done' && <p className="c-note">Check these against the label, then save.</p>}
                    {scan.state === 'failed' && (
                        <p className="c-note">
                            That photo couldn't be read. Try again with the nutrition table flat and in focus, or type the values below.
                        </p>
                    )}
                </div>
                <div className="c-fields">
                    <label className="c-field is-full">Name
                        <input type="text" value={form.name} onChange={set('name')} autoComplete="off" />
                    </label>
                </div>
                <p className="c-label">In 100 {unit}</p>
                <div className="c-fields" style={{ marginTop: 0 }}>
                    {PER_100.map(([key, label]) => (
                        <label className="c-field" key={key}>{label}
                            <input type="text" inputMode="decimal" value={form[key]} onChange={set(key)} placeholder="0" />
                        </label>
                    ))}
                </div>
                <p className="c-label">One serving (optional)</p>
                <div className="c-fields" style={{ marginTop: 0 }}>
                    <label className="c-field">Called
                        <input type="text" value={form.unit_name} onChange={set('unit_name')} placeholder="piece, cup, scoop" autoCapitalize="none" />
                    </label>
                    <label className="c-field">Weighs ({unit})
                        <input type="text" inputMode="decimal" value={form.grams_per_unit} onChange={set('grams_per_unit')} placeholder="30" />
                    </label>
                    <label className="c-check">
                        <input type="checkbox" checked={form.is_liquid} onChange={set('is_liquid')} />
                        It's a drink
                    </label>
                </div>
                {!food && (
                    <button type="button" className="c-link" onClick={() => fileRef.current?.click()} disabled={scan.state === 'reading'}>
                        {preview ? 'Take another photo' : 'Fill in from a photo of the label'}
                    </button>
                )}
                <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { read(e.target.files?.[0]); e.target.value = ''; }} />
            </div>
            <div className="c-foot" style={{ display: 'block' }}>
                {error && <p className="c-error" role="alert" style={{ margin: '0 0 10px' }}>{error}</p>}
                <button type="submit" className="c-btn is-wide" disabled={saving || scan.state === 'reading'}>
                    {saving ? 'Saving…' : saveLabel || 'Save'}
                </button>
            </div>
        </form>
    );
};

export default FoodForm;
