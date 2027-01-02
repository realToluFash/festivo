import { type ShownEvent, meshFor } from '../../kit/today.ts';
import type { Place } from '../OrgSwitcherModel.ts';
import { SIDEBAR_EVENTS } from '../sideEvents.ts';
import { type Diary, NOTHING, ONE_MEETING, USUAL } from './calendarSample.ts';
import type { StateName } from './calendarStates.ts';
import { phaseOf } from './dayRules.ts';

const IRE: Place = { id: 'org-ire-events', name: 'Ire Events', role: 'Owner' };
const LUMEN: Place = { id: 'org-casa-lumen', name: 'Casa Lumen Eventos', role: 'Admin' };
const CELESTE: Place = {
  id: 'org-atelier-celeste-receptions',
  name: 'Atelier Céleste Réceptions et Mariages',
  role: 'Member',
};

const USUALLY = [IRE, LUMEN, CELESTE] as const;
const MEETS = [LUMEN, IRE, CELESTE] as const;
const JOINED = [{ ...IRE, role: 'Member' }, LUMEN, CELESTE] as const;

const MEETING_FIRST: ReadonlySet<StateName> = new Set([
  'consultation',
  'consultationOnly',
  'consultationAgenda',
  'consultationNextMonth',
]);

/** The organisations a visit may switch between. It starts in the first. */
export function placesOf(state: StateName): readonly Place[] {
  if (state === 'noneMember') return JOINED;

  return MEETING_FIRST.has(state) ? MEETS : USUALLY;
}

const DIARIES: Readonly<Record<string, Diary>> = {
  [IRE.id]: USUAL,
  [LUMEN.id]: ONE_MEETING,
};

/** What an organisation holds: the state's own where it starts, and the usual one where the reader goes. */
export function diaryAt(place: Place | null, state: StateName, own: Diary): Diary {
  if (place == null || place.id === placesOf(state)[0]?.id) return own;

  return DIARIES[place.id] ?? NOTHING;
}

/** The sidebar's events: what is still to come or under way, soonest first. */
export function besideOf(diary: Diary, now: Date): ShownEvent[] {
  return diary.events
    .filter((event) => !['finished', 'calledOff'].includes(phaseOf(event, now)))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .map(
      ({ id, name }) =>
        SIDEBAR_EVENTS.find((known) => known.id === id) ?? {
          id,
          name,
          mesh: meshFor(id),
          photo: null,
        },
    );
}

export const mayCreate = (place: Place | null) => place?.role !== 'Member';
