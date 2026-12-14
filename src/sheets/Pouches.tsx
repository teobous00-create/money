import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronLeft, ChevronRight, Plus, Trash2, Wind } from 'lucide-react';
import { Sheet, Segmented, toast, ease } from '../components/ui';
import { useUi, setUi } from '../lib/ui';
import { useStore } from '../lib/store';
import { num } from '../lib/format';
import {
  ensurePouches, pouchDay, status, addPouch, updateEntry, deleteEntry, restore, saveSettings, totals, byHour, lastDays,
  onDay, last, nextAt, addDays, dayDiff, parse, hhmm, clock, mins, type PouchPrefs, type PouchEntry,
} from '../lib/pouches';

type View = 'today' | 'history' | 'settings';

export function PouchesSheet() {
  const open = useUi(u => !!u.pouches);
  const close = () => setUi({ pouches: false });
  return <Sheet open={open} onClose={close} title="Pouch Tracker" full z={2}>{open && <PouchesBody />}</Sheet>;
}

/** Re-renders every `ms` so the clock and "next at" stay live. */
function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

function PouchesBody() {
  useEffect(() => { ensurePouches(); }, []);
  const p = useStore(s => s.prefs.pouches);
  const [view, setView] = useState<View>('today');
  if (!p) return null;
  return (
    <div className="sheet-body">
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

// ------------------------------------------------------------- today

function TodayView({ p }: { p: PouchPrefs }) {
  const now = useNow();
  const today = pouchDay(now, p.dayEnd);
  const st = status(p, now);
  const l = last(p);
  const due = nextAt(p);
  const t = totals(p, today);
  const [ask, setAsk] = useState<null | 'early' | 'over'>(null);
  const vapeFree = dayDiff(p.quit, today) + 1;

  const log = (w?: 'e' | 'o') => {
    const before = p;
    const e = addPouch(w);
    setAsk(null);
    try { navigator.vibrate?.(15); } catch { /* ignore */ }
    toast(`Logged · ${hhmm(e.t)}${w ? (w === 'e' ? ' · early' : ' · over limit') : ''}`, { label: 'Undo', run: () => restore(before) });
  };
  const tap = () => { if (st.kind === 'ok') log(); else setAsk(st.kind); };

  // progress from the last pouch to the next one
  const span = p.every * 60000;
  const prog = l && due ? Math.min(1, (now - l.t) / span) : 1;
  const ready = !l || (due != null && now >= due - p.grace * 60000);

  return (
    <>
      <div className="card pt-timer" style={{ marginTop: 14 }}>
        <div className="tiny muted">{l ? `Since the last one · ${hhmm(l.t)}` : 'No pouch yet'}</div>
        <div className="pt-clock num">{l ? clock(now - l.t) : '--:--:--'}</div>
        <div className="pt-prog"><motion.div animate={{ width: `${prog * 100}%`, background: ready ? 'var(--income)' : 'var(--accent)' }} transition={{ duration: 0.6, ease }} /></div>
        <div className="small" style={{ marginTop: 8, color: ready ? 'var(--income)' : 'var(--ink-2)' }}>
          {!l ? 'Ready when you are'
            : ready ? (due && now < due ? `Ready · on time from ${hhmm(due - p.grace * 60000)}` : `Ready · due since ${hhmm(due!)}`)
            : `Next at ${hhmm(due!)} · in ${mins(due! - now)}`}
        </div>
        <div className="pt-badge"><Wind size={14} /> Day {Math.max(1, vapeFree)} without vape</div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <div className="pt-ticks">
          {Array.from({ length: Math.max(p.limit, st.count) }, (_, i) => {
            const used = i < st.count;
            const over = i >= p.limit;
            return <motion.span key={i} className="pt-tick" initial={false}
              animate={{ background: used ? (over ? 'var(--expense)' : 'var(--accent)') : 'var(--surface-3)', scaleY: used ? 1 : 0.7 }}
              transition={{ duration: 0.3, ease }} />;
          })}
        </div>
        <div className="small" style={{ textAlign: 'center', marginTop: 10, color: st.count > p.limit ? 'var(--expense)' : 'var(--ink-2)' }}>
          {st.count > p.limit ? <>You're <b>{st.count - p.limit}</b> over your daily limit of {p.limit}</>
            : st.count === p.limit ? <>Daily limit reached · {p.limit} of {p.limit}</>
            : <>You have <b>{p.limit - st.count}</b> left of your daily limit ({p.limit})</>}
        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {!ask ? (
          <motion.button key="go" className="btn pt-go" whileTap={{ scale: 0.97 }} onClick={tap}
            initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.16 }}>
            <Plus size={21} /> Pouch · {num(p.mg)} mg
          </motion.button>
        ) : (
          <motion.div key="ask" className="card pt-ask" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18, ease }}>
            <div className="bold">{ask === 'early' ? 'Too early' : 'Over your daily limit'}</div>
            <div className="small muted" style={{ marginTop: 4 }}>
              {ask === 'early'
                ? <>The next one is at <b>{hhmm(due!)}</b>, {mins(due! - now)} from now. Log it anyway? It'll be marked red.</>
                : <>That's {p.limit} of {p.limit} for today. Log it anyway? It'll be marked red.</>}
            </div>
            <div className="row" style={{ gap: 8, marginTop: 12 }}>
              <button className="btn secondary" onClick={() => setAsk(null)}>Wait</button>
              <button className="btn danger" onClick={() => log(ask === 'early' ? 'e' : 'o')}>Log anyway</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="pt-stats">
        <StatCard title="Today" s={t.day} />
        <StatCard title="This week" s={t.week} />
        <StatCard title="This month" s={t.month} />
      </div>

      <EntryList p={p} day={today} title="Today" />
    </>
  );
}

