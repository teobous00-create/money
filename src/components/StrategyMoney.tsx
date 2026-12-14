import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowDownToLine, Check, Clock, Trash2 } from 'lucide-react';
import { useStore } from '../lib/store';
import { alive, useAccounts, useBalances } from '../lib/calc';
import { fromISO, money, num, round2, shortDate, todayISO } from '../lib/format';
import { useStrategies } from '../lib/tracker';
import { openStrategyAccount } from '../lib/tradingCats';
import { addOut, migrateOuts, outsOf, receiveOut, removeOut, stratAccount, unreceiveOut, type StratOut } from '../lib/withdrawals';
import { parseNum } from '../sheets/AccountEdit';
import { ease, Sheet, toast } from './ui';
import type { Pnl, Strategy } from '../lib/types';

const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short' });
const when = (iso: string) => `${weekday.format(fromISO(iso))} ${shortDate(iso)}`;
const signed = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v));

/** Tracker → Trading, under the calendar: per strategy, its capital now, the equity curve (P&L only, withdrawals don't
 *  pull it down), a Withdraw button and its withdrawals. One card per strategy in use under "All", or the picked one. */
export function StrategyMoney({ selected }: { selected: string }) {
  const strategies = useStrategies();
  const pnl = useStore(s => s.pnl);
  const ready = useStore(s => !!s.lastSync && !!s.prefs.analytics && !s.prefs.tradeOuts);
  useEffect(() => { if (ready) migrateOuts(); }, [ready]);
  const accs = useStore(s => s.prefs.strategyAccounts);
  const links = useStore(s => s.prefs.accountLinks);
  const shown = useMemo(() => {
    if (selected !== 'all') return strategies.filter(s => s.id === selected);
    // under All: the strategies that run on an account (stopped ones without an account stay out)
    return strategies.filter(s => !!stratAccount(s.id));
  }, [selected, strategies, pnl, accs, links]); // eslint-disable-line react-hooks/exhaustive-deps
  return <>{shown.map((s, i) => <StrategyCard key={s.id} s={s} i={i} />)}</>;
}

