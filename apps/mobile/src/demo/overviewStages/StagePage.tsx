import { type Href, router } from 'expo-router';
import { useState } from 'react';

import type { Choice } from '../guestList/guestListRules.ts';
import { OverviewPageScreen, type Ways } from '../overviewHome/OverviewHomeScreen.tsx';
import type { OverviewPage } from '../overviewHome/overviewHomeRules.ts';
import { guestsHref, isOver } from './overviewStagesLinks.ts';
import { pageShownOf } from './overviewStagesPages.ts';
import type { StageState } from './overviewStagesRules.ts';
import type { Told } from './overviewStagesSample.ts';
import {
  type Switch,
  keepVisit,
  switched,
  switchesOf,
  toldFor,
  visitNow,
} from './overviewStagesVisit.ts';

/** A row of guests opens the event's own list, on the reply it counts. A finished event's list is not drawn. */
function guestWays(told: Told): Ways {
  const { id } = told.event;
  const to = (filter: Choice | null) => () => router.push(guestsHref(id, filter) as Href);

  return isOver(told)
    ? {}
    : {
        'people-listed': to(null),
        'people-coming': to('coming'),
        'people-not-replied': to('noReply'),
        'people-cant-make': to('notComing'),
      };
}

export function StagePage({ page, state }: { page: OverviewPage; state: StageState }) {
  const [told] = useState(() => toldFor(visitNow(), state));
  const [shown] = useState(() => pageShownOf(told));
  const [start] = useState(() => switchesOf(visitNow(), told.event.id, told.reader));
  const onChange = (key: Switch, on: boolean) =>
    keepVisit(switched(visitNow(), told.event.id, told.reader, key, on));

  const [ways] = useState(() => guestWays(told));

  return (
    <OverviewPageScreen page={page} shown={shown} switches={{ ...start, onChange }} ways={ways} />
  );
}
