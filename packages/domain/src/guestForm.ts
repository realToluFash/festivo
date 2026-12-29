import { visibleLength } from './visibleText.ts';
import type { Companion, Guest, GuestList, NewGuest, Violation } from '@soirely/api-client';

import { emailProblem } from './forms.ts';
import { GREET_AS_MAXIMUM, greetAsLength } from './messageTokens.ts';
import { nameKey } from './nameKey.ts';
import { phoneLengthProblem } from './phone.ts';

/** The API's Guest limits, which the form checks before sending. */
export const GUEST_NAME_MAXIMUM = 200;
export const COMPANIONS_MAXIMUM = 10;

/** `walkIn` reads in place of a reply for someone added at the door (sc-1454). */
export type ReplyWord = Guest['reply'] | Companion['state'] | 'walkIn';

/** Why a guest stays on the list: they arrived, or a companion did, since removing them erases their companions (sc-1454). Their own arrival wins. */
export function staysBecause(guest: Guest): 'arrived' | 'companionArrived' | null {
  if (guest.arrival != null) return 'arrived';
  if (guest.companions.some((one) => one.arrival != null)) return 'companionArrived';

  return null;
}

/** Not yet invited stands where the reply goes until somebody invites them (sc-3788). */
export function shownReply(guest: Guest): ReplyWord {
  if (guest.walkIn === true) return 'walkIn';

  return guest.invitation == null && guest.reply === 'noReply' ? 'notYetInvited' : guest.reply;
}

export function blank(name: string | null): boolean {
  return name == null || name.trim() === '';
}

/** A guest or a named companion with the same words, ignoring case and accents: "José Ávila" is "jose avila". */
export function isListed(guests: readonly Guest[], name: string): boolean {
  const wanted = nameKey(name);

  return guests.some(
    (one) =>
      nameKey(one.fullName) === wanted ||
      one.companions.some(
        (companion) => !blank(companion.fullName) && nameKey(companion.fullName ?? '') === wanted,
      ),
  );
}

export function nameLength(name: string): number {
  return visibleLength(name.trim());
}

export interface Typed {
  fullName: string;
  email: string;
  country: string;
  number: string;
  companions: readonly string[];
  /** The host's Language for them, null for Not set (sc-3790). */
  language: string | null;
  /** As typed (sc-3960); a form without the field leaves it out, and the guest keeps theirs. */
  greetAs?: string;
}

export type Problem =
  | 'blank'
  | 'tooLong'
  | 'emailShape'
  | 'phoneTooShort'
  | 'phoneTooLong'
  | 'noCountry'
  | 'greetAsTooLong'
  // A number of a length its country uses that the API still refuses, in the API's words.
  | { refused: string };

/** Field keys in the form's order: fullName, greetAs, email, mobile, then companion-0 and on. */
export type Problems = Readonly<Record<string, Problem>>;

export function problemsOf(typed: Typed): Problems {
  const found: Record<string, Problem> = {};

  if (typed.fullName.trim() === '') found.fullName = 'blank';
  else if (nameLength(typed.fullName) > GUEST_NAME_MAXIMUM) found.fullName = 'tooLong';
  if (emailProblem(typed.email) === 'shape') found.email = 'emailShape';
  const phone = phoneLengthProblem(typed.number, typed.country);
  if (phone === 'tooShort') found.mobile = 'phoneTooShort';
  else if (phone === 'tooLong') found.mobile = 'phoneTooLong';
  else if (phone === 'noCountry') found.mobile = 'noCountry';
  if (typed.greetAs != null && greetAsLength(typed.greetAs) > GREET_AS_MAXIMUM)
    found.greetAs = 'greetAsTooLong';
  typed.companions.forEach((name, at) => {
    if (nameLength(name) > GUEST_NAME_MAXIMUM) found[`companion-${at}`] = 'tooLong';
  });

  return found;
}

/** The server's refusals on the same fields, worded as the form words its own. */
export function violationProblems(violations: readonly Violation[], typed: Typed): Problems {
  const own = problemsOf(typed);
  const found: Record<string, Problem> = {};

  for (const one of violations) {
    const companion = /^companions\[(\d+)\]\.fullName$/u.exec(one.propertyPath);
    const key =
      companion != null
        ? `companion-${companion[1]}`
        : one.propertyPath === 'countryCode' || one.propertyPath.startsWith('mobile')
          ? 'mobile'
          : one.propertyPath;

    if (key === 'fullName') found.fullName = typed.fullName.trim() === '' ? 'blank' : 'tooLong';
    else if (key === 'email') found.email = 'emailShape';
    else if (key === 'mobile')
      found.mobile =
        one.propertyPath === 'countryCode' ? 'noCountry' : (own.mobile ?? { refused: one.message });
    else if (key === 'greetAs') found.greetAs = 'greetAsTooLong';
    else if (key.startsWith('companion-')) found[key] = 'tooLong';
  }

  return found;
}

