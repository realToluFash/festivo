import { type SmsWhy, refusedBy, smsWhyOf, unavailable } from './cannotText.ts';
import {
  type Inbox,
  type Kind,
  type Line,
  type MarksAt,
  type Out,
  type Phone,
  type Unreached,
  type Who,
  KIND_ORDER,
  NOW,
  NO_EMAIL,
  NO_PHONE,
  SMS_WAITING,
  arrivedPerson,
  bounced,
  legendWord,
  markedLine,
  offeredTell,
  optedOut,
  outAt,
  person,
  reachFrom,
  reachLine,
  resentPerson,
  savedOn,
  textedIn,
  textedPerson,
  updatedPerson,
} from './messages.ts';
import { type Pickable, chosenIds, mobileCountryOf, pickedOf } from './messagesChoose.ts';
import { MW } from './messagesWords.ts';
import { textCredits } from './smsCredits.ts';

/** Who it reached for a message some of whose guests are in countries Soirely cannot text (sc-201616): Not sent when it never went to Twilio, Failed when Twilio refused it. */
const TEXTED_AT = '09:42';
const THEIR_TIME: Readonly<Record<string, string>> = { US: '04:41', GB: '09:41', NG: '10:41' };
const DIGITS: Readonly<Record<string, string>> = {
  US: '12125550143',
  GB: '447700900143',
  NG: '2348035550143',
};

const SEEN: Line = { mark: 'delivered', word: MW.theirPage, why: 'Seen 09:42' };

type Going = Pick<Out, 'to' | 'ticks' | 'closed' | 'smsRefused' | 'since' | 'hour' | 'stage'>;

interface Went {
  line: Line;
  /** Null when it reached them; otherwise what the channel leaves them as. */
  kind: Kind | null;
}

function emailWent(one: Pickable, sending: boolean): Went {
  if (one.flag != null) return { line: NO_EMAIL, kind: 'noEmail' };
  if (sending)
    return { line: { mark: 'sending', word: MW.email, why: MW.sending }, kind: 'inProgress' };
  if (one.bounces === true) return { line: bounced(`${MW.doesntExist} (5.1.1)`), kind: 'bounced' };

  return {
    line: { mark: 'delivered', word: `${MW.email} · ${MW.delivered}`, why: NOW },
    kind: null,
  };
}

function notTexted(why: SmsWhy, country: string): Went {
  switch (why) {
    case 'noMobile':
      return { line: NO_PHONE, kind: 'none' };
    case 'stopped':
      return { line: optedOut('sms'), kind: 'optedOut' };
    case 'closed':
      return {
        line: { mark: 'notsent', word: `${MW.sms} · ${MW.notSent}`, why: unavailable(country) },
        kind: 'cant',
      };
  }
}

function textWent(one: Pickable, out: Going): Went {
  const country = mobileCountryOf(one) ?? '';
  const why = smsWhyOf({ ...one, country }, out.closed ?? []);

  if (why != null) return notTexted(why, country);
  if (out.hour === 'early') return { line: SMS_WAITING, kind: 'inProgress' };
  if (out.stage !== 'sent')
    return { line: { mark: 'sending', word: MW.sms, why: MW.sending }, kind: 'inProgress' };
  if (out.smsRefused?.includes(country) === true)
    return {
      line: { mark: 'bounced', word: `${MW.sms} · ${MW.failedReceipt}`, why: refusedBy(country) },
      kind: 'failed',
    };

  return {
    line: { mark: 'delivered', word: `${MW.sms} · ${MW.delivered}`, why: TEXTED_AT },
    kind: null,
  };
}

/** One group a guest: reached by any channel, still going on one, else a bounced email before what stopped the text. */
function kindOf(email: Went | null, sms: Went | null): Kind | null {
  const went = [email, sms].filter((one) => one != null);

  if (went.some((one) => one.kind == null)) return null;
  if (went.some((one) => one.kind === 'inProgress')) return 'inProgress';
  if (email?.kind === 'bounced') return 'bounced';

  return sms?.kind ?? email?.kind ?? 'cant';
}

/** Try SMS instead (sc-3966) while their country is open: no text for this message went to them, or theirs was left out while it was closed. */
function mayText(one: Pickable, out: Going): boolean {
  const country = mobileCountryOf(one) ?? '';
  const mobile = { ...one, country };
  const wasClosed = smsWhyOf(mobile, out.closed ?? []) === 'closed';

  return (
    smsWhyOf(mobile, out.since?.closed ?? out.closed ?? []) == null && (!out.ticks.sms || wasClosed)
  );
}

