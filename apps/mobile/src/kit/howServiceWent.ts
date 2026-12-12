import type { OrganisationEvent } from '@soirely/api-client';
import type { EventPhase, ServiceEndedLine, WentCells, WentWords } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { blockName } from './blockName.ts';
import { itemName } from './goingWords.ts';
import { refused, stationRowShows } from './stationWayIn.ts';

export interface Pair {
  label: string;
  value: string;
}

export function wentWords(t: TFunction, timeZone: string, locale: string): WentWords {
  return {
    say: (key, values) => t(`howServiceWent.${key}`, values ?? {}),
    locale,
    timeZone,
    item: (name) => itemName(t, name),
    place: (place) => blockName(t, place),
    flag: (kind, code) =>
      t(kind === 'diet' ? `guestNeeds.dietMeal.${code}` : `guestNeeds.allergyName.${code}`),
  };
}

export function lineOf(cell: WentCells[number] | undefined, between: string): string {
  return cell == null ? '' : typeof cell === 'string' ? cell : cell.join(between);
}

/** A row as its own block: each heading with its figure, a person's empty Median wait left out. */
export function pairsOf(columns: readonly string[], cells: WentCells): Pair[] {
  return columns
    .slice(1)
    .map((label, at) => ({ label, value: lineOf(cells[at + 1], '\n') }))
    .filter((pair) => pair.value !== '');
}

/** A table's row read as one: its name, then each heading with its figure. */
export function rowLabel(columns: readonly string[], cells: WentCells): string {
  return [
    lineOf(cells[0], ', '),
    ...pairsOf(columns, cells).map((pair) => `${pair.label} ${pair.value.replaceAll('\n', ', ')}`),
  ].join(', ');
}

export function seesHowServiceWent(event: Pick<OrganisationEvent, 'permissions'>): boolean {
  return event.permissions.includes('service.manage') || event.permissions.includes('reports.read');
}

/** Whether service can have ended yet: from 00:00 in the event's zone on its first day, as the rows beside it show, and once Finished. */
export function mayHaveEnded(
  event: { startsAt: string; timeZone: string },
  phase: EventPhase,
  now: Date,
): boolean {
  return phase === 'finished' || stationRowShows(event, phase, now);
}

/** Reads the line now and every `every` ms until service has ended, after which it never changes; a finished event is read once, and a refusal ends the polling. Returns what stops it. */
export function pollServiceEnded(
  read: () => Promise<ServiceEndedLine | null>,
  phase: EventPhase,
  every: number,
  seen: (ended: ServiceEndedLine) => void,
): () => void {
  let timer: ReturnType<typeof setInterval> | null = null;
  let current = true;
  const stop = () => {
    current = false;
    if (timer != null) clearInterval(timer);
  };
  const load = () =>
    read().then(
      (ended) => {
        if (!current) return;
        if (ended != null) {
          stop();
          seen(ended);
        } else if (phase === 'finished') stop();
      },
      (error: unknown) => {
        if (refused(error)) stop();
      },
    );
  void load();
  timer = setInterval(() => void load(), every);

  return stop;
}
