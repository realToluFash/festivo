import type { SeatingPlan } from '@soirely/api-client';
import { guestOf, seatingName } from '@soirely/domain';

import type { Problem, Settings } from './seatingPad.ts';
import { type Sizes, type Speech, placeCalled, story } from './seatingRoomWords.ts';

const TAKEN = {
  table: 'tableNameTaken',
  row: 'rowNameTaken',
  seat: 'seatNameTaken',
} as const;

export interface About {
  kind: keyof typeof TAKEN | 'section';
  placeId: string | null;
  /** As it was typed: the refusal repeats it. */
  name: string;
}

function blankWords({ t }: Speech, kind: About['kind']): string {
  switch (kind) {
    case 'section':
      return t('seating.sectionBlank');
    case 'row':
      return story(t, 'rowBlank');
    default:
      return t('seating.tableBlank');
  }
}

/** What stopped a change to one place or one section, where it was made. */
export function problemWords(
  speech: Speech,
  plan: SeatingPlan,
  problem: Problem,
  { kind, placeId, name }: About,
): string {
  const { t } = speech;
  const called = placeId == null ? name : placeCalled(t, plan, placeId);
  const keep = (count: number) => t('seating.seatsCount', { count });

  switch (problem.kind) {
    case 'blank':
      return blankWords(speech, kind);
    case 'long':
      return kind === 'section'
        ? t('seating.sectionLong')
        : story(t, 'nameLong', { count: problem.most });
    case 'nameTaken':
      return kind === 'section'
        ? t('seating.sectionTaken', { name: name.trim() })
        : story(t, TAKEN[kind], { name: name.trim() });
    case 'outside':
      return t('seating.outside', { name: called });
    case 'belowSeated':
      return story(t, 'belowSeated', { count: problem.seated, seats: keep(problem.keep) });
    case 'pastEnd': {
      const guest = guestOf(plan, problem.guestId);

      return story(t, 'pastEnd', {
        name: guest == null ? '' : seatingName(t, guest),
        seat: problem.seat,
        seats: keep(problem.seat),
      });
    }
    case 'inUse': {
      const guest = guestOf(plan, problem.guestId);

      return t('seating.spaceTaken', { name: guest == null ? '' : seatingName(t, guest) });
    }
    default:
      return t('seating.notSaved');
  }
}

export function roomProblem(
  { t }: Speech,
  sizes: Sizes,
  { count, widthCm, lengthCm }: NonNullable<Settings['refused']>,
): string {
  return story(t, 'itemsOutside', {
    count,
    width: sizes.shown(widthCm),
    length: sizes.shown(lengthCm),
  });
}