function fixesOf(one: Pickable, out: Going, sending: boolean): Unreached['fixes'] {
  const { ticks } = out;

  if (sending) return ['toldInPerson'];

  return [
    ...(mayText(one, out) ? (['trySms'] as const) : []),
    ...(one.flag != null ? (['addEmail'] as const) : []),
    ...(ticks.email && one.bounces === true ? (['fixEmail'] as const) : []),
    ...(one.mobile ? [] : (['addPhone'] as const)),
    'toldInPerson',
  ];
}

interface Told {
  one: Unreached;
  reached: boolean;
}

function toldOf(out: Going): readonly Told[] {
  const sending = out.stage !== 'sent';

  return pickedOf(chosenIds(out.to)).map((guest, at) => {
    const email = out.ticks.email ? emailWent(guest, sending) : null;
    const sms = out.ticks.sms ? textWent(guest, out) : null;
    const kind = kindOf(email, sms);
    const country = mobileCountryOf(guest);
    const lines = [email, sms].flatMap((went) => (went == null ? [] : [went.line]));

    return {
      reached: kind == null,
      one: {
        ...person(
          guest.id,
          guest.name,
          kind ?? 'none',
          lines,
          kind == null ? [] : fixesOf(guest, out, kind === 'inProgress'),
          at === 0 && kind == null ? SEEN : undefined,
        ),
        ...(guest.email == null ? {} : { address: guest.email }),
        ...(country == null
          ? {}
          : {
              phone: {
                perPart: textCredits({ parts: 1, country }),
                theirTime: THEIR_TIME[country] ?? NOW,
                digits: DIGITS[country] ?? '',
                ...(guest.stoppedTexts === true ? { stopped: true } : {}),
              },
            }),
      },
    };
  });
}

export function cannotTextReached(out: Going): number {
  return toldOf(out).filter((told) => told.reached).length;
}

/** The mobile Send by SMS texts, or the country that closed while its preview was open; null for a guest this message does not offer it to. */
export function recoveryOf(
  inbox: Inbox,
  at: MarksAt,
  id: string,
): { phone: Phone; shut: string | null } | null {
  const out = outAt(inbox, at);
  const phone = out == null ? null : toldOf(out).find(({ one }) => one.id === id)?.one.phone;
  if (out?.closed == null || phone == null) return null;
  const guest = pickedOf([id])[0];
  const country = guest == null ? undefined : mobileCountryOf(guest);
  const closed = out.since?.closes ?? out.since?.closed ?? out.closed;

  return { phone, shut: country != null && closed.includes(country) ? country : null };
}

export function cannotTextWho(inbox: Inbox, at: MarksAt): Who {
  const out = outAt(inbox, at);
  const told = out == null ? [] : toldOf(out);
  const marks = inbox.marked[at] ?? [];
  const landed = inbox.landed?.[at] ?? [];
  const reached = told.filter((one) => one.reached).map(({ one }) => one);
  const missed = told
    .filter((one) => !one.reached)
    .map(({ one }) =>
      offeredTell(
        resentPerson(
          textedPerson(updatedPerson(one, savedOn(inbox, one.id, at)), textedIn(inbox, at, one.id)),
          inbox.resent?.[at],
        ),
      ),
    );
  const left = missed.filter((one) => !marks.includes(one.id));
  const arrived = left.filter((one) => landed.includes(one.id)).map(arrivedPerson);
  const people = left.filter((one) => !landed.includes(one.id));
  const marked = marks
    .flatMap((id) => missed.filter((one) => one.id === id))
    .map(({ updated: _updated, offer: _offer, ...one }) => ({
      ...one,
      lines: [...one.lines, markedLine()],
      fixes: [],
    }));
  const reach = reachFrom(told.length, out?.seen ?? 0, people);

  return {
    reach,
    line: reachLine(reach),
    groups: [
      ...KIND_ORDER.map((kind) => {
        const these = people.filter((one) => one.kind === kind);

        return { key: kind, name: legendWord(kind), people: these, count: these.length, more: 0 };
      }),
      { key: 'told', name: MW.markedAsTold, people: marked, count: marked.length, more: 0 },
      {
        key: 'reached',
        name: MW.legendReached,
        people: [...arrived, ...reached],
        count: arrived.length + reached.length,
        more: 0,
      },
    ],
    waiting: people.filter((one) => one.kind !== 'inProgress'),
  };
}
