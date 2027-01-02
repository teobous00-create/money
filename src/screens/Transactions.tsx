import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeftRight, Search, Trash2, X, Repeat, Mic, Clock } from 'lucide-react';
import { useTxs, useSelection, useProjected, viewWindow, catName, catStyle, sortTxs } from '../lib/calc';
import { useVoiceMarks } from '../lib/voiceRun';
import { FavoritesBar } from '../components/Favorites';
import { dragState } from '../components/Sortable';
import { useStore, remove, restore } from '../lib/store';
import { setUi, useUi } from '../lib/ui';
import { range } from '../lib/period';
import { IconBox, Icon, Money, toast, ease } from '../components/ui';
import { RecurringBanner } from '../components/RecurringBanner';
import { FoodReminder } from '../components/FoodReminder';
import { LumenAlerts } from '../components/LumenAlerts';
import { PaySplitCard } from '../components/PaySplit';
import { fromISO, haptic, num, relativeDay, round2, todayISO } from '../lib/format';
import type { Tx } from '../lib/types';
import { isPending, timeOf, useTimesVersion } from '../lib/txTime';

const monthFmt = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });

export function TransactionsScreen() {
  const txs = useTxs();
  const sel = useSelection();
  const period = useStore(s => s.period);
  const cats = useStore(s => s.categories);
  const accs = useStore(s => s.accounts);
  const search = useUi(u => u.search);
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(12);   // days drawn at first; more load as you scroll
  const [wa, wb] = viewWindow(period);
  const projected = useProjected(wa, wb);
  const tv = useTimesVersion();

  const groups = useMemo(() => {
    const [a, b] = range(period);
    const query = q.trim().toLowerCase();
    const list = [...txs, ...(query ? [] : projected)].filter(t => {
      if (!(sel.has(t.account_id) || (t.to_account_id && sel.has(t.to_account_id)))) return false;
      if (query) {
        const hay = [t.note, catName(t.category_id, cats), accs[t.account_id]?.name, t.to_account_id ? accs[t.to_account_id]?.name : '', num(t.amount)].join(' ').toLowerCase();
        return hay.includes(query);
      }
      return t.date >= a && t.date <= b;
    });
    const out: Array<{ date: string; txs: Tx[]; net: number }> = [];
    for (const t of sortTxs(list)) {
      let g = out[out.length - 1];
      if (!g || g.date !== t.date) out.push((g = { date: t.date, txs: [], net: 0 }));
      g.txs.push(t);
      if (isPending(t)) continue; // planned entries don't count in the day total yet
      if (t.type === 'income' && sel.has(t.account_id)) g.net += t.amount;
      else if (t.type === 'expense' && sel.has(t.account_id)) g.net -= t.amount;
    }
    out.forEach(g => {
      if (g.date > todayISO()) g.net = g.txs.reduce((n, t) => n + (t.type === 'income' ? t.amount : t.type === 'expense' ? -t.amount : 0), 0);
      g.net = round2(g.net);
    });
    return out;
  }, [txs, projected, sel, period, q, cats, accs, tv]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => setLimit(12), [period, q]);
  const more = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = more.current;
    if (!el) return;
    const io = new IntersectionObserver(e => { if (e[0].isIntersecting) setLimit(l => l + 20); }, { rootMargin: '800px' });
    io.observe(el);
    return () => io.disconnect();
  }, [groups.length, limit]);

  // open on today: the planned days (newer) sit above it, past days below — scroll either way
  const screen = useRef<HTMLDivElement>(null);
  const landed = useRef(false);
  const todayIdx = q ? -1 : groups.findIndex(g => g.date <= todayISO());
  useEffect(() => { if (todayIdx >= limit) setLimit(todayIdx + 12); }, [todayIdx]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (landed.current || q || todayIdx <= 0 || todayIdx >= limit) return;
    const box = screen.current, el = box?.querySelector<HTMLElement>(`[data-day="${groups[todayIdx].date}"]`);
    if (!box || !el) return;
    landed.current = true;
    box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top;
  }, [todayIdx, limit, q, groups]);

  let rowIndex = 0;
  return (
    <div style={{ flex: 1, width: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* fixed on top: search, banners, Luna card, favorites — the days scroll under them */}
      <div style={{ flex: 'none', padding: '4px 16px 0' }}>
        <AnimatePresence initial={false}>
          {search && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25, ease }} style={{ overflow: 'hidden' }}>
            <div className="row" style={{ gap: 8, paddingBottom: 6 }}>
              <div className="grow" style={{ position: 'relative' }}>
                <Search size={18} style={{ position: 'absolute', left: 14, top: 16, color: 'var(--ink-3)' }} />
                <input className="input" autoFocus placeholder="Search notes, categories, amounts" value={q} onChange={e => setQ(e.target.value)} style={{ paddingLeft: 42 }} />
              </div>
              <button className="iconbtn" onClick={() => { setQ(''); setUi({ search: false }); }} aria-label="Close search"><X size={22} /></button>
            </div>
            {q && <div className="tiny faint" style={{ padding: '0 4px' }}>Searching all dates</div>}
          </motion.div>
        )}
        </AnimatePresence>
        {!search && <RecurringBanner />}
        {!search && <FoodReminder />}
        {!search && <PaySplitCard />}
        {!search && <LumenAlerts />}
        {!search && <FavoritesBar />}
      </div>
      <div className="screen" ref={screen} style={{ width: '100%', paddingTop: 0 }}>
      {groups.length === 0 && (
        <div className="empty">
          <IconBox icon="receipt" color="#64748B" size="lg" />
          <div className="bold" style={{ color: 'var(--ink)' }}>{q ? 'Nothing found' : 'No transactions here'}</div>
          <div className="small" style={{ marginTop: 4 }}>{q ? 'Try another word or amount.' : 'Tap + to add one.'}</div>
        </div>
      )}
      {groups.slice(0, limit).map(g => {
        const d = fromISO(g.date);
        const rel = relativeDay(g.date);
        return (
          <div key={g.date} data-day={g.date}>
            <div className="day-head">
              <div className="day-num num" style={{ color: g.date === todayISO() ? 'var(--accent)' : undefined }}>{d.getDate()}</div>
              <div className="day-meta grow">
                <div className="d1" style={{ color: g.date === todayISO() ? undefined : 'var(--ink-2)' }}>{rel}{g.date > todayISO() && <span className="badge" style={{ marginLeft: 6 }}>Planned</span>}</div>
                <div className="d2">{monthFmt.format(d)}</div>
              </div>
              {g.net !== 0 && <span style={{ opacity: g.date > todayISO() ? 0.5 : 1 }}><Money value={g.net} sign colorize className="bold" animate={false} /></span>}
            </div>
            <div className="list">
              {g.txs.map(t => <TxRow key={t.id} t={t} index={rowIndex++} />)}
            </div>
          </div>
        );
      })}
      {groups.length > limit && <div ref={more} style={{ height: 40 }} />}
      </div>
    </div>
  );
}

