import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '../../components/settingsShell.ts';
import { EventScreen } from '../events/EventPage.tsx';
import { EventsShell } from '../events/Route.tsx';
import { eventOf } from '../guests/GuestsModel.ts';
import { AssistantProvider } from './AssistantState.tsx';
import { DraftProvider } from './DraftState.tsx';
import { type Start, assistantStateOf, startOf } from './assistantModel.ts';
import { type DraftState, draftStartOf, draftStateOf } from './draftMessageModel.ts';

/** /demo/assistant: sc-3983's assistant over Guests, by ?state=; every area of the event has the button. With ?draft=, sc-3994's draft over Messages or Overview. */
export function AssistantRoute() {
  const params = useLocalSearchParams<{ state?: string; draft?: string }>();
  const drafting = draftStateOf(params.draft);
  const state = assistantStateOf(params.state);
  const start = startOf(state);

  return (
    <EventsShell>
      {drafting == null ? (
        <AssistantProvider key={state} start={start}>
          <EventScreen id={eventOf(null)} state={null} area={start.area} guests="inUse" />
        </AssistantProvider>
      ) : (
        <Drafting key={drafting} state={drafting} />
      )}
    </EventsShell>
  );
}

function Drafting({ state }: { state: DraftState }) {
  const { tell } = useShell();
  const start = useMemo(() => draftStartOf(state), [state]);
  const open: Start = {
    ...startOf('empty'),
    questionsOnly: start.draftingOn ? null : { canBuy: false, asked: false },
  };

  return (
    <AssistantProvider start={open}>
      <DraftProvider start={start} onChip={tell}>
        <EventScreen id={eventOf(null)} state={null} area={start.area} />
      </DraftProvider>
    </AssistantProvider>
  );
}
