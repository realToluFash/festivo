import { listFormat } from '@soirely/domain';

import { creditLines } from '../../kit/checkCredits.ts';
import { CHANNELS, type Channel } from '../writeToGuests/writeRules.ts';
import { type Audience, type Found, type Receipt, audienceOf, sentOf } from './automaticReceipt.ts';
import type { Setup } from './automaticRules.ts';
import { type Say, type Speech, story } from './automaticWords.ts';

const WHY = {
  neither: 'eventMessages.who.noEmailOrPhone',
  noEmail: 'eventMessages.noEmail',
  noPhone: 'eventMessages.noPhone',
} as const;

export interface ResendWords {
  title: string;
  /** Who gets it now and who no longer does, where the last check found other people. */
  people: readonly string[];
  unsure: string | null;
  left: { head: string; names: readonly string[]; all: string } | null;
  cost: readonly string[];
  /** The first line of it is not what it was. */
  costs: 'same' | 'changed';
  send: string;
}

export const foundWords = (t: Say, { added, removed, was }: Found): string => {
  const people = added.length + removed.length > 0;

  return story(t, !people ? 'costChanged' : was == null ? 'peopleChanged' : 'bothChanged');
};

function costWords({ t }: Speech, { ticked, people, uses, after }: Audience, was: number | null) {
  const by = (one: string) =>
    people.filter((person) => person.by.some((way) => way === one)).length;
  const lines = creditLines(
    {
      credits: { used: uses, after },
      textsHeld: 0,
      whatsAppHeld: 0,
      toldByTexts: by('sms'),
      toldByWhatsApp: by('whatsapp'),
    },
    ticked,
  );

  return lines.flatMap((line) => {
    if (line.kind !== 'uses')
      return line.kind === 'emailFree' ? [t('eventMessages.emailNoCredits')] : [];
    const now = t(`eventMessages.${line.key}`, { count: line.count });

    return [
      was == null ? now : story(t, 'usesWas', { uses: now.replace(/\.$/u, ''), previous: was }),
      t('eventMessages.creditsAfter', { count: after }),
    ];
  });
}

export function resendWords(speech: Speech, audience: Audience, found: Found | null): ResendWords {
  const { t, locale } = speech;
  const { people, left } = audience;
  const list = listFormat(locale, { type: 'conjunction' });
  const added = new Set(found?.added);
  const unsure = people.filter((one) => one.unsure).length;
  const names = [...people].sort((a, b) => Number(added.has(a.name)) - Number(added.has(b.name)));
  const moved = found != null && found.added.length + found.removed.length > 0;

  return {
    title: t('eventMessages.cannotUndo', { count: people.length }),
    people: !moved
      ? []
      : [
          story(t, 'goesTo', {
            recipients: list.format(
              names.map(({ name }) => (added.has(name) ? story(t, 'newOne', { name }) : name)),
            ),
          }),
          ...found.removed.map((name) => story(t, 'noLonger', { name })),
        ],
    unsure: unsure === 0 ? null : t('eventMessages.who.notConfirmedIncluded', { count: unsure }),
    left:
      left.length === 0
        ? null
        : {
            head: t('eventMessages.who.stillCant', { count: left.length }),
            names: left.map(({ name, why }) => `${name} · ${t(WHY[why])}`),
            all: t('eventMessages.seeAll', { count: left.length }),
          },
    cost: costWords(speech, audience, found?.was ?? null),
    costs: found?.was == null ? 'same' : 'changed',
    send: t('eventMessages.sendTo', { count: people.length }),
  };
}

/** All the review can say while its channels are ticked and unticked, for whom it is about now. */
export function formsOf(speech: Speech, setup: Setup, receipt: Receipt): ResendWords[] {
  const sent = sentOf(setup, receipt);
  if (sent == null) return [];
  const every = CHANNELS.reduce<readonly (readonly Channel[])[]>(
    (sets, channel) => [...sets, ...sets.map((ticked) => [...ticked, channel])],
    [[]],
  );

  return every
    .map((ticked) => audienceOf(setup, sent, ticked))
    .filter(({ people }) => people.length > 0)
    .map((audience) => resendWords(speech, audience, null));
}
