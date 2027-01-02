import { initialsOf } from '../../kit/queueBoard.ts';
import type { MarkKey } from '../messages/MessagesSample.ts';
import type { GroupView, ReachPerson, ReachView } from '../messages/Reach.ts';
import { crowdName } from '../sampleNames.ts';

export const REACH_STEPS = ['reach', 'all', 'cost', 'sent'] as const;
export type ReachStep = (typeof REACH_STEPS)[number];

export const REACH_BOARDS: Readonly<Record<ReachStep, { title: string; what: string }>> = {
  reach: { title: '42 · Who a change reached', what: '29 of 31' },
  all: { title: '42 · Everyone it reached', what: 'After See all 29' },
  cost: { title: '43 · One guest, the cost first', what: 'Six credits, and what the text uses' },
  sent: { title: '183 · Sent to one guest', what: 'Five credits left' },
};

export function reachStepOf(raw: string | undefined): ReachStep {
  return REACH_STEPS.find((step) => step === raw) ?? 'reach';
}

/** Where Back goes from each step; null leaves for Messages. */
export const BACK_TO: Readonly<Record<ReachStep, ReachStep | null>> = {
  reach: null,
  all: 'reach',
  cost: 'reach',
  sent: 'reach',
};

export const RW = {
  messages: 'Messages',
  change: 'Start time changed',
  sentTo: 'Sent today at 09:14 to 31 people coming',
  who: 'Who it reached',
  reached: 'Reached',
  notReached: 'Not reached',
  seeAll: 'See all 29',
  allTitle: '29 of 31 people',
  costTitle: 'Send this change',
  to: 'To',
  guest: 'Folake Adeyemi',
  by: 'By',
  channels: 'SMS and email, as on their invitation',
  words: '“We now start at 19:00. Same gate, same dress code.”',
  use: 'Texts use',
  used: 'Texts used',
  have: 'You have',
  oneCredit: '1 credit',
  before: '6 credits',
  after: '5 credits',
  send: 'Send to 1 person',
  notNow: 'Not now',
  sentTitle: 'Sent to Folake Adeyemi',
  everyone: 'Everyone coming',
  everyoneLine: '29 of 31 people have been reached about this change.',
  whole: 'See the whole group',
} as const;

const NOT_REACHED = ['Tomi Bright', 'Leo Marchetti'];
export const REACHED: readonly string[] = [
  RW.guest,
  'Grace Whitlock',
  ...Array.from({ length: 27 }, (_, index) => crowdName(index)),
];

/** Reached or not reached and nothing else: a channel here would tell the planner who has Soirely Guest (sc-221911). */
function personOf(name: string, mark: MarkKey, word: string): ReachPerson {
  return {
    key: `guest:${name}`,
    initials: initialsOf(name),
    name,
    lines: [{ mark, word }],
    fixes: [],
    offer: false,
  };
}

function groupOf(names: readonly string[], reached: boolean, count = names.length): GroupView {
  const mark = reached ? 'delivered' : 'none';
  const word = reached ? RW.reached : RW.notReached;

  return {
    key: reached ? 'reached' : 'failed',
    mark,
    word,
    count,
    people: names.map((name) => personOf(name, mark, word)),
  };
}

function viewOf(title: string, head: string, sum: readonly GroupView[], groups = sum): ReachView {
  return {
    of: 'draft',
    title,
    line: '',
    parts: sum.map(({ mark, word, count }) => ({ mark, word, count })),
    status: null,
    head,
    filter: false,
    filterOn: 'everyone',
    options: [],
    groups,
    empty: null,
    resend: 0,
    gone: false,
  };
}

const everyone = [
  groupOf(REACHED.slice(0, 2), true, REACHED.length),
  groupOf(NOT_REACHED, false),
] as const;

export const REACH_VIEWS: Readonly<Record<Exclude<ReachStep, 'cost'>, ReachView>> = {
  reach: viewOf('29 of 31 reached', RW.who, everyone, [everyone[1], everyone[0]]),
  all: viewOf(RW.allTitle, RW.who, everyone, [groupOf(REACHED, true)]),
  sent: viewOf('1 of 1 reached', RW.who, [groupOf([RW.guest], true)]),
};
