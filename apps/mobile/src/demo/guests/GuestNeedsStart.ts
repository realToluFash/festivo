import {
  type GroupPick,
  type GroupProblem,
  type GuestGroup,
  NOTE_MOST,
  NO_NEEDS,
  type Needs,
  WEDDING_GROUPS,
  foldedName,
  fullGroups,
  needsOf,
  sameGroup,
  typedProblem,
} from './GuestNeeds.ts';
import { matchStartOf } from './AddMatch.ts';
import { type AddState, type EditState, KWAME_SAVED } from './GuestsModel.ts';
import type { SampleGuest } from './GuestsSample.ts';

/** The group a colleague made while the form was open (groupTaken), and the name the form tried. */
export const THEIR_GROUP: GuestGroup = { id: 'g-family', name: 'Family', people: 4 };
export const NEW_GROUP = 'Family';
export const LONG_GROUP = 'The friends we met on the walking holiday in the Lake District';
export const LIMIT_TYPED = 'Cousins';

/** sc-190502: two Other drafts, the allergy's ticked and the diet's unticked with its words kept for a retick. */
export const OTHER_KIWI = 'Kiwi';
export const OTHER_COMPANION = 'Kofi Owusu';
export const OTHER_PORK = 'No pork';
export const OTHER_DRAFTS = needsOf({
  allergies: ['other'],
  otherAllergy: OTHER_KIWI,
  diet: ['vegetarian'],
  otherDiet: OTHER_PORK,
});

export const OTHER_LONG = 'Raw onion, raw garlic and anything pickled, which she says '.repeat(2);
export const NOTE_LONG = 'Seat her away from the speakers; she asked us twice. '
  .repeat(10)
  .slice(0, NOTE_MOST + 12);

export interface GroupNeedsStart {
  groups: GuestGroup[];
  pick: GroupPick;
  picking: boolean;
  typed: string;
  /** What return said, until the name changes: only blank waits for return; over 60 and 50 groups show as typed. */
  returned: GroupProblem | null;
  taken: string | null;
  needs: Needs;
  open: boolean;
  checked: boolean;
  companionNeeds: Needs[];
  companionOpen: number[];
}

export function pickOf(groups: readonly GuestGroup[], name: string | null | undefined): GroupPick {
  if (name == null) return null;
  const found = sameGroup(groups, name);

  return found == null ? { name } : { id: found.id };
}

/** The wedding's groups and any a save has made, as the API keeps a group once a guest is saved into it. */
export function eventGroups(guests: readonly SampleGuest[]): GuestGroup[] {
  const made = new Map<string, GuestGroup>();
  for (const one of guests) {
    if (one.group == null || sameGroup(WEDDING_GROUPS, one.group) != null) continue;
    const key = foldedName(one.group);
    const was = made.get(key);
    made.set(key, {
      id: was?.id ?? `g-made-${key}`,
      name: was?.name ?? one.group,
      people: (was?.people ?? 0) + 1 + one.companions.length,
    });
  }

  return [...WEDDING_GROUPS, ...made.values()];
}

/** Each Edit state's group and needs as the board draws it, on the guest guestOf opens. */
export function groupNeedsStart(
  state: EditState | null,
  g: SampleGuest,
  guests: readonly SampleGuest[],
): GroupNeedsStart {
  const groups = eventGroups(guests);
  const base: GroupNeedsStart = {
    groups,
    pick: pickOf(groups, g.group),
    picking: false,
    typed: '',
    returned: null,
    taken: null,
    needs: g.needs ?? NO_NEEDS,
    open: false,
    checked: false,
    companionNeeds: g.companions.map((c) => c.needs ?? NO_NEEDS),
    companionOpen: [],
  };

  switch (state) {
    case 'editGroup':
      return { ...base, picking: true };
    case 'groupBlank':
      return { ...base, picking: true, returned: 'blank' };
    case 'groupTooLong':
      return { ...base, picking: true, typed: LONG_GROUP };
    case 'groupNew':
      return { ...base, pick: { name: NEW_GROUP } };
    case 'groupTaken':
      return {
        ...base,
        groups: sameGroup(groups, THEIR_GROUP.name) == null ? [...groups, THEIR_GROUP] : groups,
        pick: { name: NEW_GROUP },
        taken: THEIR_GROUP.name,
      };
    case 'groupLimit':
      return { ...base, groups: fullGroups(), picking: true, typed: LIMIT_TYPED };
    case 'needsOpen':
      return { ...base, open: true };
    case 'needsFilled':
      return { ...base, needs: KWAME_SAVED };
    case 'otherBlank':
      return { ...base, needs: needsOf({ allergies: ['other'] }), open: true, checked: true };
    case 'otherTooLong':
      return {
        ...base,
        needs: needsOf({ diet: ['other'], otherDiet: OTHER_LONG }),
        open: true,
        checked: true,
      };
    case 'noteTooLong':
      return { ...base, needs: needsOf({ note: NOTE_LONG }), open: true, checked: true };
    case 'companionNeeds':
      return { ...base, companionOpen: [0] };
    case 'otherTick':
      return { ...base, open: true, companionOpen: [0] };
    case 'otherDrafts':
      return { ...base, needs: OTHER_DRAFTS, open: true };
    case 'otherSaved':
      return {
        ...base,
        needs: needsOf({ allergies: ['other'], otherAllergy: OTHER_KIWI }),
        open: true,
      };
    case 'editOffline':
      return { ...base, pick: { name: NEW_GROUP }, needs: KWAME_SAVED };
    default:
      return base;
  }
}

/** The picker's line for what is typed: blank only once return was pressed; over 60 and 50 groups as soon as they are typed. */
export function shownProblem(
  groups: readonly GuestGroup[],
  typed: string,
  returned: GroupProblem | null,
): GroupProblem | null {
  if (returned != null) return returned;
  if (typed.trim() === '') return null;
  const problem = typedProblem(groups, typed);

  return problem === 'blank' ? null : problem;
}

/** Add guest's group and needs: empty, or Work with an allergy and a diet in addGroupNeeds. */
export function addNeedsStart(
  state: AddState | null,
  guests: readonly SampleGuest[],
): GroupNeedsStart {
  const empty: GroupNeedsStart = {
    groups: eventGroups(guests),
    pick: null,
    picking: false,
    typed: '',
    returned: null,
    taken: null,
    needs: NO_NEEDS,
    open: false,
    checked: false,
    companionNeeds: [],
    companionOpen: [],
  };

  const match = matchStartOf(state);
  if (match != null)
    return {
      ...empty,
      pick: pickOf(empty.groups, match.draft.group),
      needs: match.draft.needs,
      companionNeeds: [...match.draft.companionNeeds],
    };

  if (state === 'addOtherTick')
    return { ...empty, open: true, companionNeeds: [NO_NEEDS], companionOpen: [0] };

  return state === 'addGroupNeeds'
    ? {
        ...empty,
        pick: { id: 'g-work' },
        needs: needsOf({ allergies: ['peanuts'], diet: ['vegan'] }),
      }
    : empty;
}
