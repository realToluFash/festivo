import { describe, expect, it } from 'vitest';

import { EN, PT_LENGTH, offered, openingOf, startLanguage } from './startFailed.ts';

const open = (path: string, search = '', chosen: string | null = null, browser: string[] = []) =>
  startLanguage({ path, search, chosen, browser });

describe('the language the start-up failure shows in (sc-162066)', () => {
  it('takes a lang Soirely offers from the address on /terms and /privacy, over everything else', () => {
    expect(open('/terms', '?lang=fr', 'es', ['pt-BR'])).toBe('fr');
    expect(open('/privacy/', '?lang=pt', null, ['en-GB'])).toBe('pt');
  });

  it('ignores lang on any other page, and one Soirely does not offer', () => {
    expect(open('/sign-in', '?lang=fr', null, ['es-ES'])).toBe('es');
    expect(open('/terms', '?lang=de', 'pt', [])).toBe('pt');
  });

  it('then the language chosen in Soirely on this browser, then the browser’s', () => {
    expect(open('/', '', 'fr', ['es'])).toBe('fr');
    expect(open('/', '', null, ['de-DE', 'pt-BR', 'es'])).toBe('pt');
  });

  it('else English', () => {
    expect(open('/', '', null, ['de', 'ja'])).toBe('en');
    expect(open('/', '', 'xx', [])).toBe('en');
  });

  it('counts a regional variant as its language', () => {
    expect(offered('pt-BR')).toBe('pt');
    expect(offered('es_419')).toBe('es');
    expect(offered('FR-ca')).toBe('fr');
    expect(offered('')).toBeNull();
    expect(offered(null)).toBeNull();
  });
});

describe('the states the board draws', () => {
  it('opens on the message, in English', () => {
    expect(openingOf(null)).toMatchObject({ trying: false, again: false, words: EN, lang: 'en' });
  });

  it('holds Try again busy, with focus where the press left it', () => {
    expect(openingOf('trying')).toMatchObject({ trying: true, focused: true });
    expect(openingOf('pt-trying')).toMatchObject({ trying: true, words: PT_LENGTH, lang: 'pt' });
  });

  it('draws the length check in Portuguese, longer than the English line', () => {
    expect(PT_LENGTH.line.length).toBeGreaterThan(EN.line.length);
    expect(openingOf('pt').lang).toBe('pt');
  });

  it('writes no em dash', () => {
    for (const words of [EN, PT_LENGTH]) {
      expect(Object.values(words).join(' ')).not.toContain('—');
    }
  });
});
