import type { Milestone } from '@soirely/domain';

import { instantOf } from '../events/EventsModel.ts';
import type { TellChange } from '../messages/MessagesModel.ts';
import { sheetOf } from '../messages/TellKinds.ts';
import {
  type Seating,
  type SeatingState,
  seatedCount,
  trayCount,
} from '../seating/SeatingModel.ts';

export type ShareAct = 'share' | 'stop';

/** What the sample's server does with a press: a `lost` answer never reaches the app, whether or not the change was made. */
export type ShareAnswer = 'done' | 'failed' | 'refused' | 'lostDone' | 'lostNot';

export type ShareSaid = 'shared' | 'stopped' | 'notShared' | 'refused';

export interface Sharing {
  sharedOn: string | null;
  by: string | null;
  asking: ShareAct | null;
  /** `unsure` once an answer is lost: neither state is claimed, and neither act is offered, until a check says which. */
  stage: 'known' | 'sending' | 'unsure' | 'checking';
  still: boolean;
  failed: boolean;
  refused: boolean;
  said: ShareSaid | null;
  seated: number;
  answers: readonly ShareAnswer[];
  checksLost: number;
  serverShared: boolean;
  held: boolean;
}

const START: Sharing = {
  sharedOn: null,
  by: null,
  asking: null,
  stage: 'known',
  still: false,
  failed: false,
  refused: false,
  said: null,
  seated: 0,
  answers: [],
  checksLost: 0,
  serverShared: false,
  held: false,
};

export type ShareAction =
  | { type: 'ask'; act: ShareAct }
  | { type: 'keep' }
  | { type: 'send'; seated: number }
  | { type: 'answered'; today: string }
  | { type: 'check' }
  | { type: 'checked'; today: string };

function landed(s: Sharing, shared: boolean, today: string): Sharing {
  return {
    ...s,
    sharedOn: shared ? (s.sharedOn ?? today) : null,
    serverShared: shared,
    asking: null,
    stage: 'known',
    still: false,
    failed: false,
  };
}

function answered(s: Sharing, today: string): Sharing {
  const [answer = 'done', ...answers] = s.answers;
  const next = { ...s, answers };
  const wants = s.asking === 'share';
  switch (answer) {
    case 'done':
      return { ...landed(next, wants, today), said: wants ? 'shared' : 'stopped' };
    case 'failed':
      return { ...next, stage: 'known', failed: true };
    case 'refused':
      return { ...next, stage: 'known', asking: null, refused: true, said: 'refused' };
    default:
      return {
        ...next,
        stage: 'unsure',
        asking: null,
        said: null,
        serverShared: answer === 'lostDone' ? wants : !wants,
      };
  }
}

export function reduceShare(s: Sharing, action: ShareAction): Sharing {
  switch (action.type) {
    case 'ask':
      return s.stage !== 'known' || s.refused
        ? s
        : { ...s, asking: action.act, failed: false, said: null };
    case 'keep':
      return s.stage === 'sending' ? s : { ...s, asking: null, failed: false };
    case 'send':
      return s.stage !== 'known' || s.asking == null
        ? s
        : { ...s, stage: 'sending', failed: false, seated: action.seated, held: false };
    case 'answered':
      return s.stage === 'sending' ? answered(s, action.today) : s;
    case 'check':
      return s.stage === 'unsure' ? { ...s, stage: 'checking' } : s;
    case 'checked':
      if (s.stage !== 'checking') return s;
      return s.checksLost > 0
        ? { ...s, stage: 'unsure', still: true, checksLost: s.checksLost - 1 }
        : {
            ...landed(s, s.serverShared, action.today),
            said: s.serverShared ? 'shared' : 'notShared',
          };
  }
}

/** Tell guests opens only after a share the app saw confirmed. One a check finds leaves its notice in the banner, and stopping takes that notice away. */
export function noticeAfter(before: Sharing, after: Sharing): 'offer' | 'leave' | 'drop' | null {
  if (before.sharedOn != null) return after.sharedOn == null ? 'drop' : null;
  if (after.sharedOn == null || after.seated === 0) return null;

  return before.stage === 'sending' ? 'offer' : 'leave';
}