function StatCard({ title, s }: { title: string; s: { n: number; mg: number; cost: number; off: number } }) {
  return (
    <div className="card pt-stat">
      <div className="tiny muted">{title}</div>
      <div className="pt-n num">{s.n}</div>
      <div className="tiny muted num">{num(s.mg)} mg</div>
      <div className="tiny num" style={{ color: 'var(--ink-2)' }}>{num(Math.round(s.cost * 100) / 100)} €</div>
      {s.off > 0 && <div className="tiny num" style={{ color: 'var(--expense)' }}>{s.off} red</div>}
    </div>
  );
}

// ------------------------------------------------------------- entries

function EntryList({ p, day, title }: { p: PouchPrefs; day: string; title: string }) {
  const es = onDay(p, day).slice().reverse();
  const [edit, setEdit] = useState<number | null>(null);
  return (
    <div className="section">
      <div className="section-head"><span className="section-title">{title}</span><span className="tiny muted">{es.length ? 'tap to edit' : ''}</span></div>
      {!es.length ? <div className="card small muted" style={{ textAlign: 'center' }}>Nothing logged</div> : (
        <div className="list">
          {es.map(e => (
            <div key={e.t} className="hb-plain">
              <button className="list-row" onClick={() => setEdit(edit === e.t ? null : e.t)}>
                <span className="pt-dot" style={{ background: e.w ? 'var(--expense)' : 'var(--accent)' }} />
                <span className="grow num">{hhmm(e.t)}{e.w && <span className="tiny" style={{ color: 'var(--expense)', marginLeft: 8 }}>{e.w === 'e' ? 'early' : 'over limit'}</span>}</span>
                <span className="small muted num">{num(e.mg)} mg</span>
              </button>
              <AnimatePresence initial={false}>
                {edit === e.t && (
                  <motion.div key="ed" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22, ease }} style={{ overflow: 'hidden' }}>
                    <EntryForm p={p} e={e} done={() => setEdit(null)} />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function EntryForm({ p, e, done }: { p: PouchPrefs; e: PouchEntry; done: () => void }) {
  const [time, setTime] = useState(hhmm(e.t));
  const [mg, setMg] = useState(String(e.mg));
  const save = () => {
    const [h, m] = time.split(':').map(Number);
    const d = new Date(e.t);
    if (Number.isFinite(h) && Number.isFinite(m)) d.setHours(h, m, 0, 0);
    const v = Number(mg.replace(',', '.'));
    updateEntry(e.t, { t: d.getTime(), mg: Number.isFinite(v) && v > 0 ? v : e.mg });
    toast('Saved'); done();
  };
  const del = () => { const before = p; deleteEntry(e.t); toast('Deleted', { label: 'Undo', run: () => restore(before) }); done(); };
  const unmark = () => { updateEntry(e.t, { w: undefined }); toast('Red mark removed'); done(); };
  return (
    <div className="hb-inline">
      <div className="row" style={{ gap: 8 }}>
        <input className="input num" type="time" value={time} onChange={x => setTime(x.target.value)} style={{ boxShadow: 'none', background: 'var(--surface-2)' }} />
        <input className="input num" inputMode="decimal" value={mg} onChange={x => setMg(x.target.value)} style={{ width: 90, textAlign: 'center', boxShadow: 'none', background: 'var(--surface-2)' }} />
        <span className="small muted">mg</span>
      </div>
      {e.w && <button className="small bold" style={{ color: 'var(--accent)', marginTop: 10 }} onClick={unmark}>Remove the red mark</button>}
      <div className="row" style={{ gap: 8, marginTop: 12 }}>
        <button className="btn danger" onClick={del}><Trash2 size={18} /> Delete</button>
        <button className="btn" onClick={save}>Save</button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------- history

const dayTitle = (day: string, today: string) => {
  if (day === today) return 'Today';
  if (day === addDays(today, -1)) return 'Yesterday';
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(parse(day));
};

function HistoryView({ p }: { p: PouchPrefs }) {
  const now = useNow(30000);
  const today = pouchDay(now, p.dayEnd);
  const [day, setDay] = useState(today);
  const hours = useMemo(() => byHour(p, day), [p, day]);
  const top = Math.max(2, ...hours.map(h => h.n));
  const es = onDay(p, day);
  const mg = es.reduce((a, e) => a + e.mg, 0);
  const days = useMemo(() => lastDays(p, today, 14), [p, today]);
  const dTop = Math.max(p.limit + 2, ...days.map(d => d.n));

  return (
    <>
      <div className="hb-daybar">
        <button className="iconbtn" aria-label="Previous day" onClick={() => setDay(addDays(day, -1))}><ChevronLeft size={22} /></button>
        <div className="grow" style={{ textAlign: 'center' }}>
          <div className="bold">{dayTitle(day, today)}</div>
          <div className="tiny muted num">{es.length} {es.length === 1 ? 'pouch' : 'pouches'} · {num(mg)} mg</div>
        </div>
        <button className="iconbtn" aria-label="Next day" disabled={day >= today} style={{ opacity: day >= today ? 0.3 : 1 }} onClick={() => setDay(addDays(day, 1))}><ChevronRight size={22} /></button>
      </div>

      <div className="card pt-chart">
        <div className="pt-cols">
          {hours.map((h, i) => (
            <div key={i} className="pt-col">
              <motion.div className="pt-bar" initial={{ height: 0 }} animate={{ height: `${(h.n / top) * 100}%` }} transition={{ duration: 0.5, ease, delay: i * 0.008 }}>
                {h.off > 0 && <div style={{ height: `${(h.off / h.n) * 100}%`, background: 'var(--expense)' }} />}
              </motion.div>
            </div>
          ))}
        </div>
        <div className="pt-axis tiny faint num">{[0, 3, 6, 9, 12, 15, 18, 21, 24].map(x => <span key={x}>{String(x).padStart(2, '0')}</span>)}</div>
      </div>

      <EntryList p={p} day={day} title={dayTitle(day, today)} />

      <div className="section">
        <div className="section-head"><span className="section-title">Last 14 days</span><span className="tiny muted">limit {p.limit}</span></div>
        <div className="card pt-chart">
          <div className="pt-cols" style={{ gap: 5 }}>
            <div className="pt-limit" style={{ bottom: `${(p.limit / dTop) * 100}%` }} />
            {days.map((d, i) => (
              <button key={d.day} className="pt-col" onClick={() => setDay(d.day)} aria-label={d.day}>
                <span className="tiny faint num pt-cn">{d.n || ''}</span>
                <motion.div className="pt-bar" initial={{ height: 0 }} animate={{ height: `${(d.n / dTop) * 100}%` }} transition={{ duration: 0.5, ease, delay: i * 0.02 }}
                  style={{ outline: d.day === day ? '2px solid var(--ink)' : undefined, outlineOffset: 1 }}>
                  {d.off > 0 && <div style={{ height: `${(d.off / Math.max(1, d.n)) * 100}%`, background: 'var(--expense)' }} />}
                </motion.div>
              </button>
            ))}
          </div>
          <div className="pt-axis tiny faint num" style={{ gap: 5 }}>
            {days.map((d, i) => <span key={d.day} style={{ flex: 1, textAlign: 'center', visibility: i % 2 === days.length % 2 ? 'hidden' : undefined }}>{Number(d.day.slice(8))}</span>)}
          </div>
        </div>
        <div className="tiny muted num" style={{ padding: '8px 6px 0' }}>
          Average {(days.reduce((a, d) => a + d.n, 0) / days.length).toFixed(1).replace('.', ',')} a day · {num(Math.round(days.reduce((a, d) => a + d.mg, 0) / days.length))} mg a day
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------- settings

function NumRow({ label, hint, value, unit, onSave, step = 1 }: { label: string; hint?: string; value: number; unit?: string; onSave: (n: number) => void; step?: number }) {
  const [v, setV] = useState(String(value).replace('.', ','));
  useEffect(() => { setV(String(value).replace('.', ',')); }, [value]);
  const commit = () => {
    const n = Number(v.replace(',', '.'));
    if (Number.isFinite(n) && n >= 0 && n !== value) { onSave(step === 1 ? Math.round(n) : n); toast('Saved'); }
    else setV(String(value).replace('.', ','));
  };
  return (
    <div className="list-row hb-plain">
      <span className="grow">{label}{hint && <div className="tiny muted">{hint}</div>}</span>
      <input className="input num" inputMode="decimal" value={v} onChange={e => setV(e.target.value)} onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        style={{ width: 80, height: 40, textAlign: 'center', boxShadow: 'none', background: 'var(--surface-2)' }} />
      <span className="small muted" style={{ width: 34 }}>{unit ?? ''}</span>
    </div>
  );
}

function SettingsView({ p }: { p: PouchPrefs }) {
  return (
    <>
      <div className="section">
        <div className="section-head"><span className="section-title">Plan</span></div>
        <div className="list">
          <NumRow label="Daily limit" value={p.limit} unit="/day" onSave={n => saveSettings({ limit: Math.max(1, n) })} />
          <NumRow label="Every" hint="Time between pouches" value={p.every} unit="min" onSave={n => saveSettings({ every: Math.max(1, n) })} />
          <NumRow label="Leeway" hint="This much early still counts as on time" value={p.grace} unit="min" onSave={n => saveSettings({ grace: n })} />
          <NumRow label="Strength" hint="Used for new pouches from now on" value={p.mg} unit="mg" step={0.1} onSave={n => saveSettings({ mg: n || p.mg })} />
        </div>
      </div>
      <div className="section">
        <div className="section-head"><span className="section-title">What you'd pay</span></div>
        <div className="list">
          <NumRow label="Can price" value={p.price} unit="€" step={0.01} onSave={n => saveSettings({ price: n })} />
          <NumRow label="Pouches in a can" value={p.perCan} onSave={n => saveSettings({ perCan: Math.max(1, n) })} />
        </div>
      </div>
      <div className="section">
        <div className="section-head"><span className="section-title">Days</span></div>
        <div className="list">
          <NumRow label="Day ends at" hint="Pouches before this hour count for the day before" value={p.dayEnd} unit=":00" onSave={n => saveSettings({ dayEnd: Math.min(8, n) })} />
          <div className="list-row hb-plain">
            <span className="grow">Without vape since</span>
            <input className="input num" type="date" value={p.quit} onChange={e => { if (e.target.value) { saveSettings({ quit: e.target.value }); toast('Saved'); } }}
              style={{ width: 160, height: 40, boxShadow: 'none', background: 'var(--surface-2)' }} />
          </div>
        </div>
      </div>
      <div className="tiny muted" style={{ padding: '10px 6px 0' }}>A strength change applies to new pouches; past ones keep the mg they were logged with.</div>
    </>
  );
}
