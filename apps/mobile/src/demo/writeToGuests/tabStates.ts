import { AMARA_LONG, INES, KWAME_ANSWERED, MORE_TALKS, TALKS, UNNAMED } from './talkSample.ts';
import type { Talk, Talks } from './talks.ts';
import { type Flow, type Message, reduce, sent } from './writeFlow.ts';
import type { Channel } from './writeRules.ts';
import { ADDED, EVENT, byName } from './writeSample.ts';
import { COMING, STARTS, type Start } from './writeStates.ts';

interface Board {
  what: string;
  list?: string;
  conversation?: string;
  sent?: string;
}

/** Each state's name in the link, what it shows, and the numbers of its boards. */
export const TABS = {
  list: { what: 'In use, with the next messages and both groups', list: '01, 02, 16, 32' },
  'list-read-only': { what: 'In use, for someone who can read and not send', list: '03, 19, 35' },
  loading: { what: 'The first load, which never ends here', list: '04, 20, 36' },
  'loading-slow': { what: 'The first load, which ends after four seconds', list: '04, 20, 36' },
  failed: { what: 'The list did not load; Try again loads it', list: '05, 21, 37' },
  empty: { what: 'A live event nobody has written in', list: '06, 22, 38' },
  draft: { what: 'A draft that is ready to be made live', list: '07, 23, 39' },
  'draft-no-host': { what: 'A draft with no host', list: '08, 24, 40' },
  'draft-ended': { what: 'A draft whose end has passed', list: '09, 25, 41' },
  'draft-both': { what: 'A draft with no host whose end has passed', list: '10, 26, 42' },
  'no-access': { what: 'Refused to someone who cannot read Messages', list: '11, 27, 43' },
  'list-part-not-reached': { what: 'A message that missed one guest', list: '12, 28, 44' },
  'list-waiting': { what: 'SMS waiting for credits, over the list', list: '13, 29, 45' },
  'list-unconfirmed': { what: 'A schedule that is not confirmed yet, first in the list' },
  'assistant-open': { what: 'Assistant open beside a conversation', list: '56 to 59' },
  'assistant-open-draft': { what: 'The same, with an answer begun', list: '64 to 67' },
  conversation: {
    what: 'A long conversation, at its newest entry',
    list: '17, 33',
    conversation: '01, 02, 08, 09, 13, 14, 18 to 22, 26 to 29',
  },
  writing: { what: 'An answer being written', conversation: '03, 10, 15' },
  'answer-kept': { what: 'An answer begun, keyboard down', conversation: '04, 24, 30' },
  'answer-waiting': { what: 'An answer that waits for the morning', conversation: '05, 11, 16' },
  'conversation-read-only': { what: 'Read only, with no reply box', conversation: '06, 12, 17' },
  'unnamed-guest': { what: 'A guest with no name', conversation: '07' },
  'long-address': { what: 'A longer email address', conversation: '25' },
  'short-conversation': { what: 'One short entry, which opens at the top at larger text' },
  'unknown-sender': { what: 'A sender no guest was found for' },
  delivered: { what: 'A sent message everyone got', list: '18, 34', sent: '01, 10, 19' },
  'sent-waiting': {
    what: 'A sent message with SMS waiting for credits',
    sent: '02, 11, 20, 28, 29, 34, 35, 40, 41',
  },
  sending: { what: 'A message on its way', sent: '03, 12, 21' },
  scheduled: { what: 'A scheduled message', sent: '04, 13, 22' },
  'part-not-reached': {
    what: 'A message that missed one guest, and who that was',
    sent: '05, 07, 14, 16, 23, 25',
  },
  'sent-read-only': { what: 'The same, read only', sent: '06, 15, 24, 30, 36, 42' },
  queue: { what: 'The queue, opened from the list', sent: '08, 17, 26' },
  'queue-from-message': { what: 'The queue, opened from its message', sent: '09, 18, 27' },
  'follow-up': { what: 'A follow-up being written', sent: '31, 37, 43' },
  'two-days': { what: 'A message and its follow-up, across two days', sent: '32, 33, 38, 39, 44' },
} as const satisfies Record<string, Board>;

export type TabKey = keyof typeof TABS;
export const TAB_KEYS = Object.keys(TABS) as readonly TabKey[];

export function tabKeyOf(value: string | undefined): TabKey {
  return TAB_KEYS.find((key) => key === value) ?? 'list';
}

export function tabHref(state: TabKey, language = 'en'): string {
  return `/demo/messages-tab?state=${state}${language === 'en' ? '' : `&words=${language}`}`;
}

const SENT_AT = '2026-10-24T08:40:00Z';
const WITH_SMS: readonly Channel[] = ['email', 'sms'];
/** The drawn event has an address or a number for everyone who is coming. */
const ADDRESSED = ADDED.map((one) =>
  one.id === 'jide-akintola' ? { ...one, email: 'jide.akintola@example.com' } : one,
);

const scheduled = (): Message => {
  const [one] = STARTS.scheduled().flow.messages;
  if (one == null) throw new Error('nothing is scheduled');

  return one;
};
const base = (talks: Talks = TALKS): Start => {
  const start = STARTS.messages();

  return {
    ...start,
    flow: {
      ...start.flow,
      people: byName(ADDRESSED),
      added: ADDRESSED,
      balance: 300,
      talks,
      messages: [scheduled()],
    },
  };
};
const open = (start: Start, id: string, kind: 'guest' | 'message' = 'guest'): Start => ({
  ...start,
  flow: { ...start.flow, page: { kind, id } },
});
const withDraft = (start: Start, id: string, words: string): Start => ({
  ...start,
  flow: { ...start.flow, replies: { [id]: words } },
});

