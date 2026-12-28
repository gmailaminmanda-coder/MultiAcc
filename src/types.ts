export type Language = 'fa' | 'en';
export type Theme = 'dark' | 'light' | 'system';
export type AccountStatus = 'open' | 'sleep' | 'closed' | 'needs-login';

export interface Account {
  id: string;
  name: string;
  email: string;
  url: string;
  categoryId: string;
  color: string;
  note: string;
  templateId?: string;
  badge: number;
  needsLogin: boolean;
  lastOpenedAt?: number;
  lastActiveAt?: number;
  ramMb?: number;
  muted?: boolean;
}

export interface Category { id: string; name: string; color: string; }
export interface Workspace {
  id: string; name: string; accountIds: string[];
  layout: 'single' | 'two' | 'four' | 'focus';
  positions?: Record<string, { x: number; y: number; width: number; height: number }>;
}
export interface Note {
  id: string; title: string; body: string; pinned: boolean;
  kind: 'note' | 'template'; updatedAt: number;
}
export interface Settings {
  language: Language; theme: Theme; accent: string; fontScale: number;
  startup: boolean; tray: boolean; restoreSession: boolean; startPage: string;
  checkUpdates: boolean; collapseSidebar: boolean; openMode: string;
  defaultLayout: 'single' | 'two' | 'four'; focusExisting: boolean;
  colorBorder: boolean; externalLinks: string; linkMenu: boolean;
  showRam: boolean; sleepAfterMinutes: number; sleepLowRam: boolean;
  muteBackground: boolean; ramBudgetMb: number;
  pinEnabled: boolean; pinHash: string; autoLockMinutes: number;
  sessionAlert: boolean; badges: boolean; windowsNotifications: boolean;
  notificationSound: boolean; quietHours: string;
  downloadFolder: string; separateDownloads: boolean; askDownload: boolean;
  autoBackup: string;
}
export interface AppState {
  version: 1;
  accounts: Account[]; categories: Category[]; workspaces: Workspace[];
  notes: Note[]; settings: Settings;
  openAccountIds: string[]; activeWorkspaceId: string;
  downloads: { id: string; accountId: string; fileName: string; path: string; at: number }[];
}
export interface SiteTemplate { id: string; name: string; url: string; color: string; icon: string; }

export const SITE_TEMPLATES: SiteTemplate[] = [
  { id: 'muse', name: 'Muse', url: 'https://muse.ai', color: '#2dd4bf', icon: 'M' },
  { id: 'chatgpt', name: 'ChatGPT', url: 'https://chatgpt.com', color: '#10a37f', icon: '◎' },
  { id: 'claude', name: 'Claude', url: 'https://claude.ai', color: '#d97757', icon: '✳' },
  { id: 'gemini', name: 'Gemini', url: 'https://gemini.google.com', color: '#60a5fa', icon: '✦' },
  { id: 'gmail', name: 'Gmail', url: 'https://mail.google.com', color: '#f59e0b', icon: '✉' },
  { id: 'github', name: 'GitHub', url: 'https://github.com', color: '#a78bfa', icon: '◉' },
  { id: 'custom', name: 'Custom site', url: 'https://example.com', color: '#94a3b8', icon: '↗' },
];

export const DEFAULT_STATE: AppState = {
  version: 1,
  accounts: [],
  categories: [
    { id: 'muse', name: 'Muse', color: '#2dd4bf' },
    { id: 'ai', name: 'AI', color: '#60a5fa' },
    { id: 'work', name: 'Work', color: '#f59e0b' },
  ],
  workspaces: [{ id: 'main', name: 'Main', accountIds: [], layout: 'two' }],
  notes: [
    { id: 'welcome', title: 'Shared note', body: '', pinned: true, kind: 'note', updatedAt: Date.now() },
    { id: 'translate', title: 'Translate', body: 'Translate this text to {language}:\n{text}', pinned: true, kind: 'template', updatedAt: Date.now() },
  ],
  settings: {
    language: 'fa', theme: 'dark', accent: '#2dd4bf', fontScale: 100,
    startup: false, tray: true, restoreSession: true, startPage: 'last-workspace',
    checkUpdates: true, collapseSidebar: true, openMode: 'separate-window',
    defaultLayout: 'two', focusExisting: true, colorBorder: true,
    externalLinks: 'same-account', linkMenu: true,
    showRam: true, sleepAfterMinutes: 15, sleepLowRam: true,
    muteBackground: true, ramBudgetMb: 2048,
    pinEnabled: false, pinHash: '', autoLockMinutes: 0, sessionAlert: true,
    badges: true, windowsNotifications: false, notificationSound: false,
    quietHours: 'off', downloadFolder: '', separateDownloads: true,
    askDownload: false, autoBackup: 'weekly',
  },
  openAccountIds: [], activeWorkspaceId: 'main', downloads: [],
};
