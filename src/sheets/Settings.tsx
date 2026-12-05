import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { CloudCheck, CloudUpload, Download, LogOut, Repeat, Trash2, Upload, Smartphone, ChevronRight, CloudAlert, EyeOff, Mic, RefreshCw, Sparkles, LayoutGrid } from 'lucide-react';
import { Sheet, Segmented, Toggle, toast, ease } from '../components/ui';
import { setVoiceAutoSave, voiceAutoSave } from '../lib/voiceRun';
import { setTheme, useTheme } from '../lib/theme';
import { useUi, setUi } from '../lib/ui';
import { useStore, signOut, sync, wipeMyData, discardFailed, setPrefs, resyncAll, retryFailed, failedReasons, getState as getStoreState } from '../lib/store';
const getFailedCount = () => getStoreState().failed;
import { deletedBatches, restoreBatch } from '../lib/recover';
import { REMOTE } from '../lib/supabase';
import { todayISO } from '../lib/format';

type BIP = Event & { prompt: () => Promise<void> };
let installEvent: BIP | null = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e as BIP; });

export function SettingsSheet() {
  const open = useUi(u => u.settings);
  const close = () => setUi({ settings: false });
  return <Sheet open={open} onClose={close} title="Settings">{open && <Body />}</Sheet>;
}

