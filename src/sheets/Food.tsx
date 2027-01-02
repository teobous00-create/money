import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronLeft, ChevronRight, Copy, Minus, Plus, Trash2 } from 'lucide-react';
import { Segmented, Sheet, toast, ease } from '../components/ui';
import { sync, useStore } from '../lib/store';
import { addDays, fromISO, haptic, todayISO } from '../lib/format';
import { n1, parseN } from '../lib/health';
import {
  AHEAD, FOOD_DEFAULTS, GROUPS, MEALS, addItems, ate, bump, carryMeal, dayOf, dropItem, eatenG, editFood, foodOf, getFood, grams, lastDay, mealG, mealOf, monday, names, needsSeed, newFood, often, plain, runSeed,
  plannedG, portions, putFood, removeFood, saveFoodPrefs, setAte, setMeal, setPortion, weekCount, weekOf, type Food, type FoodPrefs, type Group, type Item, type Meal,
} from '../lib/food';

type View = 'calendar' | 'week' | 'foods';
const fmt = (o: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat('en-GB', o); return (d: string) => f.format(fromISO(d)); };
const wd = fmt({ weekday: 'short' }), dm = fmt({ day: 'numeric', month: 'short' }), full = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
const title = (d: string) => { const t = todayISO(); return `${d === t ? 'Today, ' : d === addDays(t, 1) ? 'Tomorrow, ' : d === addDays(t, -1) ? 'Yesterday, ' : ''}${full(d)}`; };
const box = { boxShadow: 'none', background: 'var(--surface-2)' } as const;
const undoable = (text: string, run: () => void) => { const before = getFood(); run(); toast(text, { label: 'Undo', run: () => putFood(before) }); };
const useFood = () => useStore(s => s.prefs.food) ?? FOOD_DEFAULTS;

/** Tracker tab → Health → Food. */
export function FoodPanel() {
  const x = useFood();
  const [view, setView] = useState<View>('calendar');
  const [day, setDay] = useState<string | null>(null);
  const [add, setAdd] = useState<Meal | null>(null);
  const meal = useRef<Meal>('lunch');
  if (add) meal.current = add;
  useEffect(() => { if (needsSeed() && navigator.onLine) void sync().then(runSeed); }, []);   // after a sync, so it builds on the latest
  const shown = useRef(todayISO());       // keeps the sheet's content while it closes
  if (day) shown.current = day;
  return (
    <div>
      <div className="utabs" role="tablist">
        {([['calendar', 'Calendar'], ['week', 'Week'], ['foods', 'Foods']] as const).map(([v, l]) => <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{l}</button>)}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={view} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18, ease }}>
          {view === 'calendar' && <CalendarView x={x} open={setDay} />}
          {view === 'week' && <WeekView x={x} open={setDay} />}
          {view === 'foods' && <FoodsView x={x} />}
        </motion.div>
      </AnimatePresence>
      <Sheet open={!!day} onClose={() => { setAdd(null); setDay(null); }} title={title(shown.current)} full>
        <DayView key={shown.current} x={x} d={shown.current} go={setDay} add={setAdd} />
      </Sheet>
      <Sheet open={!!add} onClose={() => setAdd(null)} title={<>{MEALS.find(m => m.id === meal.current)!.label}<span className="small muted" style={{ fontWeight: 500 }}> · {full(shown.current)}</span></>} z={1} full>
        {add && <AddView x={x} d={shown.current} m={add} close={() => setAdd(null)} />}
      </Sheet>
    </div>
  );
}

function Bar({ x, d }: { x: FoodPrefs; d: string }) {
  const a = Math.min(100, (eatenG(x, d) / x.goal) * 100), b = Math.min(100 - a, (plannedG(x, d) / x.goal) * 100);
  return <span className="fd-bar"><span style={{ width: `${a}%`, background: 'var(--accent)' }} /><span style={{ width: `${b}%`, background: 'color-mix(in srgb, var(--accent) 42%, var(--surface-2))' }} /></span>;
}

// ------------------------------------------------------------- calendar

