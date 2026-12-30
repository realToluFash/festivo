import { useState } from 'react';

import { StagePage } from '../overviewStages/StagePage.tsx';
import { arriveAs } from '../overviewStages/overviewStagesVisit.ts';
import type { Language } from '../replyBy/replyByWords.ts';
import { serverOf } from './partFlow.ts';
import { type StateKey, startOf } from './partStates.ts';

/** An event's own page with one of its parts open over it, in a visit of its own. */
export function EditPartDemo({ state, language }: { state: StateKey; language: Language }) {
  const [{ page, stage, forms }] = useState(() => {
    const start = startOf(state);
    arriveAs(start.stage, start.told ?? ((told) => told));

    return {
      page: start.page,
      stage: start.stage,
      forms: {
        language,
        server: serverOf(start.saves, start.reads),
        part: start.part,
        opens: start.opens,
        dated: start.dated === true,
      },
    };
  });

  return <StagePage page={page} state={stage} forms={forms} />;
}
