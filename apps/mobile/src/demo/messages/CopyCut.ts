import { createContext } from 'react';

import { type AutoState, type RowView, draftLine, entryLine } from './AutomaticModel.ts';

/** sc-190495, at `copy=cut`: the linguist's proposed lines (the story's Four-locale copy inventory), each one line at the default text size, with the rest of what the old copy said in an info tip on the same screen. */
export const CopyCut = createContext(false);

export const CUT = {
  draft: 'On when the event goes live.',
  remindersLine: 'Reminders about what’s due',
  beforeLine: 'For guests who are coming',
  delivery: 'Delivery rules',
  replyBy: 'Set a reply-by date',
  about: 'About {name}',
} as const;

export type CutLines = { line: string; tip: readonly string[]; label: string };

export const aboutLabel = (name: string): string => CUT.about.replace('{name}', name);

/** A row's one line; its tip keeps the timing, the limit and the send time the row used to show. */
export function cutRow(row: Pick<RowView, 'key' | 'name' | 'when' | 'limit' | 'time'>): CutLines {
  return {
    line: row.key === 'reminders' ? CUT.remindersLine : CUT.beforeLine,
    tip: [row.when, ...(row.limit == null ? [] : [row.limit]), row.time],
    label: aboutLabel(row.name),
  };
}

/** The card's delivery rules, and without messages.manage why the switches cannot be pressed, behind one tip at its top. */
export const cutDelivery = (footer: string, noSwitch: string | null): CutLines => ({
  line: CUT.delivery,
  tip: noSwitch == null ? [footer] : [noSwitch, footer],
  label: CUT.delivery,
});

/** In a draft at `copy=cut` a row's state is the word Off, with no switch to press (sc-190521). */
export const plainOff = (s: AutoState, cut: boolean): boolean => cut && draftLine(s) != null;

/** The Messages list's Automatic messages row: a draft at `copy=cut` says the card's one line, otherwise the row reads as before. */
export const cutEntryLine = (s: AutoState, cut: boolean): string =>
  plainOff(s, cut) ? CUT.draft : entryLine(s);

export const copyCutOf = (param: string | undefined): boolean => param === 'cut';

const CUT_STATES = [
  ['live', 'Live: each row’s one line, its tip opens its timing, limit and send time'],
  ['draft', 'A draft: On when the event goes live, and each message Off in plain words'],
  ['noReplyBy', 'No reply-by date: the tip keeps the 14 days before the event'],
  ['unavailable', 'No reply-by date and 9 days to go: Set a reply-by date'],
  ['viewOnly', 'Without messages.manage: why sits in the Delivery rules tip'],
] as const;

export const COPY_CUT_BOARDS = CUT_STATES.map(([state, what]) => ({
  title: `Messages · automatic messages · copy cut · ${state}`,
  what,
  href: `/demo/automatic-messages?state=${state}&copy=cut`,
}));