function StrategyCard({ s, i }: { s: Strategy; i: number }) {
  const acc = useStore(st => stratAccount(s.id, st));
  const bal = useBalances();
  const tradeOuts = useStore(st => st.prefs.tradeOuts);
  const plan = useStore(st => st.prefs.botPlan);
  const outs = useMemo(() => outsOf({ tradeOuts, botPlan: plan }).filter(o => o.strategy === s.id).sort((a, b) => b.date.localeCompare(a.date)), [tradeOuts, plan, s.id]);
  const pnlRec = useStore(st => st.pnl);
  const curve = useMemo(() => {
    const days = new Map<string, number>();
    for (const p of alive(pnlRec) as Pnl[]) if (p.strategy_id === s.id) days.set(p.date, (days.get(p.date) ?? 0) + p.pnl);
    let run = 0;
    return [...days.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, v]) => ({ date, v: round2((run += v)) }));
  }, [pnlRec, s.id]);
  const [logging, setLogging] = useState(false);
  const [receiving, setReceiving] = useState<StratOut | null>(null);
  const pending = round2(outs.filter(o => !o.received).reduce((t, o) => t + o.amount, 0));
  const total = round2(outs.reduce((t, o) => t + o.amount, 0));
  const balance = acc ? bal.get(acc) ?? 0 : null;
  // a pending withdrawal has already left the broker account, it just isn't in the bank yet
  const capital = balance != null ? round2(balance - pending) : null;
  const pl = curve.length ? curve[curve.length - 1].v : 0;

  return (
    <motion.div className="card" style={{ padding: 14, marginTop: 12 }} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease, delay: Math.min(i, 6) * 0.05 }}>
      <div className="row" style={{ gap: 10 }}>
        <span className="dot" style={{ background: s.color, flex: 'none' }} />
        <span className="grow bold ellipsis">{s.name}</span>
        {acc && <motion.button className="chip on" style={{ height: 32, gap: 5 }} whileTap={{ scale: 0.95 }} onClick={() => setLogging(true)}><ArrowDownToLine size={15} />Withdraw</motion.button>}
      </div>

      <div className="row" style={{ alignItems: 'flex-end', marginTop: 10 }}>
        <div className="grow">
          <div className="tiny muted" style={{ fontWeight: 600 }}>Capital now</div>
          {capital != null ? (
            <div className="num" style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em' }}>{money(capital)}</div>
          ) : (
            <button className="small bold" style={{ color: 'var(--accent)', marginTop: 4 }} onClick={() => { openStrategyAccount(s.id); toast(`${s.name}: account opened in Trading capital`); }}>Open its account</button>
          )}
          {pending > 0 && <div className="tiny num" style={{ color: 'var(--warn)', fontWeight: 600 }}>+ {money(pending)} on its way to the bank</div>}
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="tiny muted" style={{ fontWeight: 600 }}>P&L all time</div>
          <div className="num bold" style={{ color: pl > 0 ? 'var(--income)' : pl < 0 ? 'var(--expense)' : 'var(--ink-3)' }}>{signed(pl)} €</div>
        </div>
      </div>

      <Curve pts={curve} color={s.color} />

      <div className="row" style={{ justifyContent: 'space-between', margin: '6px 0 2px' }}>
        <span className="tiny muted" style={{ fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em' }}>Withdrawals</span>
        {total > 0 && <span className="tiny muted num">{money(total)} in total</span>}
      </div>
      {!outs.length ? <div className="tiny faint" style={{ padding: '4px 0' }}>None yet</div> : (
        <div>
          <AnimatePresence initial={false}>
            {outs.map(o => <OutRow key={o.id} o={o} onReceive={() => setReceiving(o)} />)}
          </AnimatePresence>
        </div>
      )}

      <Sheet open={logging} onClose={() => setLogging(false)} title={`Withdraw · ${s.name}`}>{logging && <LogOut s={s} close={() => setLogging(false)} />}</Sheet>
      <Sheet open={!!receiving} onClose={() => setReceiving(null)} title="Reached the bank">{receiving && <Receive out={receiving} close={() => setReceiving(null)} />}</Sheet>
    </motion.div>
  );
}

/** Cumulative P&L, day by day: up and down only, withdrawals don't pull it down. */
function Curve({ pts, color }: { pts: Array<{ date: string; v: number }>; color: string }) {
  const W = 320, H = 96;
  if (pts.length < 2) return <div className="tiny faint" style={{ padding: '14px 0 6px' }}>The curve shows once there are 2 days of results.</div>;
  const all = [0, ...pts.map(p => p.v)];
  const lo = Math.min(...all), hi = Math.max(...all);
  const span = hi - lo || 1;
  const x = (i: number) => (i / (pts.length - 1)) * W;
  const y = (v: number) => H - 6 - ((v - lo) / span) * (H - 12);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const area = `${d} L${W},${H} L0,${H} Z`;
  const id = 'g' + color.replace(/[^a-z0-9]/gi, '');
  return (
    <div style={{ margin: '10px 0 4px' }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" style={{ display: 'block' }} aria-label="Equity curve">
        <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity={0.28} /><stop offset="1" stopColor={color} stopOpacity={0} /></linearGradient></defs>
        <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="var(--ink-3)" strokeOpacity={0.5} strokeDasharray="2 5" vectorEffect="non-scaling-stroke" />
        <motion.path d={area} fill={`url(#${id})`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.3 }} />
        <motion.path d={d} fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"
          initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, ease }} />
      </svg>
      <div className="row tiny faint num" style={{ justifyContent: 'space-between', marginTop: 2 }}>
        <span>{shortDate(pts[0].date)}</span><span>{shortDate(pts[pts.length - 1].date)}</span>
      </div>
    </div>
  );
}

