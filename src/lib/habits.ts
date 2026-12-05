// Habit Tracker (your account only). Stored in your prefs (no Supabase change): the list of habits and,
// per day, which ones you checked and at what time. A frequency change starts on the day you make it,
// so past days keep the schedule they had.
import { setPrefs, getState } from './store';
import { toISO } from './format';

export type HFreq =
  | { k: 'daily' }
  | { k: 'days'; d: number[] }      // 0 = Sunday … 6 = Saturday
  | { k: 'weekly' }                 // once in the week (Mon–Sun), any day
  | { k: 'every'; n: number };      // again N days after the last time

export type HSec = 'morning' | 'afternoon' | 'evening';

export interface HabitItem {
  id: string;
  name: string;
  sec: HSec;
  opt?: boolean;                               // "if needed": doesn't count against the day's %
  f: Array<{ from: string; q: HFreq }>;        // frequency history (latest last)
  created: string;
  deleted?: string;                            // gone from this day on (history kept)
}

export interface HabitsPrefs {
  v: number;
  items: HabitItem[];
  log: Record<string, Record<string, string>>; // 'YYYY-MM-DD' → habit id → 'HH:MM' it was checked
}

export const SEC_LABEL: Record<HSec, string> = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening' };
export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS = [1, 2, 3, 4, 5];

/** The habit day: until 04:00 it's still the previous day (sleeping at 00:00 counts for the evening it belongs to). */
export function habitToday(now = new Date()): string {
  const d = new Date(now);
  if (d.getHours() < 4) d.setDate(d.getDate() - 1);
  return toISO(d);
}

export const parse = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (iso: string, n: number) => { const d = parse(iso); d.setDate(d.getDate() + n); return toISO(d); };
export const dayDiff = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);
export const weekday = (iso: string) => parse(iso).getDay();
/** Monday of the week the day is in. */
export const weekStart = (iso: string) => addDays(iso, -((weekday(iso) + 6) % 7));

const uid = () => 'h' + Math.random().toString(36).slice(2, 8);

function seed(today: string): HabitsPrefs {
  const mk = (name: string, sec: HSec, q: HFreq, opt = false): HabitItem =>
    ({ id: uid(), name, sec, f: [{ from: today, q }], created: today, ...(opt ? { opt: true } : null) });
  const wd: HFreq = { k: 'days', d: WEEKDAYS };
  const mwf: HFreq = { k: 'days', d: [1, 3, 5] };
  const nightsBeforeWork: HFreq = { k: 'days', d: [0, 1, 2, 3, 4] };
  return {
    v: 1,
    log: {},
    items: [
      mk('Ξύπνημα 7:30', 'morning', wd),
      mk('Τσάντα: VELO, σνακ, νερό', 'morning', wd),
      mk('Διάβασμα για το βιβλίο + σημειώσεις', 'morning', wd),
      mk('Δόντια (πρωί)', 'morning', { k: 'daily' }),
      mk('Ζώα: τάισμα & καθάρισμα', 'afternoon', { k: 'daily' }),
      mk('Πέρασμα επαφών', 'afternoon', wd),
      mk('Αλλαγή κουβά', 'afternoon', { k: 'daily' }),
      mk('Άδειασμα αφυγραντήρα', 'afternoon', { k: 'daily' }),
      mk('Πιάτα', 'afternoon', { k: 'daily' }, true),
      mk('Γέμισμα μπουκαλιών νερού', 'afternoon', { k: 'daily' }, true),
      mk('Μαγείρεμα', 'afternoon', wd, true),
      mk('Βόλτα σκύλου', 'afternoon', { k: 'daily' }),
      mk('Θερμοσίφωνας: άναμμα 18:00 & κλείσιμο', 'afternoon', mwf),
      mk('Γυμναστική', 'afternoon', mwf),
      mk('Μπάνιο & περιποίηση', 'afternoon', mwf),
      mk('Βιβλίο: έρευνα & γράψιμο (1,5 ώρα)', 'afternoon', { k: 'days', d: [2, 4] }),
      mk('Γράψιμο βιβλίου (30′)', 'evening', mwf),
      mk('Δόντια (βράδυ)', 'evening', { k: 'daily' }),
      mk('Κινητό εκτός 23:00', 'evening', { k: 'daily' }),
      mk('Αυριανό σημείο & πρόγραμμα', 'evening', nightsBeforeWork),
      mk('Ύπνος 00:00', 'evening', nightsBeforeWork),
      mk('Project (SaaS / trading / γράψιμο)', 'afternoon', { k: 'weekly' }),
      mk('Μαγείρεμα για εξάσκηση', 'afternoon', { k: 'weekly' }),
      mk('Ξύρισμα', 'morning', { k: 'every', n: 3 }),
      mk('Νύχια', 'evening', { k: 'every', n: 10 }),
      mk('Αυτιά', 'evening', { k: 'every', n: 7 }),
    ],
  };
}

