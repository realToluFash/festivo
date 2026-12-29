import type { LinkReplacementNotice } from '@soirely/domain';

export interface Replacement {
  day: string;
  notice: LinkReplacementNotice;
}

export type Replacements = Readonly<Partial<Record<string, Replacement>>>;

/** Replace link landed: a new day and nothing sent for it, whatever the one before it had. */
export function replacedNow(all: Replacements, guest: string, day: string): Replacements {
  return { ...all, [guest]: { day, notice: 'unsent' } };
}

/** Send on Tell {name}?: pressing it queues the message, so it waits; only this guest's row moves. */
export function sendPressed(all: Replacements, guest: string): Replacements {
  const one = all[guest];
  return one == null ? all : { ...all, [guest]: { ...one, notice: 'pending' } };
}

/** The details opened again, by when a waiting message has gone. */
export function reopened(all: Replacements, guest: string): Replacements {
  const one = all[guest];
  return one?.notice !== 'pending' ? all : { ...all, [guest]: { ...one, notice: 'sent' } };
}

/** Only a member who manages guests is told of a replacement. */
export function replacementShown(one: Replacement | undefined, manages: boolean) {
  return manages ? (one ?? null) : null;
}
