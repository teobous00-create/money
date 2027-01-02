import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Check, ChevronLeft, ChevronRight, GripVertical, Minus, Play, Plus, Trash2 } from 'lucide-react';
import { Segmented, toast, ease } from '../components/ui';
import { Sortable } from '../components/Sortable';
import { useStore } from '../lib/store';
import { FoodPanel } from './Food';
import { fromISO, haptic, toISO, todayISO, uuid } from '../lib/format';
import {
  HEALTH_DEFAULTS, active, addExercise, bestSet, dayOf, deleteBody, deleteSession, finish, getHealth, guess, keepLive, lastSets, loadLive, minutes, n1, nextRound,
  orderExercises, parseN, points, putHealth, removeExercise, restAfter, roundDone, roundsOf, saveBody, saveExercise, saveHealth, saveSession, setRounds, setText,
  startLive, stopEarly, toSet, type Body, type Draft, type Exercise, type HealthPrefs, type Live, type Session,
} from '../lib/health';

type View = 'workout' | 'progress' | 'body' | 'settings';
const dLong = (t: number | Date) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(t);
const dYear = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(fromISO(iso));
const monthFmt = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });
const box = { boxShadow: 'none', background: 'var(--surface-2)' } as const;
const EFFORT = ['', 'Easy', 'OK', 'Hard'];
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const undoable = (text: string, run: () => void) => { const before = getHealth(); run(); toast(text, { label: 'Undo', run: () => putHealth(before) }); };

const PART = 'money:health';
const readPart = (): 'workout' | 'food' => { try { return !loadLive() && localStorage.getItem(PART) === 'food' ? 'food' : 'workout'; } catch { return 'workout'; } };

/** Tracker tab → Health: Workout or Food, opening on the one you used last (a workout in progress comes first). */
export function HealthPanel() {
  const [part, setPartState] = useState(readPart);
  const setPart = (p: typeof part) => { try { localStorage.setItem(PART, p); } catch { /* ignore */ } setPartState(p); };
  return (
    <div>
      <Segmented value={part} onChange={setPart} options={[{ value: 'workout', label: 'Workout' }, { value: 'food', label: 'Food' }]} />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={part} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18, ease }}>
          {part === 'workout' ? <WorkoutPanel /> : <FoodPanel />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function WorkoutPanel() {
  const h = useStore(s => s.prefs.health) ?? HEALTH_DEFAULTS;
  const [view, setView] = useState<View>('workout');
  const [live, setLiveState] = useState<Live | null>(loadLive);
  const setLive = (l: Live | null) => { keepLive(l); setLiveState(l); };
  return (
    <div>
      <div className="utabs" role="tablist">
        {([['workout', 'Circuit'], ['progress', 'Progress'], ['body', 'Body'], ['settings', 'Settings']] as const).map(([v, l]) => <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{l}</button>)}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={view} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18, ease }}>
          {view === 'workout' && (live ? <LiveView h={h} l={live} set={setLive} /> : <StartView h={h} start={() => { haptic(12); setLive(startLive()); }} />)}
          {view === 'progress' && <ProgressView h={h} />}
          {view === 'body' && <BodyView h={h} />}
          {view === 'settings' && <SettingsView h={h} />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

// ------------------------------------------------------------- workout

function StartView({ h, start }: { h: HealthPrefs; start: () => void }) {
  const ex = active(h);
  const last = h.log[h.log.length - 1];
  return (
    <>
      <div className="section">
        <div className="section-head"><span className="section-title">Circuit</span><span className="tiny muted">{h.rounds} {h.rounds === 1 ? 'round' : 'rounds'} · last time</span></div>
        <div className="list">
          {ex.map((e, i) => <PlanRow key={e.id} i={i} e={e} right={(lastSets(h.log, e.id) ?? []).map(setText).join(' · ') || '–'} />)}
          {!ex.length && <div className="list-row small muted">No exercises. Add them in Settings.</div>}
        </div>
      </div>
      <button className="btn pt-go" disabled={!ex.length} onClick={start}><Play size={20} /> Start workout</button>
      <div className="tiny muted" style={{ padding: '12px 6px 0', textAlign: 'center' }}>
        {last ? `Last workout ${dLong(last.start)} · ${minutes(last)} min` : 'The first workout sets your base: you type kilos and reps after each round.'}
      </div>
    </>
  );
}

function PlanRow({ i, e, right }: { i: number; e: Exercise; right: string }) {
  return (
    <div className="list-row hb-plain">
      <span className="hl-i num">{i + 1}</span>
      <span className="grow">{e.name}</span>
      <span className="small muted num" style={{ textAlign: 'right' }}>{right}</span>
    </div>
  );
}

let audio: AudioContext | null = null;
/** Must run inside a tap, or the phone won't let the timer make a sound later. */
function armSound() { try { audio ??= new AudioContext(); void audio.resume(); } catch { /* ignore */ } }
function ring() {
  try { navigator.vibrate?.([250, 120, 250, 120, 400]); } catch { /* ignore */ }
  if (!audio) return;
  for (const at of [0, 0.25, 0.5]) {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
    o.frequency.value = 880; g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.2);
  }
}

/** Keeps the screen on while a workout runs. */
function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null, gone = false;
    const get = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock?.request('screen').then(x => { if (gone) void x.release(); else lock = x; }).catch(() => {});
    };
    get();
    document.addEventListener('visibilitychange', get);
    return () => { gone = true; document.removeEventListener('visibilitychange', get); void lock?.release().catch(() => {}); };
  }, []);
}

