import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  type Catalogue,
  bareNumbers,
  cityContextFamilies,
  emptyMessages,
  keyParity,
  load,
  loosePunctuation,
  pluralFamilies,
  slotParity,
  wordDrift,
} from './catalogues.ts';
import {
  LOCALES,
  NUMBER_CATALOGUES,
  ROOT,
  SHARED_WORDS,
  SURFACES,
  type SlotSyntax,
  type WordCopy,
} from './surfaces.ts';

/**
 * Every surface, the same four checks.
 *
 * Driven from the SURFACES registry rather than written per app, so adding a
 * surface adds its checks — the failure mode being a new client that quietly
 * has no parity guard at all.
 */
describe.each(SURFACES.map((s) => [s.name, s] as const))('%s', (_name, surface) => {
  it('has a catalogue for every declared locale', () => {
    const missing = LOCALES.filter(
      (locale) => !existsSync(join(ROOT, surface.catalogues, surface.file(locale))),
    );

    // A declared locale with no catalogue renders raw key paths to anybody who
    // selects it — which looks like text, and is not.
    expect(missing, `no catalogue for: ${missing.join(', ')}`).toEqual([]);
  });

  it('has the same keys in every locale', () => {
    const { missing, extra } = keyParity(surface);

    expect(
      missing.map((m) => `${m.locale}: ${m.key}`),
      'present in en and missing here — renders as its own key path',
    ).toEqual([]);

    expect(
      extra.map((m) => `${m.locale}: ${m.key}`),
      'here and not in en — either a typo or a key English forgot',
    ).toEqual([]);
  });

  it('writes each key once', () => {
    const lines = (text: string) =>
      text
        .trim()
        .split('\n')
        .map((line) => line.trim());

    for (const locale of LOCALES) {
      const written = readFileSync(join(ROOT, surface.catalogues, surface.file(locale)), 'utf8');

      // JSON.parse keeps a repeated key's last value, so the file then differs from what it parses to.
      expect(lines(written), `${locale}: a key written twice`).toEqual(
        lines(JSON.stringify(load(surface, locale), null, 2)),
      );
    }
  });

  it('has no empty messages', () => {
    expect(
      emptyMessages(surface).map((m) => `${m.locale}: ${m.key}`),
      'an empty message renders as nothing, which reads as a layout bug',
    ).toEqual([]);
  });

  it('uses the same interpolation slots for a key in every locale', () => {
    expect(
      slotParity(surface).map(
        (m) => `${m.locale}: ${m.key} has [${m.actual}], en has [${m.expected}]`,
      ),
    ).toEqual([]);
  });

  it('has complete plural families', () => {
    expect(
      pluralFamilies(surface).map((p) => `${p.locale}: ${p.present} has no ${p.missing}`),
    ).toEqual([]);
  });

  it('has every article context for a city line', () => {
    expect(
      cityContextFamilies(surface).map((p) => `${p.locale}: ${p.present} has no ${p.missing}`),
    ).toEqual([]);
  });
});

describe.each(NUMBER_CATALOGUES.map((catalogue) => [catalogue.name, catalogue] as const))(
  '%s',
  (_name, catalogue) => {
    it('writes every number with its language’s format, never as bare digits', () => {
      expect(
        bareNumbers(catalogue).map((bare) => `${bare.locale}: ${bare.key} writes ${bare.slot}`),
        'a count, cap or total reads «1000000» where French writes « 1 000 000 » (sc-15361)',
      ).toEqual([]);
    });
  },
);

describe.each(NUMBER_CATALOGUES.map((catalogue) => [catalogue.name, catalogue] as const))(
  '%s',
  (name, catalogue) => {
    it('keeps a no-break space before French : ; ? ! » and after «', () => {
      expect(
        loosePunctuation(catalogue).map(
          (loose) =>
            `${name}: ${loose.key} has ${loose.space} ${loose.mark === '«' ? 'after' : 'before'} ${loose.mark}`,
        ),
        'swap the space for U+00A0 (docs/i18n/fr.md); a new SMS body goes in SMS_BODIES instead, and keeps its plain space',
      ).toEqual([]);
    });
  },
);

