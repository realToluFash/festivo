import { createContext } from 'react';

import type { RowView } from './AutomaticModel.ts';

/** sc-190495, at `copy=cut`: each helper line fits one line at the default text size, and the rest of what it said moves into an info tip on the same row. */
export const CopyCut = createContext(false);

export const CUT = {
  draft: 'They turn on when the event goes live.',
  draftTip: 'These are off while the event is a draft, and turn on when it goes live.',
  remindersLine: '7 days and 1 day before each date closes.',
  beforeLine: 'The day before, to guests who are coming.',
  footerLine: 'Sent the way each guest was invited.',
  about: 'About {name}',
  aboutFooter: 'About how these are sent',
  aboutDraft: 'About a draft event',
} as const;

export type CutLines = { line: string; tip: readonly string[]; label: string };

export const aboutLabel = (name: string): string => CUT.about.replace('{name}', name);

/** A row's one line; its tip keeps every condition the old paragraph and its limit line gave. */
export function cutRow(row: Pick<RowView, 'key' | 'name' | 'when' | 'limit'>): CutLines {
  return {
    line: row.key === 'reminders' ? CUT.remindersLine : CUT.beforeLine,
    tip: row.limit == null ? [row.when] : [row.when, row.limit],
    label: aboutLabel(row.name),
  };
}

export const cutFooter = (footer: string): CutLines => ({
  line: CUT.footerLine,
  tip: [footer],
  label: CUT.aboutFooter,
});

export const CUT_DRAFT: CutLines = { line: CUT.draft, tip: [CUT.draftTip], label: CUT.aboutDraft };

export const copyCutOf = (param: string | undefined): boolean => param === 'cut';

const CUT_STATES = [
  ['live', 'Live: each row’s one line, its info tip opens what the paragraph said'],
  ['draft', 'A draft: they turn on when the event goes live, the rest in the tip'],
  ['noReplyBy', 'No reply-by date: the tip keeps the 14 days before the event'],
  ['viewOnly', 'Without messages.manage: the same lines and tips, switches read only'],
] as const;

export const COPY_CUT_BOARDS = CUT_STATES.map(([state, what]) => ({
  title: `Messages · automatic messages · copy cut · ${state}`,
  what,
  href: `/demo/automatic-messages?state=${state}&copy=cut`,
}));
