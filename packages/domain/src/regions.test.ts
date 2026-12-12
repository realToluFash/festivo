import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  COUNTRY_CODES,
  CURRENCY_CODES,
  cityWords,
  countryChoices,
  countryName,
  currencyChoices,
  currencyLabel,
  heldFirstCurrencyChoices,
  deviceCountry,
  heldCurrencyLabel,
  deviceRegion,
  listedZoneCity,
  pickerZoneCity,
  timezoneLabel,
} from './regions.ts';

describe('regions', () => {
  it('lists every ISO country once', () => {
    expect(COUNTRY_CODES).toHaveLength(249);
    expect(new Set(COUNTRY_CODES).size).toBe(249);
    expect(COUNTRY_CODES).toContain('NG');
  });

  it("names each country in the reader's language", () => {
    const nigeria = countryChoices('fr').find((choice) => choice.code === 'NG');

    expect(nigeria?.name).toBe('Nigeria');
    expect(countryChoices('en').find((choice) => choice.code === 'DE')?.name).toBe('Germany');
  });

  it('sorts the countries as the language sorts, one list each time it is asked', () => {
    expect(countryChoices('fr')).toBe(countryChoices('fr'));
    const names = countryChoices('fr').map((choice) => choice.name);

    expect(names).toEqual([...names].sort(new Intl.Collator('fr').compare));
    expect(names.indexOf('Égypte')).toBeLessThan(names.indexOf('Espagne'));
  });

  it('labels a timezone by its city, then the identifier that is stored', () => {
    expect(timezoneLabel('Africa/Lagos')).toBe('Lagos · Africa/Lagos');
    expect(timezoneLabel('America/Argentina/Buenos_Aires')).toBe(
      'Buenos Aires · America/Argentina/Buenos_Aires',
    );
    expect(timezoneLabel('UTC')).toBe('UTC');
  });

  it("names the Organisation picker's zones by Account's city in Portuguese only", () => {
    const listed = new Map([
      ['America/New_York', 'Nova Iorque'],
      ['Asia/Qatar', 'Catar'],
    ]);

    expect(
      timezoneLabel('America/New_York', pickerZoneCity('America/New_York', 'pt', listed)),
    ).toBe('Nova Iorque · America/New_York');
    expect(pickerZoneCity('Asia/Qatar', 'pt-PT', listed)).toBe('Catar');
    expect(pickerZoneCity('Europe/Lisbon', 'pt', listed)).toBe('Lisbon');
    expect(pickerZoneCity('America/New_York', 'pt', null)).toBe('New York');
    expect(pickerZoneCity('America/New_York', 'es', listed)).toBe('New York');
  });

  it('labels a currency by its name, then its code', () => {
    expect(currencyLabel('NGN', 'en')).toBe('Nigerian Naira (NGN)');
    expect(currencyLabel('NGN', 'fr')).toBe('naira nigérian (NGN)');
  });

  it('starts on the country the device names, else the likeliest for its language', () => {
    expect(deviceCountry(['en-NG', 'en-GB'])).toBe('NG');
    expect(deviceCountry(['fr', 'pt-PT'])).toBe('PT');
    expect(deviceCountry(['pt'])).toBe('BR');
    expect(deviceCountry(['not a tag'])).toBeNull();
    expect(deviceCountry([])).toBeNull();
  });
});

describe("the device's country", () => {
  it("takes the phone's Region setting over its language's country", () => {
    expect(deviceRegion('NG', ['en-US'])).toBe('NG');
    expect(deviceRegion('gb', ['en-US'])).toBe('GB');
  });

  it("falls back to the language's country with no Region, or one the list does not offer", () => {
    expect(deviceRegion(null, ['en-US'])).toBe('US');
    expect(deviceRegion('XX', ['pt-BR'])).toBe('BR');
  });

  it('assumes no country when nothing names one', () => {
    expect(deviceRegion(null, ['es-419'])).toBeNull();
    expect(deviceRegion(null, [])).toBeNull();
  });
});

