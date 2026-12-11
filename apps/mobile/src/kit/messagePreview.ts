import type { GuestMessagePreview, LanguageFrom, PickableGuest } from '@soirely/api-client';
import { type Who, hasTokens, hasTypedBraces, messageSegments } from '@soirely/domain';

import { whoKey } from './guestMessages.ts';

export interface PreviewPerson {
  id: string;
  name: string;
  language: string;
}

/** Who To reaches, from Choose guests' list and each audience's match, by its whoKey. */
export type Reach = Partial<Record<string, readonly string[]>>;

/** Preview as's people: those To reaches, A to Z, without anyone the preview found is no longer a guest; null until both lists are read. */
export function peopleInTo(
  guests: readonly PickableGuest[] | null,
  reach: Reach,
  to: Who,
  gone: readonly string[],
  locale: string,
): PreviewPerson[] | null {
  const ids =
    to.kind === 'all'
      ? guests?.map((guest) => guest.id)
      : to.kind === 'chosen'
        ? to.ids
        : reach[whoKey(to)];
  if (ids == null) return null;

  return peopleAmong(guests, ids, gone, locale);
}

/** Preview as's people among the guests: those with one of `ids`, A to Z, without anyone gone; null until the guests are read. */
export function peopleAmong(
  guests: readonly PickableGuest[] | null,
  ids: readonly string[],
  gone: readonly string[],
  locale: string,
): PreviewPerson[] | null {
  if (guests == null) return null;

  return guests
    .filter((guest) => ids.includes(guest.id) && !gone.includes(guest.id))
    .map(({ id, name, language }) => ({ id, name, language }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));
}

export type PreviewLoad =
  { kind: 'filling' } | { kind: 'failed' } | { kind: 'filled'; preview: GuestMessagePreview };

export interface Previewing {
  who: string;
  load: PreviewLoad;
  /** The status line's two names, until the host picks someone or closes the preview. */
  goneSaid: { name: string; next: string } | null;
  /** The guest the host asked for, once the preview has moved on from them by itself: every later 404 names them (sc-124548). */
  askedFor: string | null;
}

/** Opening it keeps whoever was last previewed while they are still in To; otherwise the first, A to Z. */
export function previewOpens(
  was: Previewing | null,
  people: readonly PreviewPerson[],
): Previewing | null {
  const first = people[0];
  if (first == null) return null;
  const kept = people.some((person) => person.id === was?.who);

  return {
    who: kept && was != null ? was.who : first.id,
    load: { kind: 'filling' },
    goneSaid: null,
    askedFor: null,
  };
}

export function previewChosen(now: Previewing, who: string): Previewing {
  if (who === now.who && now.load.kind !== 'failed')
    return { ...now, goneSaid: null, askedFor: null };

  return { who, load: { kind: 'filling' }, goneSaid: null, askedFor: null };
}

export function previewRetried(now: Previewing): Previewing {
  return { ...now, load: { kind: 'filling' }, askedFor: null };
}

/** The offline band has gone, by its Try again or by itself: a preview that failed is filled in again for the same person (sc-124562). */
export function previewBandGone(now: Previewing): Previewing {
  return now.load.kind === 'failed' ? previewRetried(now) : now;
}

export type PreviewAnswer =
  { kind: 'filled'; preview: GuestMessagePreview } | { kind: 'gone' } | { kind: 'failed' };

export type PreviewAfter =
  | { kind: 'shown'; previewing: Previewing; gone: string | null }
  | { kind: 'nobodyLeft'; name: string; gone: string };

/** The API's answer for whoever is shown: their page, the next person A to Z for a 404, or nobody left to preview it as; a 404 names the guest the host asked for. */
export function previewAnswered(
  now: Previewing,
  people: readonly PreviewPerson[],
  answer: PreviewAnswer,
): PreviewAfter {
  if (answer.kind !== 'gone')
    return {
      kind: 'shown',
      previewing: {
        ...now,
        load: answer.kind === 'filled' ? answer : { kind: 'failed' },
      },
      gone: null,
    };

  const them = people.find((person) => person.id === now.who);
  const next = people.find((person) => person.id !== now.who);
  const name = now.askedFor ?? them?.name ?? '';

  if (next == null) return { kind: 'nobodyLeft', name, gone: now.who };

  return {
    kind: 'shown',
    previewing: {
      who: next.id,
      load: { kind: 'filling' },
      goneSaid: { name, next: next.name },
      askedFor: name,
    },
    gone: now.who,
  };
}

export type PreviewLine =
  | { key: 'greetedAsName'; name: string }
  | { key: 'greetedAsGreetAs'; greetAs: string }
  | { key: `languageFrom.${LanguageFrom}` }
  | { key: 'onlyOurs' | 'typedBraces' | 'nothingToFill' };

/** The lines under the preview, in sc-3960's order, as the web gives them. */
export function previewLines(wire: string, preview: GuestMessagePreview): PreviewLine[] {
  const segments = messageSegments(wire);
  const { guest } = preview;
  const greets = segments.some((part) => part.kind === 'token' && part.token === 'greeting');

  return [
    ...(greets
      ? [
          guest.greetAs == null
            ? { key: 'greetedAsName' as const, name: guest.name }
            : { key: 'greetedAsGreetAs' as const, greetAs: guest.greetAs },
        ]
      : []),
    { key: `languageFrom.${guest.languageFrom}` as const },
    { key: 'onlyOurs' as const },
    ...(hasTypedBraces(segments) ? [{ key: 'typedBraces' as const }] : []),
    ...(hasTokens(segments) ? [] : [{ key: 'nothingToFill' as const }]),
  ];
}