function OutRow({ o, onReceive }: { o: StratOut; onReceive: () => void }) {
  const accounts = useStore(s => s.accounts);
  const [open, setOpen] = useState(false);
  const done = !!o.received;
  const sub = done ? `in ${accounts[o.to ?? '']?.name ?? 'the bank'} ${when(o.received!)}${o.profit ? ` · ${money(o.profit)} profit` : ''}` : 'pending';
  return (
    <motion.div layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22, ease }} style={{ overflow: 'hidden' }}>
      <div className="row" style={{ gap: 10, padding: '7px 0' }}>
        <span style={{ width: 24, height: 24, borderRadius: 12, display: 'grid', placeItems: 'center', flex: 'none', background: done ? 'var(--income)' : 'var(--surface-2)', color: done ? '#fff' : 'var(--ink-2)' }}>
          {done ? <Check size={14} /> : <Clock size={13} />}
        </span>
        <button className="grow" style={{ minWidth: 0, textAlign: 'left' }} onClick={() => setOpen(v => !v)}>
          <div className="small num" style={{ fontWeight: 600 }}>{money(o.amount)} <span className="muted" style={{ fontWeight: 500 }}>· {when(o.date)}</span></div>
          <div className="tiny muted ellipsis">{sub}</div>
        </button>
        {!done && <button className="chip on" style={{ height: 30 }} onClick={onReceive}>Received</button>}
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2, ease }} style={{ overflow: 'hidden' }}>
            <div className="row" style={{ gap: 8, padding: '2px 0 8px 34px' }}>
              {done && <button className="chip" style={{ height: 30 }} onClick={() => { unreceiveOut(o.id); toast('Back to pending'); }}>Not received</button>}
              <button className="chip" style={{ height: 30, color: 'var(--expense)' }} onClick={() => { removeOut(o.id); toast('Withdrawal deleted'); }}><Trash2 size={14} />Delete</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function LogOut({ s, close }: { s: Strategy; close: () => void }) {
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const save = () => {
    const a = parseNum(amount);
    if (!(a > 0)) return toast('Enter the amount');
    const id = addOut(s.id, date, a);
    close();
    toast(`${s.name}: withdrew ${money(a)} · pending`, { label: 'Undo', run: () => removeOut(id) });
  };
  return (
    <div className="sheet-body">
      <div className="row" style={{ gap: 8 }}>
        <div className="field grow"><label>Amount (€)</label><input className="input num" inputMode="decimal" autoFocus value={amount} onChange={e => setAmount(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') save(); }} /></div>
        <div className="field grow"><label>On</label><input className="input" type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)} /></div>
      </div>
      <div className="tiny faint" style={{ padding: '0 4px 10px', marginTop: -6 }}>It stays pending until you mark it received in the bank. Then your capital comes back first, and the rest counts as income under Trading › {s.name}.</div>
      <button className="btn" style={{ marginTop: 8 }} onClick={save}>Save</button>
    </div>
  );
}

function Receive({ out, close }: { out: StratOut; close: () => void }) {
  const accounts = useAccounts();
  const tradingIds = useStore(s => s.prefs.tradingAccounts) ?? [];
  const lastTo = useStore(s => s.prefs.tradeOuts?.lastTo ?? s.prefs.botPlan?.lastTo ?? null);
  const from = stratAccount(out.strategy);
  const banks = accounts.filter(a => !a.archived && a.kind !== 'credit' && !tradingIds.includes(a.id) && a.id !== from);
  const [to, setTo] = useState((lastTo && banks.some(a => a.id === lastTo) ? lastTo : banks[0]?.id) ?? '');
  const [date, setDate] = useState(todayISO());
  const save = () => {
    if (!to) return;
    receiveOut(out.id, to, date);
    close();
    toast(`${money(out.amount)} in ${banks.find(a => a.id === to)?.name ?? 'the bank'}`, { label: 'Undo', run: () => unreceiveOut(out.id) });
  };
  return (
    <div className="sheet-body">
      <div className="small muted" style={{ marginBottom: 12 }}>{money(out.amount)} withdrawn {when(out.date)}.</div>
      <div className="field"><label>Into</label>
        <select className="input" value={to} onChange={e => setTo(e.target.value)}>
          {banks.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select></div>
      <div className="field"><label>On</label><input className="input" type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)} /></div>
      <button className="btn" style={{ marginTop: 8 }} onClick={save}>Received</button>
    </div>
  );
}
