import { NONE, PERSON_COLS } from './HowServiceWentModel.ts';

export interface Pair {
  label: string;
  value: string;
}

export function pairsOf(cols: readonly string[], cells: readonly string[]): Pair[] {
  return cols.slice(1).map((label, i) => ({ label, value: cells[i + 1] ?? NONE }));
}

export function personPairs(cells: readonly string[]): Pair[] {
  const figures = cells.filter((_, i) => i !== 3);

  return pairsOf(PERSON_COLS, figures);
}

export function rowLabel(cols: readonly string[], cells: readonly string[]): string {
  const head = cells[0] ?? '';
  const rest = cols
    .slice(1)
    .map((label, i) => ({ label, value: (cells[i + 1] ?? '').replace(/\n/g, ', ') }))
    .filter((pair) => pair.value !== '')
    .map((pair) => `${pair.label} ${pair.value}`);

  return [head, ...rest].join(', ');
}
