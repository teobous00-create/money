// Food (Tracker tab → Health → Food, your account only): what you plan to eat in the next 30 days and the protein you ate.
// Stored in your prefs (no Supabase change).
import { setPrefs, getState } from './store';
import { addDays, fromISO, todayISO, uuid } from './format';
import { n1 } from './health';

export type Group = 'meat' | 'grain' | 'legume' | 'side' | 'snack';
export const GROUPS: Array<{ id: Group; label: string }> = [
  { id: 'meat', label: 'Meat & fish' }, { id: 'grain', label: 'Pasta & grains' }, { id: 'legume', label: 'Legumes & λαδερά' }, { id: 'side', label: 'Sides' }, { id: 'snack', label: 'Quick & light' },
];

export interface Food {
  id: string; name: string;
  unit: string;       // what one portion is
  p: number;          // grams of protein in one portion
  g: Group;
  prep?: string;      // what to do the day before
  off?: 1;            // removed from the list, kept for the days that have it
}
export type Meal = 'breakfast' | 'snack' | 'lunch' | 'afternoon' | 'dinner';
export const MEALS: Array<{ id: Meal; label: string }> = [
  { id: 'breakfast', label: 'Breakfast' }, { id: 'snack', label: 'Morning snack' }, { id: 'lunch', label: 'Lunch' }, { id: 'afternoon', label: 'Afternoon snack' }, { id: 'dinner', label: 'Dinner' },
];
/** One food on one day. Planned until `p` is set: then it was eaten, and keeps the grams it had that day. */
export interface Item { id: string; f: string; n: number; p?: number; m?: Meal }   // no meal = lunch (how the first days were written)
export const mealOf = (i: Item): Meal => i.m ?? 'lunch';
export interface Day { items: Item[]; sweets?: number; junk?: number; prepped?: string[] }   // prepped: item ids whose day-before step is done
export interface FoodPrefs { v: number; goal: number; foods: Food[]; days: Record<string, Day>; seed?: number }   // seed: the last one-time addition that went in

export const AHEAD = 30;

const f = (id: string, name: string, unit: string, p: number, g: Group): Food => ({ id, name, unit, p, g });
export const FOOD_DEFAULTS: FoodPrefs = {
  v: 1, goal: 130, days: {},
  foods: [
    f('filetokoto', 'Φιλέτο κοτόπουλο', '1 φιλέτο, 150 g', 46, 'meat'), f('keftedakia', 'Κεφτεδάκια', '10 τεμ.', 35, 'meat'), f('biftekia', 'Μπιφτέκια', '3 τεμ.', 50, 'meat'), f('kotompoukies', 'Κοτομπουκιές', '8 τεμ.', 22, 'meat'),
    f('kimas', 'Κιμάς', '1 μερίδα', 30, 'meat'), f('tonos', 'Τόνος', '1 κονσέρβα', 27, 'meat'), f('garides', 'Γαρίδες', '1 μερίδα', 33, 'meat'), f('psarokroketes', 'Ψαροκροκέτες', '5 τεμ.', 17, 'meat'),
    f('makaronia', 'Μακαρόνια', '1 πιάτο', 14, 'grain'), f('kritharaki', 'Κριθαράκι', '1 πιάτο', 14, 'grain'), f('noodles', 'Νουντλς', '1 πακέτο', 9, 'grain'), f('noodlesryzi', 'Νουντλς ρυζιού', '1 πιάτο', 2, 'grain'), f('kinoa', 'Κινόα', '1 πιάτο', 9, 'grain'), f('ryzi', 'Ρύζι', '1 πιάτο', 5, 'grain'), f('patates', 'Πατάτες', '1 μερίδα', 4, 'grain'),
    f('fakes', 'Φακές', '1 πιάτο', 20, 'legume'), f('spanakoryzo', 'Σπανακόρυζο', '1 πιάτο', 8, 'legume'),
    f('giaourti', 'Γιαούρτι', '200 g', 18, 'side'), f('cottage', 'Cottage', '100 g', 12, 'side'), f('avgo', 'Αυγό', '1 τεμ.', 6, 'side'), f('tortigia', 'Τορτίγια', '1 τεμ.', 4, 'side'), f('psomi', 'Ψωμί', '1 φέτα', 4, 'side'), f('kritsini', 'Κριτσίνι', '1 τεμ.', 1, 'side'), f('salata', 'Σαλάτα', '1 μπολ', 2, 'side'),
    f('tostzeas', 'Τοστ ζέας, τυρί & γαλοπούλα', '2 φέτες τυρί, 2 γαλοπούλα', 28, 'snack'), f('tortigiatyri', 'Τορτίγια, τυρί & γαλοπούλα', '2 φέτες τυρί, 2 γαλοπούλα', 24, 'snack'), f('mpara', 'Μπάρα πρωτεΐνης', '1 μπάρα', 20, 'snack'), f('poutigka', 'Πουτίγκα πρωτεΐνης', '1 τεμ.', 20, 'snack'), f('omeleta', 'Ομελέτα', '3 αυγά', 18, 'snack'), f('whey', 'Whey με γάλα', '1 σκουπ, 300 ml γάλα', 34, 'snack'),
  ],
};

