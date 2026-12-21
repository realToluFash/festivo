import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import { panelHeadOf } from '../assistant/panelHead.ts';
import { EVERY_AREA_BOARDS, everyAreaStart, frameInOf } from './everyAreaAssistant.ts';

const EVENT = 'Ada & Tunde’s wedding';

const tOf =
  (catalogue: object) =>
  (key: string, options: Record<string, string> = {}): string => {
    const found = key
      .split('.')
      .reduce<unknown>(
        (at, part) => (at as Record<string, unknown> | undefined)?.[part],
        catalogue,
      );
    if (typeof found !== 'string') return key;
    return found.replace(/\{\{(\w+)\}\}/gu, (_, name: string) => options[name] ?? '');
  };
const CATALOGUE = { es, fr, pt } as const;

describe('sc-199588: Assistant from every area of the sample wedding', () => {
  it('starts closed in the area the route opens, Overview at the base route', () => {
    expect(everyAreaStart('evt-wed-4', null, undefined)).toMatchObject({
      open: false,
      off: false,
      area: 'overview',
      titleIn: 'en',
    });
    expect(everyAreaStart('evt-wed-4', 'seating', 'pt')).toMatchObject({
      area: 'seating',
      titleIn: 'pt',
    });
  });

  it('is the sample wedding’s alone', () => {
    expect(everyAreaStart('evt-party-1', 'guests', undefined)).toBeNull();
  });

  it('reads ?lang= as one of the four frame languages, English otherwise', () => {
    expect(['es', 'fr', 'pt', 'de', undefined].map(frameInOf)).toEqual([
      'es',
      'fr',
      'pt',
      'en',
      'en',
    ]);
  });

  it('lists each of the seven areas closed and open, then in Portuguese', () => {
    const hrefs = EVERY_AREA_BOARDS.map(({ href }) => href);

    expect(hrefs.slice(0, 7)).toEqual([
      '/demo/events/evt-wed-4',
      '/demo/events/evt-wed-4?area=guests',
      '/demo/events/evt-wed-4?area=menu',
      '/demo/events/evt-wed-4?area=seating',
      '/demo/events/evt-wed-4?area=schedule',
      '/demo/events/evt-wed-4?area=people',
      '/demo/events/evt-wed-4?area=reports',
    ]);
    expect(hrefs).toContain('/demo/events/evt-wed-4?lang=pt');
    expect(hrefs).toContain('/demo/events/evt-wed-4?area=reports&lang=pt');
    expect(hrefs).toContain('/demo/events/evt-wed-4?area=guests&lang=es');
  });
});

describe('sc-199588: the panel’s head in the frame’s language', () => {
  it('keeps the demo’s English', () => {
    expect(panelHeadOf('en', String, EVENT, 'guests')).toEqual({
      title: 'Assistant',
      knows: `Knows: ${EVENT} › Guests`,
      close: 'Close the assistant',
    });
  });

  it.each([
    ['es', 'Asistente', `Conoce: ${EVENT} › Invitados`],
    ['fr', 'Assistant', `Connaît\u00a0: ${EVENT} › Invités`],
    ['pt', 'Assistente', `Conhece: ${EVENT} › Convidados`],
  ] as const)('names the area as the %s sidebar does', (lang, title, knows) => {
    const head = panelHeadOf(lang, tOf(CATALOGUE[lang]), EVENT, 'guests');

    expect(head.title).toBe(title);
    expect(head.knows).toBe(knows);
  });
});

describe('sc-199588: the titles in the frame’s language (qa #199975)', () => {
  it('names People’s title as the sidebar does', () => {
    const frame = readFileSync(join(import.meta.dirname, '../people/PeopleFrame.tsx'), 'utf8');

    expect(frame).toMatch(/const title = useFrameWord\(\)\('people'\);/);
    expect(frame).toMatch(/<PeopleTitle title=\{title\}/);
    expect(frame).not.toMatch(/>\s*People\s*<\/Title>/);
  });

  it('announces the landscape bell in the frame’s language, as the sidebar beside it', () => {
    const frame = readFileSync(join(import.meta.dirname, 'EventFrame.tsx'), 'utf8');
    const start = frame.indexOf("if (shell.layout === 'landscape') {");
    const landscape = frame.slice(start, frame.indexOf('\n  }\n', start));

    expect(start).toBeGreaterThan(-1);
    expect(frame).toMatch(/const frameI18n = useFrameI18n\(\);/);
    expect(landscape).toMatch(
      /const paneBell = \(\s*<I18nextProvider i18n=\{frameI18n\}>\s*<Bell [^>]*\/>\s*<\/I18nextProvider>\s*\);/,
    );
    expect(landscape.match(/<Bell /g)).toHaveLength(1);
    expect(landscape).toMatch(/\{paneBell\}/);
  });
});
