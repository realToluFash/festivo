import { listFormat } from '@soirely/domain';

import { creditLines } from '../../kit/checkCredits.ts';
import { unbroken } from '../writeToGuests/writeLines.ts';
import { CHANNELS, type Channel } from '../writeToGuests/writeRules.ts';
import { channelWords } from './automaticLines.ts';
import {
  type Audience,
  type Found,
  type Held,
  type Receipt,
  NAMED,
  audienceOf,
  heldIn,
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

export interface HeldWords {
  shown: string;
  /** With nothing in it that only keeps a line whole. */
  said: string;
}

export interface ResendWords {
  title: string;
  /** Who gets it, where that is one guest or the last check found other people: each group counted where that has too many to name. */
  people: readonly string[];
  counted: boolean;
  held: HeldWords | null;
  /** That it takes no credits. */
  free: string | null;
  unsure: string | null;
  left: LeftWords | null;
  cost: CostWords;
  /** What it takes now, to stand by Send. */
  charge: string | null;
  send: string;
  /** What Send says after its name. */
  described: string;
}

export interface CostWords {
  uses: string | null;
  changed: boolean;
  rest: readonly string[];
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
): { free: string | null; cost: CostWords; charge: string | null } {
  const waiting = (one: Channel) => waits.filter(({ channel }) => channel === one).length;
  const by = (one: Channel) => people.filter((person) => person.by.includes(one)).length;
  const lines = creditLines(
    {
      credits: { used: uses, after },
      textsHeld: waiting('sms'),
      whatsAppHeld: waiting('whatsapp'),
      toldByTexts: by('sms') - waiting('sms'),
      toldByWhatsApp: by('whatsapp') - waiting('whatsapp'),
    },
    ticked,
  );
  const used = lines.find((line) => line.kind === 'uses');
  const now = used == null ? null : t(`eventMessages.${used.key}`, { count: used.count });
  const changed = now != null && was != null;

  return {
    free: lines.some(({ kind }) => kind === 'emailFree')
      ? t('eventMessages.emailNoCredits')
      : lines.length === 0
        ? story(t, 'noCredits')
        : null,
    cost: {
      uses: changed ? story(t, 'usesWas', { uses: now.replace(/\.$/u, ''), previous: was }) : now,
      changed,
      rest: lines.flatMap((line) => {
        if (line.kind === 'emailEitherWay') return [t('eventMessages.emailEitherWay')];
        if (line.kind === 'waits') return [t(`eventMessages.${line.key}`, { count: line.count })];
        if (line.kind === 'uses' && line.after != null)
          return [t('eventMessages.creditsAfter', { count: line.after })];

        return [];
      }),
    },
    // The settled label is of texts. What goes by WhatsApp keeps the card's own sentence.
    charge: used?.key === 'textsUse' ? story(t, 'charge', { count: used.count }) : now,
  };
}

/** Why a channel stays, and how to leave it where another could tell somebody. */
export function heldWords({ t }: Speech, { channel, guests, others }: Held): HeldWords {
  const words = (name: (one: Channel) => string) => {
    const [other, ...more] = others;
    const first = story(t, 'held', { count: guests, channel: name(channel) });
    if (other == null) return first;

    return `${first} ${
      more.length > 0 ? story(t, 'switchAny') : story(t, 'switchTo', { channel: name(other) })
    }`;
  };

  return {
    shown: words((one) => unbroken(channelWords(t, one))),
    said: words((one) => channelWords(t, one)),
  };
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
  const [only, ...more] = audience.people;
  if (found == null || found.added.length + found.removed.length === 0)
    return only == null || more.length > 0 ? [] : [story(t, 'goesTo', { recipients: only.name })];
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
  guidance: t('eventMessages.who.addFirst'),
  leads: story(t, 'useChangeIt'),
  channels: story(t, 'selectedChannels', {
    channels: listOf(
      locale,
      audience.ticked.map((one) => channelWords(t, one)),
    ),
  }),
  left: leftWords(t, audience),
});

export function resendWords(
  speech: Speech,
  audience: Audience,
  found: Found | null,
  held: Held | null,
): ResendWords {
  const { t } = speech;
  const { people, ticked } = audience;
  const unsure = people.filter((one) => one.unsure).length;
  const title = t('eventMessages.cannotUndo', { count: people.length });
  const { free, cost, charge } = costWords(speech, audience, found?.was ?? null);
  const [only, ...more] = people;
  const paid = ticked.some((one) => one !== 'email');

  return {
    title,
    people: peopleWords(speech, audience, found),
    counted: found != null && isCounted(audience, found),
    held: held == null ? null : heldWords(speech, held),
    free: free == null ? null : unbroken(free),
    unsure: unsure === 0 ? null : t('eventMessages.who.notConfirmedIncluded', { count: unsure }),
    left: leftWords(t, audience),
    cost,
    charge,
    send: t('eventMessages.sendTo', { count: people.length }),
    described: [
      only == null || more.length > 0 ? null : story(t, 'goesTo', { recipients: only.name }),
      title,
      charge ?? (paid ? free : null),
    ]
      .filter((one) => one != null)
      .map((one) => one.replace(/\.$/u, ''))
      .join('. '),
  };
}

/** The longest reason a card can give for a channel that stays, of those ticked. */
function longestHeld(speech: Speech, ticked: readonly Channel[], most: number): Held | null {
  const [longest] = ticked
    .flatMap((channel) => {
      const rest = CHANNELS.filter((one) => one !== channel);

      return [[], ...rest.map((one) => [one]), rest].flatMap((others) =>
        [1, most].map((guests) => ({ channel, guests, others })),
      );
    })
    .map((held) => ({ held, long: heldWords(speech, held).shown.length }))
    .sort((a, b) => b.long - a.long);

  return longest?.held ?? null;
}

/** What the last check can leave of a review: each way few enough to name, the same people at another cost, each new one unconfirmed or not, and the counts as they are drawn, with nobody unsure. */
function changedForms(speech: Speech, audience: Audience): ResendWords[] {
  const { ticked, people, left, uses, after, waits } = audience;
  const paid = ticked.filter((one) => one !== 'email');
  const ways: readonly Channel[] = paid.length > 0 ? paid : ['email'];
  const held = longestHeld(speech, ticked, Math.max(2, people.length + left.length));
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
      held,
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
      resendWords(speech, audience, null, heldIn(setup, sent, audience)),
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

/** How much closer the letters of an amount and its unit may stand, in their own size. */
export const CLOSER = -0.01;

/** Whether an amount and its unit share a line: as they are, a little closer, or not at all. */
export function chargeFit({
  wide,
  room,
  size,
  letters,
}: {
  wide: number;
  room: number;
  size: number;
  letters: number;
}): 'whole' | 'closer' | 'apart' {
  if (wide <= room) return 'whole';

  return wide + CLOSER * size * letters <= room ? 'closer' : 'apart';
}

/** A charge in its label, its amount and its unit. A sentence that is not made so is its unit alone. */
export function chargeParts(words: string): { label: string; amount: string; unit: string } {
  const [, label, amount, unit] = /^(.+?:)\s(\d[\d.,\s]*\d|\d)\s(.+)$/u.exec(words) ?? [];
  if (label == null || amount == null || unit == null)
    return { label: '', amount: '', unit: words };

  return { label, amount, unit };
}
