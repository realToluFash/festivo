import { useLocalSearchParams } from 'expo-router';
import { useEffect, useLayoutEffect, useMemo } from 'react';

import { useShell } from '../../components/settingsShell.ts';
import { useLinkMove } from '../OrgSwitcher.tsx';
import { EVENT_IN } from '../events/EventLink.ts';
import { EventScreen } from '../events/EventPage.tsx';
import { EventsShell } from '../events/Route.tsx';
import { clockOf, eventOf } from '../guests/GuestsModel.ts';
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

const NOW = clockOf('inUse');

/** /demo/assistant: sc-3983's assistant over Guests, by ?state=; every area of the event has the button, and the title* states open Guests or Messages closed, in English or Portuguese, for the title row (Decided 13 Dec); titleMessagesLinked opens Messages as its link from another organisation does, with Now working in; titleSeating and titleBudget open Seating, a colleague on the plan, and Budget, Live showing, with the assistant open; closedOverview and closedOverviewFr draw a phone tab root's ‹ as the product has it today, Overview opening the event's Overview (Clarified 18 Dec); promptFr opens it empty with the French prompt in the input; from 135% text the composer scrolls under the conversation, which then has the whole sheet, keys up or down. With ?draft=, sc-3994's draft over Messages or Overview; with ?overview=, sc-147479's questions on Overview. */
export function AssistantRoute() {
  const params = useLocalSearchParams<{ state?: string; draft?: string; overview?: string }>();
  const drafting = draftStateOf(params.draft);
  const onOverview = overviewStateOf(params.overview);
  const state = assistantStateOf(params.state);
  const start = startOf(state);
  const guests = start.area !== 'guests' ? null : state === 'titleGuestsPt' ? 'exportPt' : 'inUse';

  return (
    <EventsShell>
      {onOverview != null ? (
        <OnOverview key={onOverview} state={onOverview} />
      ) : drafting == null ? (
        <AssistantProvider key={state} start={start}>
          {state === 'titleMessagesLinked' ? (
            <Linked />
          ) : (
            <EventScreen
              id={eventOf(null)}
              state={null}
              area={start.area}
              guests={guests}
              clock={guests == null ? NOW : undefined}
              seating={state === 'titleSeating' ? 'presenceOne' : null}
              budget={state === 'titleBudget' ? 'live_update' : null}
            />
          )}
        </AssistantProvider>
      ) : (
        <Drafting key={drafting} state={drafting} />
      )}
    </EventsShell>
  );
}

/** Messages opened from its link in another organisation (sc-133431): the account moves, and Now working in heads Messages beside Assistant (Decided 13 Dec). */
function Linked() {
  const { start, move } = useLinkMove();

  useLayoutEffect(() => start(), [start]);
  useEffect(() => move(EVENT_IN), [move]);

  return <EventScreen id={eventOf(null)} state={null} area="messages" linked />;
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
