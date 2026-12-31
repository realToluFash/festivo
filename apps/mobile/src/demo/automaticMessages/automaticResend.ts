import { listFormat } from '@soirely/domain';

import { creditLines } from '../../kit/checkCredits.ts';
import { CHANNELS, type Channel } from '../writeToGuests/writeRules.ts';
import { channelWords } from './automaticLines.ts';
import {
  type Audience,
  type Found,
  type Receipt,
  NAMED,
  audienceOf,
  isCounted,
  sentOf,
} from './automaticReceipt.ts';
import type { Setup } from './automaticRules.ts';
import { type Say, type Speech, story } from './automaticWords.ts';

const WHY = {
  neither: 'eventMessages.who.noEmailOrPhone',
  noEmail: 'eventMessages.noEmail',
  noPhone: 'eventMessages.noPhone',
} as const;

export interface LeftWords {
  head: string;
  names: readonly string[];
  all: string;
}

export interface ResendWords {
  title: string;
  /** Who gets it now and who no longer does, where the last check found other people: each group counted where that has too many to name. */
  people: readonly string[];
  counted: boolean;
  unsure: string | null;
  left: LeftWords | null;
  cost: readonly string[];
  /** The first line of it is not what it was. */
  costs: 'same' | 'changed';
  send: string;
}

export const foundWords = (
  t: Say,
  { people }: Audience,
  { added, removed, was }: Found,
): string => {
  if (people.length === 0) return story(t, 'nobodyNow');
  const others = added.length + removed.length > 0;

  return story(t, !others ? 'costChanged' : was == null ? 'peopleChanged' : 'bothChanged');
};

function costWords(
  { t }: Speech,
  { ticked, people, uses, after, waits }: Audience,
  was: number | null,
) {
  const held = (one: Channel) => waits.filter(({ channel }) => channel === one).length;
  const by = (one: Channel) => people.filter((person) => person.by.includes(one)).length;
  const lines = creditLines(
    {
      credits: { used: uses, after },
      textsHeld: held('sms'),
      whatsAppHeld: held('whatsapp'),
      toldByTexts: by('sms') - held('sms'),
      toldByWhatsApp: by('whatsapp') - held('whatsapp'),
    },
    ticked,
  );

  return lines.flatMap((line) => {
    if (line.kind === 'emailFree') return [t('eventMessages.emailNoCredits')];
    if (line.kind === 'emailEitherWay') return [t('eventMessages.emailEitherWay')];
    if (line.kind === 'waits') return [t(`eventMessages.${line.key}`, { count: line.count })];
    const now = t(`eventMessages.${line.key}`, { count: line.count });

    return [
      was == null ? now : story(t, 'usesWas', { uses: now.replace(/\.$/u, ''), previous: was }),
      ...(line.after == null ? [] : [t('eventMessages.creditsAfter', { count: line.after })]),
    ];
  });
}

const listOf = (locale: string, words: readonly string[]) =>
  listFormat(locale, { type: 'conjunction' }).format(words);

/** Whom it goes to now, each new one after the others with its mark. */
function goesTo(t: Say, { people }: Audience, { added }: Found): { name: string; mark: string }[] {
  const isNew = ({ name }: { name: string }) => added.includes(name);

  return [...people.filter((one) => !isNew(one)), ...people.filter(isNew)].map((one) => ({
    name: one.name,
    mark: isNew(one) ? story(t, 'newOne', { name: '' }) : '',
  }));
}

const countWords = (t: Say, people: number, added: number, removed: number) => [
  story(t, 'recipients', { count: people }),
  story(t, 'guestsAdded', { count: added }),
  story(t, 'guestsRemoved', { count: removed }),
];

function peopleWords({ t, locale }: Speech, audience: Audience, found: Found | null): string[] {
  if (found == null || found.added.length + found.removed.length === 0) return [];
  if (isCounted(audience, found))
    return countWords(t, audience.people.length, found.added.length, found.removed.length);

  return [
    story(t, 'goesTo', {
      recipients: listOf(
        locale,
        goesTo(t, audience, found).map(({ name, mark }) => `${name}${mark}`),
      ),
    }),
    ...found.removed.map((name) => story(t, 'noLonger', { name })),
  ];
}

const leftWords = (t: Say, { left }: Audience): LeftWords | null =>
  left.length === 0
    ? null
    : {
        head: t('eventMessages.who.stillCant', { count: left.length }),
        names: left.map(({ name, why }) => `${name} · ${t(WHY[why])}`),
        all: t('eventMessages.seeAll', { count: left.length }),
      };

/** Both groups in full, each under its count. */
export function guestLists(t: Say, audience: Audience, found: Found) {
  const [now, , gone] = countWords(t, audience.people.length, 0, found.removed.length);

  return [
    { head: now, names: goesTo(t, audience, found) },
    { head: gone, names: found.removed.map((name) => ({ name, mark: '' })) },
  ].filter(({ names }) => names.length > 0);
}

