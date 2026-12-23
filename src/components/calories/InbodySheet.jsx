import React, { useEffect, useRef, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { ChevronDown } from 'lucide-react';
import Modal from '../Modal';
import { SheetHead, OpenRow, PlanRow, num, one } from './parts';
import { Note } from './DaySheets';
import { compressImageFile, readInbodyImage } from '../../lib/groq';
import { SCAN_FIELDS, checkScan, doubtsAbout, readScan, scanChange, scanLine, scanNote } from '../../lib/inbody';

const EMPTY = Object.fromEntries(SCAN_FIELDS.map((f) => [f.key, '']));
const longDay = (date) => format(parseISO(date), 'd MMM yyyy');

/** Check what was read from the photo, type a scan in, or correct a saved one. */
const ScanForm = ({ photo, scan, cal, onBack, onSaved }) => {
    const today = format(new Date(), 'yyyy-MM-dd');
    const [values, setValues] = useState(() => (scan ? Object.fromEntries(SCAN_FIELDS.map((f) => [f.key, scan[f.key] ? String(Number(scan[f.key])) : ''])) : EMPTY));
    const [date, setDate] = useState(scan?.scan_date || today);
    const [reading, setReading] = useState(photo ? 'reading' : 'none'); // none | reading | read | failed
    const [dated, setDated] = useState(true);
    const [fatKg, setFatKg] = useState(null);
    const [errors, setErrors] = useState({});
    const [saving, setSaving] = useState(false);
    const [picture, setPicture] = useState(null);
    const [zoomed, setZoomed] = useState(false);
    const fields = useRef({});

    useEffect(() => {
        if (!photo) return undefined;
        let left = false;
        const url = URL.createObjectURL(photo);
        setPicture(url);
        (async () => {
            try {
                // Larger than for food labels: the sheet is a full page of small print
                const read = readScan(await readInbodyImage(await compressImageFile(photo, 1600, 0.85)), today);
                if (left) return;
                if (!read.found) throw new Error('No numbers found');
                setValues(read.values);
                setFatKg(read.fatKg);
                if (read.date) setDate(read.date);
                setDated(Boolean(read.date));
                setReading('read');
            } catch (err) {
                console.warn('[InbodySheet] The photo could not be read:', err.message);
                if (!left) setReading('failed');
            }
        })();
        return () => { left = true; URL.revokeObjectURL(url); };
        // Only the photo the form was opened with
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const { scans, weightLogs, bmrSettings } = cal;
    const doubts = reading === 'read' ? doubtsAbout(values, fatKg) : {};
    const replaces = scans.find((s) => s.scan_date === date && s.scan_date !== scan?.scan_date);
    const weighed = weightLogs.find((w) => w.date === date);
    const isNewest = !scans.some((s) => s.scan_date > date && s.scan_date !== scan?.scan_date);
    const notes = {
        weight_kg: weighed && values.weight_kg && Number(weighed.weight_kg) !== Number(values.weight_kg)
            ? `Replaces the ${one(weighed.weight_kg)} kg logged that day` : 'Also saved as your weight that day',
        bmr: !isNewest || !values.bmr ? '' : bmrSettings.bmr_override ? `Replaces the ${num(bmrSettings.bmr_override)} you set` : 'Used in your plan',
    };

    const save = async (e) => {
        e.preventDefault();
        const checked = checkScan(values);
        setErrors(checked.errors || {});
        if (checked.errors) {
            fields.current[SCAN_FIELDS.find((f) => checked.errors[f.key]).key]?.focus();
            return;
        }
        setSaving(true);
        await cal.saveInbodyScan({ ...checked.scan, scan_date: date }, scan);
        onSaved(date);
    };

    const busy = reading === 'reading';
    return (
        <form className="c-sheet" onSubmit={save} noValidate>
            <SheetHead title={photo && reading !== 'failed' ? 'Check these numbers' : scan ? 'Edit scan' : 'Your scan'} onBack={onBack} />
            {picture && (
                <button type="button" className={`c-sheet-photo ${zoomed ? 'is-zoomed' : ''}`} aria-pressed={zoomed} aria-label="Enlarge the photo" onClick={() => setZoomed(!zoomed)}>
                    <img className={`c-photo is-page ${busy ? 'is-reading' : ''}`} src={picture} alt="Your result sheet" />
                </button>
            )}
            <div role="status">
                {busy && <p className="c-note">Reading your scan…</p>}
                {reading === 'read' && <p className="c-note">Read from your scan. Fix anything that looks wrong. Tap the photo to read it up close.</p>}
                {reading === 'failed' && <p className="c-note">That photo couldn't be read. Go back and try again with the sheet flat and in good light, or type the numbers here.</p>}
            </div>
            {!busy && (
                <>
                    <div style={{ marginTop: 10 }}>
                        <PlanRow title="Date" note={replaces ? 'Replaces the scan saved for that day' : dated ? '' : 'Not found on the sheet'} warn={!replaces && !dated}>
                            <label className="c-pick c-scan-date">
                                {longDay(date)}<ChevronDown size={16} />
                                <input
                                    type="date"
                                    value={date}
                                    max={today}
                                    onChange={(e) => { if (e.target.value && e.target.value <= today) { setDate(e.target.value); setDated(true); } }}
                                    onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* the browser opens its own */ } }}
                                    aria-label="Date of the scan"
                                />
                            </label>
                        </PlanRow>
                        {SCAN_FIELDS.map((f) => (
                            <PlanRow
                                key={f.key}
                                title={f.label}
                                note={doubts[f.key] || (reading === 'read' && !values[f.key] ? 'Not found on the sheet' : notes[f.key])}
                                warn={Boolean(doubts[f.key])}
                                error={errors[f.key]}
                            >
                                <label className="c-num">
                                    <input
                                        ref={(el) => { fields.current[f.key] = el; }}
                                        type="text"
                                        inputMode="decimal"
                                        aria-label={f.unit ? `${f.label}, ${f.unit}` : f.label}
                                        aria-invalid={Boolean(errors[f.key])}
                                        value={values[f.key]}
                                        onFocus={(e) => e.target.select()}
                                        onChange={(e) => {
                                            const text = e.target.value.replace(',', '.').replace(/[^\d.]/g, '');
                                            setValues((v) => ({ ...v, [f.key]: text }));
                                            setErrors((x) => ({ ...x, [f.key]: undefined }));
                                        }}
                                    />
                                    <small>{f.unit}</small>
                                </label>
                            </PlanRow>
                        ))}
                    </div>
                    <div className="c-actions"><button type="submit" className="c-btn" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button></div>
                </>
            )}
        </form>
    );
};

const Figure = ({ title, note, value, unit, change, good }) => (
    <PlanRow title={title} note={note}>
        <span className={`c-scan-value ${change === undefined ? 'is-single' : ''}`}>
            <b>{value}</b><small>{unit}</small>
            {change !== undefined && <i className={good ? 'is-good' : ''}>{change ? `${change > 0 ? '+' : '−'}${one(Math.abs(change))}` : change === 0 ? '0' : ''}</i>}
        </span>
    </PlanRow>
);

const ScanView = ({ scan, before, usedForPlan, others, onBack, onOpen, onEdit, onRemove, onNew, onAdvice }) => {
    const change = scanChange(scan, before);
    const has = (k) => Number(scan[k]) > 0;
    const diff = (k) => (change ? change[k] : undefined);
    return (
        <div className="c-sheet">
            <SheetHead title="InBody scan" onBack={onBack} />
            <p className="c-note" style={{ marginBottom: 10 }}>{longDay(scan.scan_date)}{before ? `, compared with ${longDay(before.scan_date)}` : ''}</p>
            <div>
                {has('skeletal_muscle_kg') && <Figure title="Muscle" note="Skeletal muscle" value={one(scan.skeletal_muscle_kg)} unit="kg" change={diff('skeletal_muscle_kg')} good={diff('skeletal_muscle_kg') > 0} />}
                {has('body_fat_kg') && <Figure title="Body fat" note={`${one(scan.body_fat_pct)}% of your weight`} value={one(scan.body_fat_kg)} unit="kg" change={diff('body_fat_kg')} good={diff('body_fat_kg') < 0} />}
                <Figure title="Weight" value={one(scan.weight_kg)} unit="kg" change={diff('weight_kg')} />
                {has('bmr') && <Figure title="BMR" note={usedForPlan ? 'Used in your plan' : ''} value={num(scan.bmr)} unit="a day" change={diff('bmr')} />}
                {has('visceral_fat_level') && <Figure title="Visceral fat" note="Fat around the organs" value={one(scan.visceral_fat_level)} unit="level" change={diff('visceral_fat_level')} good={diff('visceral_fat_level') < 0} />}
                {has('body_water_l') && <Figure title="Body water" value={one(scan.body_water_l)} unit="L" change={diff('body_water_l')} />}
            </div>
            <Note note={scanNote(change)} />
            <div className="c-links" style={{ marginTop: 6 }}>
                <button type="button" className="c-link" onClick={onEdit}>Edit</button>
                <button type="button" className="c-link" onClick={onRemove}>Remove</button>
            </div>
            {others.length > 0 && (
                <>
                    <p className="c-label">Other scans</p>
                    {others.map((s) => (
                        <OpenRow
                            key={s.scan_date}
                            title={longDay(s.scan_date)}
                            note={scanLine(s)}
                            onClick={() => onOpen(s.scan_date)}
                        />
                    ))}
                </>
            )}
            <div className="c-actions">
                <button type="button" className={`c-btn ${onAdvice ? 'is-plain' : ''}`} onClick={onNew}>New scan</button>
                {onAdvice && <button type="button" className="c-btn" onClick={onAdvice}>Get advice</button>}
            </div>
        </div>
    );
};

/** InBody scans: add one from a photo, check it, and see what changed. */
const InbodySheet = ({ isOpen, onClose, onBack, cal, onAdvice, onRemoved }) => {
    const { scans, bodyOn } = cal;
    const [view, setView] = useState({ name: 'latest' }); // latest | add | form
    const [day, setDay] = useState(null);
    const file = useRef(null);
    const top = useRef(null);
    useEffect(() => { if (isOpen) { setView({ name: 'latest' }); setDay(null); } }, [isOpen]);
    // Each view starts at its top, not where the one before was scrolled to
    useEffect(() => { top.current?.closest('.lt-modal-body')?.scrollTo(0, 0); }, [view, day]);

    const at = Math.max(0, scans.findIndex((s) => s.scan_date === day));
    const scan = scans[at];
    const adding = view.name === 'add' || (view.name === 'latest' && !scan);
    const toLatest = () => setView({ name: 'latest' });

    return (
        <Modal isOpen={isOpen} onClose={onClose} maxWidth="420px" ariaLabel="InBody scan">
            <span ref={top} />
            {view.name === 'form' ? (
                <ScanForm key={view.id} photo={view.photo} scan={view.scan} cal={cal} onBack={() => setView({ name: view.scan ? 'latest' : 'add' })} onSaved={(date) => { setDay(date); toLatest(); }} />
            ) : adding ? (
                <div className="c-sheet">
                    <SheetHead title="Add an InBody scan" onBack={scan ? toLatest : onBack} />
                    <p className="c-advice">Take a photo of your result sheet, or pick one from your gallery.</p>
                    <p className="c-note" style={{ marginTop: 10 }}>
                        The app reads your weight, muscle, body fat and BMR, and you check them before saving. The photo is sent to Groq to be read. Only the numbers are saved.
                    </p>
                    <div className="c-actions"><button type="button" className="c-btn" onClick={() => file.current?.click()}>Add photo</button></div>
                    <div className="c-links" style={{ marginTop: 6, justifyContent: 'center' }}>
                        <button type="button" className="c-link" onClick={() => setView({ name: 'form', id: Date.now() })}>Type the numbers instead</button>
                    </div>
                    <input
                        ref={file}
                        type="file"
                        accept="image/*"
                        hidden
                        onChange={(e) => {
                            const photo = e.target.files?.[0];
                            e.target.value = '';
                            if (photo) setView({ name: 'form', photo, id: Date.now() });
                        }}
                    />
                </div>
            ) : (
                <ScanView
                    scan={scan}
                    before={scans[at + 1]}
                    usedForPlan={bodyOn(format(new Date(), 'yyyy-MM-dd')).scan?.scan_date === scan.scan_date}
                    others={scans.filter((s) => s !== scan)}
                    onBack={onBack}
                    onOpen={setDay}
                    onEdit={() => setView({ name: 'form', scan, id: Date.now() })}
                    onRemove={() => { setDay(null); onRemoved(scan); }}
                    onNew={() => setView({ name: 'add' })}
                    onAdvice={onAdvice}
                />
            )}
        </Modal>
    );
};

export default InbodySheet;
