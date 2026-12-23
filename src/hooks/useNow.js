import { useEffect, useState } from 'react';

/** The current time, refreshed every few minutes and when the app is reopened. */
export default function useNow(everyMs = 5 * 60 * 1000) {
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const tick = () => { if (document.visibilityState === 'visible') setNow(new Date()); };
        const timer = setInterval(tick, everyMs);
        document.addEventListener('visibilitychange', tick);
        return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
    }, [everyMs]);
    return now;
}