export function firstProblem(problems: Problems, companions: number): string | null {
  const order = [
    'fullName',
    'greetAs',
    'email',
    'mobile',
    ...Array.from({ length: companions }, (_, at) => `companion-${at}`),
  ];

  return order.find((key) => problems[key] != null) ?? null;
}

export function newGuestOf(typed: Typed, allowDuplicate: boolean): NewGuest {
  const email = typed.email.trim();
  const number = typed.number.trim();

  return {
    fullName: typed.fullName.trim(),
    email: email === '' ? null : email,
    mobile: number === '' ? null : { countryCode: typed.country, number },
    companions: typed.companions.map((name) => ({
      fullName: name.trim() === '' ? null : name.trim(),
    })),
    language: typed.language,
    ...(typed.greetAs == null
      ? {}
      : { greetAs: typed.greetAs.trim() === '' ? null : typed.greetAs.trim() }),
    ...(allowDuplicate ? { allowDuplicate: true } : {}),
  };
}

/** The list with one more guest, counted as the header counts: guests and companions together. */
export function withGuest(list: GuestList, guest: Guest): GuestList {
  if (list.guests.some((one) => one.id === guest.id)) return list;

  return {
    ...list,
    guests: [...list.guests, guest],
    counts: {
      people: list.counts.people + 1 + guest.companions.length,
      guests: list.counts.guests + 1,
      companions: list.counts.companions + guest.companions.length,
    },
  };
}

/** Off the list with their companions (sc-3774), and where they stood, for Undo to put them back. */
export function withoutGuest(list: GuestList, id: string): { list: GuestList; at: number } {
  const at = list.guests.findIndex((one) => one.id === id);
  const guest = list.guests[at];

  if (guest == null) return { list, at };

  return {
    list: {
      ...list,
      guests: list.guests.filter((one) => one.id !== id),
      counts: {
        people: list.counts.people - 1 - guest.companions.length,
        guests: list.counts.guests - 1,
        companions: list.counts.companions - guest.companions.length,
      },
    },
    at,
  };
}

export function withGuestAt(list: GuestList, guest: Guest, at: number): GuestList {
  const added = withGuest(list, guest);

  if (added === list) return list;
  const others = list.guests;
  const place = Math.max(0, Math.min(at, others.length));

  return { ...added, guests: [...others.slice(0, place), guest, ...others.slice(place)] };
}

export const MOST_COMPANIONS = COMPANIONS_MAXIMUM;

/** Which places a new count keeps, by index, and how many unnamed ones it adds; refused with the places held when it would drop a name or an arrival. */
export type PlacesStep = { kept: number[]; added: number } | { refused: number; arrived: boolean };

/** sc-3779: more places adds unnamed ones at the end; fewer takes unnamed ones only, from the end. An arrived place is held like a named one (sc-1454). */
export function placesTo(
  names: readonly string[],
  places: number,
  arrived: readonly boolean[] = [],
): PlacesStep {
  const wanted = Math.max(0, Math.min(MOST_COMPANIONS, Math.trunc(places)));
  const all = names.map((_, at) => at);
  const held = (at: number) => !blank(names[at] ?? null) || arrived[at] === true;

  if (wanted >= names.length) return { kept: all, added: wanted - names.length };
  const holding = all.filter(held).length;
  if (wanted < holding)
    return { refused: holding, arrived: all.some((at) => arrived[at] === true) };
  let drop = names.length - wanted;
  const dropped = new Set<number>();

  for (let at = names.length - 1; at >= 0 && drop > 0; at -= 1) {
    if (!held(at)) {
      dropped.add(at);
      drop -= 1;
    }
  }

  return { kept: all.filter((at) => !dropped.has(at)), added: 0 };
}

export function namedCount(names: readonly (string | null)[]): number {
  return names.filter((name) => !blank(name)).length;
}

export function companionNameOrNull(companion: {
  fullName: string | null;
  erased?: boolean | undefined;
}): string | null {
  return companion.erased === true ? null : companion.fullName;
}
