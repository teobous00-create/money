// Pouch Tracker (Tracker tab → Pouches, your account only). Stored in your prefs like the Habit Tracker (no Supabase change):
// your settings and one entry per pouch (time, strength, and whether you took it early / over the limit).
import { setPrefs, getState } from './store';
import { toISO } from './format';

export interface PouchEntry {
  t: number;          // when (ms)
  mg: number;         // strength of that pouch
  w?: 'e' | 'o';      // confirmed anyway: e = early, o = over the day's limit
}

export interface PouchPrefs {
  v: number;
  quit: string;       // vape-free since (YYYY-MM-DD)
  limit: number;      // pouches a day
  every: number;      // minutes between pouches
  grace: number;      // minutes early that still count as on time
  mg: number;         // current strength
  price: number;      // € a can (what you'd pay)
  perCan: number;     // pouches in a can
  dayEnd: number;     // the day closes at this hour (after midnight)
  log: PouchEntry[];  // oldest first
}

const DEFAULTS = (today: string): PouchPrefs => ({
  v: 1, quit: today, limit: 10, every: 90, grace: 15, mg: 6, price: 5, perCan: 20, dayEnd: 4, log: [],
});

/** The pouch day: before `dayEnd` o'clock it still belongs to the previous day. */
export function pouchDay(t: number, dayEnd: number): string {
  const d = new Date(t);
  if (d.getHours() < dayEnd) d.setDate(d.getDate() - 1);
  return toISO(d);
}

export const parse = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (iso: string, n: number) => { const d = parse(iso); d.setDate(d.getDate() + n); return toISO(d); };
export const dayDiff = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);
const weekStart = (iso: string) => addDays(iso, -((parse(iso).getDay() + 6) % 7));

export function ensurePouches(): PouchPrefs {
  const p = getState().prefs.pouches;
  if (p) return p;
  const fresh = DEFAULTS(toISO(new Date()));
  setPrefs({ pouches: fresh });
  return fresh;
}

const put = (p: PouchPrefs) => setPrefs({ pouches: p });

export function saveSettings(patch: Partial<Omit<PouchPrefs, 'v' | 'log'>>) { put({ ...ensurePouches(), ...patch }); }

export const last = (p: PouchPrefs): PouchEntry | null => (p.log.length ? p.log[p.log.length - 1] : null);
export const onDay = (p: PouchPrefs, day: string) => p.log.filter(e => pouchDay(e.t, p.dayEnd) === day);

/** When the next one is due (ms), or null when there's no pouch yet. */
export const nextAt = (p: PouchPrefs) => { const l = last(p); return l ? l.t + p.every * 60000 : null; };

/** What a tap right now would be: fine, early (more than `grace` minutes before due) or over the day's limit. */
export function status(p: PouchPrefs, now = Date.now()): { kind: 'ok' | 'early' | 'over'; due: number | null; count: number } {
  const count = onDay(p, pouchDay(now, p.dayEnd)).length;
  const due = nextAt(p);
  if (count >= p.limit) return { kind: 'over', due, count };
  if (due != null && now < due - p.grace * 60000) return { kind: 'early', due, count };
  return { kind: 'ok', due, count };
}

export function addPouch(w?: 'e' | 'o') {
  const p = ensurePouches();
  const e: PouchEntry = { t: Date.now(), mg: p.mg, ...(w ? { w } : null) };
  put({ ...p, log: [...p.log, e] });
  return e;
}

export function updateEntry(t: number, patch: Partial<PouchEntry>) {
  const p = ensurePouches();
  put({ ...p, log: p.log.map(e => (e.t === t ? { ...e, ...patch } : e)).sort((a, b) => a.t - b.t) });
}

export function deleteEntry(t: number) {
  const p = ensurePouches();
  put({ ...p, log: p.log.filter(e => e.t !== t) });
}

export function restore(p: PouchPrefs) { put(p); }

export interface Sum { n: number; mg: number; cost: number; off: number }
const sum = (p: PouchPrefs, es: PouchEntry[]): Sum => ({
  n: es.length,
  mg: es.reduce((a, e) => a + e.mg, 0),
  cost: (es.length * p.price) / Math.max(1, p.perCan),
  off: es.filter(e => e.w).length,
});

/** Today, this week (Mon–Sun) and this month. */
export function totals(p: PouchPrefs, today: string) {
  const ws = weekStart(today);
  const ms = today.slice(0, 7);
  const days = p.log.map(e => ({ e, d: pouchDay(e.t, p.dayEnd) }));
  return {
    day: sum(p, days.filter(x => x.d === today).map(x => x.e)),
    week: sum(p, days.filter(x => x.d >= ws && x.d <= today).map(x => x.e)),
    month: sum(p, days.filter(x => x.d.slice(0, 7) === ms && x.d <= today).map(x => x.e)),
  };
}

/** Pouches per hour of the day (0–23) for one day; `off` = the ones taken early / over the limit. */
export function byHour(p: PouchPrefs, day: string) {
  const out = Array.from({ length: 24 }, () => ({ n: 0, off: 0 }));
  for (const e of onDay(p, day)) { const h = new Date(e.t).getHours(); out[h].n++; if (e.w) out[h].off++; }
  return out;
}

/** The last `n` days, oldest first. */
export function lastDays(p: PouchPrefs, today: string, n = 14) {
  const map = new Map<string, Sum>();
  for (let i = n - 1; i >= 0; i--) map.set(addDays(today, -i), { n: 0, mg: 0, cost: 0, off: 0 });
  for (const e of p.log) {
    const s = map.get(pouchDay(e.t, p.dayEnd));
    if (s) { s.n++; s.mg += e.mg; if (e.w) s.off++; }
  }
  return [...map.entries()].map(([day, s]) => ({ day, ...s }));
}

export const hhmm = (t: number) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/** 5_838_000 → "01:37:18" */
export function clock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`;
}

/** 42 min → "42′", 95 → "1h 35′" */
export function mins(ms: number) {
  const m = Math.max(0, Math.round(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}′` : `${m}′`;
}
