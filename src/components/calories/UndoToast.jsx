import React from 'react';
import { createPortal } from 'react-dom';

/** Short message with an Undo button, shown above the bottom navigation. */
const UndoToast = ({ message, onUndo }) => createPortal(
    <div className="cal-undo" role="status">
        <span>{message}</span>
        <button type="button" onClick={onUndo}>Undo</button>
        <style>{`
            .cal-undo {
                position: fixed;
                left: 12px;
                right: 12px;
                bottom: calc(86px + env(safe-area-inset-bottom, 0px));
                max-width: 420px;
                margin: 0 auto;
                z-index: 10020;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
                padding: 8px 8px 8px 16px;
                border-radius: 14px;
                background: var(--surface-elevated);
                border: 1px solid var(--surface-input-border);
                box-shadow: 0 12px 32px rgba(0, 0, 0, 0.28);
                color: var(--text-primary);
                font-size: 14px;
                animation: cal-undo-in 0.2s ease-out;
            }
            .cal-undo span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
            .cal-undo button {
                flex-shrink: 0;
                min-height: 44px;
                padding: 0 18px;
                border: none;
                border-radius: 10px;
                background: var(--surface-input);
                color: var(--accent-primary);
                font: inherit;
                font-weight: 800;
                cursor: pointer;
            }
            @keyframes cal-undo-in { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
        `}</style>
    </div>,
    document.body
);

export default UndoToast;
