import { CREDITS_WORDS, type LedgerEntry, orgDay } from './credits.ts';
import type { DemoLink } from './settings.ts';
import {
  CHANNEL_NAMES,
  type HeldChannel,
  type SupportBilling,
  creditsWord,
  day,
  whole,
  wholeIn,
} from './supportBilling.ts';

export const SUPPORT_CREDITS_STATES = [
  'grant',
  'grantInvalid',
  'creditBack',
  'creditInvalid',
  'awaiting',
  'approve',
  'approveRefused',
  'ownRequest',
  'grantSending',
  'grantFailed',
  'creditBackFailed',
  'approveSending',
  'approveFailed',
  'declineFailed',
  'withdrawFailed',
  'nothingLeft',
  'oneLeft',
  'leftOpen',
  'approveToNone',
  'creditsNoBilling',
] as const;

export type SupportCreditsState = (typeof SUPPORT_CREDITS_STATES)[number];

/** sc-170007: ?lang= sets the Entries' Credit back… label from the web's own words, so its column can be checked in every locale. */
export type EntriesLang = 'en' | 'es' | 'fr' | 'pt';

export function entriesLangOf(raw: string | null): EntriesLang {
  return raw === 'es' || raw === 'fr' || raw === 'pt' ? raw : 'en';
}

export function creditsStateOf(raw: string | null): SupportCreditsState | null {
  return SUPPORT_CREDITS_STATES.find((state) => state === raw) ?? null;
}

/** The catalogue's value (owner, 19 Oct, on bm's memo #4131): the product reads it from the catalogue. Exactly this applies at once. */
export const APPROVAL_ABOVE = 10_000;

export const AGENT = 'Ana Lima';
export const OTHER_AGENT = 'Ada Okafor';
export const NOW = '2026-12-11T10:42:00Z';
export const SAMPLE_DECLINE = 'Not agreed with the account manager';

/** A dialog or confirm the state opens on: its verb held on its busy words, or showing that the last press did not go through. */
export type SendPhase = 'idle' | 'busy' | 'held' | 'failed';

export function phaseAt(state: SupportCreditsState | null): SendPhase {
  if (state === 'grantSending' || state === 'approveSending') return 'held';
  if (
    state === 'grantFailed' ||
    state === 'creditBackFailed' ||
    state === 'approveFailed' ||
    state === 'declineFailed' ||
    state === 'withdrawFailed'
  )
    return 'failed';

  return 'idle';
}

export function dialogAt(state: SupportCreditsState | null): 'grant' | 'creditBack' | null {
  if (
    state === 'grant' ||
    state === 'grantInvalid' ||
    state === 'grantSending' ||
    state === 'grantFailed'
  )
    return 'grant';
  if (
    state === 'creditBack' ||
    state === 'creditInvalid' ||
    state === 'creditBackFailed' ||
    state === 'oneLeft' ||
    state === 'leftOpen'
  )
    return 'creditBack';

  return null;
}

export function waitsForApproval(credits: number): boolean {
  return credits > APPROVAL_ABOVE;
}

/** One line of messages sent, as the console groups them (a day's use of a channel, sc-99054), with what was credited back against it. */
export interface Sent {
  id: string;
  at: string;
  channel: HeldChannel;
  units: number;
  used: number;
  returned: number;
}

export function leftOn(sent: Sent): number {
  return Math.max(0, sent.used - sent.returned);
}

/** sc-169426: a line's action cell. Nothing left reads Credited back in full, as words and not a control; Assistant use is no line and keeps the cell empty. */
export function lineAction(sent: Sent | undefined): 'none' | 'creditBack' | 'creditedBackInFull' {
  if (sent == null) return 'none';

  return leftOn(sent) === 0 ? 'creditedBackInFull' : 'creditBack';
}