describe.each(SHARED_WORDS.map((shared) => [shared.what, shared] as const))(
  '%s',
  (_what, shared) => {
    it('read the same on every surface that keeps a copy', () => {
      expect(
        wordDrift(shared.copies).map(
          (drift) => `${drift.locale}: ${drift.word} reads ${JSON.stringify(drift.readings)}`,
        ),
        'change the word in every copy, or one surface lets through what another refuses',
      ).toEqual([]);
    });
  },
);

/**
 * The checks themselves, against catalogues built to be wrong.
 *
 * A guard nobody has watched fail is a guard nobody should trust — and three
 * of these four have shipped as real bugs on this product.
 */
describe('the checks catch what they are for', () => {
  const surfaceFor = (dir: string) => ({
    name: 'fixture',
    catalogues: dir,
    file: (locale: string) => `${locale}.json`,
    sources: [],
  });

  it('notices a key missing from one locale, and names it', () => {
    const { missing } = keyParity(surfaceFor('packages/i18n-lint/src/__fixtures__/missing-key'));

    expect(missing).toEqual([{ locale: 'fr', key: 'greeting' }]);
  });

  it('allows a plural form the locale has and English does not, and no other', () => {
    const surface = surfaceFor('packages/i18n-lint/src/__fixtures__/own-plural-form');

    expect(keyParity(surface)).toEqual({
      missing: [],
      extra: [
        { locale: 'fr', key: 'guests_few' },
        { locale: 'pt', key: 'greeting_many' },
      ],
    });
    expect(slotParity(surface)).toEqual([
      { locale: 'fr', key: 'guests_many', expected: ['count'], actual: ['total'] },
    ]);
  });

  it('notices a renamed interpolation slot', () => {
    const mismatches = slotParity(surfaceFor('packages/i18n-lint/src/__fixtures__/wrong-slot'));

    expect(mismatches).toEqual([
      { locale: 'fr', key: 'sendTo', expected: ['count'], actual: ['total'] },
    ]);
  });

  it('lets a plural form take the count English writes as a digit, and no other slot', () => {
    const mismatches = slotParity(
      surfaceFor('packages/i18n-lint/src/__fixtures__/one-takes-its-count'),
    );

    expect(mismatches).toEqual([
      { locale: 'fr', key: 'next_one', expected: ['date'], actual: ['count'] },
      { locale: 'fr', key: 'guest', expected: [], actual: ['count'] },
    ]);
  });

  it('notices a plural family with only one half', () => {
    const incomplete = pluralFamilies(
      surfaceFor('packages/i18n-lint/src/__fixtures__/half-plural'),
    );

    expect(incomplete).toEqual([
      { locale: 'fr', present: 'guests_one', missing: 'guests_other' },
      { locale: 'pt', present: 'hosts_other', missing: 'hosts_one' },
    ]);
  });

  it('notices a city line missing one article context, and names it', () => {
    const incomplete = cityContextFamilies(
      surfaceFor('packages/i18n-lint/src/__fixtures__/half-city-line'),
    );

    expect(incomplete).toEqual([
      { locale: 'fr', present: 'closedAt_elided', missing: 'closedAt_l' },
    ]);
  });

  it("notices a plural family missing a form the locale's rules ask for", () => {
    const incomplete = pluralFamilies(
      surfaceFor('packages/i18n-lint/src/__fixtures__/missing-many'),
    );

    expect(incomplete).toEqual([
      { locale: 'fr', present: 'guests_one', missing: 'guests_many' },
      { locale: 'fr', present: 'guests_other', missing: 'guests_many' },
    ]);
  });

  it('notices a shared word one copy reads differently, or lacks', () => {
    const copy = (name: string, under: string): WordCopy => ({
      name,
      catalogues: '',
      file: () => '',
      under,
    });
    const read = (from: WordCopy, locale: string): Catalogue =>
      from.name === 'web'
        ? { roles: { owner: 'Owner', coordinator: 'Coordinator' } }
        : locale === 'es'
          ? { 'seeded_role.owner': 'Dueño' }
          : { 'seeded_role.owner': 'Owner', 'seeded_role.coordinator': 'Coordinator' };

    expect(wordDrift([copy('web', 'roles'), copy('api', 'seeded_role')], read)).toEqual([
      { locale: 'es', word: 'coordinator', readings: { web: 'Coordinator', api: null } },
      { locale: 'es', word: 'owner', readings: { web: 'Owner', api: 'Dueño' } },
    ]);
  });

  it.each([
    [
      'i18next',
      '',
      [
        { locale: 'fr', key: 'guests_other', slot: '{{count}}' },
        { locale: 'fr', key: 'cap', slot: '{{most}}' },
      ],
    ],
    [
      'icu',
      'icu.',
      [
        { locale: 'es', key: 'waiting', slot: '#' },
        { locale: 'es', key: 'party', slot: '#' },
        { locale: 'es', key: 'expiry', slot: '{minutes, number}' },
      ],
    ],
    ['plain', 'plain.', [{ locale: 'pt', key: 'expiry', slot: '{minutes}' }]],
  ] as const)(
    'notices a number written as bare digits in a %s catalogue',
    (syntax, prefix, bare) => {
      const catalogue = {
        name: 'fixture',
        catalogues: 'packages/i18n-lint/src/__fixtures__/bare-number',
        file: (locale: string) => `${prefix}${locale}.json`,
        syntax: syntax as SlotSyntax,
      };

      expect(bareNumbers(catalogue)).toEqual(bare);
    },
  );

  describe('reads the spaces inside an ICU slot as ICU does', () => {
    const icu = {
      name: 'fixture',
      catalogues: '',
      file: () => '',
      syntax: 'icu' as const,
    };
    const fr =
      (message: string) =>
      (_: unknown, locale: string): Catalogue =>
        locale === 'fr' ? { late: message } : {};

    it.each([
      ['U+00A0', '\u00A0'],
      ['U+202F', '\u202F'],
    ])('refuses %s, which prints the style as text', (named, space) => {
      const plural = `{days, plural, one {{days, number,${space}::group-auto} jour} other {{days, number, ::group-auto} jours}}`;

      expect(bareNumbers(icu, fr(plural))).toEqual([
        { locale: 'fr', key: 'late', slot: `{days, number,${named}::group-auto}` },
      ]);
      expect(bareNumbers(icu, fr(`{seats, number,${space}::group-auto} places`))).toEqual([
        { locale: 'fr', key: 'late', slot: `{seats, number,${named}::group-auto}` },
      ]);
    });

    it.each([
      [
        'before the name',
        '{\u00A0days, number, ::group-auto}',
        '{U+00A0days, number, ::group-auto}',
      ],
      [
        'after the name',
        '{days\u00A0, number, ::group-auto}',
        '{daysU+00A0, number, ::group-auto}',
      ],
      ['before the type', '{days,\u00A0number, ::group-auto}', '{days,U+00A0number, ::group-auto}'],
      [
        'after the type',
        '{days, number\u00A0, ::group-auto}',
        '{days, numberU+00A0, ::group-auto}',
      ],
      [
        'after the style',
        '{days, number, ::group-auto\u00A0}',
        '{days, number, ::group-autoU+00A0}',
      ],
      [
        'in the head of a plural',
        '{days,\u00A0plural, one {un jour} other {des jours}}',
        '{days,U+00A0plural, one ',
      ],
    ])('refuses a no-break space %s', (_, message, slot) => {
      expect(bareNumbers(icu, fr(message))).toEqual([{ locale: 'fr', key: 'late', slot }]);
    });

    it('passes a no-break space in the words of a plural branch', () => {
      const plural =
        '{days, plural, one {\u00A0jour} other {{days, number, ::group-auto}\u00A0jours}}';

      expect(bareNumbers(icu, fr(plural))).toEqual([]);
    });

    it('passes an ordinary space, and a no-break one in the words', () => {
      expect(bareNumbers(icu, fr('Délai\u00A0: {days, number, ::group-auto}\u00A0jours'))).toEqual(
        [],
      );
    });
  });

  describe('notices a French mark with a space that breaks', () => {
    const catalogueOf = (catalogues: string, syntax: SlotSyntax) => ({
      name: 'fixture',
      catalogues,
      file: () => '',
      syntax,
    });
    const web = catalogueOf('apps/web/src/i18n/locales', 'i18next');
    const icu = catalogueOf('services/api/translations', 'icu');
    const fr =
      (messages: Catalogue) =>
      (_: unknown, locale: string): Catalogue =>
        locale === 'fr' ? messages : {};

    it.each([
      ['\u0020', 'U+0020'],
      ['\u202F', 'U+202F'],
      ['\u2009', 'U+2009'],
    ])('names a %s before a colon by its code point', (space, named) => {
      const found = loosePunctuation(
        web,
        fr({ seatingPrint: { tooDense: `Trop de tables${space}: imprimez en A3` } }),
      );

      expect(found).toEqual([{ key: 'seatingPrint.tooDense', space: named, mark: ':' }]);
    });

    it('checks ; ? ! » before and « after', () => {
      const found = loosePunctuation(
        web,
        fr({ a: 'Un ; deux', b: 'Prêt ?', c: 'Bravo !', d: '« Merci »', e: '«\u00A0Ok\u00A0»' }),
      );

      expect(found).toEqual([
        { key: 'a', space: 'U+0020', mark: ';' },
        { key: 'b', space: 'U+0020', mark: '?' },
        { key: 'c', space: 'U+0020', mark: '!' },
        { key: 'd', space: 'U+0020', mark: '»' },
        { key: 'd', space: 'U+0020', mark: '«' },
      ]);
    });

    it('passes a no-break space, and a colon with no space before it', () => {
      const found = loosePunctuation(
        web,
        fr({ a: 'Lien\u00A0: https://soirely.com', b: 'Début à 20:30\u00A0!' }),
      );

      expect(found).toEqual([]);
    });

    it("skips the API's SMS bodies, and nothing on a screen", () => {
      const sms = {
        sms: { stop_link: 'Ne plus recevoir de SMS : {link}' },
        'reminder.sms_body': 'Rappel : {event}',
        'cue_text.body': 'À vous : {cue}',
        'cue_texts.text_now': 'À vous : {cue}',
        'verification.text': 'Code : {code}',
        'verification.title': 'Code : {code}',
      };
      const smsFirst = { eventMessages: { smsFirst: 'Nous écrivons à ce numéro : il se termine' } };

      expect(loosePunctuation(icu, fr(sms))).toEqual([
        { key: 'verification.title', space: 'U+0020', mark: ':' },
      ]);
      expect(loosePunctuation(web, fr(smsFirst))).toEqual([
        { key: 'eventMessages.smsFirst', space: 'U+0020', mark: ':' },
      ]);
    });

    it('reads only the text, never the ICU or i18next syntax', () => {
      const found = loosePunctuation(
        icu,
        fr({
          skeleton: '{count, number, ::group-auto}\u00A0invités',
          plural: '{count, plural, one {# invité} other {# invités : {name}}}',
        }),
      );

      expect(found).toEqual([{ key: 'plural', space: 'U+0020', mark: ':' }]);
      expect(
        loosePunctuation(web, fr({ format: '{{count, number}}\u00A0invités\u00A0?' })),
      ).toEqual([]);
    });
  });

  it('notices an empty message', () => {
    const empty = emptyMessages(surfaceFor('packages/i18n-lint/src/__fixtures__/empty-message'));

    expect(empty).toEqual([{ locale: 'fr', key: 'greeting' }]);
  });
});
