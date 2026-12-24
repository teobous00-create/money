// Cycle (Tracker tab → Cycle, your account only). Stored in your prefs like the Pouch Tracker (no Supabase change).
// Never sent to Luna: keep `prefs.cycle` out of ai.ts / aiFacts.ts.
import { setPrefs, getState } from './store';
import { addDays, fromISO, toISO, uuid } from './format';

export type PhaseId = 'period' | 'follicular' | 'ovulation' | 'luteal' | 'pms';
export interface PhaseText { hormones: string; expect: string; you: string }
export interface DayLog { tags: string[]; note?: string }

export interface Help { id: string; name: string; log: Record<string, 1 | -1> }   // day → it helped / it didn't

export interface CyclePrefs {
  v: number;
  len: number;                                        // days from one period to the next
  bleed: number;                                      // days the period lasts
  starts: string[];                                   // first days of a period (YYYY-MM-DD), oldest first
  days: Record<string, DayLog>;                       // what you noticed on a day
  helps?: Help[];                                     // what helps her, and how it went each day
  texts?: Partial<Record<PhaseId, PhaseText>>;        // your own version of a phase's texts
}

export const PHASES: { id: PhaseId; name: string; color: string; text: PhaseText }[] = [
  { id: 'period', name: 'Περίοδος', color: '#E5566D', text: {
    hormones: 'Οιστρογόνα και προγεστερόνη χαμηλά.',
    expect: 'Κούραση, κράμπες, λιγότερη όρεξη για εξόδους ή κουβέντα. Οι πρώτες 1-2 μέρες είναι συνήθως οι πιο δύσκολες.',
    you: 'Πάρε δουλειές πάνω σου χωρίς να σου το ζητήσει. Φέρε θερμοφόρα ή φαγητό. Μην πάρεις προσωπικά την ακύρωση ενός σχεδίου. Για το σεξ, ακολούθησε αυτό που θέλει εκείνη.' } },
  { id: 'follicular', name: 'Ωοθυλακική', color: '#3FA98B', text: {
    hormones: 'Τα οιστρογόνα ανεβαίνουν.',
    expect: 'Συχνά καλύτερη διάθεση, περισσότερη ενέργεια και κοινωνικότητα.',
    you: 'Καλές μέρες για εξόδους, σχέδια και δύσκολες συζητήσεις.' } },
  { id: 'ovulation', name: 'Ωορρηξία', color: '#E0A030', text: {
    hormones: 'Κορύφωση οιστρογόνων και απότομη άνοδος της LH.',
    expect: 'Συχνά καλή διάθεση, ίσως πιο έντονη ερωτική διάθεση. Μπορεί και ένας μικρός πόνος χαμηλά στη μία πλευρά.',
    you: 'Βγείτε, κάντε κάτι οι δυο σας. Μη θεωρείς δεδομένο ότι θέλει σεξ.' } },
  { id: 'luteal', name: 'Ωχρινική', color: '#5B8DEF', text: {
    hormones: 'Ανεβαίνει η προγεστερόνη.',
    expect: 'Συνήθως σταθερή διάθεση, ίσως πιο ήρεμοι ρυθμοί.',
    you: 'Τίποτα ιδιαίτερο. Αν θέλει ήσυχο βράδυ στο σπίτι, πήγαινε με τα νερά της.' } },
  { id: 'pms', name: 'Πριν την περίοδο', color: '#9B72D9', text: {
    hormones: 'Οιστρογόνα και προγεστερόνη πέφτουν.',
    expect: 'Ίσως ευαισθησία, κλάμα, εκνευρισμός, ανασφάλεια, ανάγκη για επιβεβαίωση ή για χώρο. Μικρά πράγματα μπορεί να την ενοχλούν περισσότερο.',
    you: 'Άκου πριν προτείνεις λύσεις και μην απαντάς στην ένταση με ένταση. Αν ανάψει καβγάς, πρότεινε παύση και πες πότε θα το ξαναπιάσετε. Μην πεις «περιμένεις περίοδο;». Το παράπονό της συνήθως είναι πραγματικό.' } },
];
export const phaseOf = (id: PhaseId) => PHASES.find(p => p.id === id)!;

