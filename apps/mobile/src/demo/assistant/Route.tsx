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
import {
  OWNER_OVERVIEW,
  type OverviewState,
  overviewStarts,
  overviewStateOf,
} from './overviewAsk.ts';

/** /demo/assistant: sc-3983's assistant over Guests, by ?state=; every area of the event has the button, and the title* states open Guests or Messages closed, in English or Portuguese, for the title row (Decided 13 Dec). With ?draft=, sc-3994's draft over Messages or Overview; with ?overview=, sc-147479's questions on Overview. */
export function AssistantRoute() {
  const params = useLocalSearchParams<{ state?: string; draft?: string; overview?: string }>();
  const drafting = draftStateOf(params.draft);
  const onOverview = overviewStateOf(params.overview);
  const state = assistantStateOf(params.state);
  const start = startOf(state);

  return (
    <EventsShell>
      {onOverview != null ? (
        <OnOverview key={onOverview} state={onOverview} />
      ) : drafting == null ? (
        <AssistantProvider key={state} start={start}>
          <EventScreen
            id={eventOf(null)}
            state={null}
            area={start.area}
            guests={state === 'titleGuestsPt' ? 'exportPt' : 'inUse'}
          />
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
    overview: start.area === 'overview' ? OWNER_OVERVIEW : null,
  };

  return (
    <AssistantProvider start={open}>
      <DraftProvider start={start} onChip={tell}>
        <EventScreen id={eventOf(null)} state={null} area={start.area} />
      </DraftProvider>
    </AssistantProvider>
  );
}

function OnOverview({ state }: { state: OverviewState }) {
  const { tell } = useShell();
  const { start, draft } = useMemo(() => overviewStarts(state), [state]);

  return (
    <AssistantProvider start={start}>
      <DraftProvider start={draft} onChip={tell}>
        <EventScreen id={eventOf(null)} state={null} area="overview" />
      </DraftProvider>
    </AssistantProvider>
  );
}
