import { PART_CREDITS, type PartCountry } from '../events/MakeLive.ts';
import {
  EARLY,
  type CannotText,
  type Closed,
  refusedBy,
  smsWhyOf,
  unavailable,
} from './CannotText.ts';
import {
  type GroupKey,
  type MarkKey,
  type Mobile,
  NOW,
  type NotReached,
  PAGE_LINE,
  type ReachGroup,
  type ReachLine,
  initialsOf,
} from './MessagesSample.ts';
import { CHANNEL_WORD, type ChannelKey, W, say } from './MessagesWords.ts';
import { QUIET_UNTIL } from './NoticeStates.ts';
import { SENDING_LINE } from './PageOnlySample.ts';
import { isQuiet } from './Sms.ts';
import { saySms } from './SmsWords.ts';
import type { Pickable } from './ToSample.ts';
import { TEXTED_LINE } from './TrySms.ts';

/** Who it reached for a message some of whose guests are in countries Soirely cannot text (sc-201616): Not sent when it never went to Twilio, Failed when Twilio refused it. */
export interface Went {
  guests: readonly Pickable[];
  channels: Readonly<Record<ChannelKey, boolean>>;
  countries: CannotText;
  sent: boolean;
}

const TEXTED_AT = '09:42';
const SEEN: ReachLine = { mark: 'delivered', word: W.theirPage, reason: say.seenAt('09:42') };

interface Channel {
  line: ReachLine;
  /** Null when it reached them; otherwise what the channel leaves them as. */
  group: GroupKey | null;
}

function emailWent(guest: Pickable, sent: boolean): Channel {
  if (guest.email == null) return { line: { mark: 'none', word: W.noEmail }, group: 'cant' };
  if (!sent) return { line: SENDING_LINE.email, group: 'inProgress' };
  if (guest.bounces === true)
    return {
      line: {
        mark: 'bounced',
        word: say.where(CHANNEL_WORD.email, W.bounced),
        reason: W.doesntExist,
      },
      group: 'bounced',
    };

  return {
    line: { mark: 'delivered', word: say.where(CHANNEL_WORD.email, W.delivered), reason: NOW },
    group: null,
  };
}

const smsLine = (mark: MarkKey, word: string, reason: string): ReachLine => ({
  mark,
  word: say.where(CHANNEL_WORD.sms, word),
  reason,
});

function textWent(guest: Pickable, { countries, sent }: Went): Channel {
  const country = guest.country ?? '';

  switch (smsWhyOf(guest, countries.closed)) {
    case 'noMobile':
      return { line: { mark: 'none', word: W.noPhone }, group: 'none' };
    case 'stopped':
      return { line: smsLine('optout', W.notSent, W.stoppedTexts), group: 'optedOut' };
    case 'closed':
      return { line: smsLine('notsent', W.notSent, unavailable(country)), group: 'cant' };
    case null:
      break;
  }
  if (countries.sentAt === EARLY) return { line: TEXTED_LINE.waiting, group: 'inProgress' };
  if (!sent) return { line: SENDING_LINE.sms, group: 'inProgress' };
  if (countries.refused?.includes(country) === true)
    return { line: smsLine('bounced', W.failedReceipt, refusedBy(country)), group: 'failed' };

  return { line: smsLine('delivered', W.delivered, TEXTED_AT), group: null };
}

/** One group a guest: reached by any channel, still going on one, else a bounced email before what stopped the text. */
function groupOf(email: Channel | null, sms: Channel | null): GroupKey | null {
  const groups = [email, sms].flatMap((one) => (one == null ? [] : [one.group]));

  if (groups.includes(null)) return null;
  if (groups.includes('inProgress')) return 'inProgress';
  if (email?.group === 'bounced') return 'bounced';

  return sms?.group ?? email?.group ?? 'cant';
}

function fixesOf(guest: Pickable, group: GroupKey, email: boolean): readonly string[] {
  if (group === 'inProgress') return [W.toldInPerson];

  return [
    ...(guest.email == null ? [W.addEmail] : []),
    ...(email && guest.bounces === true ? [W.fixEmail] : []),
    ...(guest.mobile ? [] : [W.addPhone]),
    W.toldInPerson,
  ];
}

