/** One of the page's own reads: landing, kept from the last that landed because those since have failed, or never landed. */
export type Read = { kind: 'fresh' } | { kind: 'kept'; at: number } | { kind: 'never' };

export interface Reads {
  list: Read;
  runs: Readonly<Record<string, Read>>;
  people: Readonly<Record<string, Read>>;
}

export type ReadKey = 'list' | `runs.${string}` | `people.${string}`;

const FRESH: Read = { kind: 'fresh' };
const CUE_STAYS_MS = 60_000;

export const readOf = (reads: Reads, key: ReadKey): Read => {
  if (key === 'list') return reads.list;
  const dot = key.indexOf('.');

  return (key.startsWith('runs') ? reads.runs : reads.people)[key.slice(dot + 1)] ?? FRESH;
};

/** Until when a read knows what has happened, or null where it knows nothing. */
export const knownUntil = (read: Read, now: Date): number | null =>
  read.kind === 'never' ? null : read.kind === 'kept' ? read.at : now.getTime();

/** A cue says how old it is once its last read is over a minute old; the list and a count say it at once. */
export const cueAsOf = (read: Read, now: Date): number | null =>
  read.kind === 'kept' && now.getTime() - read.at > CUE_STAYS_MS ? read.at : null;

export const keptAt = (read: Read): number | null => (read.kind === 'kept' ? read.at : null);

export function landed(reads: Reads, key: ReadKey): Reads {
  if (key === 'list') return { ...reads, list: FRESH };
  const part = key.startsWith('runs') ? 'runs' : 'people';
  const id = key.slice(key.indexOf('.') + 1);

  return { ...reads, [part]: { ...reads[part], [id]: FRESH } };
}

export function lost(
  reads: Reads,
  ids: readonly string[],
  last: { list: number; runs: number; people: number },
): Reads {
  const keep = (part: 'runs' | 'people') =>
    Object.fromEntries(
      ids.map((id) => {
        const read = readOf(reads, `${part}.${id}`);

        return [id, read.kind === 'fresh' ? ({ kind: 'kept', at: last[part] } as const) : read];
      }),
    );

  return {
    list: reads.list.kind === 'fresh' ? { kind: 'kept', at: last.list } : reads.list,
    runs: { ...reads.runs, ...keep('runs') },
    people: { ...reads.people, ...keep('people') },
  };
}

export type Order = 'together' | 'listFirst' | 'cuesFirst';

const SOON = 900;
const EACH = 1500;

export interface Answer {
  key: ReadKey;
  after: number;
}

/** A pull and Try again ask for the list, and for each event under way on the page its programme and its guests' figures, where the reader has them: one request each. */
export function answersOf(
  ids: readonly string[],
  can: { runs: boolean; guests: boolean },
  order: Order,
): Answer[] {
  const of = (part: 'runs' | 'people', from: number) =>
    ids.map((id, index): Answer => ({
      key: `${part}.${id}`,
      after: order === 'together' ? SOON : from + index * EACH,
    }));
  const runs = can.runs ? of('runs', order === 'cuesFirst' ? SOON : 4000) : [];
  const people = can.guests ? of('people', order === 'cuesFirst' ? 4000 : 7000) : [];

  return [{ key: 'list', after: order === 'cuesFirst' ? 7000 : SOON }, ...runs, ...people];
}
