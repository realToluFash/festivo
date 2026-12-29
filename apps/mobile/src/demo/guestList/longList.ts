import { sampleEvent } from '../events/EventsSample.ts';
import type { StageState } from '../overviewStages/overviewStagesRules.ts';
import { TOLD, VIEWER } from '../overviewStages/overviewStagesSample.ts';
import type { Return, Seen } from '../overviewStages/overviewStagesVisit.ts';
import { TOLA } from '../settings/AuditSample.ts';
import type { Member, Stage } from './guestListRules.ts';

/** The list of 1,000 is a wedding of its own, so that no other event's page counts it another way. */
export const LONG_LIST = {
  id: 'guest-list-long',
  name: TOLA,
  hosts: ['Tola & Seun'],
  venue: sampleEvent('evt-ireti-2')?.venue ?? null,
  arrivalNote: null,
} as const;

const STATE_AT: Record<Stage, StageState> = { planning: 'planning', draft: 'setup', day: 'day' };

export function longListAt(
  stage: Stage,
  member: Member,
  offlineAsOf: string | null = null,
  returns?: Return,
): Seen {
  const state = STATE_AT[stage];
  const told = TOLD[state];

  return {
    state,
    told: {
      ...told,
      offlineAsOf,
      event: { ...told.event, ...LONG_LIST },
      reader: member === 'viewer' ? VIEWER : { ...told.reader, messages: member !== 'noMessages' },
    },
    bar: null,
    allOpen: false,
    listOnly: true,
    returns,
  };
}
