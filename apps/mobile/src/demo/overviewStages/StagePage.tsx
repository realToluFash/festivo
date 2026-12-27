import { useState } from 'react';

import { OverviewPageScreen } from '../overviewHome/OverviewHomeScreen.tsx';
import type { OverviewPage } from '../overviewHome/overviewHomeRules.ts';
import { pageShownOf } from './overviewStagesPages.ts';
import type { StageState } from './overviewStagesRules.ts';
import {
  type Switch,
  keepVisit,
  switched,
  switchesOf,
  toldFor,
  visitNow,
} from './overviewStagesVisit.ts';

export function StagePage({ page, state }: { page: OverviewPage; state: StageState }) {
  const [told] = useState(() => toldFor(visitNow(), state));
  const [shown] = useState(() => pageShownOf(told));
  const [start] = useState(() => switchesOf(visitNow(), told.event.id, told.reader));
  const onChange = (key: Switch, on: boolean) =>
    keepVisit(switched(visitNow(), told.event.id, told.reader, key, on));

  return <OverviewPageScreen page={page} shown={shown} switches={{ ...start, onChange }} />;
}
