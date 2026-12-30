import type { QueueStateName } from './QueueModel.ts';

const LEAD: Record<QueueStateName, readonly [string, string]> = {
  populated: ['Queue', 'Up next, Kunle’s tray, Served and owed, numbered 1 to 6'],
  beforeStart: [
    'Queue before Start service',
    'Tables and people by name alone; walk on from here to a later course',
  ],
  beforeNobody: [
    'Before Start service · nobody on it',
    'Section C still says to put someone on it',
  ],
  beforeBuild: [
    'Before Start service · building',
    'Start service elsewhere keeps the placed table',
  ],
  justStarted: ['Just after Start service', 'No orders yet: Kunle’s name alone'],
  orderElsewhere: ['First order in another section', 'Section B is serving; Kunle’s name alone'],
  firstOrder: ['The section’s first order', 'Kunle’s line starts: Next: Table 2'],
  allServed: ['Section all served', 'Now it reads Nobody left to serve'],
  laterCourse: [
    'A later course, nothing here',
    'Served stays, no counts, still Nobody left to serve',
  ],
  nobodyDue: ['Nobody due at a table', 'Table 2 has no line; Table 10 reads 1 owed'],
  moved: ['Queue after Bring forward', 'Table 4 first, focus kept on it'],
  oneTable: ['Queue · one table', 'Section C: no Bring forward, Move up or Move down'],
  noTables: ['No tables', 'Section E has no Queue'],
  buildEmpty: ['Build the queue', 'Nothing placed, Save off'],
  buildPartial: ['Build the queue · four placed', 'The rest after, as they are now'],
  buildAll: ['Build the queue · all placed', 'Every table has its place'],
  offline: ['Offline', 'A press is refused and says why'],
  conflict: ['Saved after another lead', '412: the queue as it is now, and who changed it'],
  rivalMove: ['A move another lead made first', 'Press Bring forward: nothing changes'],
  waiterNotice: ['After Bring forward on Table 5', 'The lead sees no toast of their own change'],
  waiterSame: ['After Move up on Row C', 'Kunle’s next table stays'],
  asWell: ['Two sections, owed first', 'Kunle on Section B as well'],
  asWellTie: ['Two sections, a tie', 'Table 5 and Table 6 both first'],
  choice: ['Waiting for a choice', 'Table 5, Table 4’s started tray and two seats held by Run out'],
  choiceOwed: [
    'An owed plate waiting for a choice',
    'Table 10 has no Owed tag; Row C keeps its tag for its other owed plate',
  ],
  choiceMade: ['After the choices', 'Table 5 to serve, the seats waiting on the kitchen'],
  choiceOwedMade: ['After Table 10’s choice', 'Owed · goes first again, owed since 20:31'],
};

const WAITER: Partial<Record<QueueStateName, readonly [string, string]>> = {
  populated: ['Kunle’s Next · owed first', 'Table 10’s owed plate before the queue'],
  waiterNotice: [
    'Kunle’s Next · told of a change',
    'Ifeoma Nduka changed your queue · Table 5 is next',
  ],
  waiterSame: ['Kunle’s Next · nothing to tell', 'Row C moved up, his next table stays'],
  asWell: ['Kunle’s Next · As well, owed', 'The oldest owed across both sections'],
  asWellTie: ['Kunle’s Next · As well, a tie', 'Placed first in both: his own section'],
  choiceOwed: [
    'Kunle’s Next · owed plate held',
    'Row C’s owed plate: Table 10’s waits for a choice',
  ],
  choiceOwedMade: [
    'Kunle’s Next · after the choice',
    'Table 10, owed at 20:31, before Row C at 20:34',
  ],
};

export const QUEUE_BOARDS = (Object.keys(LEAD) as QueueStateName[]).map((state) => ({
  title: `Queue · ${LEAD[state][0]}`,
  what: LEAD[state][1],
  href: `/demo/queue?state=${state}`,
}));

export const NEXT_BOARDS = (Object.keys(WAITER) as QueueStateName[]).map((state) => ({
  title: WAITER[state]?.[0] ?? '',
  what: `${WAITER[state]?.[1] ?? ''}; the rest of the screen is as Next, the tray draws it`,
  href: `/demo/queue-next?state=${state}`,
}));
