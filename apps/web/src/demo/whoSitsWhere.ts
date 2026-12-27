import { type Item, type Party, type Plan, SW, say, sectionName } from './seating.ts';

export interface WhoLine {
  name: string;
  where: string;
  section: string;
  /** The host's full name, when this line is a companion with no name of their own. */
  host: string | null;
}

interface Seated extends WhoLine {
  party: string | null;
  place: string;
  seat: number;
}

function whereOf(item: Item, seat: number): string {
  return item.kind === 'row'
    ? say(SW.whoRowSeat, { label: item.label ?? item.name, n: seat })
    : item.name;
}

/** sc-5031: everyone Table lists names in a chair, a line each, in the guest list's order (CLDR collation of the reader's language). An unnamed companion is known by their chair's flag, tied to their host by the chair's party, and follows that party's host, or sits where the host's name would when the host has no chair; two of one host follow by place in natural order, then seat. */
export function whoSitsWhere(plan: Plan, parties: readonly Party[], locale: string): WhoLine[] {
  const byName = new Intl.Collator(locale);
  const byPlace = new Intl.Collator(locale, { numeric: true });
  const hostOf = new Map(parties.map((party) => [party.id, party.name]));
  const seated: Seated[] = plan.items.flatMap((item) =>
    item.chairs.flatMap((chair, index) => {
      if (chair.state !== 'taken' || chair.who == null) return [];
      const party = chair.party ?? null;

      return [
        {
          name: chair.who,
          where: whereOf(item, index + 1),
          section: item.sec == null ? '' : sectionName(plan, item),
          host: chair.unnamed === true && party != null ? (hostOf.get(party) ?? null) : null,
          party,
          place: item.name,
          seat: index + 1,
        },
      ];
    }),
  );
  const named = seated.filter((line) => line.host == null);
  const unnamed = seated.filter((line) => line.host != null);
  const companionsOf = (party: string | null) =>
    unnamed
      .filter((one) => one.party === party)
      .sort((a, b) => byPlace.compare(a.place, b.place) || a.seat - b.seat);
  const isHost = (line: Seated) => line.party != null && hostOf.get(line.party) === line.name;
  const hosted = new Set(named.filter(isHost).map((line) => line.party));
  const blocks = [
    ...named.map((line) => ({
      key: line.name,
      lines: [line, ...(isHost(line) ? companionsOf(line.party) : [])],
    })),
    ...[...new Set(unnamed.map((line) => line.party))]
      .filter((party) => !hosted.has(party))
      .map((party) => ({ key: hostOf.get(party!)!, lines: companionsOf(party) })),
  ];

  return blocks
    .sort((a, b) => byName.compare(a.key, b.key))
    .flatMap((block) => block.lines.map(strip));
}

function strip({ name, where, section, host }: Seated): WhoLine {
  return { name, where, section, host };
}

/** An estimate of a line's height in rows, for the demo's page breaks only: the name column holds about 44 average Latin characters of Instrument Sans 500 at 12px, fewer wide ones. The product measures the rendered rows instead. */
export function rowsOf(line: WhoLine): number {
  return Math.max(1, Math.ceil(line.name.length / NAME_CHARS));
}

const NAME_CHARS = 44;

/** The lines a page of each paper holds under the head and the column heads, above the foot. */
export const WHO_ROWS = { A4: 31, Letter: 28 } as const;

export function whoPages(lines: readonly WhoLine[], rows: number): WhoLine[][] {
  const pages: WhoLine[][] = [[]];
  let used = 0;

  for (const line of lines) {
    const height = rowsOf(line);

    if (used + height > rows && pages.at(-1)!.length > 0) {
      pages.push([]);
      used = 0;
    }
    pages.at(-1)!.push(line);
    used += height;
  }
  return pages;
}