/** The lines Credit back sits on: SMS and WhatsApp use, keyed as `ledgerLines` keys them, so a row's id finds its line. */
export function sentLines(
  entries: readonly LedgerEntry[],
  returned: Readonly<Record<string, number>>,
): Map<string, Sent> {
  const lines = new Map<string, Sent>();
  for (const entry of entries) {
    if (entry.kind !== 'used' || entry.channel === 'assistant') continue;
    const id = `used-${entry.channel}:${orgDay(entry.at)}`;
    const held = lines.get(id);
    if (held == null) {
      lines.set(id, {
        id,
        at: entry.at,
        channel: entry.channel,
        units: entry.units,
        used: -entry.credits,
        returned: returned[id] ?? 0,
      });
      continue;
    }
    held.units += entry.units;
    held.used -= entry.credits;
  }

  return lines;
}

const UNITS: Readonly<Record<HeldChannel, readonly [string, string]>> = {
  sms: ['part', 'parts'],
  whatsapp: ['message', 'messages'],
};

export function sentName(sent: Pick<Sent, 'at' | 'channel' | 'units'>): string {
  const [one, other] = UNITS[sent.channel];

  return `${CHANNEL_NAMES[sent.channel]} · ${whole(sent.units)} ${sent.units === 1 ? one : other}, ${day(sent.at)}`;
}

export type Action = { kind: 'grant' } | { kind: 'creditBack'; sent: Sent };

export interface Asked {
  id: string;
  action: Action;
  credits: number;
  agent: string;
  reason: string;
  at: string;
}

export interface Made {
  id: string;
  at: string;
  credits: number;
  words: string;
  corrects: string | null;
}

export interface CreditForm {
  amount: string;
  reason: string;
}

export type CreditField = keyof CreditForm;
export type CreditErrors = Partial<Record<CreditField, string>>;

export const BLANK_FORM: CreditForm = { amount: '', reason: '' };

/** What the client can say before sending: an amount that is a whole number from 1, at most what is left on a line credited back, and a reason. */
export function checkCredits(form: CreditForm, left: number | null): CreditErrors {
  const errors: CreditErrors = {};
  const amount = form.amount.trim();
  if (amount === '') errors.amount = 'Enter the amount.';
  else if ((wholeIn(amount) ?? 0) < 1) errors.amount = 'Enter a whole number from 1.';
  else if (left != null && (wholeIn(amount) ?? 0) > left) errors.amount = amountLeft(left);
  if (form.reason.trim() === '') errors.reason = 'Enter the reason.';

  return errors;
}

export function amountLeft(left: number): string {
  return `Enter ${whole(left)} or less: that is what is left on this line.`;
}

/** The server's refusal of a credit back, under the amount, when the line has less left than the page read: the 422's credits field, in the client check's words. */
export function sendRefusal(credits: number, leftNow: number): string | null {
  if (leftNow === 0) return onlyLeft(0);
  if (credits > leftNow) return amountLeft(leftNow);

  return null;
}

/** The approval's refusal when earlier credit backs now leave less than a request asks for (Decided, 11 Dec, point 3): the field's words. */
export function onlyLeft(left: number): string {
  return left === 0
    ? 'No credits are left on this line.'
    : `Only ${creditsWord(left)} ${left === 1 ? 'is' : 'are'} left on this line.`;
}

/** What is left when Approve finds too little for the request, looked up again on the lines as they are now; null when it fits. */
export function refusedLeft(
  asked: Pick<Asked, 'action' | 'credits'>,
  lines: ReadonlyMap<string, Sent>,
): number | null {
  if (asked.action.kind !== 'creditBack') return null;
  const line = lines.get(asked.action.sent.id);
  const left = line == null ? 0 : leftOn(line);

  return asked.credits > left ? left : null;
}

export function actionName(asked: Pick<Asked, 'action' | 'credits'>): string {
  return `${asked.action.kind === 'grant' ? 'Grant' : 'Credit back'} · ${creditsWord(asked.credits)}`;
}

