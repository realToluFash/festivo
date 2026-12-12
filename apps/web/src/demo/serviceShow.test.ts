import { describe, expect, it } from 'vitest';
import enJson from '../i18n/locales/en.json';
import esJson from '../i18n/locales/es.json';
import frJson from '../i18n/locales/fr.json';
import ptJson from '../i18n/locales/pt.json';
import { SHOW_LANGS, SHOW_WORDS, showLangOf, showViews } from './serviceShow.ts';

const LOCALES = { en: enJson, es: esJson, fr: frJson, pt: ptJson };

describe('the Show switch', () => {
  it('offers the four in the product’s order with service.manage, and Plan and List without', () => {
    expect(showViews(true)).toEqual(['going', 'plan', 'list', 'team']);
    expect(showViews(false)).toEqual(['plan', 'list']);
  });

  it.each(SHOW_LANGS)('draws the product’s %s words', (lang) => {
    const room = LOCALES[lang].service.room;
    expect(SHOW_WORDS[lang]).toEqual({ show: room.show, ...room.view });
  });

  it('reads English for a language it does not draw', () => {
    expect(showLangOf('fr')).toBe('fr');
    expect(showLangOf('de')).toBe('en');
    expect(showLangOf(null)).toBe('en');
  });
});
