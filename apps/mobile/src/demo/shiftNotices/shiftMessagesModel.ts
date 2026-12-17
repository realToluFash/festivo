import { SAMPLE_LINK } from '../briefing/briefingModel.ts';
import { SAMPLE } from '../samples.ts';

/** ShiftMessages-Phone: how a person on the staff receives S2 and S3, by push, SMS or WhatsApp (sc-4333's English copy). */
export type MessageKind =
  | 'start_time'
  | 'end_time'
  | 'job'
  | 'venue'
  | 'date'
  | 'several'
  | 'shift_added'
  | 'shift_removed'
  | 'shift_retimed'
  | 'shift_overflow'
  | 'no_shift_left'
  | 'removed'
  | 'called_off'
  | 'event_ended'
  | 'reminder'
  | 'end_of_shift';

export type Channel = 'push' | 'sms' | 'whatsApp';

export const MESSAGE_KINDS: readonly MessageKind[] = [
  'start_time',
  'end_time',
  'job',
  'venue',
  'date',
  'several',
  'shift_added',
  'shift_removed',
  'shift_retimed',
  'shift_overflow',
  'no_shift_left',
  'removed',
  'called_off',
  'event_ended',
  'reminder',
  'end_of_shift',
];

export const CHANNELS: readonly Channel[] = ['push', 'sms', 'whatsApp'];

/** sc-12923: the end-of-shift reminder goes by push or SMS only; nobody on the staff is sent WhatsApp (sc-96965, 3 Dec). */
export function channelsOf(kind: MessageKind): readonly Channel[] {
  return kind === 'end_of_shift' ? ['push', 'sms'] : CHANNELS;
}

export const KIND_NAMES: Record<MessageKind, string> = {
  start_time: 'Start time changed',
  end_time: 'End time changed',
  job: 'Job changed',
  venue: 'Venue changed',
  date: 'Date changed',
  several: 'Three changes in one message',
  shift_added: 'A shift added',
  shift_removed: 'A shift taken off',
  no_shift_left: 'The last shift taken off',
  shift_retimed: 'One of several shifts retimed',
  shift_overflow: 'Four shift changes: three named, one more',
  removed: 'Removed from the event',
  called_off: 'The event is called off',
  event_ended: 'The event has ended (End now)',
  reminder: 'The reminder the day before',
  end_of_shift: 'Still clocked in, 15 minutes after the end (sc-12923)',
};

export const CHANNEL_NAMES: Record<Channel, string> = {
  push: 'Push',
  sms: 'SMS',
  whatsApp: 'WhatsApp',
};

const ORGANISATION = SAMPLE.organisation;
export const EVENT = 'Adaeze & Tunde’s wedding';
const DATE = 'Saturday, Oct 17';
const NEW_DATE = 'Sunday, Oct 18';
/** End now on Friday, of the event Friday to Sunday: the date is the day their shift was to start. */
const ENDED_SHIFT_DATE = 'Sunday, Oct 18';
const START = '17:00';
const JOB = 'Waiter';
const VENUE = 'The Ashcombe Rooms';

type ChangeKey = 'start' | 'end' | 'job' | 'date' | 'venue';

const CHANGE: Record<
  ChangeKey,
  { now: string; was: string; line: (n: string, w: string) => string }
> = {
  start: {
    now: '15:00',
    was: START,
    line: (n, w) => `Your start time is now ${n} (was ${w}).`,
  },
  end: { now: '22:00', was: '23:00', line: (n, w) => `Your end time is now ${n} (was ${w}).` },
  job: { now: 'Runner', was: JOB, line: (n, w) => `Your job is now ${n} (was ${w}).` },
  date: { now: NEW_DATE, was: DATE, line: (n, w) => `The date is now ${n} (was ${w}).` },
  venue: {
    now: 'The Ashcombe Rooms',
    was: 'The Kestrel Hotel',
    line: (n, w) => `The venue is now ${n} (was ${w}).`,
  },
};

const CHANGES: Partial<Record<MessageKind, readonly ChangeKey[]>> = {
  start_time: ['start'],
  end_time: ['end'],
  job: ['job'],
  venue: ['venue'],
  date: ['date'],
  several: ['start', 'job', 'venue'],
};

/** Each {start} carries its weekday; {end} and the old times only when on another day than the time before them. */
const SHIFT = {
  added: (start: string, end: string) => `You now have a shift from ${start} to ${end}.`,
  removed: (start: string, end: string) => `You no longer have the shift from ${start} to ${end}.`,
  retimed: (start: string, end: string, wasStart: string, wasEnd: string) =>
    `Your shift is now ${start} to ${end} (was ${wasStart} to ${wasEnd}).`,
  none: `You have no shift at ${EVENT} for now. You are still on the staff.`,
};

export const MOST_SHIFT_LINES = 3;

