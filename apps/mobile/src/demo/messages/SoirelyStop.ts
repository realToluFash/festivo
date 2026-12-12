import { ORG } from './MessagesSample.ts';

export const SOIRELY_STOP_STATES = [
  'messagesStopped',
  'messagesStoppedAtSend',
  'messagesStoppedCaught',
  'messagesStoppedWhole',
] as const;

export type SoirelyStopState = (typeof SOIRELY_STOP_STATES)[number];

export function isSoirelyStopState(state: string | null): state is SoirelyStopState {
  return SOIRELY_STOP_STATES.some((one) => one === state);
}

/** The demo's today is Tue, Nov 3 at 09:41 and Parking went at 18:20 the day before, so the stop runs that evening, while its texts wait for 09:00. */
export const STOP_AT = { date: '2026-11-02', time: '20:40' } as const;
export const QUIET_ENDS = '09:00';

/** `seen` is false while the page still shows what it loaded before the stop ran. */
export interface SoirelyStop {
  seen: boolean;
  refused: number;
}

export const STOP_SEEN: SoirelyStop = { seen: true, refused: 0 };
export const STOP_UNSEEN: SoirelyStop = { seen: false, refused: 0 };

/** `reached` is Who it reached: its Resend, Send again and Send by SMS, where the message is already on their page. */
export type Surface = 'composer' | 'invitations' | 'staffLink' | 'briefing' | 'reached';

export interface SurfaceHas {
  copyLink: boolean;
  ownWhatsApp: boolean;
}

export const SURFACE_HAS: Record<Surface, SurfaceHas> = {
  composer: { copyLink: false, ownWhatsApp: false },
  invitations: { copyLink: false, ownWhatsApp: false },
  staffLink: { copyLink: true, ownWhatsApp: false },
  briefing: { copyLink: true, ownWhatsApp: false },
  reached: { copyLink: false, ownWhatsApp: false },
};

export const STW = {
  title: 'Messages are stopped',
  notice: (org: string, when: string) =>
    `Soirely stopped messages from ${org} to guests, staff and clients on ${when}. Nothing goes by email, text or WhatsApp until Soirely lets them go again. Soirely support tells your owners why.`,
  lead: (org: string) =>
    `Not sent. Soirely stopped messages from ${org}, so nothing was queued and no credits were used.`,
  stillHere: 'Your message is still here.',
  notInvited: 'Your guests stay not yet invited.',
  ownWhatsApp: 'You can still invite from your own WhatsApp.',
  copyWorks: 'Copy link still works.',
  rowStatus: 'Not sent · Messages stopped',
  caughtWhole: (time: string, org: string) =>
    `Cancelled by Soirely at ${time}, when messages from ${org} were stopped. It will not go later.`,
  creditsBack: 'The credits set aside for it are back in your balance.',
  group: 'Not sent: messages stopped',
  groupCount: (count: number) => `${count} not sent: messages stopped`,
  caughtText: (time: string) =>
    `Text waited until ${time}, their time, and was cancelled when messages were stopped.`,
};

function wallDay(date: string, locale: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(
    new Date(`${date}T12:00:00Z`),
  );
}

export function stopWhen(locale = 'en-US'): string {
  const day = wallDay(STOP_AT.date, locale, { weekday: 'long', month: 'short', day: 'numeric' });

  return `${day} at ${STOP_AT.time}`;
}

/** The cancelled line's time: the clock, and its day, since the demo reads it the morning after. */
export function stopTime(locale = 'en-US'): string {
  const day = wallDay(STOP_AT.date, locale, { weekday: 'short', month: 'short', day: 'numeric' });

  return `${STOP_AT.time} on ${day}`;
}

export function noticeOf(
  stop: SoirelyStop | null | undefined,
  org = ORG,
  locale = 'en-US',
): { title: string; body: string } | null {
  if (stop?.seen !== true) return null;

  return { title: STW.title, body: STW.notice(org, stopWhen(locale)) };
}

export type Press = 'refuse' | 'carryOn';

/** Send with the stop known: refused at once, so no check opens. */
export function onSendPress(stop: SoirelyStop | null | undefined): Press {
  return stop?.seen === true ? 'refuse' : 'carryOn';
}

/** The check's confirming button: the stop ran after the page loaded, so Soirely refuses it here. */
export function onConfirmPress(stop: SoirelyStop | null | undefined): Press {
  return stop == null ? 'carryOn' : 'refuse';
}

export function refusedNow(stop: SoirelyStop): SoirelyStop {
  return { seen: true, refused: stop.refused + 1 };
}

export interface StopRefusal {
  lead: string;
  tail: string | null;
  words: string;
}

function tailOf(surface: Surface, has: SurfaceHas): string | null {
  switch (surface) {
    case 'composer':
      return STW.stillHere;
    case 'invitations':
      return has.ownWhatsApp ? `${STW.notInvited} ${STW.ownWhatsApp}` : STW.notInvited;
    default:
      return has.copyLink ? STW.copyWorks : null;
  }
}

export function refusalOf(
  surface: Surface,
  org = ORG,
  has: SurfaceHas = SURFACE_HAS[surface],
): StopRefusal {
  const lead = STW.lead(org);
  const tail = tailOf(surface, has);

  return { lead, tail, words: tail == null ? lead : `${lead} ${tail}` };
}

/** What Who it reached says of a message the stop cancelled whole: the credits line only when it had texts or WhatsApp messages. */
export function caughtWholeLines(
  channels: { sms: boolean; wa: boolean },
  org = ORG,
  locale = 'en-US',
): { line: string; more: string | null } {
  return {
    line: STW.caughtWhole(stopTime(locale), org),
    more: channels.sms || channels.wa ? STW.creditsBack : null,
  };
}
