import { useLocalSearchParams } from 'expo-router';

import { useLayout } from '../../layout/useLayout.ts';
import { AssistantProvider } from '../assistant/AssistantState.tsx';
import { startOf } from '../assistant/assistantModel.ts';
import { EventScreen } from '../events/EventPage.tsx';
import { EventsShell } from '../events/Route.tsx';
import { CheckInRefused, CheckInScreen } from './CheckIn.tsx';
import { doorStateOf, eventOf, guestReloadOf, guestsStateOf } from './GuestsModel.ts';
import { seatingOf } from './DoorSeats.ts';
import { useRefusedAsked } from './RefusedArrivals.tsx';
import { ScannerScreen } from './Scanner.tsx';
import {
  doorFromOf,
  resultOf,
  scanStateOf,
  searchAskOf,
  unsyncedOf,
  waitingOf,
} from './ScanModel.ts';

/** /demo/guests: the event's Guests by guests-a-spec §15's ?state=, inside the event it opens on. */
export function GuestsRoute() {
  const params = useLocalSearchParams<{ state?: string; switcher?: string }>();
  const state = guestsStateOf(params.state);
  const phone = useLayout().kind === 'phone';
  const reload = phone ? guestReloadOf(state) : null;
  const page = (
    <EventsShell switcher={params.switcher}>
      <EventScreen
        key={state ?? ''}
        id={eventOf(state)}
        state={null}
        area="guests"
        guests={state ?? 'inUse'}
      />
    </EventsShell>
  );

  return reload == null ? (
    page
  ) : (
    <AssistantProvider
      key={state ?? ''}
      start={{ ...startOf('closed'), area: 'guests', titleIn: reload.locale }}
    >
      {page}
    </AssistantProvider>
  );
}

/** /demo/guests/check-in: the door on the day, by its ?state=, &seats=none for an event nobody is seated on, &unsynced= for the offline arrivals a refusal left unconfirmed, &refused= for those refused as their guests were erased, and &from=night when Your night opened it (‹ Your night). */
export function CheckInRoute() {
  const params = useLocalSearchParams<{
    state?: string;
    focus?: string;
    tap?: string;
    seats?: string;
    from?: string;
    unsynced?: string;
    refused?: string;
  }>();
  useRefusedAsked(params.refused, params.state);
  const state = doorStateOf(params.state);
  const seating = seatingOf(params.seats);
  const refused = resultOf(scanStateOf(params.state), unsyncedOf(params.unsynced));

  if (refused?.kind === 'accessEnded')
    return <CheckInRefused way={refused.way} unsynced={refused.unsynced} />;

  return (
    <EventsShell>
      <CheckInScreen
        key={`${state ?? ''}.${seating}.${params.from ?? ''}`}
        state={state}
        seating={seating}
        searchAsk={searchAskOf(params)}
        from={doorFromOf(params.from)}
      />
    </EventsShell>
  );
}

/** /demo/guests/scan: Scan a code (sc-1301), by guests-a-spec §19's ?state=, &waiting= for the offline count, &unsynced= and &refused= as Check-in's, &seats=none, and &from=night carried back to Check-in. */
export function ScanRoute() {
  const params = useLocalSearchParams<{
    state?: string;
    waiting?: string;
    unsynced?: string;
    refused?: string;
    seats?: string;
    from?: string;
  }>();
  useRefusedAsked(params.refused, params.state);
  const state = scanStateOf(params.state);
  const waiting = waitingOf(params.waiting);
  const unsynced = unsyncedOf(params.unsynced);
  const seating = seatingOf(params.seats);
  const from = doorFromOf(params.from);

  return (
    <EventsShell>
      <ScannerScreen
        key={`${state ?? ''}.${waiting}.${unsynced}.${seating}.${from}`}
        state={state}
        waiting={waiting}
        unsynced={unsynced}
        seating={seating}
        from={from}
      />
    </EventsShell>
  );
}
