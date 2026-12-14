import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Check, ChevronLeft, ChevronRight, ChevronUp, ChevronDown, ListChecks, Percent, Plus, Timer, Trash2 } from 'lucide-react';
import { Sheet, Segmented, Toggle, Ring, toast, ease } from '../components/ui';
import { useUi, setUi } from '../lib/ui';
import { useStore } from '../lib/store';
import {
  ensureHabits, habitToday, addDays, dayItems, dayScore, isDone, toggle, weekDoneDay, dueIn, freqOn, exists, parse,
  saveItem, deleteItem, restoreItems, moveItem, stats, freqText, weekStart, weekday,
  SEC_LABEL, DAY_SHORT, type HabitItem, type HabitsPrefs, type HFreq, type HSec,
} from '../lib/habits';

// ------------------------------------------------------------- Settings → Extra Apps

export function ExtraAppsSheet() {
  const open = useUi(u => !!u.extraApps);
  const close = () => setUi({ extraApps: false });
  return (
    <Sheet open={open} onClose={close} title="Extra Apps" z={1}>
      {open && (
        <div className="sheet-body">
          <div className="list">
            <button className="list-row" onClick={() => { window.location.href = import.meta.env.BASE_URL + 'club1/#money'; }}>
              <Percent size={21} /><span className="grow">1% Club<div className="tiny muted">Friday's game</div></span><ChevronRight size={18} className="faint" />
            </button>
            <button className="list-row" onClick={() => setUi({ habits: true })}>
              <ListChecks size={21} /><span className="grow">Habit Tracker<div className="tiny muted">Your daily checklist and track record</div></span><ChevronRight size={18} className="faint" />
            </button>
            <button className="list-row" onClick={() => setUi({ pouches: true })}>
              <Timer size={21} /><span className="grow">Pouch Tracker<div className="tiny muted">Log each pouch, keep to your plan</div></span><ChevronRight size={18} className="faint" />
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

// ------------------------------------------------------------- Habit Tracker

type View = 'today' | 'history' | 'edit';

export function HabitsSheet() {
  const open = useUi(u => !!u.habits);
  const close = () => setUi({ habits: false });
  return <Sheet open={open} onClose={close} title="Habit Tracker" full z={2}>{open && <HabitsBody />}</Sheet>;
}

function HabitsBody() {
  useEffect(() => { ensureHabits(); }, []);
  const h = useStore(s => s.prefs.habits);
  const [view, setView] = useState<View>('today');
  const [day, setDay] = useState(habitToday());
  if (!h) return null;
  return (
    <div className="sheet-body">
      <Segmented value={view} onChange={setView} options={[{ value: 'today', label: 'Day' }, { value: 'history', label: 'History' }, { value: 'edit', label: 'Edit' }]} />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={view} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18, ease }}>
          {view === 'today' && <DayView h={h} day={day} setDay={setDay} />}
          {view === 'history' && <HistoryView h={h} openDay={d => { setDay(d); setView('today'); }} />}
          {view === 'edit' && <EditView h={h} />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

const dayTitle = (day: string, today: string) => {
  if (day === today) return 'Today';
  if (day === addDays(today, -1)) return 'Yesterday';
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(parse(day));
};

function DayView({ h, day, setDay }: { h: HabitsPrefs; day: string; setDay: (d: string) => void }) {
  const today = habitToday();
  const items = dayItems(h, day);
  const score = dayScore(h, day);
  const weekly = h.items.filter(it => exists(it, day) && freqOn(it, day).k === 'weekly');
  const every = h.items.filter(it => exists(it, day) && freqOn(it, day).k === 'every')
    .map(it => ({ it, due: dueIn(h, it, day) }))
    .sort((a, b) => Number(isDone(h, day, b.it.id)) - Number(isDone(h, day, a.it.id)) || a.due - b.due);
  const wd = (d: string) => DAY_SHORT[weekday(d)];
  const future = day > today;
  const tap = (d: string, id: string) => { if (future) toast('That day hasn\'t come yet'); else toggle(d, id); };

  return (
    <>
      <div className="hb-daybar">
        <button className="iconbtn" aria-label="Previous day" onClick={() => setDay(addDays(day, -1))}><ChevronLeft size={22} /></button>
        <div className="grow" style={{ textAlign: 'center' }}>
          <div className="bold">{dayTitle(day, today)}</div>
          <div className="tiny muted">{score.total ? `${score.done} of ${score.total} done` : 'Nothing planned'}</div>
        </div>
        <button className="iconbtn" aria-label="Next day" onClick={() => setDay(addDays(day, 1))}><ChevronRight size={22} /></button>
        {score.pct != null && <Ring value={score.pct} color="var(--accent)" size={40} />}
      </div>
      {day !== today && (
        <div className="tiny muted hb-note">
          {future ? 'Upcoming day: what\'s planned. You can check it on the day.' : 'Checking a past day saves it on that day.'}
          <button className="small bold" style={{ color: 'var(--accent)' }} onClick={() => setDay(today)}>Today</button>
        </div>
      )}

      {(['morning', 'afternoon', 'evening'] as HSec[]).map(sec => {
        const list = items.filter(it => it.sec === sec);
        if (!list.length) return null;
        return (
          <div className="section" key={sec}>
            <div className="section-head"><span className="section-title">{SEC_LABEL[sec]}</span><span className="tiny muted">{list.filter(it => isDone(h, day, it.id)).length}/{list.length}</span></div>
            <div className="list">
              {list.map(it => <CheckRow key={it.id} name={it.name} done={isDone(h, day, it.id)} sub={h.log[day]?.[it.id] ?? (it.opt ? 'if needed' : '')} onTap={() => tap(day, it.id)} />)}
            </div>
          </div>
        );
      })}

      {weekly.length > 0 && (
        <div className="section">
          <div className="section-head"><span className="section-title">This week</span></div>
          <div className="list">
            {weekly.map(it => {
              const on = weekDoneDay(h, it.id, day);
              return <CheckRow key={it.id} name={it.name} done={!!on} sub={on ? (on === day ? h.log[day][it.id] : `done ${wd(on)}`) : 'any day this week'} onTap={() => tap(on ?? day, it.id)} />;
            })}
          </div>
        </div>
      )}

      {every.length > 0 && (
        <div className="section">
          <div className="section-head"><span className="section-title">Every few days</span></div>
          <div className="list">
            {every.map(({ it, due }) => {
              const done = isDone(h, day, it.id);
              const sub = done ? h.log[day][it.id] : due <= 0 ? (due < 0 ? `due · ${-due} ${-due === 1 ? 'day' : 'days'} late` : 'due') : `in ${due} ${due === 1 ? 'day' : 'days'}`;
              return <CheckRow key={it.id} name={it.name} done={done} sub={sub} faint={!done && due > 0} warn={!done && due < 0} onTap={() => tap(day, it.id)} />;
            })}
          </div>
        </div>
      )}
    </>
  );
}

function CheckRow({ name, done, sub, onTap, faint, warn }: { name: string; done: boolean; sub?: string; onTap: () => void; faint?: boolean; warn?: boolean }) {
  return (
    <motion.button className="list-row hb-row" whileTap={{ scale: 0.985 }} onClick={onTap} style={faint ? { opacity: 0.55 } : undefined}>
      <span className={`hb-check ${done ? 'on' : ''}`}>
        <AnimatePresence initial={false}>
          {done && (
            <motion.span initial={{ scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.3, opacity: 0 }} transition={{ type: 'spring', stiffness: 520, damping: 26 }} style={{ display: 'flex' }}>
              <Check size={16} strokeWidth={3} />
            </motion.span>
          )}
        </AnimatePresence>
      </span>
      <span className="grow">
        <span className={done ? 'hb-done' : ''}>{name}</span>
        {sub && <div className="tiny" style={{ color: warn ? 'var(--warn)' : 'var(--ink-2)' }}>{sub}</div>}
      </span>
    </motion.button>
  );
}

function HistoryView({ h, openDay }: { h: HabitsPrefs; openDay: (d: string) => void }) {
  const today = habitToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const first = month + '-01';
  const start = weekStart(first);
  const cells = useMemo(() => {
    const out: string[] = [];
    for (let d = start; out.length < 42; d = addDays(d, 1)) out.push(d);
    while (out.length > 35 && out.slice(-7).every(d => d.slice(0, 7) !== month)) out.splice(-7);
    return out;
  }, [start, month]);
  const shiftMonth = (n: number) => { const d = parse(first); d.setMonth(d.getMonth() + n); setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); };
  const monthLabel = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(parse(first));
  const live = h.items.filter(it => !it.deleted);
  // month average over the days that had something planned and are over
  const scores = cells.filter(d => d.slice(0, 7) === month && d < today).map(d => dayScore(h, d)).filter(s => s.pct != null && s.total);
  const avg = scores.length ? scores.reduce((a, s) => a + (s.pct ?? 0), 0) / scores.length : null;

  return (
    <>
      <div className="hb-daybar" style={{ marginTop: 12 }}>
        <button className="iconbtn" aria-label="Previous month" onClick={() => shiftMonth(-1)}><ChevronLeft size={22} /></button>
        <div className="grow" style={{ textAlign: 'center' }}>
          <div className="bold">{monthLabel}</div>
          <div className="tiny muted">{avg != null ? `Average ${Math.round(avg * 100)}%` : 'No full days yet'}</div>
        </div>
        <button className="iconbtn" aria-label="Next month" disabled={month >= today.slice(0, 7)} style={{ opacity: month >= today.slice(0, 7) ? 0.3 : 1 }} onClick={() => shiftMonth(1)}><ChevronRight size={22} /></button>
      </div>
      <div className="card hb-cal">
        {[1, 2, 3, 4, 5, 6, 0].map(x => <div key={x} className="tiny faint hb-wd">{DAY_SHORT[x].slice(0, 2)}</div>)}
        {cells.map(d => {
          const inMonth = d.slice(0, 7) === month;
          const future = d > today;
          const s = dayScore(h, d);
          const p = s.pct;
          const bg = p == null || future ? 'transparent' : `color-mix(in srgb, var(--accent) ${Math.round(12 + p * 88)}%, transparent)`;
          return (
            <button key={d} className={`hb-cell ${d === today ? 'now' : ''}`} disabled={future} onClick={() => openDay(d)}
              style={{ background: bg, color: p != null && p > 0.55 && !future ? 'var(--accent-ink)' : undefined, opacity: inMonth ? (future ? 0.3 : 1) : 0.25 }}>
              <span className="small num">{Number(d.slice(8))}</span>
            </button>
          );
        })}
      </div>

      <div className="section">
        <div className="section-head"><span className="section-title">Last 30 days</span><span className="tiny muted">streak</span></div>
        <div className="list">
          {live.map(it => {
            const st = stats(h, it, today);
            return (
              <div key={it.id} className="list-row hb-plain">
                <span className="grow small">{it.name}<div className="tiny muted">{freqText(freqOn(it, today))}{it.opt ? ' · if needed' : ''}</div></span>
                <span className="small num bold">{st.label}</span>
                <span className="tiny muted num" style={{ width: 34, textAlign: 'right' }}>{st.unit ? `${st.streak}${st.unit}` : ''}</span>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------- editing

interface Draft { id?: string; name: string; sec: HSec; opt: boolean; kind: HFreq['k']; days: number[]; n: number }

const toDraft = (it: HabitItem, day: string): Draft => {
  const q = freqOn(it, day);
  return { id: it.id, name: it.name, sec: it.sec, opt: !!it.opt, kind: q.k, days: q.k === 'days' ? q.d : [1, 2, 3, 4, 5], n: q.k === 'every' ? q.n : 7 };
};
const NEW: Draft = { name: '', sec: 'morning', opt: false, kind: 'daily', days: [1, 2, 3, 4, 5], n: 7 };

function EditView({ h }: { h: HabitsPrefs }) {
  const today = habitToday();
  const [draft, setDraft] = useState<Draft | null>(null);
  const live = h.items.filter(it => !it.deleted);
  const group = (k: string) => live.filter(it => {
    const q = freqOn(it, today).k;
    return k === 'weekly' ? q === 'weekly' : k === 'every' ? q === 'every' : (q === 'daily' || q === 'days') && it.sec === k;
  });
  const groups: Array<[string, string]> = [['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening'], ['weekly', 'Once a week'], ['every', 'Every few days']];

  return (
    <>
      <AnimatePresence initial={false}>
        {draft && !draft.id && (
          <motion.div key="new" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22, ease }} style={{ overflow: 'hidden' }}>
            <ItemForm draft={draft} setDraft={setDraft} done={() => setDraft(null)} h={h} />
          </motion.div>
        )}
      </AnimatePresence>
      {!(draft && !draft.id) && (
        <button className="btn secondary" style={{ marginTop: 14 }} onClick={() => setDraft({ ...NEW })}><Plus size={19} /> Add habit</button>
      )}
      {groups.map(([k, title]) => {
        const list = group(k);
        if (!list.length) return null;
        return (
          <div className="section" key={k}>
            <div className="section-head"><span className="section-title">{title}</span></div>
            <div className="list">
              {list.map(it => {
                const editing = draft?.id === it.id;
                return (
                  <div key={it.id} className="hb-plain">
                    <button className="list-row" onClick={() => setDraft(editing ? null : toDraft(it, today))}>
                      <span className="grow">{it.name}<div className="tiny muted">{freqText(freqOn(it, today))}{k === 'weekly' || k === 'every' ? ` · ${SEC_LABEL[it.sec].toLowerCase()}` : ''}{it.opt ? ' · if needed' : ''}</div></span>
                      <motion.span animate={{ rotate: editing ? 90 : 0 }} transition={{ duration: 0.2 }} style={{ display: 'flex' }}><ChevronRight size={18} className="faint" /></motion.span>
                    </button>
                    <AnimatePresence initial={false}>
                      {editing && draft && (
                        <motion.div key="edit" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22, ease }} style={{ overflow: 'hidden' }}>
                          <ItemForm draft={draft} setDraft={setDraft} done={() => setDraft(null)} h={h} inline />
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      <div className="tiny muted" style={{ padding: '10px 6px 0' }}>A frequency change starts today: past days keep the schedule they had. Deleted habits stay in the history.</div>
    </>
  );
}

function ItemForm({ draft, setDraft, done, h, inline = false }: { draft: Draft; setDraft: (d: Draft) => void; done: () => void; h: HabitsPrefs; inline?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  // opens right under the habit; scroll only as much as needed to show all of it (after it has expanded)
  useEffect(() => { const t = setTimeout(() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 260); return () => clearTimeout(t); }, [draft.id]);
  const set = (p: Partial<Draft>) => setDraft({ ...draft, ...p });
  const q: HFreq = draft.kind === 'days' ? { k: 'days', d: [...draft.days].sort() } : draft.kind === 'every' ? { k: 'every', n: Math.max(1, Math.round(draft.n) || 1) } : { k: draft.kind } as HFreq;
  const valid = draft.name.trim() && (draft.kind !== 'days' || draft.days.length > 0);
  const save = () => { if (!valid) return; saveItem({ id: draft.id, name: draft.name.trim(), sec: draft.sec, opt: draft.opt, q }); toast(draft.id ? 'Saved' : 'Habit added'); done(); };
  const remove = () => { if (!draft.id) return; const before = h; deleteItem(draft.id); toast('Habit deleted', { label: 'Undo', run: () => restoreItems(before) }); done(); };

  return (
    <div className={inline ? 'hb-inline' : 'card'} ref={ref} style={inline ? { scrollMarginBottom: 16 } : { marginTop: 14 }}>
      <input className="input" autoFocus={!draft.id} value={draft.name} placeholder="e.g. Σκούπισμα σαλονιού" onChange={e => set({ name: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') save(); }} style={{ boxShadow: 'none', background: 'var(--surface-2)' }} />
      <div className="tiny muted hb-lbl">When in the day</div>
      <Segmented value={draft.sec} onChange={sec => set({ sec })} options={[{ value: 'morning', label: 'Morning' }, { value: 'afternoon', label: 'Afternoon' }, { value: 'evening', label: 'Evening' }]} />
      <div className="tiny muted hb-lbl">How often</div>
      <Segmented value={draft.kind} onChange={kind => set({ kind })} options={[{ value: 'daily', label: 'Daily' }, { value: 'days', label: 'Days' }, { value: 'weekly', label: 'Weekly' }, { value: 'every', label: 'Every N' }]} />
      {draft.kind === 'days' && (
        <div className="hb-days">
          {[1, 2, 3, 4, 5, 6, 0].map(x => {
            const on = draft.days.includes(x);
            return <button key={x} className={`chip ${on ? 'on' : ''}`} onClick={() => set({ days: on ? draft.days.filter(y => y !== x) : [...draft.days, x] })}>{DAY_SHORT[x]}</button>;
          })}
        </div>
      )}
      {draft.kind === 'every' && (
        <div className="row" style={{ marginTop: 10 }}>
          <span className="small grow">Every how many days</span>
          <input className="input num" type="number" inputMode="numeric" min={1} value={draft.n || ''} onChange={e => set({ n: Number(e.target.value) })} style={{ width: 90, height: 42, textAlign: 'center', boxShadow: 'none', background: 'var(--surface-2)' }} />
        </div>
      )}
      {draft.kind === 'weekly' && <div className="tiny muted" style={{ marginTop: 8 }}>Shows all week until you check it, on whichever day suits you.</div>}
      <div className="row" style={{ marginTop: 12 }}>
        <span className="small grow">If needed<div className="tiny muted">Check it when it happens; it doesn't count against the day</div></span>
        <Toggle on={draft.opt} onChange={opt => set({ opt })} />
      </div>
      <div className="row" style={{ marginTop: 14, gap: 8 }}>
        <button className="btn secondary" style={{ flex: 1 }} onClick={done}>Cancel</button>
        <button className="btn" style={{ flex: 1 }} disabled={!valid} onClick={save}>{draft.id ? 'Save' : 'Add'}</button>
      </div>
      {draft.id && (
        <div className="row" style={{ marginTop: 8, gap: 8 }}>
          <button className="btn secondary" style={{ flex: 1, height: 44 }} aria-label="Move up" onClick={() => moveItem(draft.id!, -1)}><ChevronUp size={19} /> Up</button>
          <button className="btn secondary" style={{ flex: 1, height: 44 }} aria-label="Move down" onClick={() => moveItem(draft.id!, 1)}><ChevronDown size={19} /> Down</button>
          <button className="btn danger" style={{ flex: 1, height: 44 }} onClick={remove}><Trash2 size={18} /> Delete</button>
        </div>
      )}
    </div>
  );
}
