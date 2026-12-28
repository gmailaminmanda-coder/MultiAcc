import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Account, AppState, Category, Note, Settings, Workspace } from './types';
import { DEFAULT_STATE, SITE_TEMPLATES } from './types';
import { STRINGS } from './i18n';
import * as bridge from './bridge';
import { faviconOf, fillTemplate, formatMb, hostOf, normalizeUrl, templateVariables, uid } from './utils';

type View = 'home' | 'settings' | 'notes';

export default function App() {
  const [state, setState] = useState<AppState>(structuredClone(DEFAULT_STATE));
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState<View>('home');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [editing, setEditing] = useState<Account | null>(null);
  const [showAccountForm, setShowAccountForm] = useState(false);
  const [launcher, setLauncher] = useState(false);
  const [locked, setLocked] = useState(false);
  const [mini, setMini] = useState(false);
  const [toast, setToast] = useState('');
  const [memory, setMemory] = useState<{ totalMb: number; usedMb: number; appMb: number } | null>(null);
  const lastActivity = useRef(Date.now());
  const t = STRINGS[state.settings.language];
  const locale = state.settings.language === 'fa' ? 'fa-IR' : 'en-US';

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 2600);
  }, []);

  useEffect(() => {
    bridge.loadState().then(async (s) => {
      setState(s); setLoaded(true);
      if (s.settings.pinEnabled && s.settings.pinHash) setLocked(true);
      if (s.settings.restoreSession) {
        for (const id of s.openAccountIds) {
          const a = s.accounts.find((x) => x.id === id);
          if (a) await bridge.openAccountWindow(a, s.settings.downloadFolder, s.settings.separateDownloads);
        }
      }
      if (s.settings.checkUpdates) {
        const update = await bridge.checkForUpdate();
        if (update && update.tag && update.tag !== 'v0.1.0') notify(`${t.updateFound}: ${update.tag}`);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const id = window.setTimeout(() => bridge.saveState(state), 250);
    return () => window.clearTimeout(id);
  }, [state, loaded]);

  useEffect(() => {
    document.documentElement.lang = state.settings.language;
    document.documentElement.dir = state.settings.language === 'fa' ? 'rtl' : 'ltr';
    document.documentElement.style.setProperty('--accent', state.settings.accent);
    document.documentElement.style.fontSize = `${state.settings.fontScale}%`;
    const dark = state.settings.theme === 'dark' ||
      (state.settings.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.body.classList.toggle('light', !dark);
  }, [state.settings]);

  const patch = useCallback((fn: (s: AppState) => AppState) => setState((s) => fn(structuredClone(s))), []);
  const patchSettings = useCallback((p: Partial<Settings>) =>
    patch((s) => ({ ...s, settings: { ...s.settings, ...p } })), [patch]);

  const openAccount = useCallback(async (a: Account, url?: string) => {
    lastActivity.current = Date.now();
    if (url) await bridge.openLinkInAccount(a, url, state.settings.downloadFolder, state.settings.separateDownloads);
    else await bridge.openAccountWindow(a, state.settings.downloadFolder, state.settings.separateDownloads);
    patch((s) => ({
      ...s,
      openAccountIds: [...new Set([...s.openAccountIds, a.id])],
      accounts: s.accounts.map((x) => x.id === a.id
        ? { ...x, lastOpenedAt: Date.now(), lastActiveAt: Date.now(), badge: 0 } : x),
    }));
  }, [patch, state.settings.downloadFolder, state.settings.separateDownloads]);

  const sleepAccount = useCallback(async (id: string) => {
    await bridge.closeAccountWindow(id);
    patch((s) => ({ ...s, openAccountIds: s.openAccountIds.filter((x) => x !== id) }));
  }, [patch]);

  const sleepAll = useCallback(async () => {
    for (const id of state.openAccountIds) await bridge.closeAccountWindow(id);
    patch((s) => ({ ...s, openAccountIds: [] }));
    notify(t.sleepAll);
  }, [notify, patch, state.openAccountIds, t.sleepAll]);

  const tile = useCallback(async (layout: Workspace['layout'], ids?: string[]) => {
    const list = ids ?? state.openAccountIds;
    for (const id of list) {
      const a = state.accounts.find((x) => x.id === id);
      if (a && !state.openAccountIds.includes(id)) await openAccount(a);
    }
    await bridge.tileWindows(layout, list);
  }, [openAccount, state.accounts, state.openAccountIds]);

  const openWorkspace = useCallback(async (w: Workspace) => {
    patch((s) => ({ ...s, activeWorkspaceId: w.id }));
    for (const id of w.accountIds) {
      const a = state.accounts.find((x) => x.id === id);
      if (a) await openAccount(a);
    }
    await bridge.tileWindows(w.layout, w.accountIds);
  }, [openAccount, patch, state.accounts]);

  // Poll open windows + memory; enforce sleep timers and RAM budget.
  useEffect(() => {
    if (!loaded) return;
    const id = window.setInterval(async () => {
      const open = await bridge.listOpenAccounts();
      if (open) patch((s) => ({ ...s, openAccountIds: open }));
      const mem = await bridge.systemMemory();
      if (mem) {
        setMemory(mem);
        if (mem.appMb > state.settings.ramBudgetMb && state.openAccountIds.length > 1) {
          const oldest = [...state.accounts]
            .filter((a) => state.openAccountIds.includes(a.id))
            .sort((a, b) => (a.lastActiveAt ?? 0) - (b.lastActiveAt ?? 0))[0];
          if (oldest) { await sleepAccount(oldest.id); notify(t.ramWarning); }
        }
      }
      const idleMinutes = (Date.now() - lastActivity.current) / 60000;
      if (state.settings.sleepAfterMinutes > 0 && idleMinutes > state.settings.sleepAfterMinutes) {
        await sleepAll(); lastActivity.current = Date.now();
      }
      if (state.settings.pinEnabled && state.settings.autoLockMinutes > 0 &&
          idleMinutes > state.settings.autoLockMinutes) setLocked(true);
    }, 15000);
    return () => window.clearInterval(id);
  }, [loaded, notify, patch, sleepAccount, sleepAll, state.accounts, state.openAccountIds,
      state.settings.autoLockMinutes, state.settings.pinEnabled, state.settings.ramBudgetMb,
      state.settings.sleepAfterMinutes, t.ramWarning]);

  useEffect(() => {
    const mark = () => { lastActivity.current = Date.now(); };
    window.addEventListener('pointerdown', mark);
    window.addEventListener('keydown', mark);
    return () => { window.removeEventListener('pointerdown', mark); window.removeEventListener('keydown', mark); };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setLauncher(true); }
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'l') { e.preventDefault(); setLocked(true); }
      if (e.ctrlKey && /^[1-9]$/.test(e.key)) {
        const a = state.accounts[Number(e.key) - 1];
        if (a) void openAccount(a);
      }
      if (e.key === 'Escape') setLauncher(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openAccount, state.accounts]);

  useEffect(() => {
    const offs: (() => void)[] = [];
    bridge.onBackendEvent('multiacc://lock', () => setLocked(true)).then((f) => offs.push(f));
    bridge.onBackendEvent('multiacc://launcher', () => setLauncher(true)).then((f) => offs.push(f));
    bridge.onBackendEvent('multiacc://account-closed', (p) => {
      const id = String(p);
      patch((s) => ({ ...s, openAccountIds: s.openAccountIds.filter((x) => x !== id) }));
    }).then((f) => offs.push(f));
    bridge.onBackendEvent('multiacc://download-finished', (p) => {
      const d = p as { accountId: string; path: string };
      patch((s) => ({ ...s, downloads: [{ id: uid(), accountId: d.accountId,
        fileName: d.path.split(/[\\/]/).pop() ?? d.path, path: d.path, at: Date.now() }, ...s.downloads] }));
    }).then((f) => offs.push(f));
    return () => offs.forEach((f) => f());
  }, [patch]);

  const visibleAccounts = useMemo(() => state.accounts.filter((a) =>
    (category === 'all' || a.categoryId === category) &&
    `${a.name} ${a.email} ${a.url}`.toLowerCase().includes(query.toLowerCase())), [state.accounts, category, query]);

  const statusOf = (a: Account) => a.needsLogin && state.settings.sessionAlert
    ? 'needs-login' : state.openAccountIds.includes(a.id) ? 'open' : a.lastOpenedAt ? 'sleep' : 'closed';

  if (locked && state.settings.pinHash) {
    return <LockScreen t={t} pinHash={state.settings.pinHash} onUnlock={() => setLocked(false)} />;
  }

  return (
    <div className={`shell ${mini ? 'mini' : ''}`}>
      <aside className="sidebar">
        <div className="brand">
          <div className="logo" aria-hidden>M</div>
          {!mini && <div><h1>MultiAcc</h1><p>{t.appTagline}</p></div>}
        </div>
        <button className="primary wide" onClick={() => { setEditing(null); setShowAccountForm(true); }}>
          ＋ {!mini && t.addAccount}
        </button>
        {!mini && <>
          <label className="search">
            <span aria-hidden>⌕</span>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.search} />
          </label>
          <nav className="chips" aria-label={t.category}>
            <button className={category === 'all' ? 'chip active' : 'chip'} onClick={() => setCategory('all')}>{t.all}</button>
            {state.categories.map((c) => (
              <button key={c.id} className={category === c.id ? 'chip active' : 'chip'}
                onClick={() => setCategory(c.id)}>{c.name}</button>
            ))}
            <button className="chip" onClick={() => {
              const name = prompt(t.addCategory); if (!name) return;
              patch((s) => ({ ...s, categories: [...s.categories, { id: uid(), name, color: '#2dd4bf' }] }));
            }}>＋</button>
          </nav>
          <div className="section-head"><span>{t.accounts}</span><span>{visibleAccounts.length.toLocaleString(locale)}</span></div>
        </>}
        <div className="account-list">
          {visibleAccounts.map((a) => {
            const st = statusOf(a);
            return (
              <article key={a.id} className={`account ${state.openAccountIds.includes(a.id) ? 'active' : ''}`}
                style={{ ['--c' as string]: a.color }}>
                <button className="account-main" onClick={() => void openAccount(a)}
                  aria-label={`${t.wake} ${a.name}`} title={a.note || a.url}>
                  <img className="favicon" src={faviconOf(a.url)} alt="" width={34} height={34}
                    onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                  {!mini && <span className="account-text">
                    <b>{a.name}</b><small dir="ltr">{a.email || hostOf(a.url)}</small>
                    {st === 'needs-login' && <em className="warn">● {t.needsLogin}</em>}
                  </span>}
                  <span className={`dot ${st}`} aria-label={st} />
                  {state.settings.badges && a.badge > 0 && <span className="badge">{a.badge.toLocaleString(locale)}</span>}
                </button>
                {!mini && <div className="account-actions">
                  {state.settings.showRam && <span className="ram">{formatMb(a.ramMb, locale)}</span>}
                  <button onClick={async () => { await bridge.copyText(a.email); notify(t.copied); }}>{t.copyEmail}</button>
                  <button onClick={() => { setEditing(a); setShowAccountForm(true); }}>{t.edit}</button>
                  {state.openAccountIds.includes(a.id)
                    ? <button onClick={() => void sleepAccount(a.id)}>{t.sleepNow}</button>
                    : <button onClick={() => void openAccount(a)}>{t.wake}</button>}
                </div>}
              </article>
            );
          })}
        </div>
        {!mini && <section className="memory-card">
          <div className="row-between"><span>{t.memory}</span>
            <b>{memory ? `${formatMb(memory.appMb, locale)} / ${formatMb(memory.totalMb, locale)}` : '—'}</b></div>
          <div className="bar"><i style={{ width: `${memory ? Math.min(100, memory.appMb / memory.totalMb * 100) : 0}%` }} /></div>
          <div className="row-between muted"><span>{state.openAccountIds.length.toLocaleString(locale)} {t.activeAccounts}</span>
            <span>Rust + Tauri</span></div>
        </section>}
      </aside>

      <main className="main">
        <header className="toolbar">
          <div className="workspace-box">
            <label>{t.workspace}</label>
            <select value={state.activeWorkspaceId} onChange={(e) => {
              const w = state.workspaces.find((x) => x.id === e.target.value);
              if (w) void openWorkspace(w);
            }}>
              {state.workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
            <button className="ghost" aria-label={t.addWorkspace} onClick={() => {
              const name = prompt(t.addWorkspace); if (!name) return;
              const w: Workspace = { id: uid(), name, accountIds: [...state.openAccountIds], layout: 'two' };
              patch((s) => ({ ...s, workspaces: [...s.workspaces, w], activeWorkspaceId: w.id }));
            }}>＋</button>
          </div>
          <div className="segmented" role="group" aria-label={t.tile}>
            {(['single', 'two', 'four'] as const).map((l) => (
              <button key={l} onClick={() => void tile(l)}>{l === 'single' ? '۱' : l === 'two' ? '۲' : '۴'}</button>
            ))}
          </div>
          <span className="spacer" />
          <button className="ghost" onClick={() => setLauncher(true)}>Ctrl+K</button>
          <button className="ghost" onClick={async () => {
            setMini(!mini); await bridge.setMainWindowMode(!mini ? 'mini' : 'normal');
          }}>{t.mini}</button>
          <button className="ghost" onClick={() => setView(view === 'notes' ? 'home' : 'notes')}>{t.notes}</button>
          <button className="ghost" onClick={() => setLocked(true)}>{t.lock}</button>
          <button className="ghost" aria-label={t.settings}
            onClick={() => setView(view === 'settings' ? 'home' : 'settings')}>⚙</button>
        </header>

        {view === 'settings' && (
          <SettingsView state={state} t={t} patch={patch} patchSettings={patchSettings}
            notify={notify} sleepAll={sleepAll} />
        )}
        {view === 'notes' && (
          <NotesView state={state} t={t} patch={patch} notify={notify} />
        )}
        {view === 'home' && (
          <section className="dashboard">
            {state.accounts.length === 0 ? (
              <div className="empty">
                <div className="logo large">M</div>
                <h2>{t.emptyTitle}</h2><p>{t.emptyBody}</p>
                <button className="primary" onClick={() => setShowAccountForm(true)}>＋ {t.addAccount}</button>
                <div className="templates">
                  {SITE_TEMPLATES.slice(0, 6).map((tpl) => (
                    <button key={tpl.id} className="template" onClick={() => {
                      setEditing({ id: uid(), name: tpl.name, email: '', url: tpl.url,
                        categoryId: tpl.id === 'muse' ? 'muse' : 'ai', color: tpl.color,
                        note: '', templateId: tpl.id, badge: 0, needsLogin: false });
                      setShowAccountForm(true);
                    }}><span style={{ color: tpl.color }}>{tpl.icon}</span>{tpl.name}</button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <div className="dash-head">
                  <div><h2>{t.accounts}</h2><p>{t.appTagline}</p></div>
                  <div className="dash-actions">
                    <button className="ghost" onClick={() => void tile('two')}>{t.tile}</button>
                    <button className="ghost" onClick={() => void sleepAll()}>{t.sleepAll}</button>
                    <button className="ghost danger" onClick={() => void sleepAll()}>{t.closeAll}</button>
                  </div>
                </div>
                <LinkRouter state={state} t={t} onOpen={(a, url) => void openAccount(a, url)} />
                <div className="grid">
                  {visibleAccounts.map((a) => {
                    const st = statusOf(a);
                    return (
                      <article key={a.id} className="card" style={{ ['--c' as string]: a.color }}>
                        <header>
                          <img className="favicon" src={faviconOf(a.url)} alt="" width={38} height={38} />
                          <div><b>{a.name}</b><small dir="ltr">{hostOf(a.url)}</small></div>
                          <span className={`status ${st}`}>{st === 'open' ? t.open : st === 'sleep' ? t.sleep : st === 'needs-login' ? t.needsLogin : t.closed}</span>
                        </header>
                        <p dir="ltr" className="email">{a.email || '—'}</p>
                        {a.note && <p className="muted">{a.note}</p>}
                        <footer>
                          <button className="primary small" onClick={() => void openAccount(a)}>{t.wake}</button>
                          <button className="ghost small" onClick={async () => { await bridge.copyText(a.email); notify(t.copied); }}>{t.copyEmail}</button>
                          <button className="ghost small" onClick={() => { setEditing(a); setShowAccountForm(true); }}>{t.edit}</button>
                          <button className="ghost small" onClick={() => void sleepAccount(a.id)}>{t.sleepNow}</button>
                        </footer>
                      </article>
                    );
                  })}
                </div>
                <NotesStrip state={state} t={t} notify={notify} />
              </>
            )}
          </section>
        )}
      </main>

      {showAccountForm && (
        <AccountForm initial={editing} categories={state.categories} t={t}
          onClose={() => setShowAccountForm(false)}
          onSave={(a) => {
            patch((s) => ({
              ...s,
              accounts: s.accounts.some((x) => x.id === a.id)
                ? s.accounts.map((x) => x.id === a.id ? a : x) : [...s.accounts, a],
              workspaces: s.workspaces.map((w) => w.id === s.activeWorkspaceId
                ? { ...w, accountIds: [...new Set([...w.accountIds, a.id])] } : w),
            }));
            setShowAccountForm(false);
          }}
          onDelete={editing ? async () => {
            await sleepAccount(editing.id);
            patch((s) => ({ ...s, accounts: s.accounts.filter((x) => x.id !== editing.id) }));
            setShowAccountForm(false);
          } : undefined}
          onClear={editing ? async () => { await bridge.clearAccountData(editing.id); notify(t.clearData); } : undefined}
        />
      )}
      {launcher && (
        <Launcher state={state} t={t} onClose={() => setLauncher(false)}
          onOpen={(a) => { setLauncher(false); void openAccount(a); }}
          onCommand={(cmd) => {
            setLauncher(false);
            if (cmd === 'settings') setView('settings');
            if (cmd === 'notes') setView('notes');
            if (cmd === 'sleep-all') void sleepAll();
            if (cmd === 'tile') void tile('two');
            if (cmd === 'lock') setLocked(true);
          }} />
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

function LockScreen({ t, pinHash, onUnlock }: { t: typeof STRINGS.fa; pinHash: string; onUnlock: () => void }) {
  const [pin, setPin] = useState(''); const [error, setError] = useState('');
  return (
    <div className="lock-screen">
      <div className="logo large">M</div><h1>MultiAcc</h1><p>{t.enterPin}</p>
      <input type="password" inputMode="numeric" autoFocus value={pin}
        onChange={(e) => setPin(e.target.value)}
        onKeyDown={async (e) => {
          if (e.key !== 'Enter') return;
          const hash = await bridge.hashPin(pin);
          if (hash === pinHash || (!bridge.isTauri() && pin.length >= 4)) onUnlock();
          else setError(t.wrongPin);
        }} />
      {error && <p className="error">{error}</p>}
      <button className="primary" onClick={async () => {
        const hash = await bridge.hashPin(pin);
        if (hash === pinHash || (!bridge.isTauri() && pin.length >= 4)) onUnlock();
        else setError(t.wrongPin);
      }}>{t.unlock}</button>
    </div>
  );
}

function AccountForm({ initial, categories, t, onClose, onSave, onDelete, onClear }: {
  initial: Account | null; categories: Category[]; t: typeof STRINGS.fa;
  onClose: () => void; onSave: (a: Account) => void;
  onDelete?: () => void; onClear?: () => void;
}) {
  const [form, setForm] = useState<Account>(initial ?? {
    id: uid(), name: '', email: '', url: 'https://muse.ai', categoryId: categories[0]?.id ?? 'ai',
    color: '#2dd4bf', note: '', templateId: 'muse', badge: 0, needsLogin: false,
  });
  const set = (p: Partial<Account>) => setForm((f) => ({ ...f, ...p }));
  return (
    <div className="modal" role="dialog" aria-modal="true">
      <div className="dialog">
        <h2>{initial ? t.edit : t.addAccount}</h2>
        <label>{t.template}
          <select value={form.templateId ?? 'custom'} onChange={(e) => {
            const tpl = SITE_TEMPLATES.find((x) => x.id === e.target.value);
            if (tpl) set({ templateId: tpl.id, name: form.name || tpl.name, url: tpl.url, color: tpl.color });
          }}>
            {SITE_TEMPLATES.map((tpl) => <option key={tpl.id} value={tpl.id}>{tpl.name}</option>)}
          </select></label>
        <label>{t.name}<input value={form.name} onChange={(e) => set({ name: e.target.value })} autoFocus /></label>
        <label>{t.email}<input dir="ltr" value={form.email} onChange={(e) => set({ email: e.target.value })} /></label>
        <label>{t.url}<input dir="ltr" value={form.url} onChange={(e) => set({ url: e.target.value })} /></label>
        <div className="two-col">
          <label>{t.category}
            <select value={form.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></label>
          <label>{t.color}<input type="color" value={form.color} onChange={(e) => set({ color: e.target.value })} /></label>
        </div>
        <label>{t.note}<input value={form.note} onChange={(e) => set({ note: e.target.value })} /></label>
        <label className="check"><input type="checkbox" checked={form.needsLogin}
          onChange={(e) => set({ needsLogin: e.target.checked })} /> {t.needsLogin}</label>
        <div className="dialog-actions">
          {onDelete && <button className="ghost danger" onClick={onDelete}>{t.delete}</button>}
          {onClear && <button className="ghost" onClick={onClear}>{t.clearData}</button>}
          <span className="spacer" />
          <button className="ghost" onClick={onClose}>{t.cancel}</button>
          <button className="primary" disabled={!form.name.trim()}
            onClick={() => onSave({ ...form, url: normalizeUrl(form.url) })}>{t.save}</button>
        </div>
      </div>
    </div>
  );
}

function LinkRouter({ state, t, onOpen }: { state: AppState; t: typeof STRINGS.fa; onOpen: (a: Account, url: string) => void }) {
  const [link, setLink] = useState(''); const [accountId, setAccountId] = useState(state.accounts[0]?.id ?? '');
  if (!state.settings.linkMenu) return null;
  return (
    <section className="link-router">
      <b>{t.openInAccount}</b>
      <input dir="ltr" value={link} onChange={(e) => setLink(e.target.value)} placeholder={t.linkPlaceholder} />
      <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
        {state.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      <button className="primary small" disabled={!link.trim()} onClick={() => {
        const a = state.accounts.find((x) => x.id === accountId);
        if (a) onOpen(a, normalizeUrl(link));
      }}>{t.wake}</button>
    </section>
  );
}

function NotesStrip({ state, t, notify }: { state: AppState; t: typeof STRINGS.fa; notify: (m: string) => void }) {
  return (
    <section className="notes-strip">
      <h3>{t.notes}</h3>
      <div className="notes-row">
        {state.notes.filter((n) => n.pinned).slice(0, 5).map((n) => (
          <article key={n.id} className="note-card"><b>{n.title}</b><p>{n.body || '—'}</p>
            <button className="ghost small" onClick={async () => { await bridge.copyText(n.body); notify(t.copied); }}>{t.copy}</button>
          </article>
        ))}
      </div>
    </section>
  );
}

function NotesView({ state, t, patch, notify }: {
  state: AppState; t: typeof STRINGS.fa;
  patch: (fn: (s: AppState) => AppState) => void; notify: (m: string) => void;
}) {
  const [editing, setEditing] = useState<Note | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const save = (n: Note) => patch((s) => ({
    ...s, notes: s.notes.some((x) => x.id === n.id)
      ? s.notes.map((x) => x.id === n.id ? { ...n, updatedAt: Date.now() } : x)
      : [...s.notes, { ...n, updatedAt: Date.now() }],
  }));
  return (
    <section className="page">
      <div className="dash-head"><h2>{t.notes}</h2>
        <div className="dash-actions">
          <button className="ghost" onClick={() => setEditing({ id: uid(), title: '', body: '', pinned: false, kind: 'note', updatedAt: Date.now() })}>{t.addNote}</button>
          <button className="ghost" onClick={() => setEditing({ id: uid(), title: '', body: '{text}', pinned: false, kind: 'template', updatedAt: Date.now() })}>{t.addTemplate}</button>
        </div></div>
      <div className="grid">
        {[...state.notes].sort((a, b) => Number(b.pinned) - Number(a.pinned)).map((n) => (
          <article key={n.id} className="card note-full">
            <header><b>{n.title || t.notes}</b>{n.pinned && <span className="status open">{t.pinned}</span>}</header>
            <p className="pre">{n.body}</p>
            {n.kind === 'template' && templateVariables(n.body).map((v) => (
              <label key={v}>{v}<input value={values[`${n.id}:${v}`] ?? ''}
                onChange={(e) => setValues({ ...values, [`${n.id}:${v}`]: e.target.value })} /></label>
            ))}
            <footer>
              <button className="primary small" onClick={async () => {
                const vars = Object.fromEntries(templateVariables(n.body).map((v) => [v, values[`${n.id}:${v}`] ?? '']));
                await bridge.copyText(fillTemplate(n.body, vars)); notify(t.copied);
              }}>{t.copy}</button>
              <button className="ghost small" onClick={async () => {
                const vars = Object.fromEntries(templateVariables(n.body).map((v) => [v, values[`${n.id}:${v}`] ?? '']));
                const ok = await bridge.pasteToActiveAccount(fillTemplate(n.body, vars));
                notify(ok ? t.pasteActive : t.copied);
                if (!ok) await bridge.copyText(fillTemplate(n.body, vars));
              }}>{t.pasteActive}</button>
              <button className="ghost small" onClick={() => save({ ...n, pinned: !n.pinned })}>{t.pinned}</button>
              <button className="ghost small" onClick={() => setEditing(n)}>{t.edit}</button>
              <button className="ghost small danger" onClick={() =>
                patch((s) => ({ ...s, notes: s.notes.filter((x) => x.id !== n.id) }))}>{t.delete}</button>
            </footer>
          </article>
        ))}
      </div>
      {editing && (
        <div className="modal" role="dialog" aria-modal="true"><div className="dialog">
          <h2>{t.edit}</h2>
          <label>{t.name}<input value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></label>
          <label>{t.note}<textarea rows={8} value={editing.body}
            onChange={(e) => setEditing({ ...editing, body: e.target.value })} /></label>
          <div className="dialog-actions"><span className="spacer" />
            <button className="ghost" onClick={() => setEditing(null)}>{t.cancel}</button>
            <button className="primary" onClick={() => { save(editing); setEditing(null); }}>{t.save}</button>
          </div>
        </div></div>
      )}
    </section>
  );
}

function Launcher({ state, t, onClose, onOpen, onCommand }: {
  state: AppState; t: typeof STRINGS.fa; onClose: () => void;
  onOpen: (a: Account) => void; onCommand: (c: string) => void;
}) {
  const [q, setQ] = useState('');
  const accounts = state.accounts.filter((a) => `${a.name} ${a.email}`.toLowerCase().includes(q.toLowerCase()));
  const commands = [
    ['settings', t.settings], ['notes', t.notes], ['tile', t.tile],
    ['sleep-all', t.sleepAll], ['lock', t.lock],
  ].filter(([, label]) => label.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="modal top" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="launcher" onClick={(e) => e.stopPropagation()}>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.launcherHint}
          onKeyDown={(e) => { if (e.key === 'Enter' && accounts[0]) onOpen(accounts[0]); }} />
        {accounts.map((a) => (
          <button key={a.id} className="launcher-item" onClick={() => onOpen(a)}>
            <img className="favicon" src={faviconOf(a.url)} alt="" width={26} height={26} />
            <span><b>{a.name}</b><small dir="ltr">{a.email}</small></span>
          </button>
        ))}
        {commands.map(([cmd, label]) => (
          <button key={cmd} className="launcher-item" onClick={() => onCommand(cmd)}><span>{label}</span></button>
        ))}
      </div>
    </div>
  );
}

function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button role="switch" aria-checked={value} aria-label={label}
    className={`switch ${value ? 'on' : ''}`} onClick={() => onChange(!value)} />;
}

function SettingsView({ state, t, patch, patchSettings, notify, sleepAll }: {
  state: AppState; t: typeof STRINGS.fa;
  patch: (fn: (s: AppState) => AppState) => void;
  patchSettings: (p: Partial<Settings>) => void;
  notify: (m: string) => void; sleepAll: () => Promise<void>;
}) {
  const s = state.settings;
  const [section, setSection] = useState('general');
  const [q, setQ] = useState('');
  const [pin, setPin] = useState('');
  const sections: [string, string][] = [
    ['general', t.general], ['appearance', t.appearance], ['accounts', t.accountsWindows],
    ['performance', t.performance], ['security', t.security], ['notifications', t.notifications],
    ['downloads', t.downloads], ['shortcuts', t.shortcuts], ['backup', t.backup],
  ];
  const Row = ({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) => {
    if (q && !`${title} ${desc ?? ''}`.toLowerCase().includes(q.toLowerCase())) return null;
    return <div className="setting-row"><div><b>{title}</b>{desc && <p>{desc}</p>}</div>
      <div className="control">{children}</div></div>;
  };
  const select = (value: string, options: [string, string][], onChange: (v: string) => void) => (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );

  return (
    <section className="settings-page">
      <nav className="settings-nav">
        {sections.map(([id, label]) => (
          <button key={id} className={section === id ? 'active' : ''} onClick={() => setSection(id)}>{label}</button>
        ))}
      </nav>
      <div className="settings-body">
        <div className="dash-head"><h2>{sections.find(([id]) => id === section)?.[1]}</h2>
          <span className="saved">● {t.saved}</span></div>
        <input className="search-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.searchSettings} />

        {section === 'general' && <div className="settings-card">
          <Row title="شروع خودکار با ویندوز / Start with Windows">
            <Toggle label="startup" value={s.startup} onChange={async (v) => {
              patchSettings({ startup: v });
              if (bridge.isTauri()) {
                const mod = await import('@tauri-apps/plugin-autostart');
                if (v) await mod.enable(); else await mod.disable();
              }
            }} /></Row>
          <Row title="ماندن در System Tray"><Toggle label="tray" value={s.tray} onChange={(v) => patchSettings({ tray: v })} /></Row>
          <Row title="بازیابی جلسه قبلی"><Toggle label="restore" value={s.restoreSession} onChange={(v) => patchSettings({ restoreSession: v })} /></Row>
          <Row title="صفحه شروع">{select(s.startPage, [['last-workspace', 'آخرین فضای کاری'], ['accounts', t.accounts], ['empty', 'خالی']],
            (v) => patchSettings({ startPage: v }))}</Row>
          <Row title="بررسی خودکار به‌روزرسانی"><Toggle label="updates" value={s.checkUpdates} onChange={(v) => patchSettings({ checkUpdates: v })} /></Row>
          <Row title={t.updateCheck}><button className="ghost" onClick={async () => {
            const u = await bridge.checkForUpdate();
            notify(u && u.tag !== 'v0.1.0' ? `${t.updateFound}: ${u.tag}` : t.updateNone);
          }}>{t.updateCheck}</button></Row>
        </div>}

        {section === 'appearance' && <div className="settings-card">
          <Row title="زبان / Language">{select(s.language, [['fa', 'فارسی'], ['en', 'English']],
            (v) => patchSettings({ language: v as Settings['language'] }))}</Row>
          <Row title="تم">{select(s.theme, [['dark', 'تیره'], ['light', 'روشن'], ['system', 'هماهنگ با ویندوز']],
            (v) => patchSettings({ theme: v as Settings['theme'] }))}</Row>
          <Row title="رنگ تاکیدی"><div className="swatches">
            {['#2dd4bf', '#60a5fa', '#a78bfa', '#fbbf24', '#fb7185'].map((c) => (
              <button key={c} aria-label={c} className={`swatch ${s.accent === c ? 'active' : ''}`}
                style={{ background: c }} onClick={() => patchSettings({ accent: c })} />
            ))}</div></Row>
          <Row title="اندازه متن"><input type="range" min={90} max={120} value={s.fontScale}
            onChange={(e) => patchSettings({ fontScale: Number(e.target.value) })} />
            <span>{s.fontScale}%</span></Row>
          <Row title="جمع شدن خودکار سایدبار"><Toggle label="collapse" value={s.collapseSidebar}
            onChange={(v) => patchSettings({ collapseSidebar: v })} /></Row>
        </div>}

        {section === 'accounts' && <div className="settings-card">
          <Row title="رفتار باز کردن اکانت">{select(s.openMode,
            [['separate-window', 'پنجره مستقل'], ['focus-existing', 'جلو آوردن پنجره موجود']],
            (v) => patchSettings({ openMode: v }))}</Row>
          <Row title="چیدمان پیش‌فرض">{select(s.defaultLayout,
            [['single', '۱ اکانت'], ['two', '۲ اکانت'], ['four', '۴ اکانت']],
            (v) => patchSettings({ defaultLayout: v as Settings['defaultLayout'] }))}</Row>
          <Row title="جلو آوردن پنجره موجود"><Toggle label="focus" value={s.focusExisting}
            onChange={(v) => patchSettings({ focusExisting: v })} /></Row>
          <Row title="حاشیه رنگی پنجره"><Toggle label="border" value={s.colorBorder}
            onChange={(v) => patchSettings({ colorBorder: v })} /></Row>
          <Row title="لینک‌های خارجی">{select(s.externalLinks,
            [['same-account', 'داخل همان اکانت'], ['system-browser', 'مرورگر پیش‌فرض'], ['ask', 'هر بار بپرس']],
            (v) => patchSettings({ externalLinks: v }))}</Row>
          <Row title="باز کردن لینک در اکانت دیگر"><Toggle label="link" value={s.linkMenu}
            onChange={(v) => patchSettings({ linkMenu: v })} /></Row>
          <Row title={t.category}>
            <div className="inline-list">
              {state.categories.map((c) => (
                <span key={c.id} className="pill">{c.name}
                  <button aria-label={`${t.edit} ${c.name}`} onClick={() => {
                    const name = prompt(t.edit, c.name); if (!name) return;
                    patch((st) => ({ ...st, categories: st.categories.map((x) => x.id === c.id ? { ...x, name } : x) }));
                  }}>✎</button>
                  <button aria-label={`${t.delete} ${c.name}`} onClick={() =>
                    patch((st) => ({ ...st, categories: st.categories.filter((x) => x.id !== c.id) }))}>×</button>
                </span>
              ))}
            </div></Row>
        </div>}

        {section === 'performance' && <div className="settings-card">
          <Row title="نمایش مصرف رم"><Toggle label="ram" value={s.showRam} onChange={(v) => patchSettings({ showRam: v })} /></Row>
          <Row title="خواب خودکار اکانت بیکار">{select(String(s.sleepAfterMinutes),
            [['0', 'خاموش'], ['15', '۱۵ دقیقه'], ['30', '۳۰ دقیقه'], ['60', '۱ ساعت']],
            (v) => patchSettings({ sleepAfterMinutes: Number(v) }))}</Row>
          <Row title="خواب هنگام کمبود رم"><Toggle label="lowram" value={s.sleepLowRam}
            onChange={(v) => patchSettings({ sleepLowRam: v })} /></Row>
          <Row title="بی‌صدا کردن پس‌زمینه"><Toggle label="mute" value={s.muteBackground}
            onChange={(v) => patchSettings({ muteBackground: v })} /></Row>
          <Row title="بودجه رم (مگابایت)"><input type="number" min={512} step={256} value={s.ramBudgetMb}
            onChange={(e) => patchSettings({ ramBudgetMb: Number(e.target.value) })} /></Row>
          <Row title={t.sleepAll}><button className="ghost" onClick={() => void sleepAll()}>{t.sleepAll}</button></Row>
          <Row title={t.closeAll}><button className="ghost danger" onClick={() => void sleepAll()}>{t.closeAll}</button></Row>
        </div>}

        {section === 'security' && <div className="settings-card">
          <Row title="قفل پین" desc="پیش‌فرض خاموش است"><Toggle label="pin" value={s.pinEnabled}
            onChange={(v) => patchSettings({ pinEnabled: v })} /></Row>
          {s.pinEnabled && <Row title="پین برنامه">
            <input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="••••" />
            <button className="primary small" onClick={async () => {
              if (pin.length < 4) { notify('PIN ≥ 4'); return; }
              const hash = await bridge.hashPin(pin);
              patchSettings({ pinHash: hash ?? pin }); setPin(''); notify(t.saved);
            }}>{t.save}</button></Row>}
          <Row title="قفل خودکار">{select(String(s.autoLockMinutes),
            [['0', 'خاموش'], ['5', '۵ دقیقه'], ['15', '۱۵ دقیقه'], ['30', '۳۰ دقیقه']],
            (v) => patchSettings({ autoLockMinutes: Number(v) }))}</Row>
          <Row title="هشدار نیاز به ورود مجدد"><Toggle label="session" value={s.sessionAlert}
            onChange={(v) => patchSettings({ sessionAlert: v })} /></Row>
          <Row title={t.clearData}>
            <select id="clear-select">{state.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
            <button className="ghost danger" onClick={async () => {
              const id = (document.getElementById('clear-select') as HTMLSelectElement)?.value;
              if (id) { await bridge.clearAccountData(id); notify(t.clearData); }
            }}>{t.clearData}</button></Row>
        </div>}

        {section === 'notifications' && <div className="settings-card">
          <Row title="نشان اعلان"><Toggle label="badges" value={s.badges} onChange={(v) => patchSettings({ badges: v })} /></Row>
          <Row title="اعلان ویندوز"><Toggle label="win" value={s.windowsNotifications}
            onChange={(v) => patchSettings({ windowsNotifications: v })} /></Row>
          <Row title="صدای اعلان"><Toggle label="sound" value={s.notificationSound}
            onChange={(v) => patchSettings({ notificationSound: v })} /></Row>
          <Row title="حالت سکوت">{select(s.quietHours,
            [['off', 'خاموش'], ['23-7', '۲۳ تا ۷'], ['22-8', '۲۲ تا ۸'], ['focus', 'حالت تمرکز']],
            (v) => patchSettings({ quietHours: v }))}</Row>
        </div>}

        {section === 'downloads' && <div className="settings-card">
          <Row title="پوشه دانلود"><input dir="ltr" value={s.downloadFolder}
            placeholder="Downloads\\MultiAcc"
            onChange={(e) => patchSettings({ downloadFolder: e.target.value })} /></Row>
          <Row title="پوشه جدا برای هر اکانت"><Toggle label="separate" value={s.separateDownloads}
            onChange={(v) => patchSettings({ separateDownloads: v })} /></Row>
          <Row title="پرسیدن محل ذخیره"><Toggle label="ask" value={s.askDownload}
            onChange={(v) => patchSettings({ askDownload: v })} /></Row>
          <Row title={t.downloads}><span className="muted">
            {state.downloads.length ? state.downloads.slice(0, 5).map((d) => d.fileName).join('، ') : '—'}
          </span></Row>
        </div>}

        {section === 'shortcuts' && <div className="settings-card">
          {[['جابه‌جایی بین اکانت‌ها', 'Ctrl + 1…9'], [t.launcher, 'Ctrl + K'],
            [t.lock, 'Ctrl + Shift + L'], [t.focus, 'Ctrl + Shift + F'], [t.notes, 'Ctrl + Shift + N']]
            .map(([label, keys]) => (
              <Row key={keys} title={label}><span className="kbd" dir="ltr">{keys}</span></Row>
            ))}
        </div>}

        {section === 'backup' && <div className="settings-card">
          <Row title={t.exportBackup} desc="بدون نشست لاگین و کوکی">
            <button className="primary small" onClick={() => {
              const { openAccountIds: _open, ...rest } = state;
              const blob = new Blob([JSON.stringify({ app: 'MultiAcc', version: 1, state: rest }, null, 2)],
                { type: 'application/json' });
              const a = document.createElement('a');
              a.href = URL.createObjectURL(blob); a.download = 'multiacc-backup.json'; a.click();
              URL.revokeObjectURL(a.href); notify(t.exportBackup);
            }}>{t.exportBackup}</button></Row>
          <Row title={t.importBackup}>
            <input type="file" accept=".json" onChange={async (e) => {
              const file = e.target.files?.[0]; if (!file) return;
              try {
                const data = JSON.parse(await file.text());
                if (data.app !== 'MultiAcc') throw new Error('invalid');
                patch(() => ({ ...DEFAULT_STATE, ...data.state, openAccountIds: [] }));
                notify(t.importBackup);
              } catch { notify('Invalid backup file'); }
            }} /></Row>
          <Row title="پشتیبان‌گیری خودکار">{select(s.autoBackup,
            [['off', 'خاموش'], ['weekly', 'هفتگی'], ['monthly', 'ماهانه']],
            (v) => patchSettings({ autoBackup: v }))}</Row>
          <Row title={t.resetSettings}>
            <button className="ghost danger" onClick={() =>
              patchSettings(structuredClone(DEFAULT_STATE.settings))}>{t.resetSettings}</button></Row>
        </div>}
      </div>
    </section>
  );
}