export function madeOf(action: Action, credits: number, id: string, at: string): Made {
  const w = CREDITS_WORDS.en;

  return action.kind === 'grant'
    ? { id, at, credits, words: w.granted, corrects: null }
    : { id, at, credits, words: w.returned, corrects: sentName(action.sent) };
}

export type Happened = 'applied' | 'asked' | 'approved' | 'declined' | 'withdrawn';

/** How the organisation's Audit log reads each: its actor is Soirely support, never the agent. The reason is the asker's; a decline adds its own. */
export function auditLine(
  happened: Happened,
  asked: Pick<Asked, 'action' | 'credits'>,
  balance: number,
  reason: string,
  declinedBecause = '',
): string {
  const amount = creditsWord(asked.credits);
  const line = asked.action.kind === 'grant' ? '' : ` for ${sentName(asked.action.sent)}`;
  const what = `${asked.action.kind === 'grant' ? 'a grant' : 'a credit back'} of ${amount}${line}`;
  const moved = `Balance ${whole(balance)} → ${whole(balance + asked.credits)}`;
  const kept = `Balance ${whole(balance)}, unchanged`;
  const said = reason === '' ? '' : ` · Reason: ${reason}`;
  switch (happened) {
    case 'applied':
      return `${asked.action.kind === 'grant' ? 'Granted' : 'Credited back'} ${amount}${line} · Soirely support · ${moved}${said}`;
    case 'asked':
      return `Asked for ${what}, awaiting approval · Soirely support · ${kept}${said}`;
    case 'approved':
      return `Approved ${what} · Soirely support · ${moved}${said}`;
    case 'declined':
      return `Declined ${what} · Soirely support · ${kept}${said} · Declined because: ${declinedBecause}`;
    case 'withdrawn':
      return `Withdrew ${what} · Soirely support · ${kept}${said}`;
  }
}

export const CREDITS_SUPPORT_WORDS = {
  grant: 'Grant credits…',
  grantTitle: 'Grant credits',
  grantVerb: 'Grant',
  creditBackTitle: 'Credit back',
  creditBackVerb: 'Credit back',
  creditedBackInFull: 'Credited back in full',
  amount: 'Amount, in credits',
  grantHelp: `A whole number from 1. Above ${whole(APPROVAL_ABOVE)} waits for a second agent’s approval.`,
  backHelp: (left: number) =>
    `A whole number from 1 to ${whole(left)}, what is left on this line. Above ${whole(APPROVAL_ABOVE)} waits for a second agent’s approval.`,
  reason: 'Reason',
  reasonHelp:
    'Kept with your name for Soirely staff. The organisation’s Audit log shows Soirely support.',
  grantSeen: 'The customer sees it under Credits as “Added by Soirely support”.',
  backSeen: 'The customer sees it under Credits as “Credits returned for failed messages”.',
  line: 'Line',
  used: 'Used',
  returned: 'Credited back',
  left: 'Left',
  forLine: (line: string) => `For ${line}`,
  awaiting: 'Awaiting approval',
  entries: 'Entries',
  notInBalance: (credits: number) =>
    `${creditsWord(credits)} awaiting approval ${credits === 1 ? 'is' : 'are'} not in the balance.`,
  askedBy: (agent: string, at: string, reason: string) =>
    `Asked by ${agent} · ${at} · Reason: ${reason}`,
  yours: 'Yours: another agent with the billing permission approves or declines it.',
  approve: 'Approve…',
  approveName: (what: string) => `Approve: ${what}…`,
  decline: 'Decline…',
  declineName: (what: string) => `Decline: ${what}…`,
  withdraw: 'Withdraw…',
  withdrawName: (what: string) => `Withdraw: ${what}…`,
  approveTitle: (credits: number) => `Approve ${creditsWord(credits)}?`,
  approveLine: (org: string, balance: number, credits: number) =>
    `They go to ${org}’s balance at once: ${whole(balance)} → ${whole(balance + credits)} credits.`,
  keepWaiting: 'Keep it waiting',
  approveGo: 'Approve it',
  declineTitle: (credits: number) => `Decline ${creditsWord(credits)}?`,
  declineLine: 'Nothing changes on the balance, and the request leaves Awaiting approval.',
  declineGo: 'Decline it',
  withdrawTitle: (credits: number) => `Withdraw your request for ${creditsWord(credits)}?`,
  withdrawLine: 'Nothing changes on the balance, and nobody can approve it after this.',
  withdrawGo: 'Withdraw it',
  applied: (credits: number, balance: number) =>
    `${creditsWord(credits)} added. The balance is ${creditsWord(balance)}.`,
  saved: (credits: number) =>
    `${creditsWord(credits)} saved as awaiting approval: above ${whole(APPROVAL_ABOVE)}, another agent approves it. The balance stays as it is until then.`,
  approved: (credits: number, balance: number) =>
    `Approved. ${creditsWord(credits)} added; the balance is ${creditsWord(balance)}.`,
  granting: 'Granting…',
  creditingBack: 'Crediting back…',
  approving: 'Approving…',
  declining: 'Declining…',
  withdrawing: 'Withdrawing…',
  sendFailed: 'That did not go through. Nothing changed. Try again in a moment.',
  declined: 'Declined. Nothing changed.',
  withdrawn: 'Withdrawn. Nothing changed.',
  auditStandIn: 'Stand-in, in the demo only: the line this adds to the organisation’s Audit log.',
  customerStandIn: 'What the customer sees under Credits:',
  emailedStandIn:
    'Every other staff member with the billing permission is emailed that it waits, with a link to this page.',
};

