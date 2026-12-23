import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import Modal from '../Modal';
import FoodForm from './FoodForm';
import PlanView from './PlanView';
import { SheetHead, num } from './parts';
import { normalizeFoodName } from '../../lib/indianFoodCatalog';
import { unitOf, weightUnit } from '../../lib/portion';
import { goalLabel } from '../../lib/plan';

const FoodsView = ({ foods, onBack, onOpen }) => {
    const [query, setQuery] = useState('');
    const shown = useMemo(() => {
        const q = normalizeFoodName(query);
        return foods.filter((f) => !q || normalizeFoodName(f.name).includes(q)).sort((a, b) => a.name.localeCompare(b.name));
    }, [foods, query]);
    return (
        <div className="c-sheet">
            <SheetHead title="My foods" onBack={onBack} />
            <div className="c-search">
                <Search size={18} />
                <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${foods.length} foods`} aria-label="Search my foods" />
            </div>
            <div className="c-links"><button type="button" className="c-link" onClick={() => onOpen({})}>New food</button></div>
            <div className="c-scroll is-tall">
                {shown.map((f) => (
                    <button key={f.id || f.name} type="button" className="c-row-main c-food-line" style={{ width: '100%' }} onClick={() => onOpen(f)}>
                        <span className="c-row-text">
                            <span className="c-row-title" style={{ fontSize: 16, overflowWrap: 'anywhere' }}>{f.name}</span>
                            <span className="c-row-sub">
                                {num(f.calories_per_100g)} calories in 100 {weightUnit(f)}{unitOf(f).natural ? `, one ${unitOf(f).name} is ${Math.round(unitOf(f).grams)} ${weightUnit(f)}` : ''}
                            </span>
                        </span>
                        <ChevronRight size={18} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
                    </button>
                ))}
                {!shown.length && <p className="c-note" style={{ padding: '14px 0' }}>{foods.length ? 'No food by that name.' : 'Foods you look up, scan or enter are kept here.'}</p>}
            </div>
        </div>
    );
};

/** Your plan and saved foods. `startAt` picks where it opens. */
const SettingsSheet = ({ isOpen, onClose, startAt = 'menu', cal, onScan }) => {
    const [view, setView] = useState(startAt);
    const [food, setFood] = useState(null);
    const { planToday, foodCatalog, addCustomFood, updateSavedFood } = cal;
    useEffect(() => { if (isOpen) { setView(startAt); setFood(null); } }, [isOpen, startAt]);

    const back = startAt === 'menu' ? () => setView('menu') : null;

    const item = (id, title, value) => (
        <button type="button" className="c-row-main c-food-line" style={{ width: '100%' }} onClick={() => setView(id)}>
            <span className="c-row-text"><span className="c-row-title" style={{ fontSize: 16 }}>{title}</span><span className="c-row-sub">{value}</span></span>
            <ChevronRight size={18} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
        </button>
    );

    return (
        <Modal isOpen={isOpen} onClose={onClose} maxWidth="460px" fill={view === 'foods' || view === 'food'} ariaLabel="Settings">
            {view === 'menu' && (
                <div className="c-sheet">
                    <SheetHead title="Settings" />
                    {item('plan', 'Your plan', planToday ? `${goalLabel(planToday.goal)}, ${num(planToday.calories)} calories a day` : 'Goal, body details and water')}
                    {item('foods', 'My foods', `${foodCatalog.length} saved`)}
                </div>
            )}
            {view === 'plan' && <PlanView cal={cal} onBack={back} onDone={onClose} onScan={onScan} />}
            {view === 'foods' && <FoodsView foods={foodCatalog} onBack={back} onOpen={(f) => { setFood(f.name ? f : null); setView('food'); }} />}
            {view === 'food' && (
                <FoodForm
                    food={food}
                    onBack={() => setView('foods')}
                    onSave={async (values) => { await (food ? updateSavedFood(food, values) : addCustomFood(values)); setView('foods'); }}
                />
            )}
        </Modal>
    );
};

export default SettingsSheet;
