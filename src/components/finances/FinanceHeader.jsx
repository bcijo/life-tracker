import React, { useEffect, useRef, useState } from 'react';

/**
 * Top bar that stays in normal flow at scroll=0 (never covering the hero) and
 * pins cleanly right below the mobile header (measured live so iOS safe areas
 * never misalign it) once the user scrolls past it.
 */
const FinanceHeader = ({ children }) => {
    const slotRef = useRef(null);
    const barRef = useRef(null);
    const [pin, setPin] = useState({ active: false, top: 0, left: 0, width: 0, padL: 0, padR: 0, height: 48 });

    useEffect(() => {
        const scroller = document.querySelector('.main-content-area');

        const measure = () => {
            const slot = slotRef.current;
            if (!slot) return;

            const mobileHeader = document.querySelector('.mobile-header');
            const headerVisible = mobileHeader && window.getComputedStyle(mobileHeader).display !== 'none';
            const headerBottom = headerVisible ? Math.max(0, mobileHeader.getBoundingClientRect().bottom) : 0;

            const slotRect = slot.getBoundingClientRect();
            const shouldPin = slotRect.top < headerBottom - 1;
            const barHeight = barRef.current?.offsetHeight || 48;

            if (shouldPin) {
                const fullBleed = window.innerWidth < 768;
                const left = fullBleed ? 0 : Math.max(0, slotRect.left - 12);
                const width = fullBleed ? window.innerWidth : Math.min(window.innerWidth - left, slotRect.width + 24);
                const padL = fullBleed ? Math.max(12, slotRect.left) : 12;
                const padR = fullBleed ? Math.max(12, window.innerWidth - slotRect.right) : 12;
                setPin((prev) => {
                    if (
                        prev.active &&
                        Math.abs(prev.top - headerBottom) < 1 &&
                        Math.abs(prev.left - left) < 1 &&
                        Math.abs(prev.width - width) < 1 &&
                        Math.abs(prev.padL - padL) < 1 &&
                        Math.abs(prev.padR - padR) < 1 &&
                        Math.abs(prev.height - barHeight) < 1
                    ) {
                        return prev;
                    }
                    return { active: true, top: headerBottom, left, width, padL, padR, height: barHeight };
                });
            } else {
                setPin((prev) => (prev.active ? { ...prev, active: false } : prev));
            }
        };

        measure();
        window.addEventListener('scroll', measure, { passive: true });
        window.addEventListener('resize', measure, { passive: true });
        scroller?.addEventListener('scroll', measure, { passive: true });

        return () => {
            window.removeEventListener('scroll', measure);
            window.removeEventListener('resize', measure);
            scroller?.removeEventListener('scroll', measure);
        };
    }, []);

    return (
        <div
            ref={slotRef}
            className="f-top-slot"
            style={pin.active ? { height: pin.height } : undefined}
        >
            <header
                ref={barRef}
                className={`f-top ${pin.active ? 'is-pinned' : ''}`}
                style={pin.active ? {
                    top: pin.top,
                    left: pin.left,
                    width: pin.width,
                    paddingLeft: pin.padL,
                    paddingRight: pin.padR,
                } : undefined}
            >
                {children}
            </header>
        </div>
    );
};

export default FinanceHeader;
