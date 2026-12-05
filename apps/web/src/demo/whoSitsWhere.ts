import { type Item, type Plan, SW, say, sectionName } from './seating.ts';

export interface WhoLine {
  name: string;
  where: string;
  section: string;
  /** The host's full name, when this line is a companion with no name of their own. */
  host: string | null;
}

interface Seated extends WhoLine {
  place: string;
  seat: number;
}

const UNNAMED = new RegExp(`^${SW.guestOf.replace('{{name}}', '(.+)')}$`, 'u');

function whereOf(item: Item, seat: number): string {
  return item.kind === 'row'
    ? say(SW.whoRowSeat, { label: item.label ?? item.name, n: seat })
    : item.name;
}

/** sc-5031: everyone Table lists names in a chair, a line each, in the guest list's order (CLDR collation of the reader's language). An unnamed companion follows their host, or sits where the host's name would when the host has no chair; two of one host follow by place in natural order, then seat. */
export function whoSitsWhere(plan: Plan, locale: string): WhoLine[] {
  const byName = new Intl.Collator(locale);
  const byPlace = new Intl.Collator(locale, { numeric: true });
  const seated: Seated[] = plan.items.flatMap((item) =>
    item.chairs.flatMap((chair, index) => {
      if (chair.state !== 'taken' || chair.who == null) return [];
      const host = UNNAMED.exec(chair.who)?.[1] ?? null;

      return [
        {
          name: chair.who,
          where: whereOf(item, index + 1),
          section: item.sec == null ? '' : sectionName(plan, item),
          host,
          place: item.name,
          seat: index + 1,
        },
      ];
    }),
  );
  const named = seated.filter((line) => line.host == null);
  const unnamed = seated.filter((line) => line.host != null);
  const keys = new Set([...named.map((line) => line.name), ...unnamed.map((line) => line.host!)]);
  const lines: WhoLine[] = [];

  for (const key of [...keys].sort(byName.compare)) {
    for (const line of named.filter((one) => one.name === key)) lines.push(strip(line));
    unnamed
      .filter((one) => one.host === key)
      .sort((a, b) => byPlace.compare(a.place, b.place) || a.seat - b.seat)
      .forEach((line) => lines.push(strip(line)));
  }
  return lines;
}

function strip({ name, where, section, host }: Seated): WhoLine {
  return { name, where, section, host };
}

/** A line's height in rows: a long name wraps in its column rather than running into where they sit. */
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