export const TAGS = ['Αίμα', 'Κράμπες', 'Πονοκέφαλος', 'Κούραση', 'Ενέργεια', 'Καλή διάθεση', 'Ευαισθησία', 'Εκνευρισμός', 'Θέλει χώρο', 'Θέλει αγκαλιά'];

const EMPTY: CyclePrefs = { v: 1, len: 28, bleed: 5, starts: [], days: {} };
export const getCycle = (): CyclePrefs => getState().prefs.cycle ?? EMPTY;
export const putCycle = (c: CyclePrefs) => setPrefs({ cycle: c });
export const saveCycle = (patch: Partial<CyclePrefs>) => putCycle({ ...getCycle(), ...patch });

const diff = (a: string, b: string) => Math.round((fromISO(b).getTime() - fromISO(a).getTime()) / 86400000);

/** Adds a period start. One within 10 days of it is the same period, so it's corrected instead of doubled. */
export function addStart(day: string) {
  const c = getCycle();
  saveCycle({ starts: [...c.starts.filter(s => Math.abs(diff(s, day)) > 10), day].sort() });
}
export const removeStart = (day: string) => saveCycle({ starts: getCycle().starts.filter(s => s !== day) });

export function saveDay(day: string, log: DayLog) {
  const days = { ...getCycle().days };
  if (log.tags.length || log.note) days[day] = log; else delete days[day];
  saveCycle({ days });
}

export function saveText(id: PhaseId, t: PhaseText | null) {
  const texts = { ...getCycle().texts };
  if (t) texts[id] = t; else delete texts[id];
  saveCycle({ texts });
}
export const textOf = (c: CyclePrefs, id: PhaseId): PhaseText => c.texts?.[id] ?? phaseOf(id).text;

/** First and last cycle day of each phase. */
export function spans(c: CyclePrefs): { id: PhaseId; from: number; to: number }[] {
  const ov = c.len - 14, pms = c.len - 5;
  return [
    { id: 'period', from: 1, to: c.bleed },
    { id: 'follicular', from: c.bleed + 1, to: ov - 1 },
    { id: 'ovulation', from: ov, to: ov },
    { id: 'luteal', from: ov + 1, to: pms - 1 },
    { id: 'pms', from: pms, to: c.len },
  ].filter(s => s.to >= s.from) as { id: PhaseId; from: number; to: number }[];
}

export interface CycleDay { n: number; phase: PhaseId; start: string; next: string }

/** Where a day falls. Without a newer start logged, the cycle repeats every `len` days. Null before the first one. */
export function at(c: CyclePrefs, day: string): CycleDay | null {
  const s = [...c.starts].reverse().find(x => x <= day);
  if (!s) return null;
  const d = diff(s, day);
  const start = addDays(s, Math.floor(d / c.len) * c.len);
  const n = (d % c.len) + 1;
  const phase = spans(c).find(x => n >= x.from && n <= x.to)!.id;
  const real = c.starts.find(x => x > day);
  const guess = addDays(start, c.len);
  return { n, phase, start, next: real && real < guess ? real : guess };
}

export const daysTo = diff;

/** What keeps coming back: noted in the same phase in at least 2 cycles, once 3 cycles have notes. */
export function patterns(c: CyclePrefs) {
  const cycles = new Set<string>();
  const seen = new Map<string, { tag: string; phase: PhaseId; in: Set<string> }>();
  for (const [day, l] of Object.entries(c.days)) {
    const a = at(c, day);
    if (!a) continue;
    cycles.add(a.start);
    for (const tag of l.tags) {
      const k = `${a.phase}|${tag}`;
      if (!seen.has(k)) seen.set(k, { tag, phase: a.phase, in: new Set() });
      seen.get(k)!.in.add(a.start);
    }
  }
  const total = cycles.size;
  const rows = total < 3 ? [] : [...seen.values()].map(x => ({ tag: x.tag, phase: x.phase, n: x.in.size })).filter(x => x.n >= 2).sort((a, b) => b.n - a.n);
  return { total, rows };
}

export interface Hints {
  from: number; to: number;                       // the cycle days looked at
  total: number;                                  // earlier cycles with notes (the latest 6)
  likely: { tag: string; n: number }[];           // in at least 2 of them, and at least half (needs 3)
  lastTime: string[];                             // noted in the previous cycle, not (yet) likely
  notes: { day: string; text: string }[];         // what you wrote on those days, newest first
}