const THEIR_TIME: Readonly<Record<string, string>> = { US: '04:41', GB: '09:41', NG: '10:41' };

/** The mobile Try SMS instead could text (sc-3966) while their country is open: no text for this message went to them, or theirs was left out while it was closed. */
function mobileOf(guest: Pickable, { countries, channels }: Went): Mobile | null {
  const now: Closed = countries.since?.closed ?? countries.closed;
  const wasClosed = smsWhyOf(guest, countries.closed) === 'closed';
  if (smsWhyOf(guest, now) != null || (channels.sms && !wasClosed)) return null;

  return {
    perPart: textsCreditsOf([guest.country]),
    theirTime: THEIR_TIME[guest.country ?? ''] ?? NOW,
  };
}

const GROUPS: readonly Omit<ReachGroup, 'people'>[] = [
  { key: 'inProgress', mark: 'sending', word: W.inProgress },
  { key: 'bounced', mark: 'bounced', word: W.bounced3 },
  { key: 'failed', mark: 'bounced', word: W.failedReceipt },
  { key: 'optedOut', mark: 'optout', word: W.optedOut },
  { key: 'none', mark: 'none', word: W.noEmailOrPhone },
  { key: 'cant', mark: 'none', word: W.cantBeTold },
];

export interface CannotTextReach {
  groups: readonly ReachGroup[];
  reachedRows: readonly NotReached[];
}

export function cannotTextReach(went: Went): CannotTextReach {
  const told = went.guests.map((guest) => {
    const email = went.channels.email ? emailWent(guest, went.sent) : null;
    const sms = went.channels.sms ? textWent(guest, went) : null;
    const group = groupOf(email, sms);
    const mobile = group == null ? null : mobileOf(guest, went);

    return {
      group,
      person: {
        key: `guest:${guest.id}` as const,
        initials: initialsOf(guest.name),
        name: guest.name,
        lines: [
          ...[email, sms].flatMap((one) => (one == null ? [] : [one.line])),
          went.sent && group == null && guest.seen === true ? SEEN : PAGE_LINE,
        ],
        fixes: group == null ? [] : fixesOf(guest, group, went.channels.email),
        ...(guest.email == null
          ? {}
          : guest.bounces === true
            ? { bounced: guest.email }
            : { emailable: true }),
        ...(mobile == null ? {} : { mobile, tellable: true, notTexted: true }),
      },
    };
  });

  return {
    groups: GROUPS.map((group) => ({
      ...group,
      people: told.filter((one) => one.group === group.key).map((one) => one.person),
    })),
    reachedRows: told.filter((one) => one.group == null).map((one) => one.person),
  };
}

/** The country that closed while this guest's Try SMS instead was open, or null while a text can still go. */
export function shutSince(
  guest: Pick<Pickable, 'mobile' | 'country' | 'stopped'> | undefined,
  { closed, since }: CannotText,
): string | null {
  return guest != null && smsWhyOf(guest, since?.closes ?? since?.closed ?? closed) === 'closed'
    ? (guest.country ?? null)
    : null;
}

const priced = (country: string): country is PartCountry => country in PART_CREDITS;

export function textsCreditsOf(countries: readonly (string | undefined)[]): number {
  return countries.reduce(
    (sum, country) => sum + (country != null && priced(country) ? PART_CREDITS[country] : 1),
    0,
  );
}

const ZONE: Readonly<Record<string, string>> = {
  US: 'America/New_York',
  GB: 'Europe/London',
  NG: 'Africa/Lagos',
};

/** The texts that wait for 09:00 where the guest is. */
export function textsWaitLine(
  countries: readonly (string | undefined)[],
  clock: string | undefined,
): string | null {
  if (clock == null) return null;
  const count = countries.filter((country) => {
    const zone = ZONE[country ?? ''];

    return zone != null && isQuiet(clock, zone);
  }).length;

  return count === 0 ? null : saySms.waits('sms', count, QUIET_UNTIL);
}
