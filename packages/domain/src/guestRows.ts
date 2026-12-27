import {
  ApiError,
  type Companion,
  GUEST_ANSWERS,
  type Guest,
  type GuestAnswer,
  type GuestDetails,
} from '@soirely/api-client';
import { type Translate } from './eventWords.ts';
import { type ReplyWord, blank, companionNameOrNull, namedCount, shownReply } from './guestForm.ts';
import { type Person } from './guestView.ts';
import { formatPhone } from './phone.ts';

export const REPLY_KEY: Record<ReplyWord, string> = {
  coming: 'guestList.reply.coming',
  maybe: 'guestList.reply.maybe',
  notComing: 'guestList.reply.notComing',
  noReply: 'guestList.reply.noReply',
  held: 'guestList.reply.held',
  notYetInvited: 'guestList.reply.notYetInvited',
  walkIn: 'guestList.reply.walkIn',
};

export function repliedKey(
  guest: Pick<Guest, 'fromEmailLink' | 'whatsAppReplySource'>,
  datedOnly = false,
): string {
  const prefix = datedOnly ? 'guestList.repliedOn' : 'guestList.replied';

  switch (guest.whatsAppReplySource) {
    case 'whatsAppButton':
      return `${prefix}FromWhatsAppButton`;
    case 'whatsAppLink':
      return `${prefix}FromWhatsAppLink`;
    case 'whatsAppReminderButton':
      return `${prefix}FromWhatsAppReminderButton`;
    case 'whatsAppReminderLink':
      return `${prefix}FromWhatsAppReminderLink`;
    default:
      return guest.fromEmailLink === true ? `${prefix}FromEmailLink` : prefix;
  }
}

export function replyDate(repliedAt: string, timeZone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone }).format(
    new Date(repliedAt),
  );
}

/** One opt-out line under a contact row (sc-3969); `closes` puts Only the guest can change this. under it, once per row. */
export interface OptOutLine {
  at: string;
  closes: boolean;
}

export interface OptOutLines {
  email: OptOutLine | null;
  texts: OptOutLine | null;
  /** The WhatsApp row in its opted-out reading, which always closes its contact row. */
  whatsApp: string | null;
}

/** Only under a row that has an address, so a row that reads None has none; without guests.manage there is nothing to show. */
export function optOutLines(
  guest: Pick<GuestDetails, 'email' | 'mobile' | 'optOuts'>,
): OptOutLines {
  const said = guest.optOuts;
  const whatsApp = guest.mobile == null ? null : (said?.whatsApp ?? null);

  return {
    email: guest.email == null || said?.email == null ? null : { at: said.email, closes: true },
    texts:
      guest.mobile == null || said?.texts == null
        ? null
        : { at: said.texts, closes: whatsApp == null },
    whatsApp,
  };
}

/** What a 409 `guest_replied` on Mark as not invited names: the reply that keeps them invited and when (sc-3788). */
export function repliedRefusal(error: unknown): { reply: GuestAnswer; at: string } | null {
  if (!(error instanceof ApiError) || !error.is('guest_replied')) return null;
  const reply = GUEST_ANSWERS.find((known) => known === error.problem.reply);
  const at = error.problem.repliedAt;

  return reply == null || at == null ? null : { reply, at };
}

/** The guest's one Invitation line (sc-3788): by hand, by Soirely's message, or when they replied; null while Not yet invited. */
export function invitationLine(
  t: Translate,
  guest: Pick<Guest, 'invitation'>,
  timeZone: string,
  locale: string,
): string | null {
  const invitation = guest.invitation;
  if (invitation == null) return null;
  const date = replyDate(invitation.at, timeZone, locale);

  switch (invitation.how) {
    case 'soirelyMessage':
      return t('guestList.invitedByMessage', { date });
    case 'reply':
      return t('guestList.invitedWhenReplied', { date });
    default: {
      const how = t(`guestList.howMid.${invitation.how}`);

      return invitation.by == null
        ? t('guestList.invitedHow', { how, date })
        : t('guestList.invitedBy', { name: invitation.by, how, date });
    }
  }
}

/** A companion left blank is "Guest of <host>", numbered from the second blank one. */
export function companionShown(
  t: Translate,
  host: string,
  names: readonly (string | null)[],
  at: number,
): string {
  const name = names[at];

  if (!blank(name ?? null)) return (name ?? '').trim();
  return blankCompanionShown(t, host, blankCompanionNumber(names, at));
}