/** What earlier cycles say about a day: your notes from the same cycle day, one day either side. */
export function hints(c: CyclePrefs, day: string): Hints | null {
  const a = at(c, day);
  if (!a) return null;
  const past = Object.entries(c.days).flatMap(([d, log]) => {
    const x = d < a.start ? at(c, d) : null;
    return x ? [{ d, log, n: x.n, start: x.start }] : [];
  });
  const cycles = [...new Set(past.map(x => x.start))].sort().slice(-6);
  const total = cycles.length;
  const near = past.filter(x => Math.abs(x.n - a.n) <= 1 && cycles.includes(x.start));
  const count = new Map<string, Set<string>>();
  for (const x of near) for (const t of x.log.tags) count.set(t, (count.get(t) ?? new Set()).add(x.start));
  const likely = total < 3 ? [] : [...count].map(([tag, s]) => ({ tag, n: s.size })).filter(x => x.n >= 2 && x.n * 2 >= total).sort((x, y) => y.n - x.n);
  const prev = at(c, addDays(a.start, -1))?.start;
  const lastTime = [...count].filter(([tag, s]) => !!prev && s.has(prev) && !likely.some(l => l.tag === tag)).map(([tag]) => tag);
  const notes = near.filter(x => x.log.note).sort((x, y) => (x.d < y.d ? 1 : -1)).slice(0, 3).map(x => ({ day: x.d, text: x.log.note! }));
  return { from: Math.max(1, a.n - 1), to: Math.min(c.len, a.n + 1), total, likely, lastTime, notes };
}

// ---- what helps her

/** Adds something to the list. False when it's empty or already there. */
export function addHelp(name: string): boolean {
  const n = name.trim();
  const list = getCycle().helps ?? [];
  if (!n || list.some(h => h.name.toLocaleLowerCase('el') === n.toLocaleLowerCase('el'))) return false;
  saveCycle({ helps: [...list, { id: uuid(), name: n, log: {} }] });
  return true;
}
export const removeHelp = (id: string) => saveCycle({ helps: (getCycle().helps ?? []).filter(h => h.id !== id) });

/** Marks how it went on a day; the same mark again clears it. */
export function rateHelp(id: string, day: string, v: 1 | -1) {
  saveCycle({ helps: (getCycle().helps ?? []).map(h => {
    if (h.id !== id) return h;
    const log = { ...h.log };
    if (log[day] === v) delete log[day]; else log[day] = v;
    return { ...h, log };
  }) });
}

export function helpScore(h: Help) {
  const v = Object.values(h.log);
  const yes = v.filter(x => x > 0).length;
  return { yes, total: v.length, net: 2 * yes - v.length };
}

const HARD = ['Κράμπες', 'Πονοκέφαλος', 'Κούραση', 'Ευαισθησία', 'Εκνευρισμός', 'Θέλει χώρο', 'Θέλει αγκαλιά'];

/** A day that is, or by phase / earlier notes may be, a hard one. */
export function hardDay(c: CyclePrefs, day: string): boolean {
  const a = at(c, day);
  const h = hints(c, day);
  const tags = [...(c.days[day]?.tags ?? []), ...(h?.likely.map(l => l.tag) ?? []), ...(h?.lastTime ?? [])];
  return a?.phase === 'period' || a?.phase === 'pms' || tags.some(t => HARD.includes(t));
}

/** What to try first: worked in this phase, then worked at all, then not tried yet. Things that mostly didn't help are left out. */
export function bestHelps(c: CyclePrefs, day: string) {
  const phase = at(c, day)?.phase;
  return (c.helps ?? []).map(h => ({
    h, ...helpScore(h),
    here: Object.entries(h.log).reduce((s, [d, v]) => s + (phase && at(c, d)?.phase === phase ? v : 0), 0),
  })).filter(x => !x.total || x.net > 0)
    .sort((x, y) => Number(!!y.total) - Number(!!x.total) || y.here - x.here || y.net - x.net)
    .slice(0, 4);
}

/** The weeks of a month (Monday first), with nulls around it. */
export function monthCells(ym: string): (string | null)[] {
  const [y, m] = ym.split('-').map(Number);
  const pad = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const n = new Date(y, m, 0).getDate();
  return [...Array<null>(pad).fill(null), ...Array.from({ length: n }, (_, i) => toISO(new Date(y, m - 1, i + 1)))];
}