function useNow() {
  const [now, set] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => set(Date.now()), 250); return () => clearInterval(t); }, []);
  return now;
}

function LiveView({ h, l, set }: { h: HealthPrefs; l: Live; set: (l: Live | null) => void }) {
  useAwake();
  const [ask, setAsk] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => { top.current?.scrollIntoView({ block: 'end' }); }, [l.phase, l.round]);
  const go = (x: Live) => { haptic(12); setAsk(false); set(x); };
  const last = l.round + 1 >= l.rounds;
  const any = l.round > 0 || Object.values(l.draft).some(d => toSet(d));

  const save = () => {
    if (!finish(l)) return;
    haptic(20); set(null); toast('Workout saved');
  };

  return (
    <>
      <div ref={top} />
      <div className="card pt-timer" style={{ marginTop: 14 }}>
        <div className="hl-dots">{Array.from({ length: l.rounds }, (_, i) => <span key={i} className={i < l.round || (i === l.round && l.phase !== 'work') ? 'on' : i === l.round ? 'now' : ''} />)}</div>
        {l.phase === 'work' ? <Elapsed l={l} /> : l.phase === 'rest' ? <Rest key={l.round} l={l} /> : (
          <><div className="tiny muted" style={{ marginTop: 10 }}>Workout done</div><div className="pt-clock num">{Math.max(1, Math.round((l.at - l.start) / 60000))} min</div></>
        )}
      </div>

      {l.phase === 'work' ? (
        <>
          <div className="section">
            <div className="section-head"><span className="section-title">Round {l.round + 1}</span><span className="tiny muted">to match</span></div>
            <div className="list">{l.ex.map((e, i) => <PlanRow key={e.id} i={i} e={e} right={setText(guess(l, h.log, e.id, l.round))} />)}</div>
          </div>
          <button className="btn pt-go" onClick={() => { armSound(); go(roundDone(l, h.log)); }}><Check size={20} /> Round {l.round + 1} done</button>
        </>
      ) : (
        <>
          <div className="section">
            <div className="section-head"><span className="section-title">What you did in round {l.round + 1}</span><span className="tiny muted">empty = skipped</span></div>
            <div className="list">
              {l.ex.map(e => <SetRow key={e.id} e={e} step={h.step} d={l.draft[e.id]} set={d => set({ ...l, draft: { ...l.draft, [e.id]: d } })} />)}
            </div>
          </div>
          {l.phase === 'rest' ? (
            <button className="btn pt-go" onClick={() => go(nextRound(l))}><Play size={20} /> Start round {l.round + 2}</button>
          ) : (
            <>
              <EffortNote effort={l.effort} note={l.note} set={p => set({ ...l, ...p })} />
              <button className="btn pt-go" disabled={!any} onClick={save}><Check size={20} /> Save workout</button>
            </>
          )}
        </>
      )}

      {ask ? (
        <div className="card" style={{ marginTop: 14 }}>
          <div className="small">Discard this workout? Nothing from it is kept.</div>
          <div className="row" style={{ gap: 8, marginTop: 10 }}>
            <button className="btn secondary" onClick={() => setAsk(false)}>Keep</button>
            <button className="btn danger" onClick={() => { setAsk(false); set(null); }}>Discard</button>
          </div>
        </div>
      ) : (
        <div className="row hl-links">
          {l.phase === 'rest' && <button onClick={() => go({ ...l, phase: 'work' })}>Back to round {l.round + 1}</button>}
          {l.phase !== 'end' && !(last && l.phase === 'rest') && <button onClick={() => go(stopEarly(l))}>Finish early</button>}
          <button onClick={() => setAsk(true)}>Discard</button>
        </div>
      )}
    </>
  );
}