/** The card where nobody is left whom the channels ticked can tell. */
export const nobodyWords = ({ t, locale }: Speech, audience: Audience) => ({
  title: t('eventMessages.who.noneTellable', { count: audience.left.length }),
  guidance: `${t('eventMessages.who.addFirst')} ${story(t, 'useChangeIt')}`,
  channels: story(t, 'selectedChannels', {
    channels: listOf(
      locale,
      audience.ticked.map((one) => channelWords(t, one)),
    ),
  }),
  left: leftWords(t, audience),
});

export function resendWords(speech: Speech, audience: Audience, found: Found | null): ResendWords {
  const { t } = speech;
  const { people } = audience;
  const unsure = people.filter((one) => one.unsure).length;

  return {
    title: t('eventMessages.cannotUndo', { count: people.length }),
    people: peopleWords(speech, audience, found),
    counted: found != null && isCounted(audience, found),
    unsure: unsure === 0 ? null : t('eventMessages.who.notConfirmedIncluded', { count: unsure }),
    left: leftWords(t, audience),
    cost: costWords(speech, audience, found?.was ?? null),
    costs: found?.was == null ? 'same' : 'changed',
    send: t('eventMessages.sendTo', { count: people.length }),
  };
}

/** What the last check can leave of a review: each way few enough to name, the same people at another cost, each new one unconfirmed or not, and the counts as they are drawn, with nobody unsure. */
function changedForms(speech: Speech, audience: Audience): ResendWords[] {
  const { ticked, people, left, uses, after, waits } = audience;
  const paid = ticked.filter((one) => one !== 'email');
  const ways: readonly Channel[] = paid.length > 0 ? paid : ['email'];
  const longest = <One extends { name: string }>(those: readonly One[]) =>
    [...those].sort((a, b) => b.name.length - a.name.length);
  const changed = (
    by: Channel,
    from: Audience['people'],
    gone: number,
    come: number,
    doubts = 0,
  ): ResendWords => {
    const removed = from.slice(0, gone);
    const added = longest(left).slice(0, come);
    const now = uses + (by === 'email' ? 0 : Math.max(1, come));
    const stay = people.filter((one) => !removed.includes(one));
    const gains = by === 'email' || come > 0 ? null : stay.find((one) => !one.by.includes(by));

    return resendWords(
      speech,
      {
        ticked,
        people: [
          ...stay.map((one) => (one === gains ? { ...one, by: [...one.by, by] } : one)),
          ...added.map(({ id, name }, index) => ({ id, name, by: [by], unsure: index < doubts })),
        ],
        left: left.filter((one) => !added.includes(one)),
        uses: now,
        after,
        waits,
      },
      {
        added: added.map(({ name }) => name),
        removed: removed.map(({ name }) => name),
        was: now === uses ? null : uses,
      },
    );
  };
  const few = [0, 1, NAMED];
  const named = ways.flatMap((by) =>
    [longest(people), longest(people).reverse()].flatMap((from) =>
      few.flatMap((gone) =>
        few
          .filter((come) => gone <= people.length && come <= left.length)
          .filter((come) => people.length - gone + come > 0)
          .flatMap((come) =>
            Array.from({ length: come + 1 }, (_, doubts) => changed(by, from, gone, come, doubts)),
          )
          .filter(({ counted }) => !counted),
      ),
    ),
  );
  const gone = people.length > NAMED + 1 ? 1 : 0;
  const come = gone > 0 ? 0 : Math.max(1, NAMED + 1 - people.length);
  if (come > left.length) return named;
  const all = countWords(speech.t, people.length + left.length, left.length, people.length);

  return [
    ...named,
    ...ways.map((by) => ({ ...changed(by, people, gone, come), people: all, unsure: null })),
  ];
}

/** All the review can say of whom it is about as it opens: by any of the channels, and what the last check can leave by them. */
export function formsOf(speech: Speech, receipt: Receipt, setup: Setup): ResendWords[] {
  const sent = sentOf(setup, receipt);
  if (sent == null) return [];
  const every = CHANNELS.reduce<readonly (readonly Channel[])[]>(
    (sets, channel) => [...sets, ...sets.map((ticked) => [...ticked, channel])],
    [[]],
  );
  const forms = every
    .map((ticked) => audienceOf(setup, sent, ticked))
    .filter(({ people }) => people.length > 0)
    .flatMap((audience) => [
      resendWords(speech, audience, null),
      ...changedForms(speech, audience),
    ]);

  return [...new Map(forms.map((form) => [JSON.stringify(form), form])).values()];
}

const LINE = 24;
const LETTERS = 16;

/** How tall the one line of a message's head may stand at the head's foot, once the page has gone `past` its top: null while the head is whole, and 0 where the line's letters would be cut. */
export function lineLeft(past: number, tall: number, scale: number): number | null {
  if (past <= 0) return null;
  const left = Math.min(LINE, Math.round(tall - past));

  return left < LETTERS * Math.max(scale, 1) ? 0 : left;
}