/** Your habits; the starter list is written the first time you open the tracker. */
export function ensureHabits(): HabitsPrefs {
  const h = getState().prefs.habits;
  if (h) return h;
  const fresh = seed(habitToday());
  setPrefs({ habits: fresh });
  return fresh;
}

const put = (h: HabitsPrefs) => setPrefs({ habits: h });

export function freqOn(it: HabitItem, day: string): HFreq {
  let q = it.f[0].q;
  for (const x of it.f) if (x.from <= day) q = x.q;
  return q;
}

export const exists = (it: HabitItem, day: string) => it.created <= day && (!it.deleted || day < it.deleted);

/** Daily / chosen-days habits planned for this day. */
export function dayItems(h: HabitsPrefs, day: string): HabitItem[] {
  return h.items.filter(it => {
    if (!exists(it, day)) return false;
    const q = freqOn(it, day);
    return q.k === 'daily' || (q.k === 'days' && q.d.includes(weekday(day)));
  });
}

export const isDone = (h: HabitsPrefs, day: string, id: string) => !!h.log[day]?.[id];

/** The last day before or on `day` the habit was checked. */
export function lastDone(h: HabitsPrefs, id: string, day: string): string | null {
  let best: string | null = null;
  for (const d in h.log) if (d <= day && h.log[d][id] && (!best || d > best)) best = d;
  return best;
}

export function weekDoneDay(h: HabitsPrefs, id: string, day: string): string | null {
  const ws = weekStart(day);
  for (let i = 0; i < 7; i++) { const d = addDays(ws, i); if (h.log[d]?.[id]) return d; }
  return null;
}

/** Days until an every-N habit is due (≤ 0 = due), counted from the last time before this day. */
export function dueIn(h: HabitsPrefs, it: HabitItem, day: string): number {
  const q = freqOn(it, day);
  const n = q.k === 'every' ? q.n : 1;
  const last = lastDone(h, it.id, addDays(day, -1));
  return last ? n - dayDiff(last, day) : 0;
}

/** The day's score: done / planned, without the "if needed" ones. null = nothing planned. */
export function dayScore(h: HabitsPrefs, day: string): { done: number; total: number; pct: number | null } {
  const its = dayItems(h, day).filter(it => !it.opt);
  const done = its.filter(it => isDone(h, day, it.id)).length;
  return { done, total: its.length, pct: its.length ? done / its.length : null };
}

export function toggle(day: string, id: string) {
  const h = ensureHabits();
  const d = { ...(h.log[day] ?? {}) };
  if (d[id]) delete d[id];
  else { const n = new Date(); d[id] = `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`; }
  const log = { ...h.log };
  if (Object.keys(d).length) log[day] = d; else delete log[day];
  put({ ...h, log });
}