function blankCompanionNumber(names: readonly (string | null)[], at: number): number {
  return names.slice(0, at + 1).filter(blank).length;
}

function blankCompanionShown(t: Translate, host: string, nth: number): string {
  return nth > 1 ? t('guestList.guestOfNth', { host, nth }) : t('guestList.guestOf', { host });
}

export function companionFieldWords(
  t: Translate,
  holder: string,
  names: readonly string[],
  at: number,
  label: string,
): { placeholder: string; removeLabel: string; shown: string } {
  const name = names[at]?.trim() ?? '';
  const host = holder.trim();

  if (host === '') {
    const shown = name || label;

    return {
      placeholder: '',
      removeLabel: t('guestList.removeNamed', { name: shown }),
      shown,
    };
  }

  if (name !== '') {
    return { placeholder: name, removeLabel: t('guestList.removeNamed', { name }), shown: name };
  }

  const nth = blankCompanionNumber(names, at);
  const shown = blankCompanionShown(t, host, nth);

  return {
    placeholder: shown,
    removeLabel:
      nth > 1
        ? t('guestList.removeCompanionOfNth', { host, nth })
        : t('guestList.removeCompanionOf', { host }),
    shown,
  };
}

/** Record a reply starts each companion as they are, never all ticked (sc-3787). */
export function startTicks(guest: Guest): ReadonlySet<string> {
  return new Set(guest.companions.filter((one) => one.coming).map((one) => one.id));
}

/** The email address and the mobile number, for those who are sent them; null when the guest has neither. */
export function contactOf(t: Translate, guest: Guest): string | null {
  const mobile = guest.mobile == null ? null : formatPhone(guest.mobile);

  return guest.email != null && mobile != null
    ? t('guestList.contacts', { email: guest.email, mobile })
    : (guest.email ?? mobile);
}

/** How a guest's row says them: their companions named as the web says them, counted alone as the app's demo draws them, or not at all; with or without their contact. */
export interface RowLine {
  places: 'named' | 'counted' | null;
  contact: boolean;
  /** In place of the reply, as the No reply filter says how each guest was invited. */
  invitation?: string | null;
  /** The app's row says the group after the reply, a companion's being their host's (sc-5519); the web shows it as a tag. */
  group?: boolean;
}

/** A row's name and the line under it: a guest's reply and when, or how they were invited, then their places and their contact as `shown` asks; a companion's own standing. */
export function rowWords(
  t: Translate,
  { guest, companion, at }: Person,
  indent: boolean,
  timeZone: string,
  locale: string,
  shown: RowLine,
): { name: string; line: string } {
  if (companion == null) {
    const word = t(REPLY_KEY[shownReply(guest)]);
    const reply =
      shown.invitation ??
      (guest.repliedAt == null
        ? word
        : t(repliedKey(guest), {
            reply: word,
            date: replyDate(guest.repliedAt, timeZone, locale),
          }));
    const line = withPlaces(t, withGroup(t, reply, guest, shown), guest, shown.places);
    const contact = shown.contact ? contactOf(t, guest) : null;

    return {
      name: guest.fullName,
      line: contact == null ? line : t('guestList.line', { reply: line, contact }),
    };
  }

  const name = companionShown(
    t,
    guest.fullName,
    guest.companions.map((one) => one.fullName),
    at,
  );
  const hostShown = t('guestList.guestOf', { host: guest.fullName });
  const away = !indent && companion.fullName != null;
  const line =
    companion.state === 'held'
      ? away
        ? t('guestList.heldAway', { guestOf: hostShown, held: t('guestList.heldLine') })
        : t('guestList.heldLine')
      : away
        ? hostShown
        : t(REPLY_KEY[companion.state]);

  return { name, line: withGroup(t, line, guest, shown) };
}

function withGroup(t: Translate, reply: string, guest: Guest, shown: RowLine): string {
  return shown.group === true && guest.group != null
    ? t('guestList.withGroup', { reply, group: guest.group.name })
    : reply;
}

export function companionPlacesSummary(t: Translate, companions: readonly Companion[]): string {
  const named = namedCount(companions.map(companionNameOrNull));

  return t('guestList.companionsNamed', { count: companions.length, named });
}

function withPlaces(t: Translate, reply: string, guest: Guest, places: RowLine['places']): string {
  const count = guest.companions.length;
  if (places == null || count === 0) return reply;

  return t('guestList.withPlaces', {
    reply,
    places:
      places === 'counted'
        ? t('guestList.countCompanions', { count })
        : companionPlacesSummary(t, guest.companions),
  });
}
