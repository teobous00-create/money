// Health (Tracker tab → Health, your account only): circuit workouts and body measurements.
// Stored in your prefs (no Supabase change). The workout in progress lives on this phone until you finish it.
import { setPrefs, getState } from './store';
import { round2, toISO, uuid } from './format';

export interface Exercise {
  id: string;
  name: string;
  load: 'weight' | 'body';   // kilos on the bar / your own body
  vars?: string[];           // easier versions you can mark (band, negatives…)
  off?: 1;                   // removed from the program, kept for its history
}

export interface HSet { r: number; w?: number; h?: string }   // reps, kilos, easier version
export type Sets = Record<string, Array<HSet | null>>;         // exercise id → one per round

export interface Session { id: string; start: number; end: number; sets: Sets; effort?: 1 | 2 | 3; note?: string }
export interface Body { id: string; d: string; kg?: number; fat?: number; mus?: number }

export interface HealthPrefs {
  v: number;
  ex: Exercise[];       // in circuit order
  rounds: number;
  rests: number[];      // seconds after round 1, 2, …
  step: number;         // kilos per tap of + and −
  log: Session[];       // oldest first
  body: Body[];         // oldest first
}

const DEFAULTS: HealthPrefs = {
  v: 1, rounds: 3, rests: [120, 180], step: 2.5, log: [], body: [],
  ex: [
    { id: 'deadlift', name: 'Deadlifts', load: 'weight' },
    { id: 'pushup', name: 'Pushups', load: 'body', vars: ['Knees'] },
    { id: 'pullup', name: 'Pullups', load: 'body', vars: ['Band', 'Negatives'] },
    { id: 'press', name: 'Overhead presses', load: 'weight' },
    { id: 'squat', name: 'Squats', load: 'weight' },
  ],
};

export const getHealth = (): HealthPrefs => getState().prefs.health ?? DEFAULTS;
export const HEALTH_DEFAULTS = DEFAULTS;
export const putHealth = (h: HealthPrefs) => setPrefs({ health: h });
export const saveHealth = (patch: Partial<HealthPrefs>) => putHealth({ ...getHealth(), ...patch });
export const active = (h: HealthPrefs) => h.ex.filter(e => !e.off);
export const restAfter = (rests: number[], round: number) => rests[round] ?? rests[rests.length - 1] ?? 120;

// ------------------------------------------------------------- numbers

export const parseN = (s: string) => { const n = parseFloat(s.replace(',', '.')); return Number.isFinite(n) && n >= 0 ? round2(n) : undefined; };
export const n1 = (n: number) => String(round2(n)).replace('.', ',');
export const setText = (s: HSet | null | undefined) => (!s ? '–' : `${s.w ? `${n1(s.w)} kg × ` : ''}${s.r}${s.h ? ` ${s.h.toLowerCase()}` : ''}`);

// ------------------------------------------------------------- program

export function saveExercise(id: string, patch: Partial<Exercise>) {
  const h = getHealth();
  saveHealth({ ex: h.ex.map(e => (e.id === id ? { ...e, ...patch } : e)) });
}
export function addExercise(name: string, load: Exercise['load']) {
  const h = getHealth();
  saveHealth({ ex: [...active(h), { id: 'x' + uuid().slice(0, 8), name, load }, ...h.ex.filter(e => e.off)] });
}
export function removeExercise(id: string) {
  const h = getHealth();
  const used = h.log.some(s => s.sets[id]?.some(Boolean));
  saveHealth({ ex: used ? h.ex.map(e => (e.id === id ? { ...e, off: 1 as const } : e)) : h.ex.filter(e => e.id !== id) });
}
export function orderExercises(ids: string[]) {
  const h = getHealth();
  saveHealth({ ex: [...ids.map(id => h.ex.find(e => e.id === id)!), ...h.ex.filter(e => !ids.includes(e.id))] });
}
export function setRounds(rounds: number) {
  const h = getHealth();
  saveHealth({ rounds, rests: Array.from({ length: Math.max(1, rounds - 1) }, (_, i) => restAfter(h.rests, i)) });
}

// ------------------------------------------------------------- workout in progress

export interface Draft { r: string; w: string; h: string }
export interface Live {
  id: string; start: number;
  ex: Exercise[]; rounds: number; rests: number[];
  round: number;                       // from 0
  phase: 'work' | 'rest' | 'end';      // doing the round / resting and logging it / last log before saving
  at: number;                          // when the last round finished
  sets: Sets;
  draft: Record<string, Draft>;        // the round being logged
  effort?: 1 | 2 | 3; note?: string;
}

const KEY = 'money:workout';
export function loadLive(): Live | null { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } }
export function keepLive(l: Live | null) { try { if (l) localStorage.setItem(KEY, JSON.stringify(l)); else localStorage.removeItem(KEY); } catch { /* ignore */ } }

