import { describe, expect, it } from 'vitest';

import { startLanguage, startWords } from './startLanguage.ts';

const open = (path: string, search = '', chosen: string | null = null, browser: string[] = []) =>
  startLanguage({ path, search, chosen, browser });

describe('the language the start-up failure shows in (sc-162066)', () => {
  it('takes a lang Soirely offers from the address on the policy pages, over everything else', () => {
    expect(open('/terms', '?lang=fr', 'es', ['pt-BR'])).toBe('fr');
    expect(open('/privacy/', '?lang=pt', null, ['en-GB'])).toBe('pt');
    expect(open('/refund-policy', '?lang=es', 'fr', [])).toBe('es');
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
    expect(open('/', '', null, ['pt-BR'])).toBe('pt');
    expect(open('/', '', 'es_419', [])).toBe('es');
    expect(open('/terms', '?lang=FR-ca', null, [])).toBe('fr');
    expect(open('/', '', '', [''])).toBe('en');
  });
});

describe('the start-up failure’s words (sc-162066)', () => {
  it('are [l10n]’s, in all four languages', () => {
    expect(startWords('en')).toEqual({
      line: 'Soirely could not open. Check your connection, then try again.',
      tryAgain: 'Try again',
      trying: 'Trying again…',
    });
    expect(startWords('es')).toEqual({
      line: 'Soirely no se ha podido abrir. Compruebe su conexión y vuelva a intentarlo.',
      tryAgain: 'Reintentar',
      trying: 'Intentándolo de nuevo…',
    });
    expect(startWords('fr')).toEqual({
      line: 'Soirely n’a pas pu s’ouvrir. Vérifiez votre connexion, puis réessayez.',
      tryAgain: 'Réessayer',
      trying: 'Nouvelle tentative…',
    });
    expect(startWords('pt')).toEqual({
      line: 'Não foi possível abrir a Soirely. Verifique a ligação e tente novamente.',
      tryAgain: 'Tentar novamente',
      trying: 'A tentar novamente…',
    });
  });
});
