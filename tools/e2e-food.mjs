// Tracker → Health → Food: planning ahead, eating, moving, week, foods, the day-before reminder
import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
const ctx = await b.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: process.env.SCHEME ?? 'dark' });
const p = await ctx.newPage();
const errors = []; p.on('pageerror', e => errors.push(e.message));
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); };
const OUT = process.env.OUT ?? '/tmp';
const food = () => p.evaluate(() => window.__money.getState().prefs.food);
const tap = async (n, w = 550) => { await p.getByRole('button', { name: n, exact: typeof n === 'string' }).last().click(); await p.waitForTimeout(w); };
const tab = async n => { await p.getByRole('tab', { name: n, exact: true }).click(); await p.waitForTimeout(450); };
const shot = n => p.screenshot({ path: `${OUT}/${n}.png` });
const nav = async n => { await p.locator('.nav-item').filter({ hasText: n }).click(); await p.waitForTimeout(500); };
await ctx.addInitScript(() => {
  const D = Date, base = new D('2027-01-02T16:00:00').getTime(), t0 = Number(sessionStorage.t0 ??= D.now());
  const now = () => D.now() - t0 + base + Number(sessionStorage.off ?? 0);
  window.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(now()); } static now() { return now(); } };
});
const days = async n => { await p.evaluate(x => { sessionStorage.off = Number(sessionStorage.off ?? 0) + x * 864e5; }, n); await p.reload(); await p.waitForTimeout(800); };
await p.goto(process.env.URL); await p.waitForTimeout(700);
await p.evaluate(() => window.__money.setPrefs({ food: { v: 1, goal: 150, days: {}, seed: 99, foods: [['keftedakia', 'Κεφτεδάκια', '5 τεμ.', 27, 'meat'], ['biftekia', 'Μπιφτέκια', '2 τεμ.', 40, 'meat'], ['tonos', 'Τόνος', '1 κονσέρβα', 27, 'meat'], ['avgo', 'Αυγό', '1 τεμ.', 6, 'side'], ['salata', 'Σαλάτα', '1 μπολ', 2, 'side']].map(([id, name, unit, p, g]) => ({ id, name, unit, p, g })) } }));
await nav('Tracker'); await tap('Health'); await tap('Food'); await shot('f1');
ok(await p.locator('.fd-day').count() === 30 && /2 Jan – 1 Feb/.test(await p.locator('.screen').innerText()), '30 days ahead');
// plan Wed 6
await tap(/Wed 6 Jan/); ok(!(await p.getByText('Sweets').count()), 'no sweets on a future day');
await tap('Add to Lunch'); await tap('Add Μπιφτέκια', 150); await tap('Μπιφτέκια half more', 150); await tap('Sides', 200); await tap('Add Σαλάτα', 200); await shot('f2');
await tap('Plan 62 g'); let x = await food();
ok(x.days['2027-01-06'].items.length === 2 && x.days['2027-01-06'].items.every(i => i.p === undefined), 'planned, not eaten'); await shot('f3');
// new food from search, while planning
await tap('Add to Lunch'); await p.getByLabel('Search foods').fill('γιουβαρλακια'); await p.waitForTimeout(150); await tap('New food: γιουβαρλακια', 200); await shot('f4');
await p.getByLabel('Food name').fill('Γιουβαρλάκια'); await tap('Some 25', 100); await tap('From the freezer', 100); await tap('Save food', 300); await tap('Plan 25 g');
x = await food(); ok(x.foods.at(-1).name === 'Γιουβαρλάκια' && !!x.foods.at(-1).prep && x.days['2027-01-06'].items.length === 3, 'new food added and planned');
// copy lunch to Thu 7, move Wed → Fri 8
await tap('Copy or move Lunch'); await shot('f5'); await tap('Copy'); x = await food();
ok(x.days['2027-01-07'].items.length === 3 && x.days['2027-01-06'].items.length === 3, 'copied');
await p.locator('.sheet').getByLabel('Previous day').click(); await p.waitForTimeout(300);
await tap('Copy or move Lunch'); await p.getByLabel('To day').fill('2027-01-08'); await tap('Move'); x = await food();
ok(!x.days['2027-01-06'] && x.days['2027-01-08'].items.length === 3, 'moved'); await tap('Undo'); ok(!!(await food()).days['2027-01-06'], 'undo');
// breakfast on Fri 8, repeated, only where breakfast is empty
await tap('Add to Breakfast'); await tap('Sides', 200); await tap('Add Αυγό', 150); await tap('Plan 6 g'); await shot('f14');
await tap('Copy or move Breakfast'); await tap('7 days', 300); await tap('Copy'); x = await food();
const br = d => (x.days[`2027-01-${d}`]?.items ?? []).filter(i => i.m === 'breakfast').length;
ok(br('09') === 1 && br('15') === 1 && !br('16') && !br('07'), 'breakfast copied to 7 days');
await tap('Copy or move Breakfast'); await tap('30 days', 300); await tap('Copy'); x = await food();
ok(br('09') === 1 && br('31') === 1 && x.days['2027-02-01'].items.length === 1, 'and to the rest, without doubling');
await p.locator('.sheet').getByRole('button', { name: 'Today', exact: true }).click(); await p.waitForTimeout(300);
// today: eaten now + for later, then tick
await tap('Add to Breakfast'); await tap('Sides', 200); await tap('Add Αυγό', 100); await tap('Αυγό half more', 80); await tap('Αυγό half more', 80); await tap('Add 12 g');
await tap('Add to Lunch'); await tap('Meat & fish', 200); await tap('Add Κεφτεδάκια', 100); await tap('For later today', 100); await shot('f6'); await tap('Plan 27 g');
await tap('Add a sweet', 100); await tap('Add junk food', 100); await shot('f7');
ok(await p.locator('.fd-big').innerText() === '12', 'planned food is not counted'); await tap('Ate it all');
ok(await p.locator('.fd-big').innerText() === '39', 'counted once ticked');
await p.getByRole('checkbox', { name: 'Ate Κεφτεδάκια' }).click(); await p.waitForTimeout(200); ok(await p.locator('.fd-big').innerText() === '12', 'untick');
await tap('Ate it all'); await p.locator('.fd-item').first().click(); await p.waitForTimeout(350); await shot('f8');
await p.locator('.hl-tag').filter({ hasText: 'Dinner' }).click(); await p.waitForTimeout(300); ok((await food()).days['2027-01-02'].items.find(i => i.f === 'avgo').m === 'dinner', 'meal changed');
await p.locator('.sheet').getByLabel('Close').click(); await p.waitForTimeout(600); await p.locator('.screen').evaluate(e => e.scrollTo(0, 0)); await shot('f9');
{ const t = await p.locator('.screen').innerText(); ok(/Κεφτεδάκια/.test(t) && !/Αυγό/.test(t) && /No lunch planned/.test(t) && /g all day/.test(t), 'calendar names lunch only'); }
// grams changed later don't touch eaten days, but do change the plan
await tab('Foods'); await p.getByRole('button', { name: /^Κεφτεδάκια/ }).click(); await p.waitForTimeout(400); await p.getByLabel('Protein grams').fill('30'); await shot('f10'); await tap('Save food');
x = await food(); ok(x.days['2027-01-02'].items.find(i => i.f === 'keftedakia').p === 27 && x.foods[0].p === 30, 'old days keep their grams');
await p.getByRole('button', { name: /^Τόνος/ }).click(); await p.waitForTimeout(400); await tap('Remove from the list'); ok(!(await food()).foods.some(f => f.id === 'tonos'), 'removed'); await tap('Undo'); ok((await food()).foods.some(f => f.id === 'tonos'), 'undo remove');
await tab('Week'); await p.waitForTimeout(500); await shot('f11');
// the reminder: nothing today, shows the day before, survives to the day, goes when done
await nav('Categories'); ok(!(await p.getByText('For tomorrow').count()), 'no reminder 4 days before');
await days(3); ok(await p.locator('.banner').filter({ hasText: 'Γιουβαρλάκια' }).count() === 1, 'reminder the day before'); await shot('f12');
await days(1); const t = (await p.locator('.banner').allInnerTexts()).join(); ok(/For today/.test(t) && /For tomorrow/.test(t), 'still there on the day, next one too');
await p.locator('.fd-done').first().click(); await p.waitForTimeout(500); await p.locator('.fd-done').first().click(); await p.waitForTimeout(500); ok(!(await p.locator('.fd-done').count()), 'done hides it');
await days(0); await nav('Tracker'); ok(await p.getByRole('tab', { name: 'Calendar' }).count() === 1, 'opens on Food, the last one used');
await tab('Week'); ok(/0 of 0/.test(await p.locator('.screen').innerText()), 'new week starts empty'); await p.getByLabel('Previous week').click(); await p.waitForTimeout(500); ok(/39 g/.test(await p.locator('.screen').innerText()), 'last week average 39'); 
ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
// the one-time plan for 3–10 Jan, on top of what is already there
const seed = async food => { await p.evaluate(f => { sessionStorage.off = 0; window.__money.setPrefs({ food: f }); localStorage.setItem('money:health', 'food'); }, food); await p.waitForTimeout(900); await p.reload(); await p.waitForTimeout(800); await nav('Tracker'); await p.waitForTimeout(600); return (await p.evaluate(() => window.__money.getState().prefs.food)); };
const line = (x, d) => x.days[d].items.map(i => `${x.foods.find(f => f.id === i.f).name}×${i.n}`).join(', ');
x = await seed(undefined); for (let i = 3; i <= 17; i++) console.log('     ', i, line(x, `2027-01-${String(i).padStart(2, '0')}`));
ok(Object.keys(x.days).length === 15 && x.seed === 6, 'fresh list: 15 days planned');
{ const g = d => Math.round(x.days[d].items.reduce((n, i) => n + x.foods.find(f => f.id === i.f).p * i.n, 0)); const t = Object.keys(x.days).sort().map(g); console.log('      totals', t.join()); ok(Math.min(...t) >= 130 && Object.values(x.days).every(d => ['snack', 'lunch', 'afternoon', 'dinner'].every(m => d.items.some(i => i.m === m)) && !d.items.some(i => i.m === 'breakfast')), 'four meals a day, 130 or more'); ok(Object.entries(x.days).filter(([, d]) => d.items.some(i => i.f === 'avgo')).map(([d]) => d.slice(8)).sort().join() === '06,08,11,13,16,17', 'eggs on 6 days'); }
await tap(/Mon 11 Jan/); await shot('f16'); await p.locator('.sheet').getByLabel('Close').click(); await p.waitForTimeout(500); const all = x.foods; await shot('f13');
x = await seed({ v: 1, goal: 140, foods: [{ id: 'mine', name: 'φιλετο κοτοπουλο', unit: '1', p: 50, g: 'meat' }, { id: 'biftekia', name: 'Μπιφτέκια', unit: '1', p: 20, g: 'meat' }], days: { '2027-01-02': { items: [{ id: 'z', f: 'mine', n: 2, p: 50 }] }, '2027-01-05': { items: [{ id: 'a', f: 'biftekia', n: 2 }] } } });
ok(x.goal === 140 && x.days['2027-01-02'].items[0].p === 50 && line(x, '2027-01-05').startsWith('Μπιφτέκια×2, Σαλάτα×1, Τοστ') && x.days['2027-01-09'].items[0].f === 'mine' && !x.foods.some(f => f.id === 'filetokoto'), 'keeps what you had');
await p.evaluate(() => { const f = window.__money.getState().prefs.food; window.__money.setPrefs({ food: { ...f, days: {} } }); }); await p.waitForTimeout(900); await p.reload(); await p.waitForTimeout(800); await nav('Tracker'); await p.waitForTimeout(600);
ok(!Object.keys((await food()).days).length, 'runs only once');
const snacks = y => y.foods.filter(f => f.g === 'snack').map(f => f.id).join();
x = await seed({ ...x, seed: 2, foods: x.foods.filter(f => !['poutigka', 'omeleta', 'whey', 'tostzeas'].includes(f.id)), days: {} });
ok(x.seed === 6 && ['poutigka', 'omeleta', 'whey'].every(f => snacks(x).split(',').includes(f)) && !x.days['2027-01-04']?.items.some(i => (i.m ?? 'lunch') === 'lunch'), 'new foods added; the first lunch plan is not repeated');
{ // what is on the phone now: own grams and portions, other meals, one lunch already written for the 12th, fish removed
  const it = (id, f, n, m) => ({ id, f, n, ...(m ? { m } : {}) });
  const y = await seed({ ...x, seed: 3, goal: 150, foods: all.filter(f => !['tonos', 'garides', 'psarokroketes'].includes(f.id)).map(f => f.id === 'keftedakia' ? { ...f, p: 50 } : f), days: {
    '2027-01-02': { items: [{ ...it('q', 'keftedakia', 1), p: 27 }] }, '2027-01-03': { items: [it('a', 'keftedakia', 2), it('b', 'ryzi', 1)] }, '2027-01-08': { items: [it('c', 'filetokoto', 1.5), it('d', 'patates', 1), it('e', 'avgo', 2, 'breakfast')] },
    '2027-01-09': { items: [it('f', 'keftedakia', 1), it('g', 'tortigia', 1)] }, '2027-01-12': { items: [it('h', 'fakes', 1, 'lunch')] } } });
  for (let i = 3; i <= 17; i++) { const d = `2027-01-${String(i).padStart(2, '0')}`; if (y.days[d]) console.log('     ', i, line(y, d)); }
  ok(line(y, '2027-01-08').startsWith('Αυγό×2, Κεφτεδάκια×1, Τορτίγια×1, ') && line(y, '2027-01-09').startsWith('Φιλέτο κοτόπουλο×1.5, Πατάτες×1, ') && line(y, '2027-01-12').startsWith('Φακές×1, Τοστ') && line(y, '2027-01-03').startsWith('Κεφτεδάκια×1, Ρύζι×1, Τοστ') && y.goal === 130 && y.foods.find(f => f.id === 'keftedakia').p === 35 && y.foods.find(f => f.id === 'keftedakia').unit === '10 τεμ.' && y.foods.find(f => f.id === 'tostzeas').p === 28 && y.foods.some(f => f.id === 'kritsini') && y.days['2027-01-02'].items[0].p === 27 && !y.foods.some(f => f.id === 'garides'), 'swap and new lunches keep everything else');
}
await seed({ ...x, days: {} });
const tabs = async m => { await tap(`Add to ${m}`); const t = await p.locator('.fd-chips').innerText() + await p.locator('.sheet .chip.on').first().innerText(); await p.getByRole('button', { name: 'Close' }).last().click(); await p.waitForTimeout(500); return t; };
await tap(/Mon 4 Jan/); await tap('Add to Dinner'); await tap('Quick & light', 200); await tap('Add Ομελέτα', 100); await tap('Plan 18 g');
ok(await tabs('Breakfast') === await tabs('Lunch'), 'same list at every meal');
await tap('Add to Breakfast'); await tap('Quick & light', 200); await shot('f15');
console.log('errors:', errors.length ? errors : 'none', bad ? `${bad} FAILED` : 'all passed');
await b.close();