const OVERFLOW = (count: number) =>
  count === 1
    ? '1 more change is on your shift page.'
    : `${count} more changes are on your shift page.`;

export interface ShiftChange {
  removal: boolean;
  startsAt: number;
  line: string;
}

export function shiftLinesOf(changes: readonly ShiftChange[], noShiftLeft = false): string[] {
  const soonest = (a: ShiftChange, b: ShiftChange) => a.startsAt - b.startsAt;
  const chosen = [
    ...changes.filter((one) => one.removal).sort(soonest),
    ...changes.filter((one) => !one.removal).sort(soonest),
  ]
    .slice(0, MOST_SHIFT_LINES)
    .sort(soonest)
    .map((one) => one.line);
  const left = changes.length - chosen.length;

  if (noShiftLeft) return [...chosen, SHIFT.none];

  return left > 0 ? [...chosen, OVERFLOW(left)] : chosen;
}

const at = (day: number, time: string) => {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);

  return day * 1440 + hours * 60 + minutes;
};

export const OVERFLOW_SAMPLE: readonly ShiftChange[] = [
  { removal: true, startsAt: at(2, '16:00'), line: SHIFT.removed('Sunday 16:00', '22:00') },
  { removal: false, startsAt: at(2, '10:00'), line: SHIFT.added('Sunday 10:00', '14:00') },
  {
    removal: false,
    startsAt: at(1, '15:00'),
    line: SHIFT.retimed('Saturday 15:00', '23:00', START, '23:00'),
  },
  { removal: false, startsAt: at(0, '18:00'), line: SHIFT.added('Friday 18:00', '23:00') },
];

const SHIFT_LINES: Partial<Record<MessageKind, readonly string[]>> = {
  shift_added: [SHIFT.added('Sunday 12:00', '18:00')],
  shift_removed: [SHIFT.removed('Sunday 12:00', '18:00')],
  shift_retimed: [SHIFT.retimed('Sunday 12:00', '17:00', '12:00', '18:00')],
  shift_overflow: shiftLinesOf(OVERFLOW_SAMPLE),
  no_shift_left: shiftLinesOf(
    [{ removal: true, startsAt: at(1, START), line: SHIFT.removed(`Saturday ${START}`, '23:00') }],
    true,
  ),
};

export interface Message {
  /** Push: the one line, then the lines it expands to. */
  title: string;
  lines: readonly string[];
  /** SMS and WhatsApp: the whole text. */
  text: string;
  /** SMS ends with the shift page's link; WhatsApp has My shift in its place. Removal, call-off and End now carry neither. */
  link: string | null;
  button: string | null;
}

export const MY_SHIFT = 'My shift';
const SHIFT_PAGE = (link: string) => `Your shift page: ${link}`;

/** The order of the change lines is the copy's: start, end, job, date, venue. */
const ORDER: readonly ChangeKey[] = ['start', 'end', 'job', 'date', 'venue'];

function changeLines(kind: MessageKind): string[] {
  const keys = CHANGES[kind] ?? [];

  return ORDER.filter((key) => keys.includes(key)).map((key) =>
    CHANGE[key].line(CHANGE[key].now, CHANGE[key].was),
  );
}

export function messageOf(kind: MessageKind, channel: Channel): Message {
  const button = channel === 'whatsApp' ? MY_SHIFT : null;
  const withLink = (words: string) =>
    channel === 'sms' ? `${words} ${SHIFT_PAGE(SAMPLE_LINK)}` : words;
  const closing = (title: string, lines: readonly string[], text: string): Message => ({
    title,
    lines,
    text,
    link: null,
    button: null,
  });

  if (kind === 'removed')
    return closing(
      `You are no longer on the staff for ${EVENT} on ${DATE}`,
      [],
      `${ORGANISATION}: you are no longer on the staff for ${EVENT} on ${DATE}.`,
    );
  if (kind === 'called_off')
    return closing(
      `Your shift is called off · ${EVENT}`,
      [`The event on ${DATE} will not go ahead. You do not need to come.`],
      `${ORGANISATION}: ${EVENT} on ${DATE} will not go ahead, so your shift is called off. You do not need to come.`,
    );
  if (kind === 'event_ended')
    return closing(
      `The event has ended · ${EVENT}`,
      ['It ended before your shift, so you do not need to come.'],
      `${ORGANISATION}: ${EVENT} has ended, so your shift on ${ENDED_SHIFT_DATE} will not take place. You do not need to come.`,
    );
  if (kind === 'end_of_shift')
    return {
      title: `You are still clocked in · ${EVENT}`,
      lines: ['Clock out when you leave.'],
      text: `${ORGANISATION}: you are still clocked in at ${EVENT}. Clock out when you leave: ${SAMPLE_LINK}`,
      link: channel === 'sms' ? SAMPLE_LINK : null,
      button: null,
    };
  if (kind === 'reminder')
    return {
      title: `Your shift starts ${DATE} at ${START} · ${EVENT}`,
      lines: [`${JOB} at ${VENUE}.`],
      text: withLink(
        `${ORGANISATION}: your shift at ${EVENT} starts on ${DATE} at ${START}, at ${VENUE}. Job: ${JOB}.`,
      ),
      link: channel === 'sms' ? SAMPLE_LINK : null,
      button,
    };

  const shiftLines = SHIFT_LINES[kind];
  if (shiftLines != null)
    return {
      title: `Your shifts have changed · ${EVENT}`,
      lines: shiftLines,
      text: withLink(
        [`${ORGANISATION}: your shifts at ${EVENT} have changed.`, ...shiftLines].join(' '),
      ),
      link: channel === 'sms' ? SAMPLE_LINK : null,
      button,
    };

  const lines = changeLines(kind);
  const on = kind === 'date' ? NEW_DATE : DATE;

  return {
    title: `Your shift has changed · ${EVENT}`,
    lines,
    text: withLink(
      [`${ORGANISATION}: your shift at ${EVENT} on ${on} has changed.`, ...lines].join(' '),
    ),
    link: channel === 'sms' ? SAMPLE_LINK : null,
    button,
  };
}

