import { useState } from 'react';

import { OverviewPageScreen } from '../overviewHome/OverviewHomeScreen.tsx';
import type { OverviewPage } from '../overviewHome/overviewHomeRules.ts';
import { pageShownOf } from './overviewStagesPages.ts';
import type { StageState } from './overviewStagesRules.ts';
import { seenOf } from './overviewStagesSample.ts';

/** One of the three pages behind This event, on the event as the Overview under it shows it now. */
export function StagePage({ page, state }: { page: OverviewPage; state: StageState }) {
  const [shown] = useState(() => pageShownOf(seenOf(state)));

  return <OverviewPageScreen page={page} shown={shown} />;
}
