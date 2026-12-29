import { describe, expect, it, vi } from 'vitest';

import {
  followNumberLocales,
  followPluralLocales,
  formattingLocale,
  languageChoices,
  listFormat,
  numberFormat,
  ownLanguageName,
  pluralLocale,
  unitFormat,
} from './locales.ts';

describe('numberFormat', () => {
  it.each([
    ['en', '1,200'],
    ['en-GB', '1,200'],
    ['es', '1200'],
    ['es-MX', '1200'],
    ['fr', '1\u202f200'],
    ['pt', '1200'],
    ['pt-BR', '1200'],
  ])('writes 1,200 in %s as the shown language does, whatever the region', (locale, written) => {
    expect(numberFormat(locale).format(1200)).toBe(written);
  });

  it("groups Portugal's way, a space from five digits", () => {
    expect(numberFormat('pt-BR').format(1_365_245)).toBe('1\u00a0365\u00a0245');
  });

  it('writes a unit as the copy does: the Room heading in US units', () => {
    expect(
      numberFormat('pt-BR', { style: 'unit', unit: 'foot', unitDisplay: 'short' }).format(1200),
    ).toBe('1200 ft');
  });
});

describe('unitFormat', () => {
  it.each([
    ['en', '4 secs'],
    ['en-US', '4 secs'],
    [null, '4 secs'],
  ])('writes a unit in British English for %s', (locale, written) => {
    expect(unitFormat(locale, { unit: 'second', unitDisplay: 'short' }).format(4)).toBe(written);
  });

  it('writes the shown language’s own unit, not the device region’s', () => {
    expect(unitFormat('fr-CA', { unit: 'second', unitDisplay: 'short' }).format(4)).toMatch(
      /^4\s?s$/u,
    );
  });
});

describe('listFormat', () => {
  it('joins English without the serial comma, as British copy does', () => {
    expect(
      listFormat('en', { type: 'conjunction' }).format(['members', 'billing', 'security']),
    ).toBe('members, billing and security');
    expect(listFormat('en', { type: 'disjunction' }).format(['Apple', 'Google', 'email'])).toBe(
      'Apple, Google or email',
    );
  });

  it.each([
    ['es', 'a, b y c'],
    ['fr', 'a, b et c'],
    ['pt', 'a, b e c'],
  ])('joins %s with its own word', (locale, joined) => {
    expect(listFormat(locale, { type: 'conjunction' }).format(['a', 'b', 'c'])).toBe(joined);
  });

  it('reads no locale as the default language', () => {
    expect(listFormat(undefined, { type: 'conjunction' }).format(['a', 'b', 'c'])).toBe(
      'a, b and c',
    );
  });
});

describe('languageChoices', () => {
  it("names each supported language in the reader's language, then once more in its own", () => {
    const french: Record<string, string> = {
      'languageNames.en': 'Anglais',
      'languageNames.es': 'Espagnol',
      'languageNames.fr': 'Français',
      'languageNames.pt': 'Portugais',
    };

    expect(languageChoices((key) => french[key] ?? key)).toEqual([
      { code: 'en', name: 'Anglais · English' },
      { code: 'es', name: 'Espagnol · Español' },
      { code: 'fr', name: 'Français' },
      { code: 'pt', name: 'Portugais · Português' },
    ]);
  });
});

describe('ownLanguageName', () => {
  it('names each language in itself, and nothing for a code Soirely does not offer', () => {
    expect(ownLanguageName('fr')).toBe('Français');
    expect(ownLanguageName('pt')).toBe('Português');
    expect(ownLanguageName('de')).toBeNull();
    expect(ownLanguageName(null)).toBeNull();
  });
});

describe('pluralLocale', () => {
  it('counts Portuguese by the European rule, where 0 takes the plural', () => {
    expect(pluralLocale('pt')).toBe('pt-PT');
    expect(new Intl.PluralRules(pluralLocale('pt')).select(0)).toBe('other');
    expect(new Intl.PluralRules(pluralLocale('pt')).select(1)).toBe('one');
  });

  it('leaves a locale with no regional rule as it is', () => {
    expect(pluralLocale('fr')).toBe('fr');
    expect(pluralLocale('en')).toBe('en');
  });
});

describe('followPluralLocales', () => {
  it('hands the resolver the plural tag in place of the bare language', () => {
    const asked: string[] = [];
    const resolver = {
      getRule(code: string): Intl.PluralRules {
        asked.push(code);
        return new Intl.PluralRules(code);
      },
    };

    followPluralLocales(resolver);
    resolver.getRule('pt');
    resolver.getRule('es');

    expect(asked).toEqual(['pt-PT', 'es']);
  });
});

