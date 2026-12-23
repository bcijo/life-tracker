import React from 'react';
import Modal from '../Modal';
import { SheetHead } from './parts';
import { KINDS, clock, dayRows, nowLine } from '../../lib/advice';

const Waiting = () => <span className="c-writing" role="status">Writing…</span>;

/**
 * "Right now" during the day, "Your day" from 7 pm, or "Your weight". The
 * numbers are the app's and show at once; only the sentences wait for the AI.
 */
const AdviceSheet = ({ isOpen, onClose, onBack, kind, facts, words, update, onChat }) => {
    const { title, then } = KINDS[kind];
    return (
        <Modal isOpen={isOpen} onClose={onClose} maxWidth="420px" ariaLabel={title}>
            <div className="c-sheet">
                <SheetHead title={title} onBack={onBack} />
                {kind === 'day' && update && words && (
                    <p className="c-note">Updated at {clock(update.at)}.{update.news ? ` New since last time: ${update.news}.` : ''}</p>
                )}
                <p className="c-advice">{kind === 'now' ? nowLine(facts) : words ? words.say : <Waiting />}</p>
                {kind === 'day' && !facts.empty && (
                    <dl className="c-lines is-day">
                        {dayRows(facts).map((r) => (
                            <div key={r.name}>
                                <dt>{r.name}</dt>
                                <dd>{r.value}{r.note && <small className={`is-${r.tone}`}>{r.note}</small>}</dd>
                            </div>
                        ))}
                    </dl>
                )}
                <div className="c-then">
                    <b>{then}</b>
                    <p>{words ? words.next : <Waiting />}</p>
                </div>
                <div className="c-actions"><button type="button" className="c-btn" disabled={!words} onClick={onChat}>Continue chat</button></div>
            </div>
        </Modal>
    );
};

export default AdviceSheet;