export const getFood = (): FoodPrefs => getState().prefs.food ?? FOOD_DEFAULTS;
export const putFood = (x: FoodPrefs) => setPrefs({ food: x });
export const saveFoodPrefs = (patch: Partial<FoodPrefs>) => putFood({ ...getFood(), ...patch });
export const lastDay = () => addDays(todayISO(), AHEAD);

const EMPTY: Day = { items: [] };
export const dayOf = (x: FoodPrefs, d: string): Day => x.days[d] ?? EMPTY;
export const foodOf = (x: FoodPrefs, id: string) => x.foods.find(y => y.id === id);
export const ate = (i: Item) => i.p != null;
export const grams = (x: FoodPrefs, i: Item) => (i.p ?? foodOf(x, i.f)?.p ?? 0) * i.n;
export const eatenG = (x: FoodPrefs, d: string) => Math.round(dayOf(x, d).items.filter(ate).reduce((s, i) => s + grams(x, i), 0));
export const plannedG = (x: FoodPrefs, d: string) => Math.round(dayOf(x, d).items.filter(i => !ate(i)).reduce((s, i) => s + grams(x, i), 0));
/** 1 → "1", 1.5 → "1½", 0.5 → "½" */
export const portions = (n: number) => (n % 1 === 0.5 ? `${n > 1 ? Math.floor(n) : ''}½` : n1(n));
export const mealG = (x: FoodPrefs, d: string, m: Meal) => Math.round(dayOf(x, d).items.filter(i => mealOf(i) === m).reduce((s, i) => s + grams(x, i), 0));
export const names = (x: FoodPrefs, d: string, m: Meal) => [...new Set(dayOf(x, d).items.filter(i => mealOf(i) === m).map(i => foodOf(x, i.f)?.name ?? '?'))].join(', ');

// ------------------------------------------------------------- a day

function putDay(d: string, day: Day) {
  const x = getFood(), days = { ...x.days };
  if (day.items.length || day.sweets || day.junk) days[d] = day; else delete days[d];
  saveFoodPrefs({ days });
}

