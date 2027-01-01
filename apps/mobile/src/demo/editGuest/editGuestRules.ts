import type { GuestDetails } from '@soirely/api-client';
import {
  accessNames,
  allergyNames,
  dietNames,
  formatPhone,
  needsInputOf,
  needsTypedOf,
  ownLanguageName,
  phoneE164,
  phoneFields,
} from '@soirely/domain';

import { ORG_COUNTRY } from '../addingGuests/addingGuestsRules.ts';
import type { Say } from '../addingGuests/addingGuestsWords.ts';
import {
  type CompanionDraft,
  type GuestDraft,
  chipsOf,
  companionWords,
} from '../addGuest/guestFormRules.ts';
import { type Guest, byName } from '../guestList/guestListRules.ts';
import { type Visit, guestsIn, relisted } from '../overviewStages/overviewStagesVisit.ts';
import { draftOf } from '../repeatingList/repeatingListRules.ts';

/** What two hosts can each have changed, in the form's order. A number goes with its country, and each list of needs with the words typed for its Other. */
export const COMPARED = [
  'fullName',
  'greetAs',
  'group',
  'email',
  'mobile',
  'language',
  'allergies',
  'diet',
  'access',
  'companions',
  'note',
] as const;
export type Compared = (typeof COMPARED)[number];

export function draftFrom(guest: GuestDetails): GuestDraft {
  const phone = guest.mobile == null ? null : phoneFields(guest.mobile);

  return {
    fullName: guest.fullName,
    greetAs: guest.greetAs ?? '',
    group: guest.group?.name ?? null,
    email: guest.email ?? '',
    country: phone?.country ?? ORG_COUNTRY,
    number: phone?.number ?? '',
    language: guest.language,
    needs: needsTypedOf(guest.needs),
    companions: draftOf(
      guest.companions.map((one, at) => ({
        key: at + 1,
        id: one.id,
        name: one.fullName ?? '',
        needs: needsTypedOf(one.needs),
      })),
    ),
  };
}

const OTHER = { allergies: 'otherAllergy', diet: 'otherDiet', access: 'otherAccess' } as const;
const isNeeds = (field: Compared): field is keyof typeof OTHER => field in OTHER;

const needsKept = (needs: GuestDraft['needs']) => {
  const kept = needsInputOf(needs);

  return {
    ...kept,
    allergies: [...kept.allergies].sort(),
    diet: [...kept.diet].sort(),
    access: [...kept.access].sort(),
  };
};

const companionKept = ({ id, name, needs }: CompanionDraft) => [
  id ?? null,
  name.trim(),
  needsKept(needs),
];

/** A field as a save would leave it, so that a space typed or a number written another way is no change. */
function savedAs(draft: GuestDraft, field: Compared): string {
  if (isNeeds(field)) {
    const kept = needsKept(draft.needs);

    return JSON.stringify([kept[field], kept[OTHER[field]]]);
  }
  if (field === 'mobile') {
    const typed = draft.number.trim();

    return typed === '' ? '' : (phoneE164(typed, draft.country) ?? `${draft.country} ${typed}`);
  }
  if (field === 'note') return draft.needs.note.trim();
  if (field === 'companions') return JSON.stringify(draft.companions.items.map(companionKept));

  return (draft[field] ?? '').trim();
}

export function sameIn(field: Compared, one: GuestDraft, other: GuestDraft): boolean {
  return savedAs(one, field) === savedAs(other, field);
}

export function sameGuest(one: GuestDraft, other: GuestDraft): boolean {
  return COMPARED.every((field) => sameIn(field, one, other));
}

export function withField(draft: GuestDraft, field: Compared, from: GuestDraft): GuestDraft {
  if (field === 'mobile') return { ...draft, country: from.country, number: from.number };
  if (field === 'note') return { ...draft, needs: { ...draft.needs, note: from.needs.note } };
  if (isNeeds(field)) {
    const other = OTHER[field];

    return {
      ...draft,
      needs: { ...draft.needs, [field]: from.needs[field], [other]: from.needs[other] },
    };
  }

  return { ...draft, [field]: from[field] };
}

export interface Conflict {
  field: Compared;
  /** The form as it stood, for the field's own value to come back from. */
  mine: GuestDraft;
  theirs: GuestDraft;
  chosen: boolean;
}

export interface Editing {
  /** The guest as last read, which a save has to match. */
  base: GuestDraft;
  draft: GuestDraft;
  conflicts: readonly Conflict[];
}

export function opened(guest: GuestDraft): Editing {
  return { base: guest, draft: guest, conflicts: [] };
}

/** A save refused because the guest had changed since it was read. What only one side changed stands; what both changed to different values is asked about, and only where this save is the one that differs. */
export function reconciled({ base, draft, conflicts }: Editing, theirs: GuestDraft): Editing {
  return COMPARED.reduce<Editing>(
    (next, field) => {
      if (sameIn(field, theirs, base)) return next;
      const others = next.conflicts.filter((one) => one.field !== field);
      if (sameIn(field, draft, base) || sameIn(field, draft, theirs))
        return { ...next, draft: withField(next.draft, field, theirs), conflicts: others };

      return { ...next, conflicts: [...others, { field, mine: draft, theirs, chosen: false }] };
    },
    { base: theirs, draft, conflicts },
  );
}