const WHATSAPP_9_DEC = 'WhatsApp · 312 messages, 9 Dec 2026';
const SMS_10_DEC = 'SMS · 3 parts, 10 Dec 2026';

export const LINE_KEYS = {
  whatsapp9: 'used-whatsapp:2026-12-09',
  sms10: 'used-sms:2026-12-10',
  whatsapp8: 'used-whatsapp:2026-12-08',
} as const;

/** The line a state's Credit back dialog opens on. */
export function lineAt(state: SupportCreditsState): string {
  return state === 'oneLeft' ? LINE_KEYS.sms10 : LINE_KEYS.whatsapp9;
}

/** sc-169426's samples on top of sc-3952's: Assistant use on 11 Dec beside a line with nothing left, and on approveToNone a day of WhatsApp above 10,000 credits, so that crediting all of it back waits for approval. */
export function creditsSampleFor(
  state: SupportCreditsState,
  billing: SupportBilling,
): SupportBilling {
  if (state === 'nothingLeft') {
    return {
      ...billing,
      ledger: [
        {
          id: 'c8',
          at: '2026-12-11T10:05:00Z',
          credits: -12,
          kind: 'used',
          channel: 'assistant',
          units: 6,
        },
        ...billing.ledger,
      ],
    };
  }
  if (state !== 'approveToNone') return billing;

  const dayAboveApproval: LedgerEntry = {
    id: 'c5b',
    at: '2026-12-08T18:30:00Z',
    credits: -12_400,
    kind: 'used',
    channel: 'whatsapp',
    units: 6_200,
  };

  return {
    ...billing,
    ledger: [...billing.ledger, dayAboveApproval].sort((a, b) => b.at.localeCompare(a.at)),
    meter: billing.meter.map((row) =>
      row.kind === 'whatsapp' ? { ...row, now: row.now + 6_200 } : row,
    ),
  };
}

