import { useCallback } from 'react';
import useDatedRows from './useDatedRows';

const SCANS = {
    table: 'inbody_scans',
    dateColumn: 'scan_date',
    columns: ['weight_kg', 'skeletal_muscle_kg', 'body_fat_pct', 'body_fat_kg', 'bmr', 'visceral_fat_level', 'body_water_l'],
};

/** InBody scans, newest first. Only the numbers are kept, never the photo. */
export default function useInbodyScans() {
    const { rows: scans, save, remove: removeScan } = useDatedRows(SCANS);

    /** `before` is the scan being edited; moving it to another day leaves nothing behind. */
    const saveScan = useCallback(async (scan, before = null) => {
        if (before && before.scan_date !== scan.scan_date) await removeScan(before);
        await save(() => scan);
    }, [save, removeScan]);

    return { scans, saveScan, removeScan };
}