export function saveItem(it: { id?: string; name: string; sec: HSec; opt: boolean; q: HFreq }) {
  const h = ensureHabits();
  const today = habitToday();
  if (!it.id) {
    put({ ...h, items: [...h.items, { id: uid(), name: it.name, sec: it.sec, ...(it.opt ? { opt: true } : null), f: [{ from: today, q: it.q }], created: today }] });
    return;
  }
  put({
    ...h, items: h.items.map(x => {
      if (x.id !== it.id) return x;
      let f = x.f;
      if (JSON.stringify(freqOn(x, today)) !== JSON.stringify(it.q)) {
        // a change starts today; an item made today simply takes the new frequency
        f = x.created === today ? [{ from: today, q: it.q }] : [...x.f.filter(e => e.from < today), { from: today, q: it.q }];
      }
      const { opt: _o, ...rest } = x; void _o;
      return { ...rest, name: it.name, sec: it.sec, ...(it.opt ? { opt: true } : null), f };
    }),
  });
}

export function deleteItem(id: string) {
  const h = ensureHabits();
  const today = habitToday();
  // made today and never checked → just remove; otherwise keep it for the history
  const it = h.items.find(x => x.id === id);
  const used = Object.values(h.log).some(d => d[id]);
  if (it && it.created === today && !used) put({ ...h, items: h.items.filter(x => x.id !== id) });
  else put({ ...h, items: h.items.map(x => (x.id === id ? { ...x, deleted: today } : x)) });
}

export function restoreItems(h: HabitsPrefs) { put(h); }

export function moveItem(id: string, dir: -1 | 1) {
  const h = ensureHabits();
  const items = [...h.items];
  const i = items.findIndex(x => x.id === id);
  if (i < 0) return;
  const it = items[i];
  // swap with the next live item in the same section
  let j = i + dir;
  while (j >= 0 && j < items.length && (items[j].deleted || items[j].sec !== it.sec)) j += dir;
  if (j < 0 || j >= items.length) return;
  [items[i], items[j]] = [items[j], items[i]];
  put({ ...h, items });
}

/** Per habit, over the last `days` habit-days up to and including today. */
export function stats(h: HabitsPrefs, it: HabitItem, today: string, days = 30) {
  const q = freqOn(it, today);
  if (q.k === 'weekly') {
    let done = 0, total = 0, streak = 0, counting = true;
    for (let w = 0; w < 8; w++) {
      const d = addDays(weekStart(today), -7 * w);
      const end = addDays(d, 6);
      if (end < it.created) break;
      const hit = !!weekDoneDay(h, it.id, d);
      if (w === 0 && !hit) continue;   // this week isn't over yet
      total++; if (hit) done++;
      if (counting) { if (hit) streak++; else counting = false; }
    }
    return { label: `${done}/${total} weeks`, streak, unit: 'w' };
  }
  if (q.k === 'every') {
    const last = lastDone(h, it.id, today);
    return { label: last ? (last === today ? 'today' : `${dayDiff(last, today)} days ago`) : 'never', streak: 0, unit: '' };
  }
  let done = 0, total = 0, streak = 0, counting = true;
  for (let i = 0; i < days; i++) {
    const d = addDays(today, -i);
    if (!exists(it, d)) { if (d < it.created) break; continue; }
    const fq = freqOn(it, d);
    const planned = fq.k === 'daily' || (fq.k === 'days' && fq.d.includes(weekday(d)));
    if (!planned) continue;
    const hit = isDone(h, d, it.id);
    if (i === 0 && !hit) continue;     // today isn't over yet
    total++; if (hit) done++;
    if (counting) { if (hit) streak++; else counting = false; }
  }
  return { label: total ? `${Math.round((done / total) * 100)}%` : '—', streak, unit: 'd' };
}

export function freqText(q: HFreq): string {
  if (q.k === 'daily') return 'Every day';
  if (q.k === 'weekly') return 'Once a week';
  if (q.k === 'every') return q.n === 1 ? 'Every day' : `Every ${q.n} days`;
  const d = [...q.d].sort();
  if (d.join() === '1,2,3,4,5') return 'Weekdays';
  if (d.join() === '0,6') return 'Weekends';
  return [1, 2, 3, 4, 5, 6, 0].filter(x => d.includes(x)).map(x => DAY_SHORT[x]).join(' · ');
}