function CalendarView({ x, open }: { x: FoodPrefs; open: (d: string) => void }) {
  const today = todayISO();
  const [past, setPast] = useState(false);
  const days = past ? Array.from({ length: 30 }, (_, i) => addDays(today, -i - 1)) : Array.from({ length: AHEAD }, (_, i) => addDays(today, i + 1));
  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', padding: '4px 4px' }}>
        <span className="bold" style={{ fontSize: 17 }}>{past ? `${dm(days[29])} – ${dm(days[0])}` : `${dm(today)} – ${dm(days[AHEAD - 1])}`}</span>
        <button className="fd-link" onClick={() => setPast(!past)}>{past ? 'Next days' : 'Past days'}</button>
      </div>
      {!past && (
        <button className="card fd-today" onClick={() => open(today)}>
          <span className="row" style={{ justifyContent: 'space-between' }}><span className="bold" style={{ color: 'var(--accent)' }}>Today, {wd(today)} {Number(today.slice(8))}</span><span className="small muted num">{eatenG(x, today)} / {x.goal} g</span></span>
          <span style={{ fontWeight: 600, fontSize: 16.5 }}>{names(x, today, 'lunch') || <span className="muted" style={{ fontWeight: 500 }}>No lunch planned</span>}</span>
          <Bar x={x} d={today} />
        </button>
      )}
      <div className="list" style={{ marginTop: past ? 4 : 12 }}>
        {days.map(d => {
          const lunch = names(x, d, 'lunch'), e = eatenG(x, d), p = plannedG(x, d), g = mealG(x, d, 'lunch');
          const any = dayOf(x, d).items.length > 0;
          const sub = past ? `${e} g all day${p ? ` · ${p} g planned, not ticked` : ''}` : lunch ? `${g} g planned${p + e > g ? ` · ${p + e} g all day` : ''}` : `${p + e} g all day`;
          return (
            <button key={d} className="list-row hb-plain fd-day" aria-label={`${full(d)}: ${lunch || (any ? 'no lunch' : past ? 'nothing logged' : 'nothing planned')}`} onClick={() => open(d)}>
              <span className="fd-n"><span className="tiny muted">{wd(d)}</span><span className="num">{Number(d.slice(8))}</span></span>
              {any
                ? <span className="grow">{lunch ? <span style={{ fontWeight: 600 }}>{lunch}</span> : <span className="muted">{past ? 'No lunch' : 'No lunch planned'}</span>}<span className="tiny muted num" style={{ display: 'block' }}>{sub}</span></span>
                : <span className="grow muted">{past ? '–' : 'Nothing planned'}</span>}
              {!lunch && !past && <span className="hl-pm" aria-hidden><Plus size={18} /></span>}
            </button>
          );
        })}
      </div>
    </>
  );
}

// ------------------------------------------------------------- one day

