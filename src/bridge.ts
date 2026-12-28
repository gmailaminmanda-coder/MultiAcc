import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { Account, AppState } from './types';
import { DEFAULT_STATE } from './types';

export const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T | null> {
  if (!isTauri()) return null;
  try { return await invoke<T>(cmd, args); } catch (e) { console.warn(cmd, e); return null; }
}

export async function loadState(): Promise<AppState> {
  const remote = await call<string>('load_state');
  if (remote) {
    try { return { ...DEFAULT_STATE, ...JSON.parse(remote) }; } catch { /* fall through */ }
  }
  try {
    const local = localStorage.getItem('multiacc-state');
    if (local) return { ...DEFAULT_STATE, ...JSON.parse(local) };
  } catch { /* ignore */ }
  return structuredClone(DEFAULT_STATE);
}

export async function saveState(state: AppState): Promise<void> {
  localStorage.setItem('multiacc-state', JSON.stringify(state));
  await call('save_state', { json: JSON.stringify(state) });
}

export const openAccountWindow = (a: Account, downloadFolder: string, separateDownloads: boolean) =>
  call<boolean>('open_account', {
    id: a.id, name: a.name, url: a.url, color: a.color,
    downloadFolder, separateDownloads,
  });

export const closeAccountWindow = (id: string) => call<boolean>('close_account', { id });
export const focusAccountWindow = (id: string) => call<boolean>('focus_account', { id });
export const listOpenAccounts = () => call<string[]>('list_open_accounts');
export const tileWindows = (layout: string, ids: string[]) => call<boolean>('tile_windows', { layout, ids });
export const clearAccountData = (id: string) => call<boolean>('clear_account_data', { id });
export const setMainWindowMode = (mode: 'normal' | 'mini' | 'focus') => call<boolean>('set_main_window_mode', { mode });
export const lockApp = () => call<boolean>('lock_app');
export const systemMemory = () => call<{ totalMb: number; usedMb: number; appMb: number }>('system_memory');
export const hashPin = (pin: string) => call<string>('hash_pin', { pin });
export const pasteToActiveAccount = (text: string) => call<boolean>('paste_to_active_account', { text });
export const openLinkInAccount = (a: Account, url: string, downloadFolder: string, separateDownloads: boolean) =>
  call<boolean>('open_account', { id: a.id, name: a.name, url, color: a.color, downloadFolder, separateDownloads });

export async function onBackendEvent(name: string, handler: (payload: unknown) => void) {
  if (!isTauri()) return () => {};
  return listen(name, (e) => handler(e.payload));
}

export async function copyText(text: string): Promise<void> {
  if (isTauri()) {
    try {
      const { writeText } = await import('@tauri-apps/plugin-clipboard-manager');
      await writeText(text); return;
    } catch { /* fall through */ }
  }
  await navigator.clipboard.writeText(text);
}

export async function checkForUpdate(): Promise<{ tag: string; url: string } | null> {
  try {
    const res = await fetch('https://api.github.com/repos/gmailaminmanda-coder/MultiAcc/releases/latest');
    if (!res.ok) return null;
    const data = await res.json();
    return { tag: data.tag_name ?? '', url: data.html_url ?? '' };
  } catch { return null; }
}
