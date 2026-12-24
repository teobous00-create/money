import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, ChevronRight, Droplet, Pencil, Plus, ThumbsDown, ThumbsUp, Trash2 } from 'lucide-react';
import { ease, toast } from '../components/ui';
import { useStore } from '../lib/store';
import { fromISO, haptic, toISO, todayISO } from '../lib/format';
import {
  PHASES, TAGS, WANT_TAGS, wants, addHelp, addStart, at, bestHelps, hardDay, helpScore, rateHelp, removeHelp, daysTo, getCycle, hints, monthCells, patterns, phaseOf, putCycle, removeStart, saveCycle, saveDay, saveText, spans, textOf,
  type CyclePrefs, type PhaseId, type PhaseText,
} from '../lib/cycle';

const dayFmt = new Intl.DateTimeFormat('el-GR', { weekday: 'short', day: 'numeric', month: 'short' });
const monthFmt = new Intl.DateTimeFormat('el-GR', { month: 'long', year: 'numeric' });
const soft = { boxShadow: 'none', background: 'var(--surface-2)' };
const inDays = (n: number) => (n === 1 ? 'αύριο' : `σε ${n} μέρες`);
const undo = (text: string, before: CyclePrefs) => toast(text, { label: 'Αναίρεση', run: () => putCycle(before) });

/** Tracker tab → Cycle. */
export function CyclePanel() {
  useStore(s => s.prefs.cycle);
  const c = getCycle();
  const today = todayISO();
  const [day, setDay] = useState(today);
  const now = at(c, today);
  return (
    <div lang="el">
      {now ? <Ring c={c} n={now.n} phase={now.phase} next={now.next} today={today} /> : (
        <div className="card" style={{ textAlign: 'center' }}>
          <div className="bold">Πότε ξεκίνησε η περίοδός της;</div>
          <div className="small muted" style={{ marginTop: 4 }}>Βάλε την 1η μέρα και οι φάσεις υπολογίζονται μόνες τους.</div>
        </div>
      )}
      <StartForm c={c} today={today} />
      {now && <div className="card" style={{ marginTop: 12 }}><Wants c={c} day={today} title="Σήμερα ίσως θέλει" /></div>}
      {now && <HintsCard c={c} day={today} />}
      {now && <TryFirst c={c} today={today} />}
      {now && <PhaseCard key={now.phase} c={c} id={now.phase} open />}
      <Calendar c={c} today={today} day={day} setDay={setDay} />
      <DayForm key={day} c={c} day={day} today={today} />
      <Helps c={c} day={day > today ? today : day} today={today} />
      <Patterns c={c} />
      <div className="section">
        <div className="section-head"><span className="section-title">Όλες οι φάσεις</span></div>
        {PHASES.filter(p => p.id !== now?.phase).map(p => <PhaseCard key={p.id} c={c} id={p.id} />)}
      </div>
      <Settings c={c} />
      <div className="tiny muted" style={{ padding: '10px 6px 0' }}>Γενικός οδηγός για διάθεση. Οι μέρες δεν δείχνουν πότε προστατεύεται από εγκυμοσύνη.</div>
    </div>
  );
}

function Ring({ c, n, phase, next, today }: { c: CyclePrefs; n: number; phase: PhaseId; next: string; today: string }) {
  const p = phaseOf(phase);
  const R = 84, C = 2 * Math.PI * R;
  const ang = ((n - 0.5) / c.len) * 2 * Math.PI - Math.PI / 2;
  return (
    <div className="card cy-ring">
      <svg viewBox="0 0 200 200" width="210" height="210" aria-hidden="true">
        {spans(c).map((s, i) => (
          <motion.circle key={s.id} cx="100" cy="100" r={R} fill="none" stroke={phaseOf(s.id).color} strokeWidth={s.id === phase ? 15 : 9}
            strokeDasharray={`${((s.to - s.from + 1) / c.len) * C - 3} ${C}`} strokeDashoffset={-((s.from - 1) / c.len) * C} transform="rotate(-90 100 100)"
            initial={{ opacity: 0 }} animate={{ opacity: s.id === phase ? 1 : 0.4 }} transition={{ duration: 0.4, ease, delay: i * 0.05 }} />
        ))}
        <circle cx={100 + R * Math.cos(ang)} cy={100 + R * Math.sin(ang)} r="9" fill="var(--surface)" stroke={p.color} strokeWidth="4" />
      </svg>
      <div className="cy-mid">
        <div className="tiny muted">Μέρα</div>
        <div className="cy-n num">{n}</div>
        <div className="small bold" style={{ color: p.color }}>{p.name}</div>
      </div>
      <div className="small muted">Επόμενη περίοδος {inDays(daysTo(today, next))} · {dayFmt.format(fromISO(next))}</div>
    </div>
  );
}