/** Sample: an earlier credit back of 100 against Ìrè Events' WhatsApp use on 9 Dec; on approveRefused and leftOpen, another of 400 since Ada asked hers, leaving 124; on nothingLeft the last 124 too, and on oneLeft 371 of SMS on 10 Dec. */
export function sampleReturned(state: SupportCreditsState): Readonly<Record<string, number>> {
  switch (state) {
    case 'approveRefused':
    case 'leftOpen':
      return { [LINE_KEYS.whatsapp9]: 500 };
    case 'nothingLeft':
      return { [LINE_KEYS.whatsapp9]: 624 };
    case 'oneLeft':
      return { [LINE_KEYS.whatsapp9]: 100, [LINE_KEYS.sms10]: 371 };
    default:
      return { [LINE_KEYS.whatsapp9]: 100 };
  }
}

const EARLIER: Made = {
  id: 'sb1',
  at: '2026-12-10T08:15:00Z',
  credits: 100,
  words: CREDITS_WORDS.en.returned,
  corrects: WHATSAPP_9_DEC,
};
const SINCE: Made = {
  id: 'sb2',
  at: '2026-12-11T10:20:00Z',
  credits: 400,
  words: CREDITS_WORDS.en.returned,
  corrects: WHATSAPP_9_DEC,
};
const THE_REST: Made = {
  id: 'sb3',
  at: '2026-12-11T10:31:00Z',
  credits: 124,
  words: CREDITS_WORDS.en.returned,
  corrects: WHATSAPP_9_DEC,
};

export function sampleMade(state: SupportCreditsState): readonly Made[] {
  switch (state) {
    case 'approveRefused':
    case 'leftOpen':
      return [SINCE, EARLIER];
    case 'nothingLeft':
      return [THE_REST, SINCE, EARLIER];
    case 'oneLeft':
      return [
        {
          id: 'sb4',
          at: '2026-12-11T10:12:00Z',
          credits: 371,
          words: CREDITS_WORDS.en.returned,
          corrects: SMS_10_DEC,
        },
        EARLIER,
      ];
    default:
      return [EARLIER];
  }
}

/** What the server has that the page left open has not read: on leftOpen, another agent credited back the last 124 at 10:31. */
export interface Behind {
  returned: Readonly<Record<string, number>>;
  made: readonly Made[];
}

export function sampleBehind(state: SupportCreditsState): Behind | null {
  return state === 'leftOpen'
    ? { returned: { [LINE_KEYS.whatsapp9]: 624 }, made: [THE_REST] }
    : null;
}

export function sampleAsked(
  state: SupportCreditsState,
  lines: ReadonlyMap<string, Sent>,
): readonly Asked[] {
  const whatsapp = lines.get(LINE_KEYS.whatsapp9) ?? null;
  const big: Asked = {
    id: 'a2',
    action: { kind: 'grant' },
    credits: 15_000,
    agent: OTHER_AGENT,
    reason: 'Goodwill after the 3 Dec outage held their invitations for a day, ticket 4248',
    at: '2026-12-11T09:30:00Z',
  };
  const mine: Asked = {
    id: 'a3',
    action: { kind: 'grant' },
    credits: 12_000,
    agent: AGENT,
    reason: 'Credits promised with their Enterprise renewal, ticket 4251',
    at: '2026-12-11T10:40:00Z',
  };
  const back: Asked[] =
    whatsapp == null
      ? []
      : [
          {
            id: 'a1',
            action: { kind: 'creditBack', sent: whatsapp },
            credits: 400,
            agent: OTHER_AGENT,
            reason: '200 messages failed with WhatsApp error 131026 on 9 Dec, ticket 4260',
            at: '2026-12-11T09:14:00Z',
          },
        ];
  const all = lines.get(LINE_KEYS.whatsapp8);
  switch (state) {
    case 'awaiting':
      return [mine, big];
    case 'approve':
    case 'approveRefused':
    case 'approveSending':
    case 'approveFailed':
    case 'declineFailed':
      return [big, ...back];
    case 'withdrawFailed':
      return [mine, big];
    case 'ownRequest':
      return [mine];
    case 'approveToNone':
      return all == null
        ? []
        : [
            {
              id: 'a4',
              action: { kind: 'creditBack', sent: all },
              credits: 12_400,
              agent: OTHER_AGENT,
              reason:
                'The 8 Dec save-the-date failed with WhatsApp error 131049 for every guest, ticket 4263',
              at: '2026-12-11T09:50:00Z',
            },
          ];
    default:
      return [];
  }
}