function Elapsed({ l }: { l: Live }) {
  const now = useNow();
  return <><div className="tiny muted" style={{ marginTop: 10 }}>Round {l.round + 1} of {l.rounds}</div><div className="pt-clock num">{clock(Math.max(0, Math.floor((now - l.start) / 1000)))}</div></>;
}

function Rest({ l }: { l: Live }) {
  const now = useNow();
  const len = restAfter(l.rests, l.round);
  const left = Math.ceil(len - (now - l.at) / 1000);
  const rang = useRef(left <= 0);   // opened after the end: stay quiet
  useEffect(() => { if (left <= 0 && !rang.current) { rang.current = true; ring(); } }, [left]);
  const over = left <= 0;
  return (
    <>
      <div className="tiny muted" style={{ marginTop: 10 }}>{over ? 'Rest is over' : 'Rest'}</div>
      <div className="pt-clock num" style={{ color: over ? 'var(--accent)' : undefined }}>{over ? `+${clock(-left)}` : clock(left)}</div>
      <div className="pt-prog"><div style={{ width: `${Math.max(0, Math.min(1, left / len)) * 100}%`, background: 'var(--accent)', transition: 'width .3s linear' }} /></div>
    </>
  );
}

function EffortNote({ effort, note, set }: { effort?: 1 | 2 | 3; note?: string; set: (p: { effort?: 1 | 2 | 3; note?: string }) => void }) {
  return (
    <div className="card" style={{ marginTop: 12 }}>
      <div className="small muted">How was it?</div>
      <div className="hb-days">{([1, 2, 3] as const).map(x => <button key={x} className={`chip ${effort === x ? 'on' : ''}`} onClick={() => set({ effort: effort === x ? undefined : x })}>{EFFORT[x]}</button>)}</div>
      <input className="input" aria-label="Note" placeholder="Note, e.g. pain or poor sleep" value={note ?? ''} onChange={e => set({ note: e.target.value })} style={{ ...box, marginTop: 12 }} />
    </div>
  );
}

function Stepper({ value, set, step, label, unit, decimal }: { value: string; set: (v: string) => void; step: number; label: string; unit: string; decimal?: boolean }) {
  const bump = (d: number) => { haptic(4); set(n1(Math.max(0, (parseN(value) ?? 0) + d))); };
  return (
    <div className="hl-step">
      <button aria-label={`${label} less`} onClick={() => bump(-step)}><Minus size={18} /></button>
      <label><input className="num" inputMode={decimal ? 'decimal' : 'numeric'} aria-label={label} placeholder="–" value={value} onFocus={e => e.target.select()}
        onChange={e => set(e.target.value.replace(decimal ? /[^\d.,]/g : /\D/g, ''))} /><span className="tiny muted">{unit}</span></label>
      <button aria-label={`${label} more`} onClick={() => bump(step)}><Plus size={18} /></button>
    </div>
  );
}

function SetRow({ e, d = { r: '', w: '', h: '' }, set, step, title }: { e: Exercise; d?: Draft; set: (d: Draft) => void; step: number; title?: string }) {
  const [extra, setExtra] = useState(false);
  const kilos = e.load === 'weight' || extra || !!d.w;
  return (
    <div className="hb-plain hl-set">
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <span className="grow" style={{ fontWeight: 600 }}>{title ?? e.name}</span>
        {e.load === 'body' && <>
          {(e.vars ?? []).map(v => <button key={v} className={`hl-tag ${d.h === v ? 'on' : ''}`} aria-pressed={d.h === v} onClick={() => set({ ...d, h: d.h === v ? '' : v })}>{v}</button>)}
          <button className={`hl-tag ${kilos ? 'on' : ''}`} aria-pressed={kilos} onClick={() => { if (kilos) set({ ...d, w: '' }); setExtra(!kilos); }}>+ kg</button>
        </>}
      </div>
      <div className="row" style={{ gap: 8, marginTop: 8 }}>
        {kilos && <Stepper label={`${e.name} kilos`} unit="kg" value={d.w} step={step} decimal set={w => set({ ...d, w })} />}
        <Stepper label={`${e.name} reps`} unit="reps" value={d.r} step={1} set={r => set({ ...d, r })} />
      </div>
    </div>
  );
}