const WITH = 'shuttles';
const went = (flow: Flow, channels: readonly Channel[], part: Partial<Message> = {}): Message =>
  sent(flow, {
    ...scheduled(),
    id: WITH,
    goesAt: null,
    sentAt: SENT_AT,
    written: { ...scheduled().written, to: COMING, channels },
    ...part,
  }).message;
const holding = (start: Start, ...messages: readonly Message[]): Start => ({
  ...start,
  flow: { ...start.flow, messages },
});
const delivered = (): Start => {
  const start = base();

  return holding(start, went(start.flow, WITH_SMS));
};
const AMAKA = 'amaka-eze';
const missed = (): Start => {
  const start = base();
  const all = went(start.flow, WITH_SMS);

  return holding(start, {
    ...all,
    reached: all.people - 1,
    outcome: {
      to: all.outcome?.to ?? [],
      missed: { [AMAKA]: { email: { state: 'bounced', code: '5.1.1' } } },
      had: { [AMAKA]: { mobile: false } },
    },
  });
};
const held = (): Start => {
  const start = STARTS['waiting-in-list']();

  return { ...start, flow: { ...start.flow, talks: TALKS } };
};
const draft = (blocked: Start['blocked'], ended = false): Start => ({
  ...STARTS['draft-event'](),
  ...(blocked != null && { blocked }),
  ...(ended && {
    told: 'setupEnded' as const,
    event: {
      ...EVENT,
      startsAt: '2026-09-03T17:00:00Z',
      endsAt: '2026-09-05T14:00:00Z',
      now: '2026-09-12T08:41:00Z',
    },
  }),
});
const reads = (start: Start): Start => ({ ...start, sends: false });
const only = (talk: Talk): Talks => [talk, ...TALKS.filter((one) => one.id !== talk.id)];
const ANSWER = 'Of course. We will set a place for her at your table.';
const FOLLOW = 'The last shuttle back now leaves at 00:45, not 00:30.';

export const TAB_STARTS: Readonly<Record<TabKey, () => Start>> = {
  list: base,
  'list-read-only': () => reads(base()),
  loading: () => ({ ...base(), load: 'held' }),
  'loading-slow': () => ({ ...base(), load: 'slow' }),
  failed: () => ({ ...base(), load: 'failed' }),
  empty: STARTS['no-conversations'],
  draft: () => draft(undefined),
  'draft-no-host': () => draft(['hosts']),
  'draft-ended': () => draft(['dates'], true),
  'draft-both': () => draft(['dates', 'hosts'], true),
  'no-access': () => {
    const start = base();

    return { ...start, flow: { ...start.flow, denied: true } };
  },
  'list-part-not-reached': missed,
  'list-waiting': held,
  'list-unconfirmed': () => {
    const start = STARTS['schedule-reopened-waiting']();

    return { ...start, flow: { ...start.flow, talks: TALKS } };
  },
  'assistant-open': () => ({ ...open(base(), 'amara-okafor'), assistant: true }),
  'assistant-open-draft': () => ({
    ...withDraft(
      open(base(), 'amara-okafor'),
      'amara-okafor',
      'Of course. We will set a place for her.',
    ),
    assistant: true,
  }),
  conversation: () => open(base(), 'amara-okafor'),
  writing: () => ({
    ...withDraft(open(base(), 'amara-okafor'), 'amara-okafor', ANSWER),
    typing: 'anywhere',
  }),
  'answer-kept': () => withDraft(open(base(), 'amara-okafor'), 'amara-okafor', ANSWER),
  'answer-waiting': () => open(base(only(KWAME_ANSWERED)), 'kwame-mensah'),
  'conversation-read-only': () => reads(open(base(), 'amara-okafor')),
  'unnamed-guest': () => open(base([UNNAMED, ...TALKS]), 'unnamed'),
  'long-address': () => open(base(only(AMARA_LONG)), 'amara-okafor'),
  'short-conversation': () => open(base([INES, ...TALKS]), 'ines-duarte'),
  'unknown-sender': () => open(base(MORE_TALKS), 'unknown'),
  delivered: () => open(delivered(), WITH, 'message'),
  'sent-waiting': () => open(held(), WITH, 'message'),
  sending: () => {
    const start = base();
    const all = went(start.flow, WITH_SMS);

    return open(
      holding(start, {
        ...all,
        onItsWay: true,
        reached: 12,
        sending: { left: 30, reached: all.reached },
      }),
      WITH,
      'message',
    );
  },
  scheduled: () => open(base(), WITH, 'message'),
  'part-not-reached': () => open(missed(), WITH, 'message'),
  'sent-read-only': () => reads(open(missed(), WITH, 'message')),
  queue: () => {
    const { flow, ...start } = held();

    return { ...start, flow: reduce(flow, { do: 'waiting' }) };
  },
  'queue-from-message': () => {
    const { flow, ...start } = held();

    return { ...start, flow: reduce(flow, { do: 'waiting', from: WITH }) };
  },
  'follow-up': () => {
    const { flow, ...start } = open(delivered(), WITH, 'message');

    return {
      ...start,
      flow: reduce(reduce(flow, { do: 'follow', id: WITH }), {
        do: 'write',
        part: { wire: FOLLOW },
      }),
      typing: 'anywhere',
    };
  },
  'two-days': () => {
    const start = base();
    const first = went(start.flow, WITH_SMS, { sentAt: '2026-10-23T15:05:00Z' });
    const after = went(holding(start, first).flow, WITH_SMS, {
      id: 'later',
      under: WITH,
      written: { to: COMING, channels: WITH_SMS, title: '', wire: FOLLOW },
    });

    return open(holding(start, after, first), WITH, 'message');
  },
};
