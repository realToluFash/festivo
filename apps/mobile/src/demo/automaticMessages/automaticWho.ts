import type { GuestMessageDelivery } from '@soirely/api-client';
import {
  type Show,
  type WhoGroup,
  formatEventClock,
  formatEventDate,
  numberFormat,
  onlyEmailLackedPhone,
} from '@soirely/domain';

import type { MarkKey } from '../../components/MessageMarks.tsx';
import { beforeDeliveryWhen, reachLinesOf } from '../../kit/guestMessages.ts';
import {
  EMPTY_SHOW,
  type RowAction,
  UPDATE_WORD,
  type WhoPerson,
  showHead,
  showWord,
  sumLine,
  whoView,
} from '../../kit/whoReached.ts';
import { rowTo } from '../writeToGuests/writeLines.ts';
import { channelsWords, nameOf, sentWords } from './automaticLines.ts';
import { channelsGone, reachOf } from './automaticPaid.ts';
import {
  type Receipt,
  canBeTold,
  deliveriesOf,
  isOnItsWay,
  sentAt,
  noEmailIn,
  sentOf,
  untoldBy,
  updatesTo,
} from './automaticReceipt.ts';
import { type Setup, nowOf } from './automaticRules.ts';
import { type Speech, story } from './automaticWords.ts';

export interface WhoLine {
  mark: MarkKey;
  word: string;
  more: string | null;
}

export interface WhoGuest {
  id: string;
  name: string;
  lines: readonly WhoLine[];
  updated: readonly string[];
  told: WhoLine | null;
  actions: readonly RowAction[];
}

export interface WhoPart {
  group: WhoGroup;
  mark: MarkKey;
  count: number;
  words: string;
}

export interface WhoPage {
  title: string;
  /** Under the title: how it went, and for a message the planner wrote, to whom and when. */
  under: string;
  sentOn: string | null;
  reached: string;
  sum: string;
  parts: readonly WhoPart[];
  show: Show;
  head: string;
  items: readonly { key: Show; words: string; count: string }[];
  groups: readonly { group: WhoGroup; words: string; count: string; guests: readonly WhoGuest[] }[];
  /** Said in place of the list where what is shown has nobody. */
  empty: string | null;
  /** Somebody could be told by a resend, or was not reached and this member may not send. */
  foot: 'resend' | 'readOnly' | null;
}

const apart = (line: string, more: string): Pick<WhoLine, 'word' | 'more'> =>
  line.endsWith(` · ${more}`)
    ? { word: line.slice(0, -` · ${more}`.length), more }
    : { word: line, more: null };

function linesOf(
  { t, locale, i18n }: Speech,
  lines: readonly GuestMessageDelivery[],
  when: (at: string) => string,
  arrivedOnly: boolean,
): WhoLine[] {
  const none = (key: string): WhoLine => ({ mark: 'none', word: t(key), more: null });
  if (onlyEmailLackedPhone(lines))
    return [none('eventMessages.noEmail'), none('eventMessages.noPhone')];

  const at = { locale, arrivedOnly, showAddress: false };

  return reachLinesOf(i18n.t, lines, when, true, at).map((line, index) =>
    lines[index]?.reason === 'no_address'
      ? none(line.channel === 'email' ? 'eventMessages.noEmail' : 'eventMessages.noPhone')
      : { mark: line.mark, word: line.word, more: line.details.join(' · ') || null },
  );
}