// ------------------------------------------------------------- progress

function ProgressView({ h }: { h: HealthPrefs }) {
  const [ym, setYm] = useState(() => todayISO().slice(0, 7));
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState<string | null>(null);
  const today = todayISO();
  const done = useMemo(() => new Set(h.log.map(dayOf)), [h.log]);
  const first = fromISO(`${ym}-01`);
  const move = (n: number) => setYm(toISO(new Date(first.getFullYear(), first.getMonth() + n, 1)).slice(0, 7));
  const cells = [...Array<null>((first.getDay() + 6) % 7).fill(null), ...Array.from({ length: new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate() }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`)];
  const month = h.log.filter(s => dayOf(s).startsWith(ym)).reverse();
  const shown = h.ex.filter(e => !e.off || lastSets(h.log, e.id));

  return (
    <>
      <div className="row" style={{ marginTop: 10 }}>
        <button className="iconbtn" aria-label="Previous month" onClick={() => move(-1)}><ChevronLeft size={22} /></button>
        <div className="grow bold" style={{ textAlign: 'center' }}>{monthFmt.format(first)}</div>
        <button className="iconbtn" aria-label="Next month" onClick={() => move(1)}><ChevronRight size={22} /></button>
      </div>
      <div className="list hb-cal">
        {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(d => <div key={d} className="tiny faint hb-wd">{d}</div>)}
        {cells.map((d, i) => d
          ? <div key={d} className={`hb-cell num small${d === today ? ' now' : ''}`} style={done.has(d) ? { background: 'var(--accent)', color: 'var(--accent-ink)', fontWeight: 650 } : undefined}>{Number(d.slice(8))}</div>
          : <span key={`e${i}`} />)}
      </div>

      <div className="section">
        <div className="section-head"><span className="section-title">Workouts</span><span className="tiny muted">{month.length ? `${month.length} · tap to edit` : ''}</span></div>
        {!month.length ? <div className="card small muted" style={{ textAlign: 'center' }}>No workouts this month</div> : (
          <div className="list">
            {month.map(s => (
              <div key={s.id} className="hb-plain">
                <button className="list-row" onClick={() => setEdit(edit === s.id ? null : s.id)}>
                  <span className="grow">{dLong(s.start)}{s.note && <div className="tiny muted">{s.note}</div>}</span>
                  <span className="small muted num">{roundsOf(s)} {roundsOf(s) === 1 ? 'round' : 'rounds'} · {minutes(s)} min{s.effort ? ` · ${EFFORT[s.effort]}` : ''}</span>
                </button>
                <Fold open={edit === s.id}><SessionForm h={h} s={s} done={() => setEdit(null)} /></Fold>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="section">
        <div className="section-head"><span className="section-title">Exercises</span><span className="tiny muted">best set</span></div>
        <div className="list">
          {shown.map(e => {
            const best = bestSet(h.log, e.id);
            return (
              <div key={e.id} className="hb-plain">
                <button className="list-row" onClick={() => setOpen(open === e.id ? null : e.id)}>
                  <span className="grow">{e.name}{e.off && <span className="tiny muted"> · removed</span>}</span>
                  <span className="num small" style={{ fontWeight: 600 }}>{setText(best)}</span>
                </button>
                <Fold open={open === e.id}><ExerciseChart log={h.log} e={e} /></Fold>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

function Fold({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {open && <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22, ease }} style={{ overflow: 'hidden' }}>{children}</motion.div>}
    </AnimatePresence>
  );
}

function ExerciseChart({ log, e }: { log: Session[]; e: Exercise }) {
  const ps = points(log, e.id).slice(-12);
  const kilos = ps.some(p => p.top > 0);
  const [by, setBy] = useState<'top' | 'reps'>(e.load === 'weight' ? 'top' : 'reps');
  const k = kilos ? by : 'reps';
  const max = Math.max(1, ...ps.map(p => p[k])) * 1.15;
  if (!ps.length) return <div className="hb-inline small muted">Nothing logged yet</div>;
  return (
    <div className="hb-inline">
      {kilos && <Segmented value={by} onChange={setBy} options={[{ value: 'top', label: 'Top kilos' }, { value: 'reps', label: 'Total reps' }]} style={{ marginBottom: 12 }} />}
      <div className="pt-cols" style={{ gap: 6, height: 130 }}>
        {ps.map((p, i) => (
          <div key={p.t} className="pt-col" style={{ maxWidth: 44 }}>
            <span className="faint num pt-cn" style={{ fontSize: 10.5 }}>{n1(p[k])}</span>
            <motion.div className="pt-bar" initial={{ height: 0 }} animate={{ height: `${(p[k] / max) * 100}%` }} transition={{ duration: 0.45, ease, delay: i * 0.02 }} />
          </div>
        ))}
      </div>
      <div className="pt-axis tiny faint num" style={{ gap: 6, justifyContent: 'flex-start' }}>
        {ps.map(p => <span key={p.t} style={{ flex: 1, maxWidth: 44, textAlign: 'center' }}>{new Date(p.t).getDate()}/{new Date(p.t).getMonth() + 1}</span>)}
      </div>
      {!kilos && <div className="tiny muted" style={{ marginTop: 6 }}>Total reps per workout</div>}
    </div>
  );
}

function SessionForm({ h, s, done }: { h: HealthPrefs; s: Session; done: () => void }) {
  const n = roundsOf(s);
  const ex = h.ex.filter(e => s.sets[e.id]);
  const [d, setD] = useState<Record<string, Draft[]>>(() => Object.fromEntries(ex.map(e => [e.id, Array.from({ length: n }, (_, i) => {
    const x = s.sets[e.id][i];
    return { r: x ? String(x.r) : '', w: x?.w ? n1(x.w) : '', h: x?.h ?? '' };
  })])));
  const [en, setEn] = useState<{ effort?: 1 | 2 | 3; note?: string }>({ effort: s.effort, note: s.note });
  const save = () => {
    const sets = Object.fromEntries(ex.map(e => [e.id, d[e.id].map(toSet)] as const).filter(([, a]) => a.some(Boolean)));
    if (!Object.keys(sets).length) { toast('A workout needs at least one set'); return; }
    saveSession({ id: s.id, start: s.start, end: s.end, sets, ...(en.effort ? { effort: en.effort } : null), ...(en.note?.trim() ? { note: en.note.trim() } : null) });
    toast('Saved'); done();
  };
  return (
    <div>
      {ex.map(e => d[e.id].map((x, i) => (
        <SetRow key={e.id + i} e={e} title={`${e.name} · ${i + 1}`} step={h.step} d={x} set={v => setD({ ...d, [e.id]: d[e.id].map((y, j) => (j === i ? v : y)) })} />
      )))}
      <div className="hb-inline">
        <EffortNote effort={en.effort} note={en.note} set={p => setEn({ ...en, ...p })} />
        <div className="row" style={{ gap: 8, marginTop: 12 }}>
          <button className="btn danger" onClick={() => { undoable('Workout deleted', () => deleteSession(s.id)); done(); }}><Trash2 size={18} /> Delete</button>
          <button className="btn" onClick={save}>Save</button>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------- body

const MEASURES = [{ k: 'kg', label: 'Weight', unit: 'kg' }, { k: 'fat', label: 'Body fat', unit: '%' }, { k: 'mus', label: 'Muscle mass', unit: 'kg' }] as const;

function BodyView({ h }: { h: HealthPrefs }) {
  const [form, setForm] = useState<string | null>(h.body.length ? null : 'new');
  const vals = (k: 'kg' | 'fat' | 'mus') => h.body.filter(b => b[k] != null).map(b => b[k]!);
  return (
    <>
      {!!h.body.length && (
        <div className="pt-stats" style={{ marginTop: 14 }}>
          {MEASURES.map(m => {
            const v = vals(m.k), now = v[v.length - 1], diff = v.length > 1 ? Math.round((now - v[0]) * 100) / 100 : null;
            return (
              <div key={m.k} className="card pt-stat">
                <div className="tiny muted">{m.label}</div>
                <div className="pt-n num">{now == null ? '–' : n1(now)}</div>
                <div className="tiny muted num">{diff == null ? m.unit : `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${n1(Math.abs(diff))} from start`}</div>
              </div>
            );
          })}
        </div>
      )}
      {form === 'new' ? (
        <div className="card" style={{ marginTop: 14, padding: '14px 0 0', overflow: 'hidden' }}>
          <div className="small bold" style={{ padding: '0 14px 8px' }}>{h.body.length ? 'New measurement' : 'Where you start from'}</div>
          <BodyForm cancel={h.body.length ? () => setForm(null) : undefined} done={() => setForm(null)} />
        </div>
      ) : <button className="btn" style={{ marginTop: 14 }} onClick={() => setForm('new')}><Plus size={19} /> New measurement</button>}
      {!!h.body.length && (
        <div className="section">
          <div className="section-head"><span className="section-title">Measurements</span><span className="tiny muted">tap to edit</span></div>
          <div className="list">
            {[...h.body].reverse().map(b => (
              <div key={b.id} className="hb-plain">
                <button className="list-row" onClick={() => setForm(form === b.id ? null : b.id)}>
                  <span className="grow">{dYear(b.d)}{b === h.body[0] && <span className="tiny muted"> · start</span>}</span>
                  <span className="small muted num" style={{ textAlign: 'right' }}>{[b.kg != null && `${n1(b.kg)} kg`, b.fat != null && `${n1(b.fat)}% fat`, b.mus != null && `${n1(b.mus)} kg muscle`].filter(Boolean).join(' · ')}</span>
                </button>
                <Fold open={form === b.id}><BodyForm b={b} done={() => setForm(null)} /></Fold>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function BodyForm({ b, done, cancel }: { b?: Body; done: () => void; cancel?: () => void }) {
  const [d, setD] = useState(b?.d ?? todayISO());
  const [v, setV] = useState<Record<string, string>>({ kg: b?.kg != null ? n1(b.kg) : '', fat: b?.fat != null ? n1(b.fat) : '', mus: b?.mus != null ? n1(b.mus) : '' });
  const got = Object.fromEntries(MEASURES.map(m => [m.k, parseN(v[m.k])] as const).filter(([, n]) => !!n));
  const ok = !!d && Object.keys(got).length > 0;
  return (
    <div className="hb-inline">
      <div className="hl-body">
        {MEASURES.map(m => (
          <label key={m.k}><span className="tiny muted">{m.label} ({m.unit})</span>
            <input className="input num" inputMode="decimal" aria-label={m.label} placeholder="–" value={v[m.k]} onChange={e => setV({ ...v, [m.k]: e.target.value.replace(/[^\d.,]/g, '') })} style={{ ...box, padding: '0 10px', marginTop: 4 }} /></label>
        ))}
      </div>
      <input className="input num" type="date" aria-label="Date" value={d} max={todayISO()} onChange={e => setD(e.target.value)} style={{ ...box, marginTop: 10 }} />
      <div className="row" style={{ gap: 8, marginTop: 12 }}>
        {b && <button className="btn danger" onClick={() => { undoable('Deleted', () => deleteBody(b.id)); done(); }}><Trash2 size={18} /> Delete</button>}
        {cancel && <button className="btn secondary" onClick={cancel}>Cancel</button>}
        <button className="btn" disabled={!ok} onClick={() => { saveBody({ id: b?.id ?? uuid(), d, ...got }); toast('Saved'); done(); }}>Save</button>
      </div>
      {!b && <div className="tiny muted" style={{ marginTop: 10 }}>Fill in what you have. No reminders, add another whenever you weigh yourself.</div>}
    </div>
  );
}

// ------------------------------------------------------------- settings

function SettingsView({ h }: { h: HealthPrefs }) {
  const ex = active(h);
  const [open, setOpen] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [load, setLoad] = useState<Exercise['load']>('weight');
  const add = () => { if (!name.trim()) return; addExercise(name.trim(), load); setName(''); toast('Added'); };
  return (
    <>
      <div className="section">
        <div className="section-head"><span className="section-title">Exercises</span><span className="tiny muted">drag to reorder · tap to edit</span></div>
        <Sortable className="list" handle still liftScale={1.02} ids={ex.map(e => e.id)} onCommit={orderExercises} render={id => {
          const e = ex.find(x => x.id === id);
          if (!e) return null;
          return (
            <div className="hb-plain" style={{ background: 'var(--surface)' }}>
              <div className="list-row" onClick={() => setOpen(open === id ? null : id)}>
                <span data-drag-handle style={{ touchAction: 'none', color: 'var(--ink-3)', padding: 6, margin: -6, display: 'flex' }}><GripVertical size={19} /></span>
                <span className="grow">{e.name}</span>
                <span className="tiny muted">{e.load === 'weight' ? 'Kilos' : 'Bodyweight'}</span>
              </div>
              <Fold open={open === id}>
                <div className="hb-inline">
                  <input className="input" aria-label="Exercise name" defaultValue={e.name} style={box}
                    onBlur={x => { const v = x.target.value.trim(); if (v && v !== e.name) { saveExercise(id, { name: v }); toast('Saved'); } }} onKeyDown={x => { if (x.key === 'Enter') x.currentTarget.blur(); }} />
                  <Segmented value={e.load} onChange={v => saveExercise(id, { load: v })} style={{ marginTop: 10 }} options={[{ value: 'weight', label: 'Kilos' }, { value: 'body', label: 'Bodyweight' }]} />
                  <button className="btn danger" style={{ marginTop: 10 }} onClick={() => { setOpen(null); undoable('Removed', () => removeExercise(id)); }}><Trash2 size={18} /> Remove from the circuit</button>
                </div>
              </Fold>
            </div>
          );
        }} />
        <div className="card" style={{ marginTop: 12 }}>
          <div className="row" style={{ gap: 8 }}>
            <input className="input grow" aria-label="New exercise" placeholder="New exercise" value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} style={{ ...box, minWidth: 0 }} />
            <button className="btn" disabled={!name.trim()} style={{ width: 'auto', padding: '0 18px' }} onClick={add}><Plus size={19} /> Add</button>
          </div>
          <Segmented value={load} onChange={setLoad} style={{ marginTop: 10 }} options={[{ value: 'weight', label: 'Kilos' }, { value: 'body', label: 'Bodyweight' }]} />
        </div>
      </div>
      <div className="section">
        <div className="section-head"><span className="section-title">Circuit</span></div>
        <div className="list">
          <Row label="Rounds" text={String(h.rounds)} less={h.rounds > 1 ? () => setRounds(h.rounds - 1) : undefined} more={h.rounds < 10 ? () => setRounds(h.rounds + 1) : undefined} />
          {Array.from({ length: h.rounds - 1 }, (_, i) => {
            const s = restAfter(h.rests, i);
            const put = (v: number) => saveHealth({ rests: Array.from({ length: h.rounds - 1 }, (_, j) => (j === i ? v : restAfter(h.rests, j))) });
            return <Row key={i} label={`Rest after round ${i + 1}`} text={clock(s)} less={s > 15 ? () => put(s - 15) : undefined} more={s < 900 ? () => put(s + 15) : undefined} />;
          })}
          <Row label="Kilos per tap" text={n1(h.step)} less={h.step > 0.5 ? () => saveHealth({ step: h.step - 0.5 }) : undefined} more={h.step < 20 ? () => saveHealth({ step: h.step + 0.5 }) : undefined} />
        </div>
      </div>
      <div className="tiny muted" style={{ padding: '10px 6px 0' }}>Changes apply from the next workout you start.</div>
    </>
  );
}

function Row({ label, text, less, more }: { label: string; text: string; less?: () => void; more?: () => void }) {
  return (
    <div className="list-row hb-plain">
      <span className="grow">{label}</span>
      <button className="hl-pm" aria-label={`${label} less`} disabled={!less} onClick={less}><Minus size={17} /></button>
      <span className="num" style={{ width: 44, textAlign: 'center', margin: '0 -8px', fontWeight: 600 }}>{text}</span>
      <button className="hl-pm" aria-label={`${label} more`} disabled={!more} onClick={more}><Plus size={17} /></button>
    </div>
  );
}
