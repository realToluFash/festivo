import { useLocalSearchParams } from 'expo-router';

import { EventScreen } from '../events/EventPage.tsx';
import { EventsShell } from '../events/Route.tsx';
import { clockOf } from '../guests/GuestsModel.ts';
import { WEDDING } from '../guests/GuestsSample.ts';
import { AssistantProvider } from './AssistantState.tsx';
import { RunProvider } from './RunningOrder.tsx';
import { startOf } from './assistantModel.ts';
import { runStart, runStateOf } from './runningOrder.ts';

const NOW = clockOf('inUse');

/** /demo/assistant-running-order: sc-3995's card in sc-3983's sheet and panel, over Schedule, by ?state=. */
export function RunningOrderRoute() {
  const params = useLocalSearchParams<{ state?: string }>();
  const state = runStateOf(params.state);
  const run = runStart(state);
  const questionsOnly = run.manage && !run.draftingOn ? { canBuy: run.canBuy, asked: false } : null;

  return (
    <EventsShell>
      <RunProvider key={state} start={run}>
        <AssistantProvider
          key={state}
          start={{ ...startOf('empty'), open: run.open, questionsOnly }}
        >
          <EventScreen id={WEDDING} state={null} area="schedule" clock={NOW} />
        </AssistantProvider>
      </RunProvider>
    </EventsShell>
  );
}