export type Side = 'mine' | 'theirs';

/** What stands in the form for a conflict, null while it is still to be chosen. Typing their value in chooses it. */
export function chosenOf({ field, theirs, chosen }: Conflict, draft: GuestDraft): Side | null {
  if (sameIn(field, draft, theirs)) return 'theirs';

  return chosen ? 'mine' : null;
}

export function unchosen({ conflicts, draft }: Editing): readonly Conflict[] {
  return conflicts.filter((one) => chosenOf(one, draft) == null);
}

function put(editing: Editing, next: Conflict, draft: GuestDraft): Editing {
  return {
    ...editing,
    draft,
    conflicts: editing.conflicts.map((one) => (one.field === next.field ? next : one)),
  };
}

/** Only the form changes: nothing is saved by choosing. */
export function chose(editing: Editing, field: Compared, side: Side): Editing {
  const conflict = editing.conflicts.find((one) => one.field === field);
  if (conflict == null) return editing;
  const { draft } = editing;
  if (side === 'mine') return put(editing, { ...conflict, chosen: true }, draft);

  return put(
    editing,
    { ...conflict, mine: draft, chosen: true },
    withField(draft, field, conflict.theirs),
  );
}

export function choseRest(editing: Editing, side: Side): Editing {
  return unchosen(editing).reduce((next, { field }) => chose(next, field, side), editing);
}

/** The choice is asked again, with this host's own value back in the field. */
export function askedAgain(editing: Editing, field: Compared): Editing {
  const conflict = editing.conflicts.find((one) => one.field === field);
  if (conflict == null) return editing;
  const { draft } = editing;

  return put(
    editing,
    { ...conflict, chosen: false },
    sameIn(field, draft, conflict.theirs) ? withField(draft, field, conflict.mine) : draft,
  );
}

export function valueLines(t: Say, draft: GuestDraft, field: Compared): readonly string[] {
  const needs = needsInputOf(draft.needs);
  const line = (words: string) => (words.trim() === '' ? [] : [words.trim()]);
  if (field === 'mobile') {
    const phone = phoneE164(draft.number, draft.country);

    return line(phone == null ? draft.number : formatPhone(phone));
  }
  if (field === 'language') return line(ownLanguageName(draft.language) ?? '');
  if (field === 'note') return line(draft.needs.note);
  if (field === 'allergies') return line(allergyNames(t, needs).join(', '));
  if (field === 'diet') return line(dietNames(t, needs).join(', '));
  if (field === 'access') return line(accessNames(t, needs).join(', '));
  if (field === 'companions') {
    const { items } = draft.companions;

    return items.map((one, at) =>
      [
        companionWords(t, draft.fullName, items, at).shown,
        chipsOf(t, one.needs)
          .map(({ words }) => words)
          .join(', '),
        one.needs.note.trim(),
      ]
        .filter((part) => part !== '')
        .join(' · '),
    );
  }

  return line(draft[field] ?? '');
}

function edited(guest: GuestDetails, draft: GuestDraft): GuestDetails {
  const typed = draft.number.trim();

  return {
    ...guest,
    fullName: draft.fullName.trim(),
    greetAs: draft.greetAs.trim() || null,
    group: draft.group == null ? null : { id: draft.group, name: draft.group },
    email: draft.email.trim() || null,
    mobile: typed === '' ? null : phoneE164(typed, draft.country),
    language: draft.language,
    messageLanguage: draft.language,
    needs: needsInputOf(draft.needs),
    companions: draft.companions.items.map((one) => {
      const was = guest.companions.find(({ id }) => id === one.id);
      const name = one.name.trim() || null;

      return {
        id: `${guest.id}.edit.${one.key}`,
        state: guest.invitation == null ? ('notYetInvited' as const) : ('noReply' as const),
        coming: true,
        ...was,
        namedByGuest: was?.fullName === name && was.namedByGuest,
        fullName: name,
        needs: needsInputOf(one.needs),
      };
    }),
  };
}

function listed(t: Say, guest: Guest, details: GuestDetails): Guest {
  const needs = needsTypedOf(details.needs);

  return {
    ...guest,
    name: details.fullName,
    group: details.group?.name ?? null,
    allergies: allergyNames(t, needsInputOf(needs)),
    needs: [...dietNames(t, needsInputOf(needs)), ...accessNames(t, needsInputOf(needs))],
    companions: details.companions.map((one) => ({
      ...guest.companions.find(({ id }) => id === one.id),
      id: one.id,
      name: one.fullName,
      allergies: allergyNames(t, needsInputOf(needsTypedOf(one.needs))),
    })),
  };
}

export function savedIn(
  t: Say,
  visit: Visit,
  event: string,
  guest: GuestDetails,
  draft: GuestDraft,
): Visit {
  const guests = guestsIn(visit, event);
  if (guests == null) return visit;
  const details = edited(guest, draft);
  const next = relisted(
    visit,
    event,
    byName(guests.map((one) => (one.id === guest.id ? listed(t, one, details) : one))),
  );

  return {
    ...next,
    pages: { ...next.pages, [event]: { ...next.pages[event], [guest.id]: details } },
  };
}
