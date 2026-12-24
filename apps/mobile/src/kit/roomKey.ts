import { type FloorTable, type RoomWord, roomWord } from '@soirely/domain';
import type { TFunction } from 'i18next';

/** The Key's shaped lines beside the Plan, in their order (sc-4026). */
export const KEY_WORDS: readonly RoomWord[] = [
  'behind',
  'waitingForChoice',
  'toServe',
  'onATray',
  'waitingOnTheKitchen',
  'notHereYet',
  'notFiredYet',
  'served',
];

/** Waiting for a choice (sc-59384) is in the Key only while a table reads it. */
export function keyWords(tables: readonly FloorTable[]): RoomWord[] {
  const choice = tables.some((table) => roomWord(table) === 'waitingForChoice');

  return KEY_WORDS.filter((word) => word !== 'waitingForChoice' || choice);
}

export const KEY_REQUEST = 'service.room.key.request';

export const KEY_FLAGGED = 'service.room.key.flaggedMeans';

/** A shaped line of the Key; Behind says the minute a tile turns Behind, as the API counts it (sc-119118). */
export function keyLine(t: TFunction, word: RoomWord, behindAfter: number | undefined): string {
  if (word === 'waitingForChoice') return t('service.room.waitingForChoice');
  if (word !== 'behind') return t(`service.floor.word.${word}`);

  return behindAfter == null
    ? t('service.room.behind')
    : t('service.room.key.behindMeans', { count: behindAfter });
}
