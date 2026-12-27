import { useState } from 'react';

import { useShell } from '../../components/settingsShell.ts';
import type { Language } from '../addingGuests/addingGuestsWords.ts';
import { Guests, GuestsShell } from '../guestPage/GuestPageScreen.tsx';
import { VIEWER } from '../overviewStages/overviewStagesSample.ts';
import { type Seen, openEvent, startVisit } from '../overviewStages/overviewStagesVisit.ts';
import { useEventWays } from '../overviewStages/useEventWays.ts';
import {
  type Choice,
  type Guest,
  type Start,
  type StateKey,
  startFor,
  startOf,
} from './guestListRules.ts';
import { SORTED, SORTED_ALL_INVITED, SORTED_DRAFT } from './guestListSample.ts';
import { longListAt } from './longList.ts';

/** One of the long list's states, or, where an event is named, that event's own list as the visit has it. */
export function GuestListRoute({
  state,
  event,
  filter,
  language,
}: {
  state: StateKey;
  event: string | null;
  filter: Choice | null;
  language: Language;
}) {
  const [seen] = useState(() => (event == null ? null : openEvent(event)));

  return (
    <GuestsShell language={language} views={state === 'view' || seen?.told.reader === VIEWER}>
      {seen == null ? <LongList state={state} /> : <EventsGuests seen={seen} filter={filter} />}
    </GuestsShell>
  );
}

function EventsGuests({ seen, filter }: { seen: Seen; filter: Choice | null }) {
  const [list] = useState(() => startFor(seen.told));
  const ways = useEventWays(seen);

  return <Guests seen={seen} list={list} filter={filter} ways={ways} />;
}

const NOBODY: readonly Guest[] = [];
const NO_WAYS = {};

function guestsOf(start: Start): readonly Guest[] {
  if (start.empty) return NOBODY;
  if (start.stage === 'draft') return SORTED_DRAFT;

  return start.allInvited ? SORTED_ALL_INVITED : SORTED;
}

function LongList({ state }: { state: StateKey }) {
  const { layout } = useShell();
  const [opened] = useState(() => {
    const list = startOf(state, layout);

    return { list, seen: startVisit(longListAt(list.stage, list.member), guestsOf(list)) };
  });

  return <Guests {...opened} filter={null} ways={NO_WAYS} />;
}
