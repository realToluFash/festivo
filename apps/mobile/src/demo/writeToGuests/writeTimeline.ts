/** Automatic messages' own words, in English alone: sc-190521 words them in the other languages. */
export const AUTOMATIC = {
  nextReminder: 'Next on Wed 28 Oct',
  nextBefore: 'Next on Wed 4 Nov',
  whenLive: 'On when the event goes live.',
  nothingYet: 'Something to tell your guests?',
  rules: 'Delivery rules',
  channels: 'Channels',
  remindersLine: 'Reminders about what’s due',
  beforeLine: 'For guests who are coming',
  remindersBy: 'Email and SMS',
  beforeBy: 'Email, SMS and WhatsApp',
} as const;

export interface Moment {
  day: string;
  what: string;
  under?: string;
  opens?: 'reminders' | 'before';
  mark: 'next' | 'later' | 'event';
}

export const MOMENTS: readonly Moment[] = [
  {
    day: 'Wed 28 Oct',
    what: '7 days before replies close',
    opens: 'reminders',
    mark: 'next',
  },
  {
    day: 'Sun 1 Nov',
    what: 'Reminders to answer',
    under: '3 days before replies close · only to guests who answered Not sure yet',
    mark: 'later',
  },
  {
    day: 'Tue 3 Nov',
    what: 'Reminders to answer',
    under: '1 day before replies close',
    mark: 'later',
  },
  {
    day: 'Wed 4 Nov',
    what: 'Day before the event, 10:00',
    under: 'Replies close at 23:59, London time',
    opens: 'before',
    mark: 'later',
  },
  { day: 'Thu 5 Nov', what: 'The event, 18:00', mark: 'event' },
];

/** The next one's guests: everybody who owes a reply, and everybody coming it can reach. */
export const NEXT_TO = {
  reminders: { at: '2026-10-28T10:00:00Z', count: 26 },
  before: { at: '2026-11-04T10:00:00Z', count: 63 },
} as const;
