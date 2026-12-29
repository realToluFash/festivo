import type { GuestAnswer, GuestDetails, GuestReplyHow } from '@soirely/api-client';
import { isHousehold, nobodyTicked, startTicks } from '@soirely/domain';

export type PlaceAnswer = 'coming' | 'notComing';
export type PlaceAnswers = Readonly<Record<string, PlaceAnswer>>;

/** A companion who has answered starts as they are, and a place only held has no answer to start from. A household's ticks say one of the two for everybody (sc-164526). */
export function startAnswers(guest: GuestDetails): PlaceAnswers {
  const ticks = startTicks(guest);

  return Object.fromEntries(
    guest.companions.flatMap(({ id, state }): [string, PlaceAnswer][] => {
      if (isHousehold(guest)) return [[id, ticks.has(id) ? 'coming' : 'notComing']];

      return state === 'coming' || state === 'notComing' ? [[id, state]] : [];
    }),
  );
}

export interface Attendance {
  places: number;
  /** Companions alone. */
  coming: number;
  pending: number;
}

export function attendanceOf(
  { companions }: Pick<GuestDetails, 'companions'>,
  answers: PlaceAnswers,
): Attendance {
  const given = companions.map(({ id }) => answers[id]);

  return {
    places: companions.length,
    coming: given.filter((one) => one === 'coming').length,
    pending: given.filter((one) => one == null).length,
  };
}

export function comingIds(answers: PlaceAnswers): ReadonlySet<string> {
  return new Set(Object.keys(answers).filter((id) => answers[id] === 'coming'));
}

export interface Form {
  answer: GuestAnswer | null;
  how: GuestReplyHow | null;
  answers: PlaceAnswers;
  holder: boolean;
}

export type Question = 'reply' | 'household' | 'how' | { place: string };

/** What Save still needs, in the order the form asks it. */
export function neededOf(guest: GuestDetails, { answer, how, answers, holder }: Form): Question[] {
  const household = isHousehold(guest);
  const ticked = comingIds(answers).size + (holder ? 1 : 0);

  return [
    ...(answer == null ? (['reply'] as const) : []),
    ...(household && nobodyTicked(answer, ticked) ? (['household'] as const) : []),
    ...(answer === 'coming' && !household
      ? guest.companions.filter(({ id }) => answers[id] == null).map(({ id }) => ({ place: id }))
      : []),
    ...(how == null ? (['how'] as const) : []),
  ];
}

export function placeIn(question: Question | undefined): string | null {
  return typeof question === 'object' ? question.place : null;
}

/** How a state of the boards finds the form. */
export interface RecordStart {
  answer?: GuestAnswer;
  how?: GuestReplyHow;
  /** In the companions' order. */
  companions?: readonly PlaceAnswer[];
  /** Save has been pressed. */
  tried?: true;
}

export function givenIn(
  { companions }: Pick<GuestDetails, 'companions'>,
  { companions: given = [] }: RecordStart,
): PlaceAnswers {
  return Object.fromEntries(
    companions.flatMap(({ id }, at): [string, PlaceAnswer][] => {
      const one = given[at];

      return one == null ? [] : [[id, one]];
    }),
  );
}