describe('currencies', () => {
  const retired = (code: string) => `${code} (no longer in use)`;

  it('offers the currencies in use today, and not the retired ones or the X-codes that are not money', () => {
    const offered = currencyChoices('NGN', 'en', retired).map(({ code }) => code);

    expect(offered).toContain('SLE');
    expect(offered).toContain('ZWG');
    expect(offered).toContain('XOF');
    for (const code of ['SLL', 'ZWL', 'HRK', 'XXX', 'XTS', 'XAU', 'XDR', 'BOV'])
      expect(offered).not.toContain(code);
  });

  it("opens an event's currency list on the event's own currency, named without its code", () => {
    const choices = heldFirstCurrencyChoices('GBP', 'en', 'No longer in use');

    expect(choices[0]).toEqual({ code: 'GBP', name: 'British Pound' });
    expect(choices[1]?.code).toBe('AFN');
    expect(choices.filter(({ code }) => code === 'GBP')).toHaveLength(1);
  });

  it('keeps a retired currency an event holds first, under its retired words and not its code again', () => {
    expect(heldFirstCurrencyChoices('HRK', 'en', 'No longer in use')[0]).toEqual({
      code: 'HRK',
      name: 'No longer in use',
    });
  });

  describe('on an engine that names SLE, ZWG, XCG and VED by their codes, as Chrome does', () => {
    const engineOf = Intl.DisplayNames.prototype.of;
    const unnamed = new Set(['SLE', 'ZWG', 'XCG', 'VED']);

    function engineNaming(name: (code: string) => string | undefined) {
      vi.spyOn(Intl.DisplayNames.prototype, 'of').mockImplementation(function (
        this: Intl.DisplayNames,
        code: string,
      ) {
        return name(code) ?? engineOf.call(this, code);
      });
    }

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('names every currency it offers, in each language', () => {
      engineNaming((code) => (unnamed.has(code) ? code : undefined));

      for (const locale of ['en', 'es', 'fr', 'pt'])
        for (const code of CURRENCY_CODES)
          expect(currencyLabel(code, locale), `${code} in ${locale}`).not.toBe(code);
    });

    it("names the four from CLDR in the reader's language", () => {
      engineNaming((code) => (unnamed.has(code) ? code : undefined));

      expect(['en', 'es', 'fr', 'pt'].map((locale) => currencyLabel('SLE', locale))).toEqual([
        'Sierra Leonean Leone (SLE)',
        'leona sierraleonesa (SLE)',
        'leone sierra-léonais (SLE)',
        'Leone de Serra Leoa (SLE)',
      ]);
      expect(['en', 'es', 'fr', 'pt'].map((locale) => currencyLabel('ZWG', locale))).toEqual([
        'Zimbabwean Gold (ZWG)',
        'oro zimbabuense (ZWG)',
        'or du Zimbabwe (ZWG)',
        'Ouro zimbabueano (ZWG)',
      ]);
      expect(['en', 'es', 'fr', 'pt-BR'].map((locale) => currencyLabel('XCG', locale))).toEqual([
        'Caribbean guilder (XCG)',
        'florín caribeño (XCG)',
        'florin caribéen (XCG)',
        'Florim do Caribe (XCG)',
      ]);
      for (const locale of ['en', 'es', 'fr', 'pt'])
        expect(currencyLabel('VED', locale), locale).toBe('Bolívar Soberano (VED)');
    });

    it('keeps the name the engine gives, for these four too once it knows them', () => {
      engineNaming((code) =>
        code === 'XCG' ? 'florim caribenho' : unnamed.has(code) ? code : undefined,
      );

      expect(currencyLabel('NGN', 'fr')).toBe('naira nigérian (NGN)');
      expect(currencyLabel('XCG', 'pt-PT')).toBe('florim caribenho (XCG)');
    });
  });

  it("sorts by the name in the reader's language", () => {
    const names = currencyChoices('NGN', 'fr', retired).map(({ name }) => name);

    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'fr')));
    expect(names).toContain('naira nigérian (NGN)');
  });

  it('puts a held currency that is no longer offered first, and offers it only while held', () => {
    expect(currencyChoices('SLL', 'en', retired)[0]).toEqual({
      code: 'SLL',
      name: 'SLL (no longer in use)',
    });
    expect(currencyChoices('SLE', 'en', retired).map(({ code }) => code)).not.toContain('SLL');
    expect(currencyChoices('', 'en', retired)).toHaveLength(CURRENCY_CODES.length);
  });

  it("shows an organisation's own currency, one no longer offered, and none", () => {
    expect(heldCurrencyLabel('NGN', 'en', retired)).toBe('Nigerian Naira (NGN)');
    expect(heldCurrencyLabel('XXX', 'en', retired)).toBe('XXX (no longer in use)');
    expect(heldCurrencyLabel('', 'en', retired)).toBe('');
  });

  it("lists exactly the codes the API's Regions::CURRENCIES accepts", () => {
    const source = readFileSync(
      new URL('../../../services/api/src/Domain/Organisation/Regions.php', import.meta.url),
      'utf8',
    );
    const constant = /CURRENCIES = \[([^\]]*)\]/.exec(source)?.[1] ?? '';

    expect(constant.match(/[A-Z]{3}/g)).toEqual([...CURRENCY_CODES]);
    expect(new Set(CURRENCY_CODES).size).toBe(CURRENCY_CODES.length);
  });
});