/** A change or removal pushed inside 24 hours of the start is time-sensitive on iOS and goes on Android's Event day channel at high importance; the reminder never is (pm #101995), and the end-of-shift reminder always is (sc-12923). */
export const CATEGORY = 'Event day';
export const TIME_SENSITIVE = 'Time Sensitive';

export function canBeTimeSensitive(kind: MessageKind): boolean {
  return kind !== 'reminder';
}

export function alwaysTimeSensitive(kind: MessageKind): boolean {
  return kind === 'end_of_shift';
}

export function urgentOf(kind: MessageKind, raw: string | null | undefined): boolean {
  return alwaysTimeSensitive(kind) || (raw === '1' && canBeTimeSensitive(kind));
}

export function messageKindOf(raw: string | null | undefined): MessageKind {
  return MESSAGE_KINDS.find((one) => one === raw) ?? 'start_time';
}

export function channelOf(raw: string | null | undefined, kind?: MessageKind): Channel {
  const offered = kind == null ? CHANNELS : channelsOf(kind);

  return offered.find((one) => one === raw) ?? 'push';
}

/** The push as each system draws it, collapsed to its one line or expanded to the rest. */
export type System = 'ios' | 'android';

export function systemOf(raw: string | null | undefined): System {
  return raw === 'android' ? 'android' : 'ios';
}

export function expandedOf(raw: string | null | undefined): boolean {
  return raw !== '0';
}

/** Where a tap on the message lands: the clock card for the end-of-shift reminder (sc-234), in the app from push and in the browser from the text's link; the shift page for the rest. */
export function landingOf(kind: MessageKind, channel: Channel): string {
  if (kind !== 'end_of_shift') return '/demo/my-night';

  return channel === 'push'
    ? '/demo/shift-clock?state=clocked_in'
    : '/demo/shift-clock?state=clocked_in&surface=browser';
}

export const END_OF_SHIFT_MESSAGE_BOARDS = (['ios', 'android'] as const)
  .flatMap((system) =>
    [true, false].map((expanded) => ({
      title: `${KIND_NAMES.end_of_shift} · Push on ${system === 'ios' ? 'iOS' : 'Android'}, ${expanded ? 'expanded' : 'collapsed'}`,
      what: expanded
        ? `${messageOf('end_of_shift', 'push').title}, then Clock out when you leave.`
        : messageOf('end_of_shift', 'push').title,
      href: `/demo/shift-messages?kind=end_of_shift&channel=push&os=${system}&open=${expanded ? 1 : 0}`,
    })),
  )
  .concat({
    title: `${KIND_NAMES.end_of_shift} · SMS`,
    what: messageOf('end_of_shift', 'sms').text,
    href: '/demo/shift-messages?kind=end_of_shift&channel=sms',
  });

export const SHIFT_MESSAGE_BOARDS = MESSAGE_KINDS.filter((kind) => kind !== 'end_of_shift').flatMap(
  (kind) =>
    [
      { channel: 'push' as const, urgent: false },
      { channel: 'push' as const, urgent: true },
      { channel: 'sms' as const, urgent: false },
      { channel: 'whatsApp' as const, urgent: false },
    ]
      .filter(({ urgent }) => !urgent || canBeTimeSensitive(kind))
      .map(({ channel, urgent }) => {
        const message = messageOf(kind, channel);

        return {
          title: `${KIND_NAMES[kind]} · ${CHANNEL_NAMES[channel]}${urgent ? ', inside 24 hours' : ''}`,
          what: channel === 'push' ? message.title : message.text,
          href: `/demo/shift-messages?kind=${kind}&channel=${channel}${urgent ? '&urgent=1' : ''}`,
        };
      }),
);
