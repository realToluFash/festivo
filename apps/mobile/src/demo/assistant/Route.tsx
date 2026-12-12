import { useLocalSearchParams } from 'expo-router';

import { EventScreen } from '../events/EventPage.tsx';
import { EventsShell } from '../events/Route.tsx';
import { eventOf } from '../guests/GuestsModel.ts';
import { AssistantProvider } from './AssistantState.tsx';
import { assistantStateOf, startOf } from './assistantModel.ts';

/** /demo/assistant: sc-3983's assistant over Guests, by ?state=; every area of the event has the button. */
export function AssistantRoute() {
  const params = useLocalSearchParams<{ state?: string }>();
  const state = assistantStateOf(params.state);
  const start = startOf(state);

  return (
    <EventsShell>
      <AssistantProvider key={state} start={start}>
        <EventScreen id={eventOf(null)} state={null} area={start.area} guests="inUse" />
      </AssistantProvider>
    </EventsShell>
  );
}