/** Who one message reached, all of it from the same lines the timeline and the Messages tab count. */
export function whoPageOf(
  speech: Speech,
  setup: Setup,
  receipt: Receipt,
  picked: Show | null,
): WhoPage | null {
  const sent = sentOf(setup, receipt);
  if (sent == null) return null;
  const { t, locale } = speech;
  const { zone } = setup.event;
  const now = nowOf(setup);
  const before = receipt === 'before';
  const at = new Date(sentAt(setup, sent)).toISOString();
  const when = (then: string) => beforeDeliveryWhen(then, new Date(now), zone, locale);
  const deliveries = deliveriesOf(setup, sent);
  const guests = setup.guests.filter(({ id }) => sent.to.includes(id));
  const told = sent.told ?? {};
  const listed = whoView(
    speech.i18n.t,
    {
      deliveries,
      told,
      textable: [],
      untold: untoldBy(setup, sent),
      updated: Object.fromEntries(guests.map((guest) => [guest.id, updatesTo(sent, guest)])),
      noEmailGuests: noEmailIn(sent, deliveries),
      recoveryGuests: canBeTold(setup, sent),
    },
    {
      picked,
      before,
      now,
      can: { manages: setup.may.manage, addresses: setup.may.manage },
      when,
      locale,
    },
  );
  const more = (key: Show) =>
    sent.more != null && [sent.more.group, 'notReached', 'everyone'].includes(key)
      ? sent.more.count
      : 0;
  const counted = <One extends { key: Show; count: number }>(one: One): One => ({
    ...one,
    count: one.count + more(one.key),
  });
  const view = {
    ...listed,
    of: listed.of + more('everyone'),
    parts: listed.parts.map(counted),
    items: listed.items.map(counted),
  };
  const { format: figure } = numberFormat(locale);
  const guestOf = (group: WhoGroup, { guestId, name, ...person }: WhoPerson): WhoGuest => ({
    id: guestId,
    name,
    lines:
      group === 'pageOnly'
        ? person.lines.map(({ mark, word }) => ({ mark, word, more: null }))
        : linesOf(speech, person.deliveries, when, !before),
    updated: person.updated.map((one) => t(UPDATE_WORD[one])),
    told:
      person.told == null
        ? null
        : {
            mark: 'delivered',
            ...apart(
              t('eventMessages.who.markedToldLine', {
                who: person.told.by,
                when: when(person.told.at),
              }),
              when(person.told.at),
            ),
          },
    // Nobody can do anything for whom it is on its way to.
    actions: group === 'inProgress' ? [] : person.actions,
  });
  const noEmail = view.parts.find(({ key }) => key === 'noEmail');
  const neither = before
    ? deliveries.filter(({ guestId, lackedPhone }) => lackedPhone && !(guestId in told)).length
    : 0;
  const under = channelsWords(speech, channelsGone(setup, sent));
  const reached = { count: view.reached, total: view.of };
  const looks = !setup.may.manage && view.reached < view.of;
  const empty = EMPTY_SHOW[view.show];

  return {
    title:
      'title' in sent
        ? sent.title
        : t('eventMessages.automatic.sentTitle', { name: nameOf(t, sent.message) }),
    under: !('title' in sent)
      ? under
      : [
          rowTo(t, sent.audience, sent.saved).shown,
          ...(under === '' ? [] : [under]),
          `${formatEventDate(at, zone, locale, false)}, ${formatEventClock(at, zone, locale)}`,
        ].join(' · '),
    sentOn: 'day' in sent ? sentWords(speech, reachOf(setup, sent)) : null,
    reached: t(
      isOnItsWay(setup, sent) ? 'eventMessages.reachedSoFar' : 'eventMessages.reached',
      reached,
    ),
    sum: [
      sumLine(
        speech.i18n.t,
        { ...view, parts: view.parts.filter(({ key }) => key !== 'noEmail') },
        locale,
      ),
      neither > 0 && story(t, 'hadNeither', { count: neither }),
      noEmail != null &&
        noEmail.count > neither &&
        t('eventMessages.withNoEmail', { count: noEmail.count - neither }),
    ]
      .filter(Boolean)
      .join(' · '),
    parts: [
      { key: 'reached' as const, mark: 'delivered' as const, count: view.reached },
      ...view.parts,
    ]
      .filter(({ count }) => count > 0)
      .map(({ key, mark, count }) => ({
        group: key,
        mark,
        count,
        words: `${figure(count)} ${showWord(speech.i18n.t, key)}`,
      })),
    show: view.show,
    head: showHead(speech.i18n.t, view, locale),
    items: view.items.map(({ key, count }) => ({
      key,
      words: showWord(speech.i18n.t, key),
      count: figure(count),
    })),
    groups: view.sections.map(({ group, people }) => ({
      group,
      words: showWord(speech.i18n.t, group),
      count: figure(people.length + more(group)),
      guests: people.map((person) => guestOf(group, person)),
    })),
    empty: view.sections.length > 0 || empty == null ? null : t(empty),
    foot: view.resend > 0 ? 'resend' : looks ? 'readOnly' : null,
  };
}
