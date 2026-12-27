import { useMemo } from 'react';

import { EventScreen } from '../events/EventPage.tsx';
import { EventsShell } from '../events/Route.tsx';
import { eventOf } from '../guests/GuestsModel.ts';
import type { AddGuestState } from './addGuestRules.ts';
import { RefinedAddGuest, refinedAddOf } from './refinedAdd.ts';

/** /demo/add-guest: Guests with sc-190516's Add guest over it, by ?state=; an added state opens on the list it leaves. */
export function AddGuestRoute({ state }: { state: AddGuestState }) {
  const refined = useMemo(() => refinedAddOf(state), [state]);
  const guests = refined.listed == null ? 'add' : 'inUse';

  return (
    <RefinedAddGuest.Provider value={refined}>
      <EventsShell>
        <EventScreen id={eventOf(guests)} state={null} area="guests" guests={guests} />
      </EventsShell>
    </RefinedAddGuest.Provider>
  );
}
