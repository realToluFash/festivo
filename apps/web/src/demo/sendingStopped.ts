import { writtenTime } from './clock.ts';
import { demoWords } from './demoWords.ts';

export const HW = {
  title: 'Messages are stopped',
  body: 'Soirely stopped messages from {{organisation}} to guests, staff and clients on {{when}}. Nothing goes by email, text or WhatsApp until Soirely lets them go again. Soirely support tells your owners why.',
  lead: 'Not sent. Soirely stopped messages from {{organisation}}, so nothing was queued and no credits were used.',
  stillHere: 'Your message is still here.',
  notYetInvited: 'Your guests stay not yet invited.',
  ownWhatsApp: 'You can still invite from your own WhatsApp.',
  copyStill: 'Copy link still works.',
  rowStatus: 'Not sent · Messages stopped',
  cancelled:
    'Cancelled by Soirely at {{time}}, when messages from {{organisation}} were stopped. It will not go later.',
  creditsBack: 'The credits set aside for it are back in your balance.',
  caughtGroup: 'Not sent: messages stopped',
  caughtLine:
    'Text waited until {{time}}, their time, and was cancelled when messages were stopped.',
} as const;

const { filled } = demoWords(HW);

export const STOPPED_GROUP = 'Messages stopped by Soirely (sc-156159)';

export const STOPPED_SEND_STATES = [
  { key: 'messagesStopped', name: 'A message to guests: the notice, and Send refused' },
  { key: 'stoppedAtSend', name: 'Stopped while the check was open: refused at Send to' },
  { key: 'inviteStopped', name: 'Invitations: the notice, and Send refused' },
] as const;

export const STOPPED_REACHED_STATES = [
  {
    key: 'stoppedCaught',
    name: 'Who it reached: texts the stop cancelled, and the row of a scheduled message it caught',
  },
  { key: 'stoppedWhole', name: 'A scheduled message the stop cancelled, opened' },
] as const;

/** When the stop caught a message, as a line read days later carries it: the clock and its day. */
export const CAUGHT_AT = '09:20 on Tue, Nov 3';

export const STOPPED_STATES = [...STOPPED_SEND_STATES, ...STOPPED_REACHED_STATES] as const;

export type StoppedState = (typeof STOPPED_STATES)[number]['key'];

export function isStoppedState(state: string | null): state is StoppedState {
  return STOPPED_STATES.some((one) => one.key === state);
}

/** `reached` is Who it reached: its Resend, Send again and Send by SMS, where the message is already on their page. */
export type Surface = 'composer' | 'invitations' | 'staffLink' | 'briefing' | 'reached';

export interface SurfaceHas {
  ownWhatsApp?: boolean;
  copyLink?: boolean;
}

export function noticeWords(organisation: string, when: string): { title: string; body: string } {
  return { title: HW.title, body: filled(HW.body, { organisation, when }) };
}

function tailOf(surface: Surface, has: SurfaceHas): string[] {
  switch (surface) {
    case 'composer':
      return [HW.stillHere];
    case 'invitations':
      return has.ownWhatsApp === true ? [HW.notYetInvited, HW.ownWhatsApp] : [HW.notYetInvited];
    default:
      return has.copyLink === true ? [HW.copyStill] : [];
  }
}

export function refusalWords(surface: Surface, organisation: string, has: SurfaceHas = {}): string {
  return [filled(HW.lead, { organisation }), ...tailOf(surface, has)].join(' ');
}

/** "Tuesday, Nov 3 at 09:20": the long weekday, the short month and the 24-hour clock. */
export function stoppedWhen(iso: string, timeZone: string, locale = 'en-US'): string {
  const at = new Date(iso);
  const day = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone,
  }).format(at);
  const time = writtenTime(at, locale, timeZone);

  return `${day} at ${time}`;
}

export function cancelledLine(organisation: string, time: string): string {
  return filled(HW.cancelled, { organisation, time });
}

export function caughtLine(time: string): string {
  return filled(HW.caughtLine, { time });
}

/** Whether the organisation's messages are stopped, and whether this page has been told. */
export interface Halt {
  stopped: boolean;
  known: boolean;
}

export const NOT_STOPPED: Halt = { stopped: false, known: false };

export function haltOf(state: string | null): Halt {
  switch (state) {
    case 'messagesStopped':
    case 'inviteStopped':
    case 'stoppedCaught':
    case 'stoppedWhole':
      return { stopped: true, known: true };
    case 'stoppedAtSend':
      return { stopped: true, known: false };
    default:
      return NOT_STOPPED;
  }
}

export function noticeShows(halt: Halt): boolean {
  return halt.stopped && halt.known;
}

export type AfterPress = { halt: Halt; then: 'refuse' | 'go' };

/** Send on the composer: refused at once when the page knows, otherwise on to the check as ever. */
export function pressSend(halt: Halt): AfterPress {
  return noticeShows(halt) ? { halt, then: 'refuse' } : { halt, then: 'go' };
}

/** The check's own Send, Later's Schedule, an answer's Send: the server refuses each whether or not the page knew, and the page knows from then on. */
export function pressConfirm(halt: Halt): AfterPress {
  return halt.stopped ? { halt: { ...halt, known: true }, then: 'refuse' } : { halt, then: 'go' };
}