/** A direction for the day: from your notes when there are enough, otherwise general guesses. */
function Wants({ c, day, title }: { c: CyclePrefs; day: string; title: string }) {
  const [all, setAll] = useState(false);
  const w = wants(c, day);
  if (!w) return null;
  const rows = all ? w.list : w.list.slice(0, 3);
  const from = (n?: number) => (n ? `σημειώσεις σου · ${n} από ${w.total}` : 'γενική εικασία');
  return (
    <>
      <div className="bold">{title}</div>
      {rows.map(x => (
        <div key={x.text} className="row" style={{ gap: 8, marginTop: 8 }}>
          <span className="grow">{x.text}</span>
          <span className="tiny num" style={{ flex: 'none', color: x.n ? 'var(--accent)' : 'var(--ink-2)' }}>{from(x.n)}</span>
        </div>
      ))}
      {w.list.length > 3 && <button className="small bold" style={{ color: 'var(--accent)', marginTop: 10 }} aria-expanded={all} onClick={() => setAll(v => !v)}>{all ? 'Λιγότερα' : `Δες και τα υπόλοιπα (${w.list.length - 3})`}</button>}
      {w.tension && (
        <div className="cy-note small">
          <b>Πιο εύκολη ένταση.</b> Άφησε τα δύσκολα θέματα για άλλη μέρα, αν δεν επείγουν. <span className="tiny muted num">{from(w.tension.n)}</span>
        </div>
      )}
      <div className="tiny muted" style={{ marginTop: 10 }}>Κατεύθυνση, όχι απάντηση. Τι θέλει το δείχνει ή το λέει εκείνη.</div>
    </>
  );
}

/** What your own notes say about these days of the cycle. */
function HintsBody({ c, day }: { c: CyclePrefs; day: string }) {
  const h = notesFor(c, day);
  if (!h || (!h.likely.length && !h.lastTime.length && !h.notes.length)) return null;
  const block = { marginTop: 10, lineHeight: 1.45 };
  return (
    <>
      <div className="tiny muted num">Από τις σημειώσεις σου · μέρες {h.from}-{h.to}</div>
      {h.likely.length > 0 && (
        <div style={block}>
          <div className="tiny muted">Λογικά</div>
          {h.likely.map(l => <div key={l.tag}><b>{l.tag}</b> <span className="small muted num">{l.n} από {h.total} κύκλους</span></div>)}
        </div>
      )}
      {h.lastTime.length > 0 && <div style={block}><div className="tiny muted">Την προηγούμενη φορά</div>{h.lastTime.join(', ')}</div>}
      {h.notes.length > 0 && (
        <div style={block}>
          <div className="tiny muted">Είχες γράψει</div>
          {h.notes.map(n => <div key={n.day} style={{ overflowWrap: 'anywhere' }}>«{n.text}» <span className="tiny muted">{dayFmt.format(fromISO(n.day))}</span></div>)}
        </div>
      )}
    </>
  );
}

/** The wants that are likely are already on the wants card. */
function notesFor(c: CyclePrefs, day: string) {
  const h = hints(c, day);
  return h && { ...h, likely: h.likely.filter(l => !WANT_TAGS.includes(l.tag)) };
}

function HintsCard({ c, day }: { c: CyclePrefs; day: string }) {
  const h = notesFor(c, day);
  if (!h || (!h.likely.length && !h.lastTime.length && !h.notes.length)) return null;
  return <div className="card" style={{ marginTop: 12 }}><HintsBody c={c} day={day} /></div>;
}

function StartForm({ c, today }: { c: CyclePrefs; today: string }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(today);
  const save = (d: string) => {
    if (!d || d > today) { toast('Διάλεξε σημερινή ή παλιότερη μέρα'); return; }
    const before = getCycle();
    addStart(d); haptic(12); setOpen(false);
    undo(`Περίοδος από ${dayFmt.format(fromISO(d))}`, before);
  };
  return (
    <div style={{ marginTop: 12 }}>
      <div className="row" style={{ gap: 8 }}>
        <button className="btn" disabled={c.starts.includes(today)} style={{ opacity: c.starts.includes(today) ? 0.5 : 1 }} onClick={() => save(today)}><Droplet size={18} /> Ήρθε σήμερα</button>
        <button className="btn secondary" onClick={() => setOpen(o => !o)}>Άλλη μέρα</button>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22, ease }} style={{ overflow: 'hidden' }}>
            <div className="card row" style={{ gap: 8, marginTop: 10 }}>
              <input className="input num" type="date" aria-label="Πρώτη μέρα περιόδου" max={today} value={v} onChange={e => setV(e.target.value)} style={soft} />
              <button className="btn" style={{ width: 'auto', padding: '0 18px' }} onClick={() => save(v)}>ΟΚ</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const FIELDS: [keyof PhaseText, string][] = [['hormones', 'Ορμόνες'], ['expect', 'Τι να περιμένεις'], ['you', 'Τι χρειάζεται από εσένα']];