/** Adds portions to a meal; the same food in the same state becomes one line. */
function merge(x: FoodPrefs, items: Item[], add: Array<{ f: string; n: number }>, eaten: boolean, m: Meal): Item[] {
  const out = [...items];
  for (const a of add) {
    const p = eaten ? foodOf(x, a.f)?.p ?? 0 : undefined;
    const k = out.findIndex(i => i.f === a.f && i.p === p && mealOf(i) === m);
    if (k >= 0) out[k] = { ...out[k], n: out[k].n + a.n };
    else out.push({ id: uuid().slice(0, 8), f: a.f, n: a.n, m, ...(eaten ? { p } : null) });
  }
  return out;
}
export function addItems(d: string, add: Array<{ f: string; n: number }>, eaten: boolean, m: Meal) {
  const x = getFood(), day = dayOf(x, d);
  putDay(d, { ...day, items: merge(x, day.items, add, eaten, m) });
}
export function setPortion(d: string, id: string, n: number) {
  const day = dayOf(getFood(), d);
  putDay(d, { ...day, items: day.items.map(i => (i.id === id ? { ...i, n } : i)) });
}
export function dropItem(d: string, id: string) {
  const day = dayOf(getFood(), d);
  putDay(d, { ...day, items: day.items.filter(i => i.id !== id) });
}
export function setAte(d: string, ids: string[], yes: boolean) {
  const x = getFood(), day = dayOf(x, d);
  putDay(d, { ...day, items: day.items.map(i => {
    if (!ids.includes(i.id) || ate(i) === yes) return i;
    const { p: _p, ...rest } = i; void _p;
    return yes ? { ...rest, p: foodOf(x, i.f)?.p ?? 0 } : rest;
  }) });
}
/** A meal of one day goes to others, as a plan. To one day it adds to what is there; to many it fills only the days where that meal is empty. */
export function carryMeal(from: string, m: Meal, to: string[], copy: boolean): number {
  const x = getFood(), days = { ...x.days }, a = dayOf(x, from);
  const mine = a.items.filter(i => mealOf(i) === m && (copy || !ate(i)));
  let n = 0;
  for (const d of to) {
    const b = days[d] ?? EMPTY;
    if (d === from || !mine.length || (to.length > 1 && b.items.some(i => mealOf(i) === m))) continue;
    days[d] = { ...b, items: merge(x, b.items, mine, false, m) };
    n++;
  }
  if (!copy && n) {
    const left = { ...a, items: a.items.filter(i => !mine.includes(i)) };
    if (left.items.length || left.sweets || left.junk) days[from] = left; else delete days[from];
  }
  if (n) saveFoodPrefs({ days });
  return n;
}
export function setMeal(d: string, id: string, m: Meal) {
  const day = dayOf(getFood(), d);
  putDay(d, { ...day, items: day.items.map(i => (i.id === id ? { ...i, m } : i)) });
}
export function bump(d: string, k: 'sweets' | 'junk', by: 1 | -1) {
  const day = dayOf(getFood(), d);
  putDay(d, { ...day, [k]: Math.max(0, (day[k] ?? 0) + by) });
}

// ------------------------------------------------------------- the week

export const monday = (d: string) => addDays(d, -((fromISO(d).getDay() + 6) % 7));
export const weekOf = (d: string) => Array.from({ length: 7 }, (_, i) => addDays(monday(d), i));
export const weekCount = (x: FoodPrefs, d: string, k: 'sweets' | 'junk') => weekOf(d).reduce((n, y) => n + (dayOf(x, y)[k] ?? 0), 0);

// ------------------------------------------------------------- the list of foods

/** What you have most, at any meal, in the last 60 days and the plan, most often first. */
export function often(x: FoodPrefs): Food[] {
  const from = addDays(todayISO(), -60), n: Record<string, number> = {};
  for (const [d, day] of Object.entries(x.days)) if (d >= from) for (const i of day.items) n[i.f] = (n[i.f] ?? 0) + 1;
  return x.foods.filter(y => !y.off && n[y.id]).sort((a, b) => n[b.id] - n[a.id]).slice(0, 12);
}
export function newFood(v: Omit<Food, 'id' | 'off'>): string {
  const x = getFood();
  const same = x.foods.find(y => plain(y.name) === plain(v.name));
  if (same) { saveFoodPrefs({ foods: x.foods.map(y => (y === same ? { id: same.id, ...(same.prep ? { prep: same.prep } : null), ...v } : y)) }); return same.id; }
  const id = 'f' + uuid().slice(0, 8);
  saveFoodPrefs({ foods: [...x.foods, { id, ...v }] });
  return id;
}
export const editFood = (id: string, patch: Partial<Food>) => saveFoodPrefs({ foods: getFood().foods.map(y => (y.id === id ? { ...y, ...patch } : y)) });
export function removeFood(id: string) {
  const x = getFood();
  const used = Object.values(x.days).some(d => d.items.some(i => i.f === id));
  saveFoodPrefs({ foods: used ? x.foods.map(y => (y.id === id ? { ...y, off: 1 as const } : y)) : x.foods.filter(y => y.id !== id) });
}
/** For searching: no accents, no case. */
export const plain = (s: string) => s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ς/g, 'σ');

