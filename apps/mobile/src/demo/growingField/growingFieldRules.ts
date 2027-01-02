import { FACE_LINE } from '../../components/grownField.ts';

export type GrowingState = 'empty' | 'one' | 'focused' | 'wrapping' | 'cleared' | 'tall';

export const STATES: readonly { key: GrowingState; label: string }[] = [
  { key: 'empty', label: 'Empty' },
  { key: 'one', label: 'One line' },
  { key: 'focused', label: 'One line, typing' },
  { key: 'wrapping', label: 'Wrapping' },
  { key: 'cleared', label: 'Cleared' },
  { key: 'tall', label: 'Tall at rest' },
];

export const stateOf = (raw?: string): GrowingState =>
  STATES.find((state) => state.key === raw)?.key ?? 'empty';

export type GrowingFieldKey = 'name' | 'host' | 'describe' | 'note';

/** How a field starts: at one line, centring it, or tall, keeping its words at the top. */
export type StartHeight = 'single' | 'oneLine' | 'tall';

export const START_HEIGHT: Record<GrowingFieldKey, StartHeight> = {
  name: 'single',
  host: 'oneLine',
  describe: 'oneLine',
  note: 'tall',
};

/** Sample data: an event's host, its cover's description and its arrival note. */
export const SAMPLE = {
  name: 'Adaeze and Tunde’s wedding',
  host: 'Mrs Folake Adeyemi',
  hostLong: 'Chief and Mrs Oluwaseun Babatunde Adeyemi-Okonkwo of Ikoyi, Lagos',
  describe: 'The couple under the arch',
  describeLong:
    'The couple under a white rose arch in the garden, laughing, with the lagoon behind them at dusk',
  note: 'Park on Glover Road.',
  noteLong:
    'Park on Glover Road; the gate on Bourdillon is closed after 17:00.\nDoors open at 17:30.\nAsk for Tolu at the front desk.',
} as const;

export interface FieldValues {
  name: string;
  host: string;
  describe: string;
  note: string;
}

/** Each state's opening values. Cleared opens as Empty does, as the box returns to it once its words are gone; the field it names takes the keys. */
export function valuesOf(state: GrowingState): FieldValues {
  switch (state) {
    case 'one':
    case 'focused':
      return { name: SAMPLE.name, host: SAMPLE.host, describe: SAMPLE.describe, note: SAMPLE.note };
    case 'wrapping':
      return {
        name: SAMPLE.name,
        host: SAMPLE.hostLong,
        describe: SAMPLE.describeLong,
        note: SAMPLE.note,
      };
    case 'tall':
      return {
        name: SAMPLE.name,
        host: SAMPLE.host,
        describe: SAMPLE.describe,
        note: SAMPLE.noteLong,
      };
    case 'empty':
    case 'cleared':
      return { name: '', host: '', describe: '', note: '' };
  }
}

/** The field that holds the keys as the state opens, if any. */
export function focusedIn(state: GrowingState): GrowingFieldKey | null {
  if (state === 'focused' || state === 'wrapping' || state === 'cleared') return 'host';
  return null;
}

/** The box a one-line field is drawn in, in points. */
export interface OneLineBox {
  minHeight: number;
  borderWidth: number;
  paddingVertical: number;
  fontSize: number;
}

/** What iOS pads above and below a growing field's line so that, at one line, the box is exactly its `minHeight`. iOS draws a line in whole pixels, rounded up, so padding worked out from the line's own height leaves the box up to a point too tall at two pixels to a point. */
export function padForOneLine(box: OneLineBox, scale: number, pixels: number): number {
  const line = Math.ceil(FACE_LINE * box.fontSize * scale * pixels);
  const inside = Math.round((box.minHeight - 2 * box.borderWidth) * pixels);

  return Math.max(box.paddingVertical, Math.floor((inside - line) / 2) / pixels);
}

const points = (height: number) => String(Math.round(height * 10) / 10);

/** What the readout says of a box: at its starting height, or grown past it. Within half a point counts as back. */
export function heightWord(height: number, start: number | undefined): string {
  if (start == null || height === 0) return 'not measured yet';
  if (Math.abs(height - start) <= 0.5) return `${points(height)} tall, its starting height`;
  return `${points(height)} tall, grown from ${points(start)}`;
}

/** What the readout says of Event name, which the growing boxes are measured against. */
export function oneLineWord(height: number | undefined): string {
  return height == null ? 'not measured yet' : `${points(height)} tall, the one-line height`;
}