function PhaseCard({ c, id, open: startOpen = false }: { c: CyclePrefs; id: PhaseId; open?: boolean }) {
  const p = phaseOf(id);
  const t = textOf(c, id);
  const s = spans(c).find(x => x.id === id);
  const [open, setOpen] = useState(startOpen);
  const [draft, setDraft] = useState<PhaseText | null>(null);
  const done = (next: PhaseText | null, msg: string) => { const before = getCycle(); saveText(id, next); setDraft(null); undo(msg, before); };
  return (
    <div className="card cy-phase" style={{ borderLeftColor: p.color }}>
      <div className="row" style={{ gap: 8 }}>
        <button className="grow" style={{ textAlign: 'left' }} aria-expanded={open} onClick={() => setOpen(o => !o)}>
          <div className="bold">{p.name}</div>
          {s && <div className="tiny muted num">{s.from === s.to ? `Μέρα ${s.from}` : `Μέρες ${s.from}-${s.to}`}</div>}
        </button>
        {open && !draft && <button className="iconbtn" aria-label={`Αλλαγή κειμένων: ${p.name}`} onClick={() => setDraft(t)}><Pencil size={17} /></button>}
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.24, ease }} style={{ overflow: 'hidden' }}>
            {FIELDS.map(([k, label]) => (
              <div key={k} style={{ marginTop: 12 }}>
                <div className="tiny muted">{label}</div>
                {draft
                  ? <textarea className="input about" aria-label={label} value={draft[k]} onChange={e => setDraft({ ...draft, [k]: e.target.value })} style={{ ...soft, minHeight: k === 'hormones' ? 56 : 110, marginTop: 4 }} />
                  : <div style={{ marginTop: 2, lineHeight: 1.45 }}>{t[k]}</div>}
              </div>
            ))}
            {draft && (
              <>
                <div className="row" style={{ gap: 8, marginTop: 12 }}>
                  <button className="btn secondary" onClick={() => setDraft(null)}>Άκυρο</button>
                  <button className="btn" onClick={() => done(draft, 'Αποθηκεύτηκε')}>Αποθήκευση</button>
                </div>
                {c.texts?.[id] && <button className="small bold" style={{ color: 'var(--accent)', marginTop: 12 }} onClick={() => done(null, 'Επανήλθε το αρχικό')}>Επαναφορά αρχικού κειμένου</button>}
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Calendar({ c, today, day, setDay }: { c: CyclePrefs; today: string; day: string; setDay: (d: string) => void }) {
  const [ym, setYm] = useState(today.slice(0, 7));
  const move = (k: number) => { const [y, m] = ym.split('-').map(Number); setYm(toISO(new Date(y, m - 1 + k, 1)).slice(0, 7)); };
  return (
    <div className="section">
      <div className="hb-daybar">
        <button className="iconbtn" aria-label="Προηγούμενος μήνας" onClick={() => move(-1)}><ChevronLeft size={22} /></button>
        <div className="grow bold" style={{ textAlign: 'center' }}>{monthFmt.format(fromISO(`${ym}-01`))}</div>
        <button className="iconbtn" aria-label="Επόμενος μήνας" onClick={() => move(1)}><ChevronRight size={22} /></button>
      </div>
      <div className="card hb-cal">
        {['Δε', 'Τρ', 'Τε', 'Πε', 'Πα', 'Σα', 'Κυ'].map(w => <div key={w} className="tiny faint hb-wd">{w}</div>)}
        {monthCells(ym).map((d, i) => {
          if (!d) return <span key={i} />;
          const a = at(c, d);
          const col = a ? phaseOf(a.phase).color : null;
          return (
            <button key={d} className={`hb-cell cy-cell num small${d === today ? ' now' : ''}`} aria-label={`${dayFmt.format(fromISO(d))}${a ? `, ${phaseOf(a.phase).name}` : ''}`} aria-pressed={d === day} onClick={() => setDay(d)}
              style={{ background: col ? `color-mix(in srgb, ${col} ${d > today ? 18 : 38}%, var(--surface))` : undefined, outline: d === day ? '2px solid var(--accent)' : undefined, outlineOffset: 2 }}>
              {Number(d.slice(8))}
              {c.starts.includes(d) ? <Droplet className="cy-mark" size={9} fill="currentColor" /> : c.days[d] ? <span className="cy-mark cy-dot" /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function DayForm({ c, day, today }: { c: CyclePrefs; day: string; today: string }) {
  const log = c.days[day] ?? { tags: [] };
  const [note, setNote] = useState(log.note ?? '');
  const a = at(c, day);
  const tap = (t: string) => { haptic(); saveDay(day, { ...log, tags: log.tags.includes(t) ? log.tags.filter(x => x !== t) : [...log.tags, t] }); };
  const commit = () => { if (note.trim() !== (log.note ?? '')) saveDay(day, { tags: log.tags, ...(note.trim() ? { note: note.trim() } : null) }); };
  return (
    <div className="card" style={{ marginTop: 12 }}>
      <div className="row" style={{ gap: 8 }}>
        <span className="bold grow">{day === today ? 'Σήμερα' : dayFmt.format(fromISO(day))}</span>
        {a && <span className="tiny bold" style={{ color: phaseOf(a.phase).color }}>Μέρα {a.n} · {phaseOf(a.phase).name}</span>}
      </div>
      {day > today ? <div style={{ marginTop: 10 }}><Wants c={c} day={day} title="Ίσως θέλει" /><div style={{ height: 12 }} /><HintsBody c={c} day={day} /><div className="small muted" style={{ marginTop: 6 }}>Σημειώνεις μόνο ως σήμερα.</div></div> : (
        <>
          {[['Πώς ήταν', TAGS] as const, ['Τι ήθελε', WANT_TAGS] as const].map(([label, tags]) => (
            <div key={label} style={{ marginTop: 10 }}>
              <div className="tiny muted">{label}</div>
              <div className="hb-days" style={{ marginTop: 6 }}>
                {tags.map(t => <button key={t} className={`chip${log.tags.includes(t) ? ' on' : ''}`} aria-pressed={log.tags.includes(t)} onClick={() => tap(t)}>{t}</button>)}
              </div>
            </div>
          ))}
          <textarea className="input about" aria-label="Σημείωση" placeholder="Τι βοήθησε, τι την ενόχλησε…" value={note} onChange={e => setNote(e.target.value)} onBlur={commit} style={{ ...soft, minHeight: 64, marginTop: 10 }} />
        </>
      )}
    </div>
  );
}

/** On hard days: what worked before, best first. */
function TryFirst({ c, today }: { c: CyclePrefs; today: string }) {
  const best = hardDay(c, today) ? bestHelps(c, today) : [];
  if (!best.length) return null;
  return (
    <div className="card" style={{ marginTop: 12 }}>
      <div className="bold">Δοκίμασε πρώτα</div>
      {best.map(b => (
        <div key={b.h.id} className="row" style={{ gap: 8, marginTop: 8 }}>
          <span className="grow" style={{ overflowWrap: 'anywhere' }}>{b.h.name}</span>
          <span className="small muted num" style={{ flex: 'none' }}>{b.total ? `βοήθησε ${b.yes} στις ${b.total}` : 'αδοκίμαστο'}</span>
        </div>
      ))}
    </div>
  );
}

function Helps({ c, day, today }: { c: CyclePrefs; day: string; today: string }) {
  const [name, setName] = useState('');
  const [edit, setEdit] = useState(false);
  const list = c.helps ?? [];
  const add = () => { if (!name.trim()) return; if (addHelp(name)) { haptic(); setName(''); } else toast('Υπάρχει ήδη'); };
  const del = (id: string) => { const before = getCycle(); removeHelp(id); undo('Διαγράφηκε', before); };
  return (
    <div className="section">
      <div className="section-head">
        <span className="section-title">Τι τη βοηθάει</span>
        {list.length > 0 && <button className="small bold" style={{ color: 'var(--accent)' }} onClick={() => setEdit(e => !e)}>{edit ? 'Τέλος' : 'Διαγραφή'}</button>}
      </div>
      <div className="list">
        {list.map(h => {
          const s = helpScore(h);
          const mark = (v: 1 | -1, label: string, color: string, I: typeof ThumbsUp) => (
            <button className="iconbtn" aria-label={`${h.name}: ${label}`} aria-pressed={h.log[day] === v} onClick={() => { haptic(); rateHelp(h.id, day, v); }}
              style={h.log[day] === v ? { background: color, color: 'var(--surface)' } : undefined}><I size={18} /></button>
          );
          return (
            <div key={h.id} className="list-row hb-plain" style={{ gap: 8 }}>
              <span className="grow" style={{ overflowWrap: 'anywhere', minWidth: 0 }}>{h.name}
                <div className="tiny muted num">{s.total ? `Βοήθησε ${s.yes} στις ${s.total}` : 'Αδοκίμαστο'}</div>
              </span>
              {edit ? <button className="iconbtn" aria-label={`Διαγραφή: ${h.name}`} onClick={() => del(h.id)}><Trash2 size={17} /></button>
                : <>{mark(1, 'βοήθησε', 'var(--income)', ThumbsUp)}{mark(-1, 'δεν βοήθησε', 'var(--expense)', ThumbsDown)}</>}
            </div>
          );
        })}
        <div className="list-row hb-plain" style={{ gap: 8 }}>
          <input className="input" aria-label="Νέο: τι τη βοηθάει" placeholder="π.χ. θερμοφόρα" maxLength={60} value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} style={soft} />
          <button className="iconbtn" aria-label="Προσθήκη" onClick={add}><Plus size={20} /></button>
        </div>
      </div>
      {list.length > 0 && !edit && <div className="tiny muted" style={{ padding: '8px 6px 0' }}>Σημειώνεις για: {day === today ? 'σήμερα' : dayFmt.format(fromISO(day))}. Για άλλη μέρα, διάλεξέ την στο ημερολόγιο.</div>}
    </div>
  );
}

function Patterns({ c }: { c: CyclePrefs }) {
  const { total, rows } = patterns(c);
  if (!total) return null;
  return (
    <div className="section">
      <div className="section-head"><span className="section-title">Τι επαναλαμβάνεται</span></div>
      {total < 3 ? <div className="card small muted">Εμφανίζεται μετά από 3 κύκλους με σημειώσεις ({total} από 3).</div>
        : !rows.length ? <div className="card small muted">Τίποτα σταθερό ακόμα.</div> : (
          <div className="list">
            {rows.map(r => (
              <div key={r.phase + r.tag} className="list-row hb-plain">
                <span className="pt-dot" style={{ background: phaseOf(r.phase).color }} />
                <span className="grow">{r.tag}<div className="tiny muted">{phaseOf(r.phase).name}</div></span>
                <span className="small muted num">{r.n} από {total} κύκλους</span>
              </div>
            ))}
          </div>
        )}
    </div>
  );
}

function NumRow({ label, value, min, max, onSave }: { label: string; value: number; min: number; max: number; onSave: (n: number) => void }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  const commit = () => { const n = Math.round(Number(v)); if (n >= min && n <= max) { if (n !== value) onSave(n); } else { toast(`Από ${min} ως ${max}`); } setV(String(n >= min && n <= max ? n : value)); };
  return (
    <div className="list-row hb-plain">
      <span className="grow">{label}</span>
      <input className="input num" inputMode="numeric" aria-label={label} value={v} onChange={e => setV(e.target.value)} onBlur={commit} style={{ ...soft, width: 70, height: 40, textAlign: 'center' }} />
      <span className="small muted">μέρες</span>
    </div>
  );
}

function Settings({ c }: { c: CyclePrefs }) {
  const del = (d: string) => { const before = getCycle(); removeStart(d); undo('Διαγράφηκε', before); };
  return (
    <div className="section">
      <div className="section-head"><span className="section-title">Ρυθμίσεις</span></div>
      <div className="list">
        <NumRow label="Διάρκεια κύκλου" value={c.len} min={21} max={35} onSave={len => saveCycle({ len, bleed: Math.min(c.bleed, len - 15) })} />
        <NumRow label="Διάρκεια περιόδου" value={c.bleed} min={1} max={Math.min(10, c.len - 15)} onSave={bleed => saveCycle({ bleed })} />
        {c.starts.slice(-6).reverse().map(d => (
          <div key={d} className="list-row hb-plain">
            <Droplet size={16} style={{ color: phaseOf('period').color }} />
            <span className="grow">{dayFmt.format(fromISO(d))}</span>
            <button className="iconbtn" aria-label={`Διαγραφή ${dayFmt.format(fromISO(d))}`} onClick={() => del(d)}><Trash2 size={17} /></button>
          </div>
        ))}
      </div>
    </div>
  );
}