// ------------------------------------------------------------- the day before

/** Planned foods with something to do the day before: tomorrow's, and today's if it was never marked done. */
export function toPrep(x: FoodPrefs, today: string): Array<{ d: string; items: Array<{ id: string; name: string; prep: string }> }> {
  return [today, addDays(today, 1)].map(d => {
    const day = dayOf(x, d);
    return { d, items: day.items.flatMap(i => {
      const y = foodOf(x, i.f);
      return !ate(i) && y?.prep && !day.prepped?.includes(i.id) ? [{ id: i.id, name: y.name, prep: y.prep }] : [];
    }) };
  }).filter(y => y.items.length);
}
export function prepDone(d: string, ids: string[]) {
  const day = dayOf(getFood(), d);
  putDay(d, { ...day, prepped: [...(day.prepped ?? []), ...ids] });
}

// ------------------------------------------------------------- one-time additions

const SEED = 6;
/** Foods added later on the same day (seed 2). */
const SEED2_FOODS = ['tostzeas', 'tortigiatyri', 'mpara'];
const SEED3_FOODS = ['poutigka', 'omeleta', 'whey'];
/** 2 Jan 2027: the foods missing from the first list, and the plan for 3–10 Jan. */
const SEED_FOODS = ['filetokoto', 'noodlesryzi', 'patates'];
const SEED_PLAN: Record<string, string[]> = {
  '2027-01-03': ['psarokroketes', 'keftedakia', 'ryzi'],
  '2027-01-04': ['noodlesryzi', 'filetokoto'],
  '2027-01-05': ['biftekia', 'salata'],
  '2027-01-06': ['kotompoukies', 'kinoa'],
  '2027-01-07': ['makaronia', 'kimas'],
  '2027-01-08': ['filetokoto', 'patates'],
  '2027-01-09': ['keftedakia', 'psarokroketes', 'tortigia'],
  '2027-01-10': ['spanakoryzo', 'cottage', 'psomi'],
};
/** Lunches for 11–17 Jan (seed 4), only where lunch is empty; and the lunches of 8 and 9 Jan change places. */
const SEED4_PLAN: Record<string, string[]> = {
  '2027-01-11': ['biftekia', 'ryzi'],
  '2027-01-12': ['kotompoukies', 'salata'],
  '2027-01-13': ['makaronia', 'kimas'],
  '2027-01-14': ['filetokoto', 'kinoa'],
  '2027-01-15': ['keftedakia', 'patates'],
  '2027-01-16': ['fakes', 'cottage', 'psomi'],
  '2027-01-17': ['biftekia', 'tortigia', 'salata'],
};
/** The other meals of 3–17 Jan (seed 6), only where that meal is empty: morning snack, dinner; the whey every afternoon. Eggs in pairs of days, boiled six at a time. */
type Opt = 'toast' | 'bar' | 'tortilla' | 'pudding' | 'yogurt' | 'eggs';
const OPTS: Record<Opt, Array<[string, number]>> = { toast: [['tostzeas', 2]], bar: [['mpara', 1]], tortilla: [['tortigiatyri', 2]], pudding: [['poutigka', 1]], yogurt: [['giaourti', 1], ['kritsini', 3]], eggs: [['avgo', 3], ['kritsini', 3]] };
const SEED6_PLAN: Record<string, [Opt, Opt]> = {
  '2027-01-03': ['toast', 'yogurt'], '2027-01-04': ['tortilla', 'pudding'], '2027-01-05': ['toast', 'yogurt'], '2027-01-06': ['eggs', 'toast'], '2027-01-07': ['tortilla', 'yogurt'],
  '2027-01-08': ['toast', 'eggs'], '2027-01-09': ['pudding', 'toast'], '2027-01-10': ['tortilla', 'yogurt'], '2027-01-11': ['bar', 'eggs'], '2027-01-12': ['toast', 'pudding'],
  '2027-01-13': ['tortilla', 'eggs'], '2027-01-14': ['bar', 'yogurt'], '2027-01-15': ['toast', 'pudding'], '2027-01-16': ['eggs', 'tortilla'], '2027-01-17': ['eggs', 'yogurt'],
};
export const needsSeed = () => (getFood().seed ?? 0) < SEED;
/** Adds only what isn't there: foods you already have by name are used as they are, and what is already on a day stays untouched. */
export function runSeed() {
  if (!needsSeed()) return;
  const x = getFood(), had = x.seed ?? 0, foods = [...x.foods], days = { ...x.days };
  const real = (id: string) => {
    const def = FOOD_DEFAULTS.foods.find(y => y.id === id)!;
    const have = foods.find(y => y.id === id) ?? foods.find(y => !y.off && plain(y.name) === plain(def.name));
    if (!have) foods.push(def);
    return have?.id ?? id;
  };
  const fill = (plan: Record<string, string[]>, emptyOnly: boolean) => {
    for (const [d, ids] of Object.entries(plan)) {
      const day = days[d] ?? EMPTY, lunch = day.items.filter(i => mealOf(i) === 'lunch');
      if (emptyOnly && lunch.length) continue;
      const add = ids.map(real).filter(f => !lunch.some(y => y.f === f)).map(f => ({ id: uuid().slice(0, 8), f, n: 1, m: 'lunch' as const }));
      if (add.length) days[d] = { ...day, items: [...day.items, ...add] };
    }
  };
  if (had < 1) { SEED_FOODS.forEach(real); fill(SEED_PLAN, false); }
  if (had < 2) SEED2_FOODS.forEach(real);
  if (had < 3) SEED3_FOODS.forEach(real);
  if (had < 4) {
    const a = days['2027-01-08'], b = days['2027-01-09'];
    const lunch = (y?: Day) => (y?.items ?? []).filter(i => mealOf(i) === 'lunch'), rest = (y: Day) => y.items.filter(i => mealOf(i) !== 'lunch');
    const has = (y: Day | undefined, f: string) => lunch(y).some(i => i.f === real(f));
    if (a && b && has(a, 'filetokoto') && has(b, 'keftedakia') && ![...lunch(a), ...lunch(b)].some(ate)) {
      days['2027-01-08'] = { ...a, items: [...rest(a), ...lunch(b)] };
      days['2027-01-09'] = { ...b, items: [...rest(b), ...lunch(a)] };
    }
    fill(SEED4_PLAN, true);
  }
  let goal = x.goal;
  if (had < 5) {   // 2 Jan 2027, after checking the grams: days already eaten keep theirs
    real('kritsini');
    for (const id of ['keftedakia', 'biftekia', 'kimas', 'noodlesryzi', 'psomi', 'tostzeas', 'tortigiatyri']) {
      const def = FOOD_DEFAULTS.foods.find(y => y.id === id)!, k = foods.findIndex(y => y.id === id);
      if (k >= 0) foods[k] = { ...foods[k], p: def.p, unit: def.unit };
    }
    if (goal === 150) goal = 130;
  }
  if (had < 6) {
    const set = (d: string, f: string, was: number, n: number) => {   // one lunch portion, if it is still as it was
      const day = days[d];
      if (day) days[d] = { ...day, items: day.items.map(i => (i.f === real(f) && mealOf(i) === 'lunch' && !ate(i) && i.n === was ? { ...i, n } : i)) };
    };
    set('2027-01-03', 'keftedakia', 2, 1);      // a portion is 10 now, it was 5
    set('2027-01-10', 'cottage', 1, 1.5);
    for (const [d, [a, b]] of Object.entries(SEED6_PLAN)) {
      for (const [m, list] of [['snack', OPTS[a]], ['afternoon', [['whey', 1]]], ['dinner', OPTS[b]]] as Array<[Meal, Array<[string, number]>]>) {
        const day = days[d] ?? EMPTY;
        if (!day.items.some(i => mealOf(i) === m)) days[d] = { ...day, items: [...day.items, ...list.map(([f, n]) => ({ id: uuid().slice(0, 8), f: real(f), n, m }))] };
      }
    }
  }
  saveFoodPrefs({ foods, days, goal, seed: SEED });
}