describe('the event zone’s city (sc-120018)', () => {
  const french = new Map([
    ['Europe/Lisbon', 'Lisbonne'],
    ['Europe/Brussels', 'Bruxelles'],
  ]);

  it('reads the city the time zone list gives in its language', () => {
    expect(listedZoneCity('Europe/Lisbon', french)).toBe('Lisbonne');
    expect(listedZoneCity('Europe/Brussels', french)).toBe('Bruxelles');
  });

  it('falls back to the id’s last part, underscores as spaces, never the whole id', () => {
    expect(listedZoneCity('America/Argentina/Buenos_Aires', french)).toBe('Buenos Aires');
    expect(listedZoneCity('Europe/Lisbon', null)).toBe('Lisbon');
    expect(listedZoneCity('Europe/Lisbon', new Map([['Europe/Lisbon', '']]))).toBe('Lisbon');
  });

  it('elides before a vowel, accented or not, and not before a consonant', () => {
    expect(cityWords('Amsterdam', 'fr', 'Europe/Amsterdam')).toEqual({
      city: 'Amsterdam',
      context: 'elided',
    });
    expect(cityWords('Ébène', 'fr', 'Indian/Mauritius')).toEqual({
      city: 'Ébène',
      context: 'elided',
    });
    expect(cityWords('Lisbonne', 'fr', 'Europe/Lisbon')).toEqual({ city: 'Lisbonne' });
    expect(cityWords('Yangon', 'fr', 'Asia/Yangon')).toEqual({ city: 'Yangon' });
    expect(cityWords('Yakutat', 'fr', 'America/Yakutat')).toEqual({ city: 'Yakutat' });
  });

  it('elides before a mute h, and keeps « de » before any other h', () => {
    for (const city of [
      'Helsinki',
      'Halifax',
      'Harare',
      'Hobart',
      'Honolulu',
      'Hébron',
      'Hermosillo',
    ]) {
      expect(cityWords(city, 'fr', 'Europe/Paris')).toEqual({ city, context: 'elided' });
    }
    for (const city of ['Hong Kong', 'Hô-Chi-Minh-Ville', 'Ho Chi Minh', 'Hovd', 'Havane']) {
      expect(cityWords(city, 'fr', 'Europe/Paris')).toEqual({ city });
    }
  });

  it('gives « du Caire » and « de la Barbade » the city without its article, and leaves any other « La » as it is', () => {
    expect(cityWords('Le Caire', 'fr', 'Africa/Cairo')).toEqual({ city: 'Caire', context: 'le' });
    expect(cityWords('Le Vatican', 'fr', 'Europe/Vatican')).toEqual({
      city: 'Vatican',
      context: 'le',
    });
    expect(cityWords('La Barbade', 'fr', 'America/Barbados')).toEqual({
      city: 'Barbade',
      context: 'la',
    });
    expect(cityWords('La Havane', 'fr', 'America/Havana')).toEqual({ city: 'La Havane' });
    expect(cityWords('La Réunion', 'fr', 'Indian/Reunion')).toEqual({ city: 'La Réunion' });
  });

  it('gives each zone [l10n] lists its article in French, by the zone (sc-124580)', () => {
    expect(cityWords('Belize', 'fr', 'America/Belize')).toEqual({ city: 'Belize', context: 'le' });
    expect(cityWords('Jamaïque', 'fr-CA', 'America/Jamaica')).toEqual({
      city: 'Jamaïque',
      context: 'la',
    });
    expect(cityWords('Île de Man', 'fr', 'Europe/Isle_of_Man')).toEqual({
      city: 'Île de Man',
      context: 'l',
    });
    expect(cityWords('Îles Canaries', 'fr', 'Atlantic/Canary')).toEqual({
      city: 'Îles Canaries',
      context: 'las',
    });
    expect(cityWords('Madère', 'fr', 'Atlantic/Madeira')).toEqual({ city: 'Madère' });
    expect(cityWords('Açores', 'en', 'Atlantic/Azores')).toEqual({ city: 'Açores' });
  });

  it('still reads « du » for a French city in « Le » that no zone lists, as the French guide has it', () => {
    expect(cityWords('Le Mans', 'fr', 'Europe/Paris')).toEqual({ city: 'Mans', context: 'le' });
    expect(cityWords('Le Mans', 'en', 'Europe/Paris')).toEqual({ city: 'Le Mans' });
  });

  it('gives each zone [l10n] lists its article in Portuguese, the city whole', () => {
    expect(cityWords('Cairo', 'pt', 'Africa/Cairo')).toEqual({ city: 'Cairo', context: 'le' });
    expect(cityWords('Vaticano', 'pt-PT', 'Europe/Vatican')).toEqual({
      city: 'Vaticano',
      context: 'le',
    });
    expect(cityWords('Madeira', 'pt', 'Atlantic/Madeira')).toEqual({
      city: 'Madeira',
      context: 'la',
    });
    expect(cityWords('Cidade do México', 'pt', 'America/Mexico_City')).toEqual({
      city: 'Cidade do México',
      context: 'la',
    });
    expect(cityWords('Açores', 'pt', 'Atlantic/Azores')).toEqual({
      city: 'Açores',
      context: 'los',
    });
    expect(cityWords('Faroé', 'pt', 'Atlantic/Faroe')).toEqual({
      city: 'Faroé',
      context: 'las',
    });
    expect(cityWords('Chatham', 'pt', 'Pacific/Chatham')).toEqual({
      city: 'Chatham',
      context: 'las',
    });
  });

  it('gives the five zones pt_PT names an article of their own (sc-122966)', () => {
    expect(cityWords('Ilha de Lord Howe', 'pt', 'Australia/Lord_Howe')).toEqual({
      city: 'Ilha de Lord Howe',
      context: 'la',
    });
    expect(cityWords('Ilha do Natal', 'pt', 'Indian/Christmas')).toEqual({
      city: 'Ilha do Natal',
      context: 'la',
    });
    expect(cityWords('Maurícia', 'pt', 'Indian/Mauritius')).toEqual({
      city: 'Maurícia',
      context: 'la',
    });
    expect(cityWords('Ilhas Pitcairn', 'pt', 'Pacific/Pitcairn')).toEqual({
      city: 'Ilhas Pitcairn',
      context: 'las',
    });
    expect(cityWords('Salvador', 'pt', 'America/El_Salvador')).toEqual({
      city: 'Salvador',
      context: 'le',
    });
    expect(cityWords('Amesterdão', 'pt', 'Europe/Amsterdam')).toEqual({ city: 'Amesterdão' });
  });

  it('reads « de » for every other zone in Portuguese, whatever the spelling', () => {
    expect(cityWords('Lisboa', 'pt', 'Europe/Lisbon')).toEqual({ city: 'Lisboa' });
    expect(cityWords('Londres', 'pt', 'Europe/London')).toEqual({ city: 'Londres' });
    expect(cityWords('Lagos', 'pt', 'Africa/Lagos')).toEqual({ city: 'Lagos' });
    expect(cityWords('Guadalupe', 'pt', 'America/Guadeloupe')).toEqual({ city: 'Guadalupe' });
  });

  it('keeps the article with the zone when its city is spelt another way', () => {
    expect(cityWords('Mónaco', 'pt-PT', 'Europe/Monaco')).toEqual({
      city: 'Mónaco',
      context: 'le',
    });
  });

  it('takes the city as it is in any other language', () => {
    expect(cityWords('Amsterdam', 'en', 'Europe/Amsterdam')).toEqual({ city: 'Amsterdam' });
    expect(cityWords('Le Caire', 'es', 'Africa/Cairo')).toEqual({ city: 'Le Caire' });
  });
});

describe('countryName', () => {
  it('names the country in the reader’s language', () => {
    expect(countryName('GB', 'en')).toBe('United Kingdom');
    expect(countryName('us', 'en')).toBe('United States');
    expect(countryName('GB', 'fr')).toBe('Royaume-Uni');
  });

  it('shows a code it cannot name as the settings hold it', () => {
    expect(countryName('not a code', 'en')).toBe('not a code');
  });
});
