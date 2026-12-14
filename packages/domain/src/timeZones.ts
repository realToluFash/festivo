import { LOCALE_CODES } from './locales.ts';
import { zoneCity } from './regions.ts';

export interface ZoneRow {
  id: string;
  /** In the reader's language, from CLDR (sc-986); `ianaCity` is IANA's own spelling, which search also finds. */
  city: string;
  ianaCity?: string;
  /** tzdata's `backward` links to the zone (Calcutta, Zaporozhye, GB), which search finds. */
  aliases?: readonly string[];
  /** The one link that is a name the city once had, CLDR's own key for the zone (sc-1562). */
  formerName?: string | null;
  country: string;
  offset: string;
}

/** The account's zone as its card shows it: waiting while the list that names it is on its way (sc-27219). */
export type ZoneValue =
  { kind: 'unset' } | { kind: 'waiting' } | { kind: 'shown'; name: string; id: string | null };

/** With no row for the zone once the list has come or failed, IANA's city stands in, and an id that is only a city shows once. */
export function zoneValue(timezone: string | null, zones: readonly ZoneRow[] | null): ZoneValue {
  if (timezone == null) return { kind: 'unset' };

  const row = zones?.find((zone) => zone.id === timezone);
  if (row != null) return { kind: 'shown', name: zoneLabel(row), id: shownId(timezone) };
  if (zones == null) return { kind: 'waiting' };

  const city = zoneCity(timezone);

  return { kind: 'shown', name: city, id: city === timezone ? null : shownId(timezone) };
}

function shownId(timezone: string): string {
  return timezone.replace(/_/g, ' ');
}

/** "Lagos (UTC+01:00)", as Settings > Account labels every zone (sc-868). */
export function zoneLabel(zone: ZoneRow): string {
  return `${zone.city} (UTC${zone.offset})`;
}

