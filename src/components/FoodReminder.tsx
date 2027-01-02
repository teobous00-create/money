import { AnimatePresence, motion } from 'motion/react';
import { Snowflake } from 'lucide-react';
import { useStore } from '../lib/store';
import { todayISO } from '../lib/format';
import { prepDone, toPrep } from '../lib/food';
import { ease } from './ui';

/** Food planned for tomorrow that needs something today (e.g. out of the freezer). Stays until you mark it done or the day passes. */
export function FoodReminder() {
  const food = useStore(s => s.prefs.food);
  const mine = useStore(s => !!s.prefs.analytics);
  const today = todayISO();
  const due = mine && food ? toPrep(food, today) : [];
  return (
    <AnimatePresence initial={false}>
      {due.map(x => (
        <motion.div key={x.d} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.3, ease }} style={{ overflow: 'hidden' }}>
          <div className="banner">
            <Snowflake size={20} style={{ color: 'var(--accent)', flex: 'none' }} />
            <div className="grow">
              <div className="bold small">{x.d === today ? 'For today' : 'For tomorrow'}</div>
              {x.items.map(i => <div key={i.id} className="small muted">{i.name} · {i.prep}</div>)}
            </div>
            <button className="fd-done" onClick={() => prepDone(x.d, x.items.map(i => i.id))}>Done</button>
          </div>
        </motion.div>
      ))}
    </AnimatePresence>
  );
}