const TxRow = memo(function TxRow({ t, index }: { t: Tx; index: number }) {
  const cats = useStore(s => s.categories);
  const accs = useStore(s => s.accounts);
  const me = useStore(s => s.user?.id);
  const profiles = useStore(s => s.profiles);
  const mine = t.owner_id === me;
  const canSwipe = mine && !t.virtual; // projected entries are changed from their editor
  const style = t.type === 'transfer' ? { icon: 'circle', color: '#64748B' } : catStyle(t.category_id, cats);
  const acc = accs[t.account_id];
  const to = t.to_account_id ? accs[t.to_account_id] : null;
  const ownerName = profiles[t.owner_id]?.display_name ?? 'Partner';
  const voice = useVoiceMarks().has(t.id);   // added by voice, not checked yet
  useTimesVersion();
  const time = timeOf(t);

  // swipe left to delete — a light hand-made gesture (a full drag engine on every row made the list slow)
  const btn = useRef<HTMLButtonElement>(null);
  const g = useRef<{ x: number; y: number; t: number; on: boolean; dx: number } | null>(null);
  const moved = useRef(false);
  const setX = (x: number, ease = false) => { const el = btn.current; if (!el) return; el.style.transition = ease ? 'transform .28s cubic-bezier(.2,.8,.2,1)' : 'none'; el.style.transform = x ? `translateX(${x}px)` : ''; };
  const onPointerDown = (e: React.PointerEvent) => { if (!canSwipe || e.button > 0) return; g.current = { x: e.clientX, y: e.clientY, t: Date.now(), on: false, dx: 0 }; moved.current = false; };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = g.current;
    if (!s) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.on) {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) { s.on = true; moved.current = true; dragState.active = true; try { btn.current?.setPointerCapture(e.pointerId); } catch { /* ignore */ } }
      else if (Math.abs(dy) > 8) { g.current = null; return; }
      else return;
    }
    s.dx = dx;
    setX(Math.min(0, dx) * 0.5);   // same feel as before: follows the finger at half speed, only to the left
  };
  const onPointerUp = () => {
    const s = g.current;
    g.current = null;
    if (!s?.on) return;
    dragState.active = false; dragState.endedAt = Date.now();   // a row swipe is not a month swipe
    const v = s.dx / Math.max(1, Date.now() - s.t);   // px per ms
    if (s.dx < -100 || v < -0.7) {
      haptic(14);
      remove('transactions', t.id);
      toast('Transaction deleted', { label: 'Undo', run: () => restore('transactions', t.id) });
    } else setX(0, true);
  };
  const anim = index < 14;
  const planned = isPending(t);
  const Wrap = anim ? motion.div : 'div';
  return (
    <Wrap className="swipe-wrap" style={planned ? { opacity: 0.6 } : undefined}
      {...(anim ? { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.28, ease, delay: index * 0.022 } } : {})}>
      {canSwipe && <div className="swipe-bg"><Trash2 size={20} /></div>}
      <button ref={btn} className="list-row" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={() => { if (g.current?.on) { dragState.active = false; dragState.endedAt = Date.now(); } g.current = null; setX(0, true); }}
        onClick={() => { if (moved.current) { moved.current = false; return; } setUi({ addTx: { editId: t.id } }); }} style={{ touchAction: 'pan-y' }}>
        {t.type === 'transfer'
          ? <div className="ico round" style={{ background: 'var(--surface-2)', color: 'var(--ink-2)' }}><ArrowLeftRight size={20} /></div>
          : <IconBox icon={style.icon} color={style.color} round />}
        <div className="grow">
          <div className="ellipsis" style={{ fontWeight: 550 }}>
            {t.type === 'transfer' ? 'Transfer' : catName(t.category_id, cats)}
          </div>
          <div className="tx-sub ellipsis">
            {t.type === 'transfer'
              ? <>{acc?.name ?? ownerName}<ArrowLeftRight size={12} />{to?.name ?? '—'}</>
              : <><Icon name={acc?.icon ?? 'wallet'} size={13} />{acc?.name ?? '—'}</>}
            {t.recurring_id && <Repeat size={12} />}
            {voice && <Mic size={12} style={{ color: 'var(--accent)' }} aria-label="Added by voice" />}
            {time && t.date >= todayISO() && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, marginLeft: 4 }}><Clock size={12} />{time}</span>}
            {planned && <span className="badge" style={{ marginLeft: 4 }}>Planned</span>}
            {!mine && <span className="badge" style={{ marginLeft: 4 }}>by {ownerName}</span>}
          </div>
          {t.note && <div className="tx-note ellipsis">{t.note}</div>}
        </div>
        <span className="tx-amt num" style={{ color: t.type === 'expense' ? 'var(--expense)' : t.type === 'income' ? 'var(--income)' : 'var(--ink-2)' }}>
          {t.type === 'expense' ? '−' : t.type === 'income' ? '+' : ''}{num(t.amount)}<span className="cur">€</span>
        </span>
      </button>
    </Wrap>
  );
});