/** sc-4022's counts: Coming guests in a chair, and those without one. A proposed seat is not a seat yet. */
export function shareCounts(m: Pick<Seating, 'items' | 'tray'>): {
  seated: number;
  unseated: number;
} {
  return { seated: seatedCount(m.items), unseated: trayCount(m.tray) };
}

/** The timeline as the server returns it: Share tables at the end of Share by, then Tables shared, done. Without a date, neither. */
export function shareMilestones(s: Sharing, timeZone: string): Milestone[] {
  if (s.by == null) return [];
  const shared = s.sharedOn != null;

  return [
    {
      at: instantOf(s.sharedOn ?? s.by, shared ? '09:00' : '23:59', timeZone),
      title: shared ? SHARE_WORDS.milestoneShared : SHARE_WORDS.milestone,
      note: null,
      owner: 'you',
      area: 'seating',
      action: null,
      ...(shared && { done: true }),
    },
  ];
}

/** The member's permissions as the last answer left them: a refusal says seating.manage has gone, and every other area stays. */
export function permissionsAfter(
  s: Pick<Sharing, 'refused'>,
  permissions: readonly string[],
): readonly string[] {
  return s.refused ? permissions.filter((one) => one !== 'seating.manage') : permissions;
}

export function isPassed(s: Pick<Sharing, 'by' | 'sharedOn'>, today: string): boolean {
  return s.sharedOn == null && s.by != null && s.by < today;
}

export function tablesChange(seated: number): TellChange {
  const change = sheetOf('tellTables', null);
  const { figures } = change;
  if (figures == null) return change;
  const lacksEmail = figures.count - figures.email;

  return {
    ...change,
    figures: { ...figures, count: seated, email: Math.max(0, seated - lacksEmail) },
  };
}

const LOCALE = 'en-US';