/** Accents, case and the punctuation CLDR's cities carry (Saint-Jean, St. John’s) never decide a match. */
function folded(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[-.'’]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "utc+1", "+5:30" or "gmt−3" as a sign, hours and maybe minutes; null for any other text. */
function offsetQuery(
  query: string,
): { sign: string; hours: string; minutes: string | null } | null {
  const match = /^(?:utc|gmt)?([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(
    query.replace(/\s/g, '').replace(/\u2212/g, '-'),
  );
  if (match === null) return null;

  return { sign: match[1]!, hours: match[2]!.padStart(2, '0'), minutes: match[3] ?? null };
}

function ownNameMatches(zone: ZoneRow, wanted: string): boolean {
  return (
    [zone.city, zone.ianaCity ?? '', zone.country, zone.id.replace(/_/g, ' ')].some((text) =>
      folded(text).includes(wanted),
    ) || folded(zoneLabel(zone)).startsWith(wanted)
  );
}

/** An offset query matches by offset alone ("+5" the hour, "+5:30" exactly); text matches a label only from its start. */
export function matchingZones<Z extends ZoneRow>(zones: readonly Z[], query: string): Z[] {
  const wanted = folded(query);
  if (wanted === '') return [...zones];

  const offset = offsetQuery(query.toLowerCase().trim());
  if (offset !== null) {
    const prefix = `${offset.sign}${offset.hours}:${offset.minutes ?? ''}`;

    return zones.filter((zone) =>
      offset.minutes === null ? zone.offset.startsWith(prefix) : zone.offset === prefix,
    );
  }

  return zones.filter(
    (zone) =>
      ownNameMatches(zone, wanted) ||
      (zone.aliases ?? []).some((alias) => folded(alias).includes(wanted)),
  );
}

/** The former name a row was found by, to show as "was Calcutta"; null when its own name, country, offset or another alias matched. */
export function formerName(zone: ZoneRow, query: string): string | null {
  const wanted = folded(query);
  if (
    wanted === '' ||
    offsetQuery(query.toLowerCase().trim()) !== null ||
    ownNameMatches(zone, wanted)
  ) {
    return null;
  }

  const former = zone.formerName ?? null;

  return former !== null && folded(former).includes(wanted) ? former : null;
}

/** The zone a typed text names exactly, by its label or either spelling of its city; never by a former name. */
export function exactZone<Z extends ZoneRow>(zones: readonly Z[], typed: string): Z | null {
  const wanted = folded(typed);

  return (
    zones.find(
      (zone) =>
        folded(zoneLabel(zone)) === wanted ||
        folded(zone.city) === wanted ||
        folded(zone.ianaCity ?? '') === wanted,
    ) ?? null
  );
}

/** A row of the shared time zone list: Account's title, and its country, or "India · was Calcutta", as its line. */
export interface PickerZone {
  id: string;
  title: string;
  line: string | null;
}

/** How a line says the former name a row was found by, in the reader's language: `timeZone.was` and `timeZone.countryWas`. */
export interface FormerWords {
  was: (name: string) => string;
  countryWas: (country: string, name: string) => string;
}

function unnamed(id: string): ZoneRow {
  return { id, city: zoneCity(id), country: '', offset: '' };
}

/** The shared list's rows (sc-125903): Account's zones once `named` has come, A to Z by city in `language`, each named and found as Account's list does; until then every zone `offered`, as its city alone, found by its city and its identifier. Each `kept` zone the list lacks stays in it, in that order and first once named, as its city alone: the zone already held, so a changed choice can go back to it, and the one chosen. */
export function pickerZones(
  offered: readonly string[],
  named: readonly ZoneRow[] | null,
  kept: readonly string[],
  typed: string,
  language: string,
  words: FormerWords,
): PickerZone[] {
  const byId = new Map((named ?? []).map((zone) => [zone.id, zone]));
  // Once named, the list is Account's: the browser's own still lists Asia/Calcutta beside Asia/Kolkata. An empty answer names nothing.
  const base = byId.size === 0 ? offered : [...byId.keys()];
  const missing = [...new Set(kept)].filter((id) => id !== '' && !base.includes(id));
  const ids = [...missing, ...base];
  const order = new Intl.Collator(language, { sensitivity: 'base' });
  const zones = ids.map((id) => byId.get(id) ?? unnamed(id));
  const first = byId.size > 0 ? zones.filter((zone) => missing.includes(zone.id)) : [];
  const rest = zones
    .filter((zone) => !first.includes(zone))
    .sort((a, b) => order.compare(a.city, b.city));

  const listed = [...first, ...rest];
  const found = new Set(matchingZones(listed, typed));
  const wanted = offsetQuery(typed.toLowerCase().trim()) === null ? folded(typed) : null;
  // Account's search reads "America/New York"; this list has always found "America/New_York" too, though never Etc/GMT+5 by "+5".
  const shown = listed.filter(
    (zone) => found.has(zone) || (wanted != null && folded(zone.id).includes(wanted)),
  );

  return shown.map((zone) => {
    if (!byId.has(zone.id)) return { id: zone.id, title: zone.city, line: null };

    const was = formerName(zone, typed);
    const line =
      was == null
        ? zone.country
        : zone.country === ''
          ? words.was(was)
          : words.countryWas(zone.country, was);

    return { id: zone.id, title: zoneLabel(zone), line: line === '' ? null : line };
  });
}

/** The held zone as the closed field and General's summary name it: the row's title, or its city alone while the list is on its way or lacks it. */
export function pickerZoneTitle(held: string, named: readonly ZoneRow[] | null): string {
  const row = named?.find((zone) => zone.id === held);

  return row == null ? zoneCity(held) : zoneLabel(row);
}

/** The zone cities of each language, asked for once per language and kept (sc-120018). */
export interface ZoneCityBook<Z extends Pick<ZoneRow, 'id' | 'city'> = ZoneRow> {
  /** The cities in `language`, once they have arrived; null before. */
  known(language: string): ReadonlyMap<string, string> | null;
  /** The whole rows in `language`, as Account's list has them, once they have arrived; null before. */
  rows(language: string): readonly Z[] | null;
  /** Asks for the cities in `language`, once at a time; after a failed ask the next one asks again. */
  ask(language: string): Promise<ReadonlyMap<string, string>>;
  /** Settles once the cities in `language` have arrived, or failed, or after `waitMs`, whichever is first; never throws. */
  ready(language: string, waitMs: number): Promise<void>;
  /** The language a line naming a city is written in: `shown` once its cities are in, else the language the last line was written in, or any whose cities are in, else English, whose city IANA's id gives (sc-120018). */
  lineLanguage(shown: string): string;
}

export function zoneCityBook<Z extends Pick<ZoneRow, 'id' | 'city'>>(
  load: (language: string) => Promise<readonly Z[]>,
): ZoneCityBook<Z> {
  const asked = new Map<string, Promise<ReadonlyMap<string, string>>>();
  const known = new Map<string, ReadonlyMap<string, string>>();
  const rows = new Map<string, readonly Z[]>();
  let written = 'en';

  function ask(language: string): Promise<ReadonlyMap<string, string>> {
    const held = known.get(language);
    if (held != null) return Promise.resolve(held);
    const pending = asked.get(language);
    if (pending != null) return pending;
    const asking = load(language).then(
      (zones) => {
        const cities = new Map(zones.map((zone) => [zone.id, zone.city]));
        known.set(language, cities);
        rows.set(language, zones);
        asked.delete(language);

        return cities;
      },
      (failure: unknown) => {
        asked.delete(language);
        throw failure;
      },
    );
    asked.set(language, asking);

    return asking;
  }

  return {
    known: (language) => known.get(language) ?? null,
    rows: (language) => rows.get(language) ?? null,
    ask,
    lineLanguage(shown) {
      written = [shown, written, ...LOCALE_CODES].find((one) => known.has(one)) ?? 'en';

      return written;
    },
    async ready(language, waitMs) {
      let stop = () => {};
      await Promise.race([
        ask(language).catch(() => null),
        new Promise((done) => {
          const timer = setTimeout(done, waitMs);
          stop = () => clearTimeout(timer);
        }),
      ]);
      stop();
    },
  };
}
