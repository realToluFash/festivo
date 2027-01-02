import { useState } from 'react';

import { useShell } from '../../components/settingsShell.ts';
import { AddingTo } from '../addingGuests/AddingGuestsScreen.tsx';
import type { Language } from '../addingGuests/addingGuestsWords.ts';
import { GuestsShell } from '../guestPage/GuestPageScreen.tsx';
import { newDatesAt, newDatesGuests } from '../newDates/newDatesSample.ts';
import { VIEWER } from '../overviewStages/overviewStagesSample.ts';
import {
  type Seen,
  beginAgain,
  openEvent,
  startVisit,
  visitNow,
} from '../overviewStages/overviewStagesVisit.ts';
import {
  type Choice,
  type Guest,
  type Start,
  STARTS,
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
    <GuestsShell
      language={language}
      views={STARTS[state].member === 'viewer' || seen?.told.reader === VIEWER}
    >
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
  afresh: () => Start;
  language: Language;
}

/** The list, and how it opens again after an addition: as the event now stands, Make live included, at the text size its link asked for. */
function AddedTo({ seen, list, ...rest }: Opens) {
  const again = () => ({
    ...startFor((visitNow().events[seen.told.event.id] ?? seen).told),
    largerText: list.largerText,
    ...(list.dates != null && { dates: list.dates }),
  });

  return <AddingTo seen={seen} list={list} {...rest} again={again} />;
}

function EventsGuests({ seen, ...rest }: Omit<Opens, 'list' | 'afresh'>) {
  const [list] = useState(() => startFor(seen.told));

  const afresh = () => startFor(beginAgain(seen.state, seen.first).told);

  return <AddedTo seen={seen} list={list} afresh={afresh} {...rest} />;
}

const NOBODY: readonly Guest[] = [];

function guestsOf(start: Start): readonly Guest[] {
  if (start.dates != null) return newDatesGuests(start.dates);
  if (start.empty) return NOBODY;
  if (start.stage === 'draft') return SORTED_DRAFT;

  return start.allInvited ? SORTED_ALL_INVITED : SORTED;
}

function begin(list: Start): Seen {
  const { stage, member, offlineAsOf, dates } = list;

  return startVisit(
    dates == null
      ? longListAt(stage, member, offlineAsOf, list.returns)
      : newDatesAt(dates, stage, member, offlineAsOf),
    guestsOf(list),
  );
}

function LongList({ state, language }: { state: StateKey; language: Language }) {
  const { layout } = useShell();
  const [opened] = useState(() => {
    const list = startOf(state, layout);

    const afresh = () => {
      begin(list);

      return list;
    };

    return { list, seen: begin(list), afresh };
  });

  return <AddedTo {...opened} filter={null} language={language} />;
}
