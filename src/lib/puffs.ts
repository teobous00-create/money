// Puff Tracker (Tracker tab → Puffs, your account only). Stored in your prefs (no Supabase change).
// You type what the vape's counter shows; the app works out the puffs of each day and compares them with the goal.
import { setPrefs, getState } from './store';
import { toISO } from './format';

export type CounterMode = 'total' | 'daily';   // the counter keeps adding up / starts from 0 every day

export interface PuffEntry {
  t: number;          // when (ms)
  n: number;          // what the counter showed
  k: CounterMode;     // how the counter worked when it was logged
  r?: 1;              // the counter had been reset before this reading
}

export interface PuffStep { from: string; goal: number }

export interface PuffPrefs {
  v: number;
  mode: CounterMode | null;   // null = not chosen yet
  start: number;              // starting average, until at least 2 full days are measured before the first goal
  steps: PuffStep[];          // goal per period, oldest first
  dayEnd: number;             // the day closes at this hour (after midnight)
  log: PuffEntry[];           // oldest first
}

const parse = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
export const parseDay = parse;
export const addDays = (iso: string, n: number) => { const d = parse(iso); d.setDate(d.getDate() + n); return toISO(d); };
const dayDiff = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);

/** Before `dayEnd` o'clock it still belongs to the previous day. */
export function puffDay(t: number, dayEnd: number): string {
  const d = new Date(t);
  if (d.getHours() < dayEnd) d.setDate(d.getDate() - 1);
  return toISO(d);
}

/** 4 days of measuring, then 200 a day for 3 weeks, then 150. */
const DEFAULTS = (today: string): PuffPrefs => ({
  v: 1, mode: null, start: 300, dayEnd: 4, log: [],
  steps: [{ from: addDays(today, 4), goal: 200 }, { from: addDays(today, 25), goal: 150 }],
});

export function ensurePuffs(): PuffPrefs {
  const p = getState().prefs.puffs;
  if (p) return p;
  const fresh = DEFAULTS(toISO(new Date()));
  setPrefs({ puffs: fresh });
  return fresh;
}

const put = (p: PuffPrefs) => setPrefs({ puffs: p });
export const restore = put;
export function saveSettings(patch: Partial<Omit<PuffPrefs, 'v' | 'log'>>) { put({ ...ensurePuffs(), ...patch }); }

export function saveStep(i: number, patch: Partial<PuffStep>) {
  const p = ensurePuffs();
  put({ ...p, steps: p.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)).sort((a, b) => (a.from < b.from ? -1 : 1)) });
}

/** The last reading of a counter that keeps adding up. */
export const lastTotal = (p: PuffPrefs) => [...p.log].reverse().find(e => e.k === 'total') ?? null;

/** Logs a reading. In daily mode a second reading for the same day replaces the first. */
export function addReading(n: number, opts: { reset?: boolean; day?: string } = {}) {
  const p = ensurePuffs();
  const k = p.mode ?? 'daily';
  let t = Date.now();
  if (opts.day && opts.day !== puffDay(t, p.dayEnd)) { const d = parse(opts.day); d.setHours(23, 59, 0, 0); t = d.getTime(); }
  const day = puffDay(t, p.dayEnd);
  const log = k === 'daily' ? p.log.filter(e => !(e.k === 'daily' && puffDay(e.t, p.dayEnd) === day)) : p.log;
  const e: PuffEntry = { t, n, k, ...(opts.reset ? { r: 1 as const } : null) };
  put({ ...p, log: [...log, e].sort((a, b) => a.t - b.t) });
}

export function updateReading(t: number, n: number) {
  const p = ensurePuffs();
  put({ ...p, log: p.log.map(e => (e.t === t ? { ...e, n } : e)) });
}

export function deleteReading(t: number) {
  const p = ensurePuffs();
  put({ ...p, log: p.log.filter(e => e.t !== t) });
}

export interface DayPuffs { n: number; est?: boolean; partial?: boolean }

/**
 * Puffs per day. Adding-up counter: the difference between two readings; when days were skipped it's shared evenly
 * between them (`est`). The day of the very first reading isn't a full one (`partial`) and stays out of the averages.
 */
export function perDay(p: PuffPrefs): Map<string, DayPuffs> {
  const out = new Map<string, DayPuffs>();
  const tot = p.log.filter(e => e.k === 'total');
  for (let i = 1; i < tot.length; i++) {
    const a = tot[i - 1], b = tot[i];
    const diff = b.r || b.n < a.n ? b.n : b.n - a.n;
    const A = puffDay(a.t, p.dayEnd), B = puffDay(b.t, p.dayEnd);
    const k = dayDiff(A, B);
    if (k <= 0) { const o = out.get(B); out.set(B, { ...o, n: (o?.n ?? 0) + diff }); continue; }
    for (let j = 1; j <= k; j++) {
      const share = Math.round((diff * j) / k) - Math.round((diff * (j - 1)) / k);
      out.set(addDays(A, j), { n: share, ...(k > 1 ? { est: true } : null) });
    }
  }
  if (tot.length) { const d = puffDay(tot[0].t, p.dayEnd); const o = out.get(d); if (o) out.set(d, { ...o, partial: true }); }
  for (const e of p.log) if (e.k === 'daily') out.set(puffDay(e.t, p.dayEnd), { n: e.n });
  return out;
}

/** The goal on a day, or null while you're only measuring. */
export function goalOn(p: PuffPrefs, day: string): number | null {
  let g: number | null = null;
  for (const s of p.steps) if (s.from <= day) g = s.goal;
  return g;
}

export const nextStep = (p: PuffPrefs, day: string) => p.steps.find(s => s.from > day) ?? null;

const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, x) => a + x, 0) / xs.length) : null);

/** Average of the full days from `from` to `to` (both included), or null. */
export function average(m: Map<string, DayPuffs>, from: string, to: string) {
  return avg([...m].filter(([d, x]) => d >= from && d <= to && !x.partial).map(([, x]) => x.n));
}

/** Where you started: measured before the first goal (2+ full days), otherwise the figure in settings. */
export function baseline(p: PuffPrefs, m: Map<string, DayPuffs>, today: string): { n: number; measured: boolean } {
  const first = p.steps[0]?.from ?? '9999';
  const xs = [...m].filter(([d, x]) => d < first && d < today && !x.partial).map(([, x]) => x.n);
  return xs.length >= 2 ? { n: avg(xs)!, measured: true } : { n: p.start, measured: false };
}
