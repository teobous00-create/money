// Withdrawals per strategy (Tracker → Trading). Each strategy has its own list. A withdrawal is pending until it reaches the
// bank; then your capital comes back first, as a transfer from the strategy's account, and whatever is past it is profit,
// written as income in the bank under Income › Trading › the strategy. Kept in prefs.tradeOuts.
// The ForexEA plan's withdrawals (prefs.botPlan.outs) were moved here on 15 Dec 2026, when the plan was dropped.
import { getState, put, remove, setPrefs } from './store';
import { alive, computeBalances } from './calc';
import { round2, uuid } from './format';
import { tradingCatFor } from './tradingCats';
import type { State } from './store';

export interface StratOut {
  id: string;
  strategy: string;
  date: string;                 // the day you withdrew it
  amount: number;
  received?: string | null;     // the day it reached the bank (null = pending)
  to?: string | null;           // the bank account it went into
  tx?: string | null;           // the transfer written then (the capital part)
  profit?: number;              // the part past your capital
  itx?: string | null;          // … written as income in the bank
}
export interface TradeOuts { v: number; list: StratOut[]; lastTo?: string | null }

/** Your withdrawals; until the move has run, the old plan's list (on its strategy) stands in. */
export function outsOf(prefs: State['prefs']): StratOut[] {
  if (prefs.tradeOuts) return prefs.tradeOuts.list;
  const plan = prefs.botPlan;
  const strat = plan?.a1?.strategy;
  if (!plan || !strat) return [];
  return (plan.outs ?? []).map(o => ({ id: o.id, strategy: strat, date: o.date, amount: o.amount, received: o.received ?? null, to: o.to ?? null, tx: o.tx ?? null, profit: o.profit ?? 0, itx: o.itx ?? null }));
}

/** Once, after your data has loaded: copy the old plan's withdrawals into the new list (the plan itself is left as it was). */
export function migrateOuts() {
  const s = getState();
  if (!s.lastSync || !s.prefs.analytics || s.prefs.tradeOuts) return;
  setPrefs({ tradeOuts: { v: 1, list: outsOf(s.prefs), lastTo: s.prefs.botPlan?.lastTo ?? null } });
}

const cur = (): TradeOuts => getState().prefs.tradeOuts ?? { v: 1, list: outsOf(getState().prefs), lastTo: getState().prefs.botPlan?.lastTo ?? null };
const save = (t: TradeOuts) => setPrefs({ tradeOuts: t });

/** The strategy's own trading account (its balance follows the strategy's P&L), if it has one. */
export function stratAccount(strategy: string, s: State = getState()): string | null {
  const live = (id: string | undefined) => !!id && !!s.accounts[id] && !s.accounts[id].deleted_at;
  const own = s.prefs.strategyAccounts?.[strategy];
  if (live(own)) return own!;
  const hit = Object.entries(s.prefs.accountLinks ?? {}).find(([id, l]) => l.strategy === strategy && live(id));
  return hit ? hit[0] : null;
}

/** The capital still in a strategy's account: what you put in less what came back as a transfer (its own entries, without P&L). */
export function capitalLeft(strategy: string, s: State = getState()): number {
  const acc = stratAccount(strategy, s);
  if (!acc) return 0;
  return round2(computeBalances([s.accounts[acc]], alive(s.transactions)).get(acc) ?? 0);
}

export function addOut(strategy: string, date: string, amount: number): string {
  const t = cur();
  const id = uuid().slice(0, 8);
  save({ ...t, list: [...t.list, { id, strategy, date, amount: round2(amount), received: null }] });
  return id;
}

export function removeOut(id: string) {
  const t = cur();
  const o = t.list.find(x => x.id === id);
  if (o?.tx) remove('transactions', o.tx);
  if (o?.itx) remove('transactions', o.itx);
  save({ ...t, list: t.list.filter(x => x.id !== id) });
}

export function receiveOut(id: string, to: string, date: string) {
  const s = getState();
  const t = cur();
  const o = t.list.find(x => x.id === id);
  if (!o) return;
  const from = stratAccount(o.strategy, s);
  const cap = from && from !== to ? Math.min(o.amount, Math.max(0, capitalLeft(o.strategy, s))) : 0;
  const profit = round2(o.amount - cap);
  let tx: string | null = null, itx: string | null = null;
  const seq = Date.now() % 100000;
  if (cap > 0.005) {
    tx = uuid();
    put('transactions', { id: tx, owner_id: '', type: 'transfer', date, amount: round2(cap), account_id: from!, to_account_id: to,
      category_id: null, note: `${s.strategies[o.strategy]?.name ?? 'Trading'} withdrawal · capital back`, recurring_id: null, seq });
  }
  const cat = profit > 0.005 ? tradingCatFor(o.strategy) : null;
  if (profit > 0.005 && cat) {
    itx = uuid();
    put('transactions', { id: itx, owner_id: '', type: 'income', date, amount: profit, account_id: to, to_account_id: null,
      category_id: cat, note: `${s.strategies[o.strategy]?.name ?? 'Trading'} withdrawal`, recurring_id: null, seq: seq + 1 });
  }
  const t2 = cur();
  save({ ...t2, lastTo: to, list: t2.list.map(x => (x.id === id ? { ...x, received: date, to, tx, itx, profit: itx ? profit : 0 } : x)) });
}

export function unreceiveOut(id: string) {
  const t = cur();
  const o = t.list.find(x => x.id === id);
  if (!o) return;
  if (o.tx) remove('transactions', o.tx);
  if (o.itx) remove('transactions', o.itx);
  save({ ...t, list: t.list.map(x => (x.id === id ? { ...x, received: null, to: null, tx: null, itx: null, profit: 0 } : x)) });
}