function DayView({ x, d, go, add }: { x: FoodPrefs; d: string; go: (d: string) => void; add: (m: Meal) => void }) {
  const today = todayISO(), future = d > today;
  const day = dayOf(x, d), plan = day.items.filter(i => !ate(i));
  const [edit, setEdit] = useState<string | null>(null);
  const [carry, setCarry] = useState<Meal | null>(null);
  const pg = plannedG(x, d), eg = eatenG(x, d);
  const row = (i: Item) => (
    <div key={i.id} className="hb-plain">
      <div className="list-row" style={{ padding: 0, minHeight: 52 }}>
        {!future && <button className="fd-tick" role="checkbox" aria-checked={ate(i)} aria-label={`Ate ${foodOf(x, i.f)?.name}`} onClick={() => { haptic(8); setAte(d, [i.id], !ate(i)); }}><span className={`hb-check ${ate(i) ? 'on' : ''}`}>{ate(i) && <Check size={17} strokeWidth={3} />}</span></button>}
        <button className="row grow fd-item" style={{ paddingLeft: future ? 14 : 0 }} aria-expanded={edit === i.id} onClick={() => setEdit(edit === i.id ? null : i.id)}>
          <span className="grow">{foodOf(x, i.f)?.name ?? '?'}{i.n !== 1 && <span className="muted"> × {portions(i.n)}</span>}</span>
          <span className="num" style={{ fontWeight: 600 }}>{n1(Math.round(grams(x, i)))} g</span>
        </button>
      </div>
      <Fold open={edit === i.id}>
        <div className="hb-inline">
          <div className="row">
            <span className="small muted grow">{foodOf(x, i.f)?.unit}</span>
            <Count n={i.n} name={foodOf(x, i.f)?.name ?? ''} set={n => setPortion(d, i.id, n)} min={0.5} />
            <button className="hl-pm" style={{ color: 'var(--expense)' }} aria-label="Delete" onClick={() => undoable('Deleted', () => dropItem(d, i.id))}><Trash2 size={17} /></button>
          </div>
          <div className="fd-chips" style={{ gap: 6 }}>{MEALS.map(m => <button key={m.id} className={`hl-tag ${mealOf(i) === m.id ? 'on' : ''}`} style={{ height: 38 }} aria-pressed={mealOf(i) === m.id} onClick={() => { if (mealOf(i) !== m.id) { setMeal(d, i.id, m.id); setEdit(null); } }}>{m.label}</button>)}</div>
        </div>
      </Fold>
    </div>
  );
  return (
    <div className="sheet-body">
      <div className="row" style={{ justifyContent: 'space-between', marginTop: -4 }}>
        <button className="iconbtn" aria-label="Previous day" onClick={() => go(addDays(d, -1))}><ChevronLeft size={22} /></button>
        {d !== today && <button className="fd-link" onClick={() => go(today)}>Today</button>}
        <button className="iconbtn" aria-label="Next day" disabled={d >= lastDay()} style={{ opacity: d >= lastDay() ? 0.3 : 1 }} onClick={() => go(addDays(d, 1))}><ChevronRight size={22} /></button>
      </div>
      <div className="card fd-prot">
        <div className="row" style={{ justifyContent: 'space-between' }}><span className="bold">{future ? 'Protein planned' : 'Protein eaten'}</span>{!future && pg > 0 && <span className="small muted num">+{pg} g planned</span>}</div>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div><span className="num fd-big">{future ? pg + eg : eg}</span><span className="muted num" style={{ fontSize: 17, fontWeight: 600 }}> / {x.goal} g</span></div>
          {!future && plan.length > 0 && <button className="fd-link" onClick={() => { haptic(12); setAte(d, plan.map(i => i.id), true); }}>Ate it all</button>}
        </div>
        <Bar x={x} d={d} />
      </div>

      {MEALS.map(m => {
        const items = day.items.filter(i => mealOf(i) === m.id);
        return (
          <div key={m.id} className="fd-meal" data-meal={m.id}>
            <div className="row" style={{ gap: 8 }}>
              <span className="grow bold">{m.label}{items.length > 0 && <span className="small muted num" style={{ fontWeight: 500 }}> · {mealG(x, d, m.id)} g</span>}</span>
              {items.length > 0 && <button className="hl-pm" aria-label={`Copy or move ${m.label}`} aria-expanded={carry === m.id} onClick={() => setCarry(carry === m.id ? null : m.id)}><Copy size={16} /></button>}
              <button className="hl-pm" aria-label={`Add to ${m.label}`} onClick={() => add(m.id)}><Plus size={18} /></button>
            </div>
            <Fold open={carry === m.id && items.length > 0}><Carry d={d} m={m.id} movable={items.some(i => !ate(i))} done={to => { setCarry(null); if (to) go(to); }} /></Fold>
            {items.length > 0 && <div className="list" style={{ marginTop: 8 }}>{items.map(row)}</div>}
          </div>
        );
      })}

      {!future && (
        <div className="fd-two">
          {([['sweets', 'Sweets', 'a sweet'], ['junk', 'Junk', 'junk food']] as const).map(([k, l, one]) => (
            <div key={k} className="card">
              <div className="bold">{l}</div>
              <div className="row" style={{ gap: 6, marginTop: 8, justifyContent: 'space-between' }}>
                <button className="hl-pm" aria-label={`Remove ${one}`} disabled={!day[k]} onClick={() => bump(d, k, -1)}><Minus size={17} /></button>
                <span className="num bold" style={{ fontSize: 18 }}>{day[k] ?? 0}</span>
                <button className="hl-pm" aria-label={`Add ${one}`} onClick={() => { haptic(8); bump(d, k, 1); }}><Plus size={17} /></button>
              </div>
              <div className="tiny muted num" style={{ marginTop: 8 }}>{weekCount(x, d, k)} {monday(d) === monday(today) ? 'this week' : 'that week'}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Carry({ d, m, movable, done }: { d: string; m: Meal; movable: boolean; done: (to?: string) => void }) {
  const today = todayISO(), max = lastDay();
  const next = addDays(d, 1);
  const [span, setSpan] = useState<'one' | 'week' | 'all'>('one');
  const [to, setTo] = useState(next > max || next < today ? today : next);
  const from = next < today ? today : next;
  const days = span === 'one' ? [to] : Array.from({ length: span === 'week' ? 7 : AHEAD + 1 }, (_, i) => addDays(from, i)).filter(y => y <= max);
  const ok = span === 'one' ? !!to && to !== d && to >= today && to <= max : days.length > 0;
  const run = (copy: boolean) => {
    const before = getFood(), n = carryMeal(d, m, days, copy);
    if (!n) { toast('Those days already have this meal'); return; }
    toast(copy ? `Copied to ${n} ${n === 1 ? 'day' : 'days'}` : 'Moved', { label: 'Undo', run: () => putFood(before) });
    done(span === 'one' ? to : undefined);
  };
  return (
    <div className="card" style={{ marginTop: 8 }}>
      <Segmented value={span} onChange={setSpan} options={[{ value: 'one', label: 'One day' }, { value: 'week', label: '7 days' }, { value: 'all', label: '30 days' }]} />
      {span === 'one'
        ? <input className="input num" type="date" aria-label="To day" value={to} min={today} max={max} onChange={e => setTo(e.target.value)} style={{ ...box, marginTop: 10 }} />
        : <div className="small muted" style={{ marginTop: 10 }}>{days.length ? `${dm(days[0])} – ${dm(days[days.length - 1])}, only where this meal is empty` : 'No days left in the calendar'}</div>}
      <div className="row" style={{ gap: 8, marginTop: 10 }}>
        {span === 'one' && movable && <button className="btn secondary" disabled={!ok} onClick={() => run(false)}>Move</button>}
        <button className="btn" disabled={!ok} onClick={() => run(true)}>Copy</button>
      </div>
    </div>
  );
}

function Count({ n, name, set, min = 0 }: { n: number; name: string; set: (n: number) => void; min?: number }) {
  return (
    <span className="row" style={{ gap: 4 }}>
      <button className="hl-pm" aria-label={`${name} half less`} disabled={n <= min} onClick={() => { haptic(4); set(n - 0.5); }}><Minus size={17} /></button>
      <span className="num bold" style={{ width: 32, textAlign: 'center' }}>{portions(n)}</span>
      <button className="hl-pm" aria-label={`${name} half more`} onClick={() => { haptic(4); set(n + 0.5); }}><Plus size={17} /></button>
    </span>
  );
}

function Fold({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {open && <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22, ease }} style={{ overflow: 'hidden' }}>{children}</motion.div>}
    </AnimatePresence>
  );
}

// ------------------------------------------------------------- choosing foods

function AddView({ x, d, m, close }: { x: FoodPrefs; d: string; m: Meal; close: () => void }) {
  const today = todayISO();
  const top = useMemo(() => often(getFood(), m), [m]);
  const [tab, setTab] = useState<'often' | Group>(top.length ? 'often' : m === 'lunch' || m === 'dinner' ? 'meat' : 'snack');
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<Record<string, number>>({});
  const [make, setMake] = useState(false);
  const [eaten, setEaten] = useState(d <= today);
  const list = x.foods.filter(y => !y.off);
  const shown = q.trim() ? list.filter(y => plain(y.name).includes(plain(q))) : tab === 'often' ? top : list.filter(y => y.g === tab);
  const chosen = Object.entries(pick).filter(([, n]) => n > 0);
  const total = Math.round(chosen.reduce((s, [id, n]) => s + (foodOf(x, id)?.p ?? 0) * n, 0));
  const set = (id: string, n: number) => setPick(p => ({ ...p, [id]: n }));
  const save = () => { addItems(d, chosen.map(([f, n]) => ({ f, n })), eaten, m); haptic(12); toast(eaten ? 'Added' : 'Planned'); close(); };
  return (
    <>
      <div className="sheet-body">
        <input className="input" aria-label="Search foods" placeholder="Search or type a new food" value={q} onChange={e => { setQ(e.target.value); setMake(false); }} />
        {!q.trim() && (
          <div className="fd-chips">
            {top.length > 0 && <button className={`chip ${tab === 'often' ? 'on' : ''}`} onClick={() => setTab('often')}>Often</button>}
            {GROUPS.map(g => <button key={g.id} className={`chip ${tab === g.id ? 'on' : ''}`} onClick={() => setTab(g.id)}>{g.label}</button>)}
          </div>
        )}
        {shown.length > 0 && (
          <div className="list" style={{ marginTop: 12 }}>
            {shown.map(y => (
              <div key={y.id} className="list-row hb-plain" style={{ minHeight: 60, padding: '8px 10px 8px 14px', background: pick[y.id] ? 'var(--accent-soft)' : undefined }}>
                <span className="grow"><span style={{ fontWeight: 600 }}>{y.name}</span><span className="tiny muted num" style={{ display: 'block' }}>{y.unit} · {n1(y.p)} g</span></span>
                {pick[y.id] ? <Count n={pick[y.id]} name={y.name} set={n => set(y.id, n)} /> : <button className="hl-pm" aria-label={`Add ${y.name}`} onClick={() => { haptic(4); set(y.id, 1); }}><Plus size={18} /></button>}
              </div>
            ))}
          </div>
        )}
        {q.trim() && !list.some(y => plain(y.name) === plain(q)) && (make
          ? <div className="card" style={{ marginTop: 12 }}><FoodForm name={q.trim()} save={v => { const id = newFood(v); set(id, 1); setQ(''); setMake(false); setTab(v.g); }} /></div>
          : <button className="btn secondary" style={{ marginTop: 12 }} onClick={() => setMake(true)}><Plus size={19} /> New food: {q.trim()}</button>)}
      </div>
      <div className="fd-foot">
        {chosen.length > 0 && <div className="small muted" style={{ textAlign: 'center', marginBottom: 8 }}>{chosen.map(([id, n]) => `${foodOf(x, id)?.name}${n !== 1 ? ` × ${portions(n)}` : ''}`).join(' · ')}</div>}
        {d === today && <div className="hb-days" style={{ margin: '0 0 10px', justifyContent: 'center' }}><button className={`chip ${eaten ? 'on' : ''}`} onClick={() => setEaten(true)}>Already ate it</button><button className={`chip ${!eaten ? 'on' : ''}`} onClick={() => setEaten(false)}>For later today</button></div>}
        <button className="btn" disabled={!chosen.length} onClick={save}>{eaten ? 'Add' : 'Plan'} {total} g</button>
      </div>
    </>
  );
}

const ROUGH = [['Little', 10], ['Some', 25], ['Lots', 40]] as const;

function FoodForm({ name = '', food, save }: { name?: string; food?: Food; save: (v: Omit<Food, 'id' | 'off'>) => void }) {
  const [v, setV] = useState({ name: food?.name ?? name, unit: food?.unit ?? '1 πιάτο', p: food ? n1(food.p) : '', g: food?.g ?? 'meat' as Group, prep: food?.prep ?? '' });
  const p = parseN(v.p);
  const ok = !!v.name.trim() && p != null;
  return (
    <div>
      <div className="row" style={{ gap: 8 }}>
        <label className="grow"><span className="tiny muted">Name</span><input className="input" aria-label="Food name" value={v.name} onChange={e => setV({ ...v, name: e.target.value })} style={{ ...box, marginTop: 4 }} /></label>
        <label style={{ width: 118 }}><span className="tiny muted">One portion</span><input className="input" aria-label="One portion" value={v.unit} onChange={e => setV({ ...v, unit: e.target.value })} style={{ ...box, marginTop: 4 }} /></label>
      </div>
      <div className="tiny muted" style={{ marginTop: 12 }}>Protein in one portion: type the grams or pick roughly</div>
      <div className="row" style={{ gap: 6, marginTop: 4 }}>
        <input className="input num" inputMode="decimal" aria-label="Protein grams" placeholder="g" value={v.p} onChange={e => setV({ ...v, p: e.target.value.replace(/[^\d.,]/g, '') })} style={{ ...box, width: 64, flex: 'none' }} />
        {ROUGH.map(([l, n]) => <button key={l} className={`hl-tag grow ${p === n ? 'on' : ''}`} style={{ height: 50, padding: 0 }} onClick={() => setV({ ...v, p: String(n) })}>{l} {n}</button>)}
      </div>
      <div className="fd-chips">{GROUPS.map(g => <button key={g.id} className={`hl-tag ${v.g === g.id ? 'on' : ''}`} style={{ height: 38 }} onClick={() => setV({ ...v, g: g.id })}>{g.label}</button>)}</div>
      <label style={{ display: 'block', marginTop: 12 }}><span className="tiny muted">Reminder the day before (optional)</span>
        <input className="input" aria-label="Reminder the day before" placeholder="e.g. βγάλ' τα από την κατάψυξη" value={v.prep} onChange={e => setV({ ...v, prep: e.target.value })} style={{ ...box, marginTop: 4 }} /></label>
      {!v.prep && <button className="hl-tag" style={{ height: 38, marginTop: 8 }} onClick={() => setV({ ...v, prep: 'βγάλ\' το από την κατάψυξη' })}>From the freezer</button>}
      <button className="btn" style={{ marginTop: 14 }} disabled={!ok} onClick={() => save({ name: v.name.trim(), unit: v.unit.trim() || '1 μερίδα', p: p!, g: v.g, ...(v.prep.trim() ? { prep: v.prep.trim() } : { prep: undefined }) })}>Save food</button>
    </div>
  );
}

// ------------------------------------------------------------- week

function WeekView({ x, open }: { x: FoodPrefs; open: (d: string) => void }) {
  const today = todayISO();
  const [at, setAt] = useState(monday(today));
  const days = weekOf(at), last = addDays(at, -7);
  const g = days.map(d => (d <= today ? eatenG(x, d) : 0));
  const top = Math.max(x.goal * 1.12, ...g) * 1.08;
  const fullDays = days.map((d, i) => ({ d, g: g[i] })).filter(y => y.d < today && y.g > 0);
  const avg = fullDays.length ? Math.round(fullDays.reduce((s, y) => s + y.g, 0) / fullDays.length) : null;
  return (
    <>
      <div className="row" style={{ marginTop: 2 }}>
        <button className="iconbtn" aria-label="Previous week" onClick={() => setAt(last)}><ChevronLeft size={22} /></button>
        <div className="grow bold" style={{ textAlign: 'center' }}>{dm(days[0])} – {dm(days[6])}</div>
        <button className="iconbtn" aria-label="Next week" disabled={at >= monday(today)} style={{ opacity: at >= monday(today) ? 0.3 : 1 }} onClick={() => setAt(addDays(at, 7))}><ChevronRight size={22} /></button>
      </div>
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}><span className="bold">Protein per day</span><span className="small muted num">goal {x.goal} g</span></div>
        <div className="pt-cols" style={{ gap: 8, height: 180, marginTop: 10 }}>
          <div className="pt-limit" style={{ bottom: `${(x.goal / top) * 100}%` }} />
          {days.map((d, i) => (
            <button key={d} className="pt-col" aria-label={`${full(d)}: ${g[i]} g`} onClick={() => open(d)}>
              <span className="num tiny pt-cn" style={{ fontWeight: 600 }}>{g[i] || ''}</span>
              <motion.div className="pt-bar" initial={{ height: 0 }} animate={{ height: `${(g[i] / top) * 100}%` }} transition={{ duration: 0.4, ease, delay: i * 0.02 }}
                style={{ background: d === today ? 'var(--ink-3)' : g[i] >= x.goal ? 'var(--accent)' : 'color-mix(in srgb, var(--accent) 45%, var(--surface-2))' }} />
            </button>
          ))}
        </div>
        <div className="pt-axis tiny muted" style={{ gap: 8 }}>{days.map(d => <span key={d} style={{ flex: 1, textAlign: 'center', ...(d === today ? { color: 'var(--ink)', fontWeight: 700 } : null) }}>{wd(d)}</span>)}</div>
      </div>
      <div className="fd-two">
        <Stat l="Average" v={avg == null ? '–' : `${avg} g`} s={avg == null ? 'no full day yet' : `${fullDays.length} ${fullDays.length === 1 ? 'day' : 'days'}, without today`} />
        <Stat l="Reached the goal" v={`${fullDays.filter(y => y.g >= x.goal).length} of ${fullDays.length}`} s="empty days don't count" />
        {(['sweets', 'junk'] as const).map(k => <Stat key={k} l={k === 'sweets' ? 'Sweets' : 'Junk'} v={String(weekCount(x, at, k))} s={`${weekCount(x, last, k)} the week before`} />)}
      </div>
    </>
  );
}
const Stat = ({ l, v, s }: { l: string; v: string; s: string }) => <div className="card"><div className="small muted">{l}</div><div className="num" style={{ fontSize: 23, fontWeight: 700 }}>{v}</div><div className="tiny muted">{s}</div></div>;

// ------------------------------------------------------------- the list

function FoodsView({ x }: { x: FoodPrefs }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <div className="list" style={{ marginTop: 12 }}>
        <div className="list-row">
          <span className="grow bold">Daily goal</span>
          <button className="hl-pm" aria-label="Goal less" disabled={x.goal <= 20} onClick={() => saveFoodPrefs({ goal: x.goal - 5 })}><Minus size={17} /></button>
          <span className="num bold" style={{ width: 52, textAlign: 'center', margin: '0 -8px' }}>{x.goal} g</span>
          <button className="hl-pm" aria-label="Goal more" disabled={x.goal >= 300} onClick={() => saveFoodPrefs({ goal: x.goal + 5 })}><Plus size={17} /></button>
        </div>
      </div>
      {open === 'new'
        ? <div className="card" style={{ marginTop: 12 }}><FoodForm save={v => { newFood(v); setOpen(null); toast('Saved'); }} /></div>
        : <button className="btn secondary" style={{ marginTop: 12 }} onClick={() => setOpen('new')}><Plus size={19} /> New food</button>}
      {GROUPS.map(g => {
        const list = x.foods.filter(y => !y.off && y.g === g.id);
        return !!list.length && (
          <div key={g.id} className="section">
            <div className="section-head"><span className="section-title">{g.label}</span><span className="tiny muted">tap to edit</span></div>
            <div className="list">
              {list.map(y => (
                <div key={y.id} className="hb-plain">
                  <button className="list-row" aria-expanded={open === y.id} onClick={() => setOpen(open === y.id ? null : y.id)}>
                    <span className="grow">{y.name} <span className="tiny muted">{y.unit}</span>{y.prep && <span className="tiny muted" style={{ display: 'block' }}>Day before: {y.prep}</span>}</span>
                    <span className="num" style={{ fontWeight: 600 }}>{n1(y.p)} g</span>
                  </button>
                  <Fold open={open === y.id}>
                    <div className="hb-inline">
                      <FoodForm food={y} save={v => { editFood(y.id, v); setOpen(null); toast('Saved'); }} />
                      <button className="btn danger" style={{ marginTop: 8 }} onClick={() => { setOpen(null); undoable('Removed', () => removeFood(y.id)); }}><Trash2 size={18} /> Remove from the list</button>
                    </div>
                  </Fold>
                </div>
              ))}
            </div>
          </div>
        );
      })}
      <div className="tiny muted" style={{ padding: '12px 6px 0' }}>Grams are estimates for a cooked portion. Changing them doesn't touch days you already ate.</div>
    </>
  );
}
