import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Check, Trash2 } from 'lucide-react';
import { Segmented, toast, ease } from '../components/ui';
import { useStore } from '../lib/store';
import { num } from '../lib/format';
import {
  ensurePuffs, puffDay, addReading, updateReading, deleteReading, restore, saveSettings, saveStep, lastTotal, perDay, goalOn, nextStep,
  average, baseline, addDays, parseDay, type PuffPrefs, type PuffEntry, type CounterMode,
} from '../lib/puffs';

type View = 'today' | 'history' | 'settings';

const digits = (s: string) => { const x = s.replace(/\D/g, ''); return x ? Number(x) : NaN; };
const dShort = (day: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(parseDay(day));
const dLong = (day: string) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(parseDay(day));
const hhmm = (t: number) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(t);
const box = { boxShadow: 'none', background: 'var(--surface-2)' } as const;

function useToday(dayEnd: number) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 30000); return () => clearInterval(t); }, []);
  return puffDay(Date.now(), dayEnd);
}

/** Tracker tab → Puffs. */
export function PuffsPanel() {
  useEffect(() => { ensurePuffs(); }, []);
  const p = useStore(s => s.prefs.puffs);
  const [view, setView] = useState<View>('today');
  if (!p) return null;
  if (!p.mode) return <Setup />;
  return (
    <div>
      <Segmented value={view} onChange={setView} options={[{ value: 'today', label: 'Today' }, { value: 'history', label: 'History' }, { value: 'settings', label: 'Settings' }]} />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={view} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18, ease }}>
          {view === 'today' && <TodayView p={p} />}
          {view === 'history' && <HistoryView p={p} />}
          {view === 'settings' && <SettingsView p={p} />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

const MODES: { value: CounterMode; label: string; hint: string }[] = [
  { value: 'total', label: 'It keeps adding up', hint: 'You type the total; the app finds the day from the difference' },
  { value: 'daily', label: 'It starts from 0 every day', hint: 'You type the number of the day' },
];

function Setup() {
  return (
    <div className="section">
      <div className="section-head"><span className="section-title">How does your vape count puffs?</span></div>
      <div className="list">
        {MODES.map(m => (
          <button key={m.value} className="list-row" onClick={() => saveSettings({ mode: m.value })}>
            <span className="grow" style={{ textAlign: 'left' }}>{m.label}<div className="tiny muted">{m.hint}</div></span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------- today

function TodayView({ p }: { p: PuffPrefs }) {
  const today = useToday(p.dayEnd);
  const m = useMemo(() => perDay(p), [p]);
  const goal = goalOn(p, today);
  const next = nextStep(p, today);
  const x = m.get(today);
  const lastE = p.log[p.log.length - 1];
  const over = goal != null && !!x && x.n > goal;
  const base = baseline(p, m, today);
  const week = average(m, addDays(today, -7), addDays(today, -1));
  const prev = average(m, addDays(today, -14), addDays(today, -8));
  const change = week == null || !base.n ? null : Math.round((week / base.n - 1) * 100);
  const top = goal ?? base.n;

  return (
    <>
      <div className="card pt-timer" style={{ marginTop: 14 }}>
        <div className="tiny muted">{x && lastE ? `Puffs today · until ${hhmm(lastE.t)}` : 'Puffs today'}</div>
        <div className="pt-clock num" style={{ color: over ? 'var(--expense)' : undefined }}>{x ? num(x.n) : '–'}</div>
        <div className="pt-prog"><motion.div initial={false} animate={{ width: `${x ? Math.min(100, (x.n / Math.max(1, top)) * 100) : 0}%`, background: over ? 'var(--expense)' : 'var(--accent)' }} transition={{ duration: 0.6, ease }} /></div>
        <div className="small" style={{ marginTop: 8, color: over ? 'var(--expense)' : 'var(--ink-2)' }}>
          {goal == null ? 'Just measuring, no goal yet'
            : !x ? <>Goal: up to <b>{goal}</b></>
            : over ? <><b>{x.n - goal}</b> over the goal of {goal}</>
            : <><b>{goal - x.n}</b> left of {goal}</>}
        </div>
        {next && <div className="pt-badge">{next.goal} a day from {dShort(next.from)}</div>}
      </div>

      <Entry p={p} today={today} />

      <div className="pt-stats">
        <Stat title="Last 7 days" n={week == null ? '–' : num(week)} sub="a day" />
        <Stat title="7 before" n={prev == null ? '–' : num(prev)} sub="a day" />
        <Stat title="Since start" n={change == null ? '–' : `${change > 0 ? '+' : change < 0 ? '−' : ''}${Math.abs(change)}%`} sub={`from ${base.n}${base.measured ? '' : ' (estimate)'}`}
          color={change == null || change === 0 ? undefined : change < 0 ? 'var(--income)' : 'var(--expense)'} />
      </div>
      <div className="tiny muted" style={{ padding: '8px 6px 0' }}>Averages count full days, up to yesterday.</div>
    </>
  );
}

function Stat({ title, n, sub, color }: { title: string; n: string; sub: string; color?: string }) {
  return (
    <div className="card pt-stat">
      <div className="tiny muted">{title}</div>
      <div className="pt-n num" style={{ color }}>{n}</div>
      <div className="tiny muted num">{sub}</div>
    </div>
  );
}

function Entry({ p, today }: { p: PuffPrefs; today: string }) {
  const [v, setV] = useState('');
  const [day, setDay] = useState<'today' | 'yesterday'>('today');
  const [ask, setAsk] = useState(false);
  const total = p.mode === 'total';
  const prev = total ? lastTotal(p) : null;
  const n = digits(v);
  const ok = Number.isFinite(n);

  const save = (reset = false) => {
    if (!ok) return;
    if (prev && n < prev.n && !reset) { setAsk(true); return; }
    const before = p;
    addReading(n, { reset, day: !total && day === 'yesterday' ? addDays(today, -1) : undefined });
    setV(''); setAsk(false); setDay('today');
    try { navigator.vibrate?.(15); } catch { /* ignore */ }
    toast(total && !prev ? 'Starting point saved' : 'Saved', { label: 'Undo', run: () => restore(before) });
  };

  return (
    <div className="card" style={{ marginTop: 12 }}>
      {!total && <Segmented value={day} onChange={setDay} style={{ marginBottom: 10 }} options={[{ value: 'today', label: 'Today' }, { value: 'yesterday', label: 'Yesterday' }]} />}
      <div className="row" style={{ gap: 8 }}>
        <input className="input num grow" inputMode="numeric" aria-label="Counter reading" placeholder={total ? 'What the counter shows' : 'Puffs of the day'} value={v}
          onChange={e => { setV(e.target.value); setAsk(false); }} onKeyDown={e => { if (e.key === 'Enter') save(); }} style={{ ...box, minWidth: 0 }} />
        <button className="btn" disabled={!ok} style={{ width: 'auto', padding: '0 18px', opacity: ok ? 1 : 0.5 }} onClick={() => save()}><Check size={19} /> Save</button>
      </div>
      <AnimatePresence initial={false}>
        {ask && prev && (
          <motion.div key="ask" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2, ease }} style={{ overflow: 'hidden' }}>
            <div className="small" style={{ marginTop: 12 }}>That's lower than the last reading (<b className="num">{prev.n}</b>). Was the counter reset?</div>
            <div className="row" style={{ gap: 8, marginTop: 10 }}>
              <button className="btn secondary" onClick={() => setAsk(false)}>No, fix it</button>
              <button className="btn" onClick={() => save(true)}>Yes, reset</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {!ask && <div className="tiny muted num" style={{ marginTop: 10 }}>
        {!total ? 'Saving again replaces the number of that day'
          : prev ? `Last reading ${prev.n} · ${dLong(puffDay(prev.t, p.dayEnd))}, ${hhmm(prev.t)}`
          : 'The first reading is the starting point; puffs count from there'}
      </div>}
    </div>
  );
}

// ------------------------------------------------------------- history

function HistoryView({ p }: { p: PuffPrefs }) {
  const today = useToday(p.dayEnd);
  const m = useMemo(() => perDay(p), [p]);
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13)).map(day => ({ day, goal: goalOn(p, day), x: m.get(day) }));
  const top = Math.max(50, ...days.map(d => Math.max(d.x?.n ?? 0, d.goal ?? 0))) * 1.12;
  const [edit, setEdit] = useState<number | null>(null);
  const es = [...p.log].reverse().slice(0, 30);
  const anyEst = days.some(d => d.x?.est);
  return (
    <>
      <div className="section">
        <div className="section-head"><span className="section-title">Last 14 days</span></div>
        <div className="card pt-chart">
          <div className="pt-cols" style={{ gap: 5, height: 150 }}>
            {days.map((d, i) => (
              <div key={d.day} className="pt-col">
                <span className="faint num pt-cn" style={{ fontSize: 9.5 }}>{d.x ? d.x.n : ''}</span>
                <motion.div className="pt-bar" initial={{ height: 0 }} animate={{ height: `${((d.x?.n ?? 0) / top) * 100}%` }} transition={{ duration: 0.5, ease, delay: i * 0.02 }}
                  style={{ background: d.goal != null && d.x && d.x.n > d.goal ? 'var(--expense)' : 'var(--accent)', opacity: d.x?.est || d.x?.partial ? 0.5 : 1 }} />
                {d.goal != null && <div style={{ position: 'absolute', left: -3, right: -3, bottom: `${(d.goal / top) * 100}%`, borderTop: '1.5px dashed var(--ink-2)' }} />}
              </div>
            ))}
          </div>
          <div className="pt-axis tiny faint num" style={{ gap: 5 }}>
            {days.map((d, i) => <span key={d.day} style={{ flex: 1, textAlign: 'center', visibility: i % 2 ? undefined : 'hidden' }}>{Number(d.day.slice(8))}</span>)}
          </div>
        </div>
        <div className="tiny muted" style={{ padding: '8px 6px 0' }}>Dashed line: the goal.{anyEst ? ' Faded: days without a reading, shared evenly.' : ''}</div>
      </div>
      <div className="section">
        <div className="section-head"><span className="section-title">Readings</span><span className="tiny muted">{es.length ? 'tap to edit' : ''}</span></div>
        {!es.length ? <div className="card small muted" style={{ textAlign: 'center' }}>Nothing logged</div> : (
          <div className="list">
            {es.map(e => (
              <div key={e.t} className="hb-plain">
                <button className="list-row" onClick={() => setEdit(edit === e.t ? null : e.t)}>
                  <span className="grow num" style={{ textAlign: 'left' }}>{dLong(puffDay(e.t, p.dayEnd))}<span className="tiny muted" style={{ marginLeft: 8 }}>{e.k === 'total' ? hhmm(e.t) : ''}{e.r ? ' · reset' : ''}</span></span>
                  <span className="num">{e.n}</span>
                </button>
                <AnimatePresence initial={false}>
                  {edit === e.t && (
                    <motion.div key="ed" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22, ease }} style={{ overflow: 'hidden' }}>
                      <ReadingForm p={p} e={e} done={() => setEdit(null)} />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

function ReadingForm({ p, e, done }: { p: PuffPrefs; e: PuffEntry; done: () => void }) {
  const [v, setV] = useState(String(e.n));
  const save = () => { const n = digits(v); if (Number.isFinite(n)) { updateReading(e.t, n); toast('Saved'); } done(); };
  const del = () => { const before = p; deleteReading(e.t); toast('Deleted', { label: 'Undo', run: () => restore(before) }); done(); };
  return (
    <div className="hb-inline">
      <input className="input num" inputMode="numeric" aria-label="Reading" value={v} onChange={x => setV(x.target.value)} style={box} />
      <div className="row" style={{ gap: 8, marginTop: 12 }}>
        <button className="btn danger" onClick={del}><Trash2 size={18} /> Delete</button>
        <button className="btn" onClick={save}>Save</button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------- settings

function NumBox({ value, onSave, label }: { value: number; onSave: (n: number) => void; label: string }) {
  const [v, setV] = useState(String(value));
  useEffect(() => { setV(String(value)); }, [value]);
  const commit = () => { const n = digits(v); if (Number.isFinite(n) && n > 0 && n !== value) { onSave(n); toast('Saved'); } else setV(String(value)); };
  return <input className="input num" inputMode="numeric" aria-label={label} value={v} onChange={e => setV(e.target.value)} onBlur={commit}
    onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} style={{ ...box, width: 74, height: 40, padding: '0 6px', textAlign: 'center' }} />;
}

function SettingsView({ p }: { p: PuffPrefs }) {
  return (
    <>
      <div className="section">
        <div className="section-head"><span className="section-title">Goals</span><span className="tiny muted">puffs a day</span></div>
        <div className="list">
          {p.steps.map((s, i) => (
            <div key={i} className="list-row hb-plain">
              <span className="small muted">From</span>
              <input className="input num grow" type="date" aria-label={`Goal ${i + 1} from`} value={s.from} onChange={e => { if (e.target.value) { saveStep(i, { from: e.target.value }); toast('Saved'); } }}
                style={{ ...box, height: 40, minWidth: 0 }} />
              <NumBox label={`Goal ${i + 1}`} value={s.goal} onSave={goal => saveStep(i, { goal })} />
            </div>
          ))}
          <div className="list-row hb-plain">
            <span className="grow">Starting average<div className="tiny muted">Used until 2 full days are measured before the first goal</div></span>
            <NumBox label="Starting average" value={p.start} onSave={start => saveSettings({ start })} />
          </div>
        </div>
      </div>
      <div className="section">
        <div className="section-head"><span className="section-title">Vape counter</span></div>
        <div className="list">
          {MODES.map(m => (
            <button key={m.value} className="list-row" onClick={() => { if (p.mode !== m.value) { saveSettings({ mode: m.value }); toast('Saved'); } }}>
              <span className="grow" style={{ textAlign: 'left' }}>{m.label}<div className="tiny muted">{m.hint}</div></span>
              {p.mode === m.value && <Check size={19} style={{ color: 'var(--accent)' }} />}
            </button>
          ))}
        </div>
      </div>
      <div className="tiny muted" style={{ padding: '10px 6px 0' }}>The day closes at {String(p.dayEnd).padStart(2, '0')}:00, so a reading after midnight counts for the day before.</div>
    </>
  );
}
