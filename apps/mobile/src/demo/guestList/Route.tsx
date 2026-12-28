import { useState } from 'react';

import { useShell } from '../../components/settingsShell.ts';
import { AddingTo } from '../addingGuests/AddingGuestsScreen.tsx';
import type { Language } from '../addingGuests/addingGuestsWords.ts';
import { GuestsShell } from '../guestPage/GuestPageScreen.tsx';
import { VIEWER } from '../overviewStages/overviewStagesSample.ts';
import {
  type Seen,
  openEvent,
  startVisit,
  visitNow,
} from '../overviewStages/overviewStagesVisit.ts';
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
      {seen == null ? (
        <LongList state={state} language={language} />
      ) : (
        <EventsGuests seen={seen} filter={filter} language={language} />
      )}
    </GuestsShell>
  );
}

interface Opens {
  seen: Seen;
  list: Start;
  filter: Choice | null;
  language: Language;
}

/** The list, and how it opens again after an addition: as the event now stands, Make live included. */
function AddedTo({ seen, ...rest }: Opens) {
  const again = () => startFor((visitNow().events[seen.told.event.id] ?? seen).told);

  return <AddingTo seen={seen} {...rest} again={again} />;
}

function EventsGuests({ seen, ...rest }: Omit<Opens, 'list'>) {
  const [list] = useState(() => startFor(seen.told));

  return <AddedTo seen={seen} list={list} {...rest} />;
}

const NOBODY: readonly Guest[] = [];

function guestsOf(start: Start): readonly Guest[] {
  if (start.empty) return NOBODY;
  if (start.stage === 'draft') return SORTED_DRAFT;

  return start.allInvited ? SORTED_ALL_INVITED : SORTED;
}

function LongList({ state, language }: { state: StateKey; language: Language }) {
  const { layout } = useShell();
  const [opened] = useState(() => {
    const list = startOf(state, layout);

    return {
      list,
      seen: startVisit(longListAt(list.stage, list.member, list.offlineAsOf), guestsOf(list)),
    };
  });

  return <AddedTo {...opened} filter={null} language={language} />;
}
