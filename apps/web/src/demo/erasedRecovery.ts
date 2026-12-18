import { type EditStart, type Guest, type Values, valuesOf } from './guests.ts';

/** sc-188765: what another session did while Edit was open; the next Save is refused 409 guest_erased. */
export interface Elsewhere {
  erase: readonly string[];
  name?: string;
  greetAs?: string;
  /** Surviving companions renamed there, by place id. */
  renames?: Readonly<Record<string, string>>;
  /** Another companion erased before the next Save, refused and recovered the same way. */
  then?: Elsewhere;
}

export type Field =
  'name' | 'greetAs' | 'email' | 'mobile' | 'language' | 'needs' | 'group' | 'household';

export interface Recovered {
  values: Values;
  /** Fields both sessions changed to different values: the sc-3773 choices settle each. */
  differs: readonly Field[];
  /** Surviving places both sessions renamed differently: sc-3773's Companions row settles them. */
  renamed: readonly string[];
  dropped: boolean;
}

type Companion = Values['companions'][number];

export const FIELDS: readonly Field[] = [
  'name',
  'greetAs',
  'email',
  'mobile',
  'language',
  'needs',
  'group',
  'household',
];

export function fieldOf(values: Values, field: Field): string {
  if (field === 'mobile') return JSON.stringify([values.country, values.number]);
  return JSON.stringify(values[field] ?? null);
}

function withField(values: Values, from: Values, field: Field): Values {
  if (field === 'mobile') return { ...values, country: from.country, number: from.number };
  return { ...values, [field]: from[field] };
}

function placeOf(one: Companion | undefined): string {
  return JSON.stringify(one == null ? null : [one.name, one.needs ?? null]);
}

function needsOf(one: Companion | undefined): string {
  return JSON.stringify(one?.needs ?? null);
}

export function latestOf(guest: Guest, elsewhere: Elsewhere): Guest {
  const erase = new Set(elsewhere.erase);
  const renames = elsewhere.renames ?? {};

  return {
    ...guest,
    ...(elsewhere.name == null ? {} : { name: elsewhere.name }),
    ...(elsewhere.greetAs == null ? {} : { greetAs: elsewhere.greetAs }),
    companions: guest.companions.map((one) =>
      one.id != null && erase.has(one.id)
        ? { id: one.id, reply: one.reply, name: null, erased: true }
        : one.id != null && renames[one.id] != null
          ? { ...one, name: renames[one.id] ?? one.name }
          : one,
    ),
  };
}

/** The places from the latest guest, with the host's renames, removals and added places carried; nothing the draft did to a newly erased place survives. */
function placesOf(draft: Values, opened: Values, current: Values) {
  const mine = new Map(draft.companions.map((one) => [one.id, one]));
  const was = new Map(opened.companions.map((one) => [one.id, one]));
  let dropped = false;
  const kept: Companion[] = [];
  const renamed: string[] = [];

  for (const one of current.companions) {
    const drafted = mine.get(one.id);
    const before = was.get(one.id);

    if (one.erased === true) {
      if (before?.erased !== true && placeOf(drafted) !== placeOf(before)) dropped = true;
      kept.push(one);
    } else if (before != null && drafted == null) continue;
    else if (drafted != null && placeOf(drafted) !== placeOf(before)) {
      const named = drafted.name !== before?.name;
      const needed = needsOf(drafted) !== needsOf(before);

      if (one.id != null && named && one.name !== before?.name && drafted.name !== one.name)
        renamed.push(one.id);
      kept.push({
        ...one,
        ...(named ? { name: drafted.name } : {}),
        ...(needed && drafted.needs != null ? { needs: drafted.needs } : {}),
      });
    } else kept.push(one);
  }

  return {
    companions: [...kept, ...draft.companions.filter((one) => one.id == null)],
    renamed,
    dropped,
  };
}

/** sc-188765: the draft replayed onto the latest guest. A field the host left keeps the latest value; one only the host changed keeps theirs; one both changed differently is asked about. */
export function recoverDraft(draft: Values, opened: Values, current: Values): Recovered {
  let values: Values = current;
  const differs: Field[] = [];

  for (const field of FIELDS) {
    const mine = fieldOf(draft, field) !== fieldOf(opened, field);
    const theirs = fieldOf(current, field) !== fieldOf(opened, field);

    if (!mine) continue;
    if (theirs && fieldOf(draft, field) !== fieldOf(current, field)) differs.push(field);
    values = withField(values, draft, field);
  }

  const places = placesOf(draft, opened, current);

  return {
    values: { ...values, companions: places.companions },
    differs,
    renamed: places.renamed,
    dropped: places.dropped,
  };
}

/** Use theirs: the latest value for every field and renamed place asked about, the rest of the draft kept. */
export function theirsFor(
  values: Values,
  current: Values,
  fields: readonly Field[],
  renamed: readonly string[] = [],
): Values {
  const named = fields.reduce((next, field) => withField(next, current, field), values);
  const theirs = new Map(current.companions.map((one) => [one.id, one.name]));

  return {
    ...named,
    companions: named.companions.map((one) =>
      one.id != null && renamed.includes(one.id)
        ? { ...one, name: theirs.get(one.id) ?? one.name }
        : one,
    ),
  };
}

export type Refusal = { at: 'loading' } | { at: 'failed' } | { at: 'recovered'; dropped: boolean };

export interface Opening {
  base: Values;
  values: Values;
  elsewhere: Elsewhere | null;
  refusal: Refusal | null;
  differs: readonly Field[];
  renamed: readonly string[];
  latest: Values | null;
  latestGuest: Guest | null;
}

export function openingOf(guest: Guest, start: EditStart): Opening {
  const base = valuesOf(guest);
  const values = { ...base, ...start.values };
  const elsewhere = start.erasedElsewhere ?? null;
  const plain = {
    base,
    values,
    elsewhere,
    refusal: null,
    differs: [],
    renamed: [],
    latest: null,
    latestGuest: null,
  };

  if (elsewhere == null || start.refusedAt == null) return plain;
  if (start.refusedAt === 'failed') return { ...plain, refusal: { at: 'failed' } };
  const latestGuest = latestOf(guest, elsewhere);
  const latest = valuesOf(latestGuest);
  const got = recoverDraft(values, base, latest);

  return {
    base: latest,
    values: got.values,
    elsewhere: elsewhere.then ?? null,
    refusal: { at: 'recovered', dropped: got.dropped },
    differs: got.differs,
    renamed: got.renamed,
    latest,
    latestGuest,
  };
}
