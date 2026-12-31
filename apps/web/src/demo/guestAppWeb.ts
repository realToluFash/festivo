export const GAW_AT = '/demo/guest-app-web';

export const GAW_STATES = ['offered', 'declined'] as const;
export type GawState = (typeof GAW_STATES)[number];

export const GAW_STATE_WHAT: Record<GawState, string> = {
  offered: 'After the guest answers, with Soirely Guest offered once',
  declined: 'After No thanks: the invitation on its own',
};

export function gawStateOf(raw: string | null): GawState {
  return GAW_STATES.find((one) => one === raw) ?? 'offered';
}

export const GAW = {
  title: 'See you there, Folake.',
  event: 'Ireti at 40',
  when: 'Friday 30 October, 18:00',
  venue: 'Calloway House, London',
  answer: 'Your answer',
  coming: 'Coming',
  party: 'You and Dapo · 2 people',
  answered: 'You answered Coming today.',
  change: 'Change my answer',
  calendar: 'Add to calendar',
  calendarLine: 'Your calendar updates by itself if the date, time or place changes.',
  apple: 'Apple / Outlook',
  google: 'Google Calendar',
  keep: 'Keep this in Soirely Guest',
  keepLine:
    'Open your invitation link on your phone after installing the app. It’s optional, and this page always works.',
  noThanks: 'No thanks',
  demoAnswer: 'The answer pages are the ones guests have today. This demo changes nothing.',
  demoCalendar: 'The calendar opens here. This demo adds nothing to it.',
} as const;
