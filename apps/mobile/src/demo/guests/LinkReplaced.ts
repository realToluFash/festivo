import type { MarkKey } from '../../components/MessageMarks.tsx';

/** sc-203099: what Soirely's own message about a guest's latest replacement did, whichever button sent it. Copying the link and telling them in person never change it. */
export type LinkNotice = 'unsent' | 'pending' | 'sent' | 'notSent' | 'unknown';

export interface Replacement {
  day: string;
  notice: LinkNotice;
}

/** sc-203099's words, proposals for [en]. */
export const NOTICE_LINE: Record<LinkNotice, string> = {
  unsent: 'Soirely hasn’t sent them the new link yet.',
  pending: 'Soirely’s message with the new link is waiting to go.',
  sent: 'Soirely sent them the new link.',
  notSent: 'Soirely’s message with the new link didn’t go out.',
  unknown: 'There’s no record of whether Soirely sent them the new link.',
};

/** The shapes Who it reached gives the same outcomes; unsent and unknown are not outcomes, so words alone. */
export const NOTICE_MARK: Record<LinkNotice, MarkKey | null> = {
  unsent: null,
  pending: 'waiting',
  sent: 'sent',
  notSent: 'notsent',
  unknown: null,
};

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