export function formFor(state: SupportCreditsState): CreditForm {
  switch (state) {
    case 'grant':
    case 'grantSending':
    case 'grantFailed':
      return { amount: '500', reason: 'Goodwill for the 3 Dec delivery delay, ticket 4244' };
    case 'grantInvalid':
      return { amount: '2.5', reason: '' };
    case 'creditBack':
    case 'creditBackFailed':
      return {
        amount: '400',
        reason: '200 messages failed with WhatsApp error 131026 on 9 Dec, ticket 4260',
      };
    case 'creditInvalid':
      return { amount: '600', reason: '' };
    case 'leftOpen':
      return {
        amount: '124',
        reason: '62 messages failed with WhatsApp error 131026 on 9 Dec, ticket 4260',
      };
    default:
      return BLANK_FORM;
  }
}

export function atLine(iso: string): string {
  return `${day(iso)}, ${iso.slice(11, 16)} UTC`;
}

const NAMES: Record<SupportCreditsState, string> = {
  grant: 'Grant credits, filled: 500, applied at once',
  grantInvalid: 'Grant credits refused: 2.5 is not a whole number, no reason',
  creditBack: 'Credit back on WhatsApp · 312 messages, filled: 400 of the 524 left',
  creditInvalid: 'Credit back refused: 600 is above the 524 left, no reason',
  awaiting: 'Awaiting approval: your 12,000 waits, beside another agent’s 15,000',
  approve: 'Another agent’s requests: Approve, and Decline with a reason',
  approveRefused: 'Approve refused: 400 asked, only 124 left on the line since, the request stays',
  ownRequest: 'Your own request: no Approve, Withdraw',
  grantSending: 'Grant credits sending: Granting… on the verb, the fields kept',
  grantFailed: 'Grant credits did not go through: the alert in the dialog, Grant tries again',
  creditBackFailed:
    'Credit back did not go through: the alert in the dialog, Credit back tries again',
  approveSending: 'Approve sending: Approving… on the verb, Keep it waiting waits',
  approveFailed: 'Approve did not go through: the alert in the confirm, the request still waits',
  declineFailed: 'Decline did not go through: the reason kept, Decline it tries again',
  withdrawFailed: 'Withdraw did not go through: the request still yours under Awaiting approval',
  nothingLeft:
    'Nothing left on a line: WhatsApp reads Credited back in full, beside SMS with Credit back… and Assistant with none (sc-169426)',
  oneLeft: 'Credit back on a line with 1 left: “A whole number from 1 to 1” (sc-169426)',
  leftOpen:
    'Page left open: Credit back on a line another agent has since emptied, refused, then the card read again after Cancel (sc-169426)',
  approveToNone:
    'A credit back of all 12,400 waits and the line keeps Credit back…; Approve it turns the line at once (sc-169426)',
  creditsNoBilling: 'Staff without the billing permission: the web’s not-found page',
};

export const supportCreditsAt = (state: SupportCreditsState) =>
  `/demo/support/billing?state=${state}`;

export const SUPPORT_CREDITS_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Credits on Billing in the support console (sc-147455)',
    states: [
      ...SUPPORT_CREDITS_STATES.map((state) => ({
        to: supportCreditsAt(state),
        name: NAMES[state],
      })),
      {
        to: `${supportCreditsAt('nothingLeft')}&org=org-ire-weddings`,
        name: 'Nothing left on a line, on Ìrè Weddings’ page: the same billing account, the same line (sc-169426)',
      },
    ],
  },
];
