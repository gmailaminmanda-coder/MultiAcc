import { describe, expect, it } from 'vitest';
import { fillTemplate, hostOf, normalizeUrl, templateVariables } from './utils';

describe('utils', () => {
  it('normalizes urls', () => {
    expect(normalizeUrl('muse.ai')).toBe('https://muse.ai');
    expect(normalizeUrl('https://example.com')).toBe('https://example.com');
  });
  it('extracts host', () => {
    expect(hostOf('https://www.example.com/path')).toBe('example.com');
  });
  it('fills prompt templates', () => {
    expect(fillTemplate('Translate to {language}: {text}', { language: 'English', text: 'سلام' }))
      .toBe('Translate to English: سلام');
    expect(templateVariables('{a} {b} {a}')).toEqual(['a', 'b']);
  });
});
