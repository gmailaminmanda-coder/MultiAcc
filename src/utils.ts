export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export function normalizeUrl(input: string): string {
  const value = input.trim();
  if (!value) return 'https://example.com';
  if (/^https?:\/\//i.test(value)) return value;
  return `https://${value}`;
}

export function hostOf(url: string): string {
  try { return new URL(normalizeUrl(url)).hostname.replace(/^www\./, ''); }
  catch { return url; }
}

export function faviconOf(url: string): string {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostOf(url))}&sz=64`;
}

export function fillTemplate(body: string, values: Record<string, string>): string {
  return body.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? `{${key}}`);
}

export function templateVariables(body: string): string[] {
  return [...new Set([...body.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))];
}

export function formatMb(mb: number | undefined, locale: string): string {
  if (mb === undefined) return '—';
  if (mb >= 1024) return `${(mb / 1024).toLocaleString(locale, { maximumFractionDigits: 1 })} GB`;
  return `${Math.round(mb).toLocaleString(locale)} MB`;
}
