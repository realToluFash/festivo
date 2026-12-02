import type { FloorWord } from '@soirely/domain';
import type { TFunction } from 'i18next';

/** The Key's shaped lines beside the Plan, in their order (sc-4026). */
export const KEY_WORDS: readonly FloorWord[] = [
  'behind',
  'toServe',
  'onATray',
  'waitingOnTheKitchen',
  'notHereYet',
  'notFiredYet',
  'served',
];

/** A shaped line of the Key; Behind says the minute a tile turns Behind, as the API counts it (sc-119118). */
export function keyLine(t: TFunction, word: FloorWord, behindAfter: number | undefined): string {
  if (word !== 'behind') return t(`service.floor.word.${word}`);

  return behindAfter == null
    ? t('service.room.behind')
    : t('service.room.key.behindMeans', { count: behindAfter });
}
