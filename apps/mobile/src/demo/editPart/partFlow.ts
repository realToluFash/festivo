import type { Part } from './partRules.ts';

/** Why a save came back without having saved anything. */
export type Refusal = 'notSaved' | 'changed' | 'forbidden' | 'gone' | 'ended' | 'inUse';
export type Answer = 'saved' | Refusal;
/** What the latest version turns out to be, once it is asked for. */
export type Latest = 'moved' | 'notRead' | 'over' | 'calledOff';

/** What the event answers with, one for each save and each read in turn. After the last of them every save is taken. */
export interface Server {
  saves: Answer[];
  reads: Latest[];
}

export const serverOf = (saves: readonly Answer[] = [], reads: readonly Latest[] = []): Server => ({
  saves: [...saves],
  reads: [...reads],
});

export const ANSWERS_IN = 900;

export interface Flow {
  /** What is on its way: nothing else on the form answers until it is back. */
  waits: 'save' | 'latest' | null;
  refusal: Refusal | null;
  /** The latest version did not load, so it is asked for again without a question. */
  notRead: boolean;
}

export const FRESH: Flow = { waits: null, refusal: null, notRead: false };

/** These no save can get past, so the form is left to be read. */
const LOCKING: readonly (Refusal | null)[] = ['forbidden', 'gone', 'ended'];

export const locks = ({ refusal }: Flow): boolean => LOCKING.includes(refusal);

/** A save that may be sent again stays on. After any other refusal another would only be refused the same way. */
export const savesOn = ({ waits, refusal }: Flow, changed: boolean): boolean =>
  waits == null && changed && (refusal == null || refusal === 'notSaved');

export function answered(flow: Flow, answer: Answer): Flow {
  return answer === 'saved' ? FRESH : { ...flow, waits: null, refusal: answer, notRead: false };
}

export function read(flow: Flow, latest: Latest): Flow {
  return latest === 'notRead' ? { ...flow, waits: null, notRead: true } : FRESH;
}

/** The refusals that belong to one part's own rules. */
export function mayAnswer(part: Part | 'replyBy', answer: Answer): boolean {
  if (answer === 'ended') return part === 'dates';
  if (answer === 'inUse') return part === 'currency';

  return true;
}
