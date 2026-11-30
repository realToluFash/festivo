import { type TFunction } from 'i18next';

export function undoSaid(t: TFunction, line: string, time: string, kept: boolean): string {
  const until = t('service.floor.undoUntil', { time });

  return kept
    ? t('service.floor.undoSaidKept', { line, until, waiting: t('service.waitingToSend') })
    : t('service.floor.undoSaid', { line, until });
}