describe('followNumberLocales', () => {
  const written = (lng: string, value: number, options: object = {}): string => {
    let number: ((lng: string | undefined, options: object) => (value: unknown) => string) | null =
      null;
    followNumberLocales({
      addCached(_name, format) {
        number = format;
      },
    });

    return number!(lng, options)(value);
  };

  it.each([
    ['en', '1,000', '10,000', '1,000,000'],
    ['es', '1000', '10.000', '1.000.000'],
    ['fr', '1\u202f000', '10\u202f000', '1\u202f000\u202f000'],
    ['pt', '1000', '10\u00a0000', '1\u00a0000\u00a0000'],
  ])('writes %s numbers the way CLDR writes them', (lng, thousand, tenThousand, million) => {
    expect([written(lng, 1000), written(lng, 10000), written(lng, 1000000)]).toEqual([
      thousand,
      tenThousand,
      million,
    ]);
  });

  it('writes a number under 1000 as it always read', () => {
    expect(written('fr', 999)).toBe('999');
  });

  it('groups a number whose sentence also names a unit or a currency', () => {
    expect(written('en', 1000000, { unit: 'Email, per message', count: 1000000 })).toBe(
      '1,000,000',
    );
    expect(written('en', 1000000, { currency: 'Email', count: 1000000 })).toBe('1,000,000');
  });

  it('hands Intl only the number options it knows, never the plural options beside them', () => {
    const Real = Intl.NumberFormat;
    const asked: unknown[] = [];
    vi.spyOn(Intl, 'NumberFormat').mockImplementation(function (
      locale?: string | string[],
      options?: Intl.NumberFormatOptions,
    ) {
      asked.push(options);

      return new Real(locale, options);
    } as typeof Intl.NumberFormat);
    try {
      written('fr', 1234, {
        count: 1234,
        ordinal: false,
        lng: 'fr',
        interpolationkey: 'count',
        maximumFractionDigits: 0,
      });
    } finally {
      vi.restoreAllMocks();
    }

    expect(asked).toEqual([{ maximumFractionDigits: 0 }]);
  });

  it('still writes a unit or a currency the format asks for', () => {
    expect(written('en', 3, { style: 'unit', unit: 'kilometer' })).toBe('3 km');
    expect(written('en', 3, { style: 'currency', currency: 'GBP' })).toBe('£3.00');
    expect(written('en', 0.25, { style: 'percent', unit: 'Email' })).toBe('25%');
  });
});

describe('formattingLocale', () => {
  it.each([
    ['en', 'en-GB', 'en-GB'],
    ['en', 'en-US', 'en-US'],
    ['pt', 'pt-BR', 'pt-BR'],
    ['pt', 'pt_PT', 'pt-PT'],
    ['es', 'es-MX', 'es-MX'],
    ['fr', 'fr-FR', 'fr-FR'],
  ])(
    'keeps the device region when the screen is in its language: %s on %s',
    (shown, device, tag) => {
      expect(formattingLocale(shown, device)).toBe(tag);
    },
  );

  it('writes a hand-picked language alone, never with the device region', () => {
    expect(formattingLocale('es', 'en-GB')).toBe('es');
  });

  it.each(['de-DE', 'fr-FR', 'es-MX', 'pt-PT', 'pt-BR'])(
    'writes English as en-GB when the device speaks %s',
    (device) => {
      expect(formattingLocale('en', device)).toBe('en-GB');
    },
  );

  it.each([null, undefined, '', 'en-!!', 'en', 'EN'])(
    'writes English as en-GB when the device names no English region: %j',
    (device) => {
      expect(formattingLocale('en', device)).toBe('en-GB');
    },
  );

  it.each([
    ['es', 'es'],
    ['fr', 'fr'],
    ['pt', 'pt'],
    ['es', null],
    ['fr', 'de-DE'],
  ])('leaves %s plain when the device names no region of it: %j', (shown, device) => {
    expect(formattingLocale(shown, device)).toBe(shown);
  });

  it('writes an en-GB date in British order and an en-US one in American order', () => {
    const day = { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' } as const;
    const moment = new Date('2026-10-24T06:30:00Z');

    expect(new Intl.DateTimeFormat(formattingLocale('en', 'en-GB'), day).format(moment)).toBe(
      'Saturday 24 Oct',
    );
    expect(new Intl.DateTimeFormat(formattingLocale('en', 'en-US'), day).format(moment)).toBe(
      'Saturday, Oct 24',
    );
    expect(new Intl.DateTimeFormat(formattingLocale('en', 'de-DE'), day).format(moment)).toBe(
      'Saturday 24 Oct',
    );
  });
});