export function startLive(): Live {
  const h = getHealth(), now = Date.now();
  return { id: uuid(), start: now, ex: active(h), rounds: h.rounds, rests: h.rests, round: 0, phase: 'work', at: now, sets: {}, draft: {} };
}

/** The last time you did an exercise: its sets, one per round. */
export function lastSets(log: Session[], id: string): Array<HSet | null> | null {
  for (let i = log.length - 1; i >= 0; i--) if (log[i].sets[id]?.some(Boolean)) return log[i].sets[id];
  return null;
}

/** What to propose for a round: today's kilos, and last time's reps when the kilos are the same. */
export function guess(l: Pick<Live, 'sets'>, log: Session[], id: string, round: number): HSet | null {
  const today = [...(l.sets[id] ?? [])].reverse().find(Boolean) ?? null;
  const prev = lastSets(log, id);
  const last = prev?.[round] ?? (prev ? [...prev].reverse().find(Boolean) ?? null : null);
  if (today && last && today.w === last.w && today.h === last.h) return last;
  return today ?? last;
}

const toDraft = (s: HSet | null): Draft => ({ r: s ? String(s.r) : '', w: s?.w ? n1(s.w) : '', h: s?.h ?? '' });
export function toSet(d: Draft | undefined): HSet | null {
  const r = d ? parseN(d.r) : undefined;
  if (!d || !r) return null;
  const w = parseN(d.w);
  return { r: Math.round(r), ...(w ? { w } : null), ...(d.h ? { h: d.h } : null) };
}

const blank = (l: Live) => Object.fromEntries(l.ex.map(e => [e.id, toDraft(null)]));
const commit = (l: Live): Sets => Object.fromEntries(l.ex.map(e => {
  const a = Array.from({ length: l.round + 1 }, (_, i) => l.sets[e.id]?.[i] ?? null);
  a[l.round] = toSet(l.draft[e.id]);
  return [e.id, a];
}));

export function roundDone(l: Live, log: Session[]): Live {
  const draft = Object.fromEntries(l.ex.map(e => [e.id, toDraft(guess(l, log, e.id, l.round))]));
  return { ...l, draft, at: Date.now(), phase: l.round + 1 >= l.rounds ? 'end' : 'rest' };
}
export const nextRound = (l: Live): Live => ({ ...l, sets: commit(l), draft: {}, round: l.round + 1, phase: 'work' });
/** Stopping before the last round: whatever you did of the current one is typed by hand. */
export const stopEarly = (l: Live): Live => (l.phase === 'rest' ? { ...l, phase: 'end' } : { ...l, phase: 'end', at: Date.now(), draft: blank(l) });

export function finish(l: Live): boolean {
  const sets: Sets = {};
  for (const [id, a] of Object.entries(commit(l))) if (a.some(Boolean)) sets[id] = a;
  if (!Object.keys(sets).length) return false;
  const s: Session = { id: l.id, start: l.start, end: l.at, sets, ...(l.effort ? { effort: l.effort } : null), ...(l.note?.trim() ? { note: l.note.trim() } : null) };
  saveHealth({ log: [...getHealth().log.filter(x => x.id !== s.id), s].sort((a, b) => a.start - b.start) });
  return true;
}

// ------------------------------------------------------------- history

export const dayOf = (s: Session) => toISO(new Date(s.start));
export const minutes = (s: Session) => Math.max(1, Math.round((s.end - s.start) / 60000));
export const roundsOf = (s: Session) => Math.max(0, ...Object.values(s.sets).map(a => a.length));

export function saveSession(s: Session) { saveHealth({ log: getHealth().log.map(x => (x.id === s.id ? s : x)) }); }
export function deleteSession(id: string) { saveHealth({ log: getHealth().log.filter(x => x.id !== id) }); }

/** An easier version never beats the full one; then kilos, then reps. */
const beats = (a: HSet, b: HSet) => (!a.h !== !b.h ? !a.h : (a.w ?? 0) !== (b.w ?? 0) ? (a.w ?? 0) > (b.w ?? 0) : a.r > b.r);
export function bestSet(log: Session[], id: string): HSet | null {
  let best: HSet | null = null;
  for (const s of log) for (const x of s.sets[id] ?? []) if (x && (!best || beats(x, best))) best = x;
  return best;
}
export interface Point { t: number; reps: number; top: number }
export const points = (log: Session[], id: string): Point[] => log.flatMap(s => {
  const a = (s.sets[id] ?? []).filter((x): x is HSet => !!x);
  return a.length ? [{ t: s.start, reps: a.reduce((n, x) => n + x.r, 0), top: Math.max(...a.map(x => x.w ?? 0)) }] : [];
});

// ------------------------------------------------------------- body

export function saveBody(b: Body) {
  saveHealth({ body: [...getHealth().body.filter(x => x.id !== b.id), b].sort((a, c) => (a.d < c.d ? -1 : a.d > c.d ? 1 : 0)) });
}
export function deleteBody(id: string) { saveHealth({ body: getHealth().body.filter(x => x.id !== id) }); }
