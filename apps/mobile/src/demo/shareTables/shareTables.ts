import type { Milestone } from '@soirely/domain';

import {
  type ShareAct,
  type ShareStanding,
  SHARING_KNOWN,
  stepSharing,
} from '../../kit/tableSharing.ts';
import { instantOf } from '../events/EventsModel.ts';
import type { TellChange } from '../messages/MessagesModel.ts';
import { sheetOf } from '../messages/TellKinds.ts';
import {
  type Seating,
  type SeatingState,
  seatedCount,
  trayCount,
} from '../seating/SeatingModel.ts';

/** What the sample's server does with a press: a `lost` answer never reaches the app, whether or not the change was made. */
export type ShareAnswer = 'done' | 'failed' | 'refused' | 'lostDone' | 'lostNot';

export interface Sharing extends ShareStanding {
  sharedOn: string | null;
  by: string | null;
  seated: number;
  answers: readonly ShareAnswer[];
  checksLost: number;
  serverShared: boolean;
  held: boolean;
}

const START: Sharing = {
  ...SHARING_KNOWN,
  sharedOn: null,
  by: null,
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
  return { ...s, sharedOn: shared ? (s.sharedOn ?? today) : null, serverShared: shared };
}

function answered(s: Sharing, today: string): Sharing {
  const [answer = 'done', ...answers] = s.answers;
  const next = { ...s, answers };
  const wants = s.asking === 'share';
  switch (answer) {
    case 'done':
      return landed(stepSharing(next, { type: 'done' }), wants, today);
    case 'failed':
    case 'refused':
      return stepSharing(next, { type: answer });
    default:
      return {
        ...stepSharing(next, { type: 'lost' }),
        serverShared: answer === 'lostDone' ? wants : !wants,
      };
  }
}

/** The product's own rules (`stepSharing`), with the sample's server answering them. */
export function reduceShare(s: Sharing, action: ShareAction): Sharing {
  switch (action.type) {
    case 'ask':
      return s.refused ? s : stepSharing(s, action);
    case 'send': {
      const sent = stepSharing(s, action);

      return sent === s ? s : { ...sent, seated: action.seated, held: false };
    }
    case 'answered':
      return s.stage === 'sending' ? answered(s, action.today) : s;
    case 'checked':
      if (s.stage !== 'checking') return s;
      return s.checksLost > 0
        ? { ...stepSharing(s, { type: 'readFailed' }), checksLost: s.checksLost - 1 }
        : landed(
            stepSharing(s, { type: 'read', shared: s.serverShared }),
            s.serverShared,
            action.today,
          );
    default:
      return stepSharing(s, action);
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

export const SHARE_WORDS = {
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
  lng?: 'es' | 'pt';
}

const DUE = { by: SHARE_DUE };
const SHARED = { by: SHARE_DUE, sharedOn: SHARED_ON, serverShared: true };
const UNSURE = { ...DUE, stage: 'unsure', serverShared: true, seated: 84 } as const;
const CHECKING = { ...UNSURE, stage: 'checking', held: true } as const;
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
    share: UNSURE,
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
    share: { ...DUE, stage: 'unsure', missed: 1, serverShared: true, seated: 84 },
  },
  shareChecking: {
    title: 'Checking status',
    what: 'The button says so and nothing moves; it stays here',
    on: 'seating',
    share: CHECKING,
  },
  shareUnsureEs: {
    title: 'Sharing not confirmed, in Spanish',
    what: 'On an upright tablet the actions go under the words; Check status moves nothing',
    on: 'seating',
    share: UNSURE,
    lng: 'es',
  },
  shareCheckingEs: {
    title: 'Checking status, in Spanish',
    what: 'The same arrangement as before the press; it stays here',
    on: 'seating',
    share: CHECKING,
    lng: 'es',
  },
  shareUnsurePt: {
    title: 'Sharing not confirmed, in Portuguese',
    what: 'On an upright tablet the actions go under the words; Check status moves nothing',
    on: 'seating',
    share: UNSURE,
    lng: 'pt',
  },
  shareCheckingPt: {
    title: 'Checking status, in Portuguese',
    what: 'The same arrangement as before the press; it stays here',
    on: 'seating',
    share: CHECKING,
    lng: 'pt',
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