function Body() {
  const user = useStore(s => s.user);
  const profiles = useStore(s => s.profiles);
  const pending = useStore(s => s.pending);
  const failed = useStore(s => s.failed);
  const syncing = useStore(s => s.syncing);
  const online = useStore(s => s.online);
  const lastSync = useStore(s => s.lastSync);
  const recCount = useStore(s => Object.values(s.recurring).filter(r => !r.deleted_at && r.owner_id === s.user?.id).length);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [canInstall, setCanInstall] = useState(!!installEvent);
  useEffect(() => { const t = setInterval(() => setCanInstall(!!installEvent), 1000); return () => clearInterval(t); }, []);
  const standalone = window.matchMedia('(display-mode: standalone)').matches;
  const name = (user && profiles[user.id]?.display_name) || 'Me';
  const theme = useTheme();
  const analytics = useStore(s => !!s.prefs.analytics);
  const notesCount = useStore(s => s.prefs.notes?.length ?? 0);

  const doExport = async () => {
    const { exportCsv } = await import('../lib/import1money');   // the CSV library loads only when you export
    const blob = new Blob([exportCsv()], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Money_${todayISO()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('Exported');
  };

  const status = !REMOTE ? 'Stored on this device only' : failed ? `${failed} changes were rejected by the server` : !online ? `Offline · ${pending} changes waiting` : pending ? `Syncing ${pending} changes…` : syncing ? 'Syncing…' : lastSync ? 'All changes synced' : 'Connecting…';
  const StatusIcon = failed ? CloudAlert : pending || !online ? CloudUpload : CloudCheck;

  return (
    <div className="sheet-body">
      <div className="card row" style={{ marginBottom: 12 }}>
        <div className="avatar" style={{ width: 48, height: 48, fontSize: 19 }}>{name.slice(0, 1).toUpperCase()}</div>
        <div className="grow">
          <div className="bold">{name}</div>
          <div className="small muted ellipsis">{user?.email ?? 'Local mode'}</div>
        </div>
      </div>

      <div className="list">
        <button className="list-row" onClick={() => (failed ? void retryFailed().then(() => toast(getFailedCount() ? 'Still rejected — see why below' : 'Sent')) : void sync())}>
          <StatusIcon size={22} style={{ color: failed ? 'var(--expense)' : pending || !online ? 'var(--warn)' : 'var(--accent)' }} />
          <span className="grow">{status}{failed > 0 && <div className="tiny muted">Tap to send them again · they stay on this phone until they're saved</div>}</span>
          {REMOTE && !failed && <span className="small" style={{ color: 'var(--accent)', fontWeight: 600 }}>Sync now</span>}
        </button>
        {failed > 0 && <FailedDetails />}
      </div>

      <div className="section">
        <div className="section-head"><span className="section-title">Appearance</span></div>
        <Segmented value={theme} onChange={setTheme} options={[{ value: 'system', label: 'Phone' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
      </div>

      <div className="section list">
        <button className="list-row" onClick={() => setUi({ luna: true })}>
          {analytics ? <Sparkles size={21} /> : <Mic size={21} />}
          <span className="grow">{analytics ? 'Luna' : 'Voice'}{analytics && <div className="tiny muted">Voice, About me, notes</div>}</span>
          {analytics && notesCount > 0 && <span className="muted small">{notesCount}</span>}
          <ChevronRight size={18} className="faint" />
        </button>
        {analytics && (
          <button className="list-row" onClick={() => setUi({ extraApps: true })}>
            <LayoutGrid size={21} /><span className="grow">Extra Apps<div className="tiny muted">1% Club, Habit Tracker</div></span><ChevronRight size={18} className="faint" />
          </button>
        )}
      </div>

      <div className="section list">
        <button className="list-row" onClick={() => setUi({ recurring: true })}>
          <Repeat size={21} /><span className="grow">Recurring</span><span className="muted small">{recCount}</span><ChevronRight size={18} className="faint" />
        </button>
        <button className="list-row" onClick={() => setUi({ hidden: true })}>
          <EyeOff size={21} /><span className="grow">Hidden categories</span><ChevronRight size={18} className="faint" />
        </button>
        {SHOW_IMPORT_1MONEY && (
          <button className="list-row" onClick={() => setUi({ importer: true })}>
            <Upload size={21} /><span className="grow">Import from 1Money</span><ChevronRight size={18} className="faint" />
          </button>
        )}
        <button className="list-row" onClick={doExport}>
          <Download size={21} /><span className="grow">Export CSV</span>
        </button>
        {!standalone && (
          <button className="list-row" onClick={async () => { if (installEvent) { await installEvent.prompt(); installEvent = null; } else toast('In Chrome: menu ⋮ → Add to Home screen / Install app'); }}>
            <Smartphone size={21} /><span className="grow">Install on this phone{canInstall ? '' : <div className="tiny muted">Chrome menu ⋮ → Install app</div>}</span>
          </button>
        )}
      </div>

      {SHOW_RECENTLY_DELETED && <RecentlyDeleted />}

      <div className="section list">
        {SHOW_RELOAD_ALL && REMOTE && <button className="list-row" onClick={() => { toast('Reloading everything from the server…'); void resyncAll().then(() => toast('Up to date')); }}><RefreshCw size={21} /><span className="grow">Reload everything from the server<div className="tiny muted">If something looks missing or wrong on this phone</div></span></button>}
        {REMOTE && <button className="list-row" onClick={() => void signOut()}><LogOut size={21} /><span className="grow">Sign out</span></button>}
        <button className="list-row" style={{ color: 'var(--expense)' }} onClick={() => setConfirmWipe(v => !v)}><Trash2 size={21} /><span className="grow">Delete all my data</span></button>
      </div>
      <AnimatePresence>
        {confirmWipe && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.25, ease }} style={{ overflow: 'hidden' }}>
            <div className="small muted" style={{ padding: '12px 6px 8px' }}>Deletes all your accounts, categories, transactions and recurring entries (useful before a fresh import). Your partner's data isn't touched.</div>
            <button className="btn danger" onClick={() => { wipeMyData(); setConfirmWipe(false); toast('All your data was deleted'); }}>Yes, delete everything</button>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="tiny faint" style={{ textAlign: 'center', marginTop: 20 }}>Money · v{__APP_VERSION__}</div>
    </div>
  );
}

/** Luna & voice in one place: voice entry, About me, notes. Opened from Settings like Recurring. */
export function LunaSheet() {
  const open = useUi(u => !!u.luna);
  const analytics = useStore(s => !!s.prefs.analytics);
  const close = () => setUi({ luna: false });
  return <Sheet open={open} onClose={close} title={analytics ? 'Luna' : 'Voice'} z={1}>{open && <LunaBody analytics={analytics} />}</Sheet>;
}

function LunaBody({ analytics }: { analytics: boolean }) {
  const [voiceAuto, setVoiceAuto] = useState(voiceAutoSave);
  return (
    <div className="sheet-body">
      <div className="list">
        <div className="list-row">
          <Mic size={21} />
          <span className="grow">Voice: save right away<div className="tiny muted">Off: what you say opens filled in, you tap ✓</div></span>
          <Toggle on={voiceAuto} onChange={v => { setVoiceAutoSave(v); setVoiceAuto(v); }} />
        </div>
      </div>
      {analytics && <AboutMe />}
      {analytics && <LumenNotes />}
    </div>
  );
}

const NO_NOTES: Array<{ id: string; text: string; date: string }> = [];
/** Notes Luna keeps in mind (saved from the chat, or written here). Sent with every question; synced. */
function LumenNotes() {
  const notes = useStore(s => s.prefs.notes) ?? NO_NOTES;
  const [draft, setDraft] = useState('');
  const [edit, setEdit] = useState<{ id: string; text: string } | null>(null);
  const put = (list: typeof notes) => setPrefs({ notes: list });
  const add = () => { const t = draft.trim(); if (!t) return; put([...notes, { id: 'n' + Date.now().toString(36), text: t, date: todayISO() }]); setDraft(''); };
  const saveEdit = () => { if (!edit) return; const t = edit.text.trim(); put(t ? notes.map(n => (n.id === edit.id ? { ...n, text: t } : n)) : notes.filter(n => n.id !== edit.id)); setEdit(null); };
  return (
    <div className="section">
      <div className="section-head"><span className="section-title">Notes</span><span className="tiny muted">{notes.length || ''}</span></div>
      <div className="list">
        <AnimatePresence initial={false}>
          {notes.map(n => (
            <motion.div key={n.id} className="list-row" style={{ alignItems: 'flex-start' }} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22, ease }}>
              {edit?.id === n.id ? (
                <input className="input grow" autoFocus value={edit.text} onChange={e => setEdit({ id: n.id, text: e.target.value })} onBlur={saveEdit} onKeyDown={e => { if (e.key === 'Enter') saveEdit(); }} style={{ height: 40 }} />
              ) : (
                <button className="grow" style={{ textAlign: 'left' }} onClick={() => setEdit({ id: n.id, text: n.text })}>
                  <div className="small">{n.text}</div>
                  <div className="tiny muted">{n.date}</div>
                </button>
              )}
              <button className="iconbtn" style={{ width: 32, height: 32, flex: 'none' }} aria-label="Delete note" onClick={() => { const before = notes; put(notes.filter(x => x.id !== n.id)); toast('Note deleted', { label: 'Undo', run: () => put(before) }); }}><Trash2 size={17} /></button>
            </motion.div>
          ))}
        </AnimatePresence>
        <div className="list-row">
          <input className="input grow" value={draft} placeholder="Add a note, e.g. «από Νοέμβριο ο καφές είναι προσωπικός»" onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} style={{ height: 40 }} />
          {draft.trim() && <button className="small bold" style={{ color: 'var(--accent)', flex: 'none' }} onClick={add}>Add</button>}
        </div>
      </div>
      <div className="tiny muted" style={{ padding: '6px 6px 0' }}>Luna reads these before every answer. It suggests new ones in the chat; tap a note to edit it.</div>
    </div>
  );
}

/** "About me": goals and situation, sent to Luna with every chat. Synced to your devices. */
function AboutMe() {
  const saved = useStore(s => s.prefs.aboutMe ?? '');
  const [text, setText] = useState(saved);
  const dirty = text.trim() !== saved.trim();
  return (
    <div className="section">
      <div className="section-head"><span className="section-title">About me</span>{dirty && <span className="tiny" style={{ color: 'var(--accent)', fontWeight: 600 }}>not saved</span>}</div>
      <textarea className="input about" rows={6} value={text} onChange={e => setText(e.target.value)} onBlur={() => dirty && setPrefs({ aboutMe: text.trim() })}
        placeholder={'Goals, debts, plans — e.g. "I want 3.000 € saved by June", "Eurobank loan 2.000 €, 150 €/month"'} />
      <div className="row" style={{ justifyContent: 'space-between', marginTop: 6 }}>
        <span className="tiny muted">Sent with every question to Luna. Only you see it.</span>
        {dirty && <button className="small bold" style={{ color: 'var(--accent)' }} onClick={() => { setPrefs({ aboutMe: text.trim() }); toast('Saved'); }}>Save</button>}
      </div>
    </div>
  );
}

const whenFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Hidden for now (not needed day to day) — flip to true to bring the section back. */
const SHOW_RECENTLY_DELETED = false;
/** Hidden for now — flip to true to bring back the "Import from 1Money" row. */
const SHOW_IMPORT_1MONEY = false;
/** Hidden for now — flip to true to bring back the "Reload everything from the server" row. */
const SHOW_RELOAD_ALL = false;

/** Big deletions of your own data in the last 30 days (a re-import that replaced everything, a deleted account…), with a way back. */
function RecentlyDeleted() {
  const txs = useStore(s => s.transactions);
  const accs = useStore(s => s.accounts);
  const list = useMemo(() => deletedBatches(), [txs, accs]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!list.length) return null;
  return (
    <div className="section">
      <div className="section-head"><span className="section-title">Recently deleted</span></div>
      <div className="list">
        {list.slice(0, 6).map(b => (
          <div key={b.at} className="list-row">
            <span className="grow">
              <span style={{ fontWeight: 600 }}>{b.tx} {b.tx === 1 ? 'entry' : 'entries'}{b.recurring ? ` · ${b.recurring} repeating` : ''}{b.accounts ? ` · ${b.accounts} account${b.accounts > 1 ? 's' : ''}` : ''}</span>
              <div className="tiny muted">{whenFmt.format(new Date(b.at))}{b.names.length ? ` · ${b.names.join(', ')}` : ''}</div>
            </span>
            <button className="chip" style={{ height: 34 }} onClick={() => {
              const r = restoreBatch(b.at);
              toast(r.restored ? `Restored ${r.restored}${r.skipped ? ` · ${r.skipped} were already there` : ''}` : `Nothing missing · ${r.skipped} already there`);
            }}>Restore</button>
          </div>
        ))}
      </div>
      <div className="tiny muted" style={{ padding: '6px 6px 0' }}>Brings back only what's missing: entries that are already there again (e.g. from a re-import) are skipped.</div>
    </div>
  );
}

/** Why the server said no, and — only after a second tap — throwing those changes away. */
function FailedDetails() {
  const [sure, setSure] = useState(false);
  return (
    <div className="list-row" style={{ display: 'block' }}>
      {failedReasons().map(r => <div key={r} className="tiny muted" style={{ wordBreak: 'break-word' }}>{r}</div>)}
      <button className="tiny bold" style={{ marginTop: 6, color: 'var(--expense)' }}
        onClick={() => { if (!sure) { setSure(true); return; } discardFailed(); setSure(false); toast('Thrown away'); }}>
        {sure ? 'Tap again to throw them away for good' : 'Throw these changes away…'}
      </button>
    </div>
  );
}