export function shareDay(date: string, locale: string = LOCALE): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`));
}

const guests = (n: number) => (n === 1 ? '1 guest' : `${n} guests`);

export const SHARE_WORDS = {
  title: 'Share tables with guests',
  line: 'Guests who are coming will see their table on their page. You can still change the plan.',
  notShared: 'Not shared',
  unseated: (n: number) =>
    n === 1 ? '1 guest doesn’t have a seat yet.' : `${n} guests don’t have a seat yet.`,
  by: (day: string) => `Share tables by ${day}. Nothing is shared until you share it.`,
  byPassed: (day: string) =>
    `Share tables by ${day}. That date has passed, and nothing is shared yet.`,
  share: 'Share tables with guests',
  shared: 'Tables are shared with guests',
  since: (day: string) => `Since ${day}. Each guest’s page follows the plan as you change it.`,
  stop: 'Stop sharing',
  stopped: 'Guests’ pages no longer show their table.',
  askShare: 'Share tables with guests?',
  askShareLine: (n: number) =>
    `${guests(n)} who ${n === 1 ? 'is' : 'are'} coming will see their table on their page from now on. If you change the plan, their page changes with it.`,
  askUnseated: (n: number) =>
    `${guests(n)} who ${n === 1 ? 'is' : 'are'} coming ${n === 1 ? 'doesn’t' : 'don’t'} have a seat yet. They’ll see nothing about seating until they do.`,
  shareGo: 'Share tables',
  sharing: 'Sharing tables…',
  notYet: 'Not yet',
  shareFailed: 'We could not share the tables. Check your connection and try again.',
  askStop: 'Stop sharing tables?',
  askStopLine:
    'Guests’ pages stop showing their table straight away. The plan stays as it is, and you can share it again later.',
  stopGo: 'Stop sharing',
  stopping: 'Stopping sharing…',
  keepSharing: 'Keep sharing',
  stopFailed: 'We could not stop sharing the tables. Check your connection and try again.',
  refused: 'You can see this. Changing it needs the Manage seating permission.',
  unsure: 'We could not confirm whether the tables are shared with guests.',
  still: 'We still cannot confirm whether the tables are shared with guests.',
  check: 'Check status',
  checking: 'Checking status…',
  milestone: 'Share tables',
  milestoneShared: 'Tables shared',
} as const;

export const SHARE_DUE = '2026-11-04';
export const SHARE_OVERDUE = '2026-11-02';
export const SHARED_ON = '2026-11-02';

interface ShareStart {
  title: string;
  what: string;
  on: 'overview' | 'seating';
  share?: Partial<Sharing>;
  plan?: SeatingState;
  oneLeft?: boolean;
  reader?: 'reads' | 'noSeating' | 'noMessages';
  nobodyToTell?: boolean;
  telling?: boolean;
}

const DUE = { by: SHARE_DUE };
const SHARED = { by: SHARE_DUE, sharedOn: SHARED_ON, serverShared: true };
const ALL_SEATED = 'everyoneSeated';

export const SHARE_STATES = {
  shareDue: {
    title: 'Overview, Share tables due',
    what: 'The row is a button to the same event’s Seating',
    on: 'overview',
    share: DUE,
  },
  shareOverdue: {
    title: 'Overview, Share tables overdue',
    what: 'Overdue with the clock and the word',
    on: 'overview',
    share: { by: SHARE_OVERDUE },
  },
  shareReads: {
    title: 'Overview, Can view seating',
    what: 'No Share tables row; Seating shows Not shared, no actions',
    on: 'overview',
    share: DUE,
    plan: 'readOnly',
    reader: 'reads',
  },
  shareNoRead: {
    title: 'Overview, without Seating',
    what: 'No row and no Seating entry',
    on: 'overview',
    share: DUE,
    reader: 'noSeating',
  },
  shareCard: {
    title: 'Seating, not shared, a date saved',
    what: 'Share by, the guests without a seat, and the button',
    on: 'seating',
    share: DUE,
  },
  shareNoDate: {
    title: 'Seating, not shared, no date',
    what: 'The same controls and no milestone',
    on: 'seating',
  },
  sharePassed: {
    title: 'Seating, the date has passed',
    what: 'Nothing is shared yet',
    on: 'seating',
    share: { by: SHARE_OVERDUE },
  },
  shareAllSeated: {
    title: 'Seating, everyone has a seat',
    what: 'No line about guests without one',
    on: 'seating',
    share: DUE,
    plan: ALL_SEATED,
  },
  shareAsk: {
    title: 'Share tables with guests?',
    what: 'Who will see their table, and several without a seat',
    on: 'seating',
    share: { ...DUE, asking: 'share' },
  },
  shareAskOne: {
    title: 'Share tables with guests?, one without a seat',
    what: '1 guest who is coming',
    on: 'seating',
    share: { ...DUE, asking: 'share' },
    oneLeft: true,
  },
  shareAskAll: {
    title: 'Share tables with guests?, everyone has a seat',
    what: 'No warning',
    on: 'seating',
    share: { ...DUE, asking: 'share' },
    plan: ALL_SEATED,
  },
  shareSending: {
    title: 'Sharing',
    what: 'Both answers off while it is sent',
    on: 'seating',
    share: { ...DUE, asking: 'share', stage: 'sending', held: true },
  },
  shareFailed: {
    title: 'Sharing failed',
    what: 'Still not shared; Share tables tries again and works',
    on: 'seating',
    share: { ...DUE, asking: 'share', failed: true },
  },
  shareRefused: {
    title: 'Sharing refused',
    what: 'Seating access was taken away: press Share tables, then no actions',
    on: 'seating',
    share: { ...DUE, asking: 'share', answers: ['refused'] },
  },
  shareUnsure: {
    title: 'Sharing not confirmed',
    what: 'Check status finds them shared; the notice waits on Overview',
    on: 'seating',
    share: { ...DUE, stage: 'unsure', serverShared: true, seated: 84 },
  },
  shareUnsureNot: {
    title: 'Sharing not confirmed, and it was not made',
    what: 'Check status finds them not shared; share again',
    on: 'seating',
    share: { ...DUE, stage: 'unsure' },
  },
  shareUnsureStill: {
    title: 'Sharing still not confirmed',
    what: 'The check failed; the second finds them shared',
    on: 'seating',
    share: { ...DUE, stage: 'unsure', still: true, serverShared: true, seated: 84 },
  },
  shareLost: {
    title: 'The connection is lost while sharing',
    what: 'Press Share tables, then Check status twice',
    on: 'seating',
    share: { ...DUE, asking: 'share', answers: ['lostDone'], checksLost: 1 },
  },
  shareTell: {
    title: 'Tell guests after sharing',
    what: 'sc-4330’s sheet; Not now and sharing itself send nothing',
    on: 'seating',
    share: { ...SHARED, seated: 84 },
    telling: true,
  },
  shareNobody: {
    title: 'Sharing with nobody to tell',
    what: 'Shared, and Tell guests does not open',
    on: 'seating',
    share: { ...DUE, asking: 'share' },
    nobodyToTell: true,
  },
  shareNoMessages: {
    title: 'Sharing without Manage messages',
    what: 'Shared, and Tell guests does not open',
    on: 'seating',
    share: { ...DUE, asking: 'share' },
    reader: 'noMessages',
  },
  shareShared: {
    title: 'Seating, shared',
    what: 'Since when, and Stop sharing; the plan can still change',
    on: 'seating',
    share: SHARED,
  },
  shareStopAsk: {
    title: 'Stop sharing tables?',
    what: 'Keep sharing, or stop: the row comes back with its date',
    on: 'seating',
    share: { ...SHARED, asking: 'stop' },
  },
  shareStopFailed: {
    title: 'Stopping failed',
    what: 'Still shared; Stop sharing tries again and works',
    on: 'seating',
    share: { ...SHARED, asking: 'stop', failed: true },
  },
  shareStopLost: {
    title: 'The connection is lost while stopping',
    what: 'Press Stop sharing, then Check status',
    on: 'seating',
    share: { ...SHARED, asking: 'stop', answers: ['lostDone'] },
  },
  shareStopped: {
    title: 'Seating, stopped',
    what: 'Guests no longer see their table',
    on: 'seating',
    share: { ...DUE, said: 'stopped' },
  },
  shareReadsCard: {
    title: 'Seating, Can view, not shared',
    what: 'The status and no actions',
    on: 'seating',
    share: DUE,
    plan: 'readOnly',
    reader: 'reads',
  },
  shareReadsShared: {
    title: 'Seating, Can view, shared',
    what: 'The status and no actions',
    on: 'seating',
    share: SHARED,
    plan: 'readOnly',
    reader: 'reads',
  },
  shareOffline: {
    title: 'Seating, offline',
    what: 'The status stays and the action is off',
    on: 'seating',
    share: DUE,
    plan: 'offline',
  },
} satisfies Record<string, ShareStart>;

export type ShareState = keyof typeof SHARE_STATES;

export function shareStateOf(value: string | undefined): ShareState | null {
  return value != null && Object.hasOwn(SHARE_STATES, value) ? (value as ShareState) : null;
}

export function shareStart(state: ShareState | null): ShareStart {
  return state == null ? { title: '', what: '', on: 'seating' } : SHARE_STATES[state];
}

export function sharingOf(state: ShareState | null): Sharing {
  return { ...START, ...shareStart(state).share };
}

export const SHARE_BOARDS = (Object.keys(SHARE_STATES) as ShareState[]).map((state) => {
  const { title, what, on } = shareStart(state);

  return {
    state,
    title,
    what,
    href: `/demo/events/evt-wed-4?${on === 'seating' ? 'area=seating&' : ''}state=${state}`,
  };
});
