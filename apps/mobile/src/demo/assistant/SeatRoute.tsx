import { useLocalSearchParams } from 'expo-router';

import { EventScreen } from '../events/EventPage.tsx';
import { EventsShell } from '../events/Route.tsx';
import { clockOf } from '../guests/GuestsModel.ts';
import { WEDDING } from '../guests/GuestsSample.ts';
import { AssistantProvider } from './AssistantState.tsx';
import { SeatAssistProvider } from './SeatProposal.tsx';
import { startOf } from './assistantModel.ts';
import { seatStart, seatStateOf } from './seatProposal.ts';

const NOW = clockOf('inUse');

/** /demo/assistant-seating: sc-147449, sc-3993's proposal in sc-3983's sheet and panel, over the app's Seating, by ?state=. */
export function SeatRoute() {
  const params = useLocalSearchParams<{ state?: string }>();
  const state = seatStateOf(params.state);
  const start = seatStart(state);
  const questionsOnly =
    start.manage && !start.draftingOn ? { canBuy: start.canBuy, asked: start.asked } : null;

  return (
    <EventsShell>
      <SeatAssistProvider key={state} start={start}>
        <AssistantProvider
          key={state}
          start={{
            ...startOf('empty'),
            open: start.open,
            typed: start.typed,
            questionsOnly,
            titleIn: start.fr ? 'fr' : 'en',
            tabBack: start.overviewBack ? 'overview' : 'opener',
          }}
        >
          <EventScreen id={WEDDING} state={null} area="seating" clock={NOW} />
        </AssistantProvider>
      </SeatAssistProvider>
    </EventsShell>
  );
}
