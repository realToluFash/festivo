import {
  CONTROL_TEXT_SIZE,
  LABEL_LINE,
  atAccessibilitySizes,
  titleSize,
} from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';

export type SheetState =
  | 'below'
  | 'none'
  | 'absent'
  | 'empty'
  | 'scrolled'
  | 'keysNoBox'
  | 'keysBox'
  | 'keysType'
  | 'keysCurrency'
  | 'keysDown'
  | 'closing';

export type PickerKey = 'type' | 'zone' | 'currency' | 'group';

export const STATES: readonly SheetState[] = [
  'below',
  'none',
  'absent',
  'empty',
  'scrolled',
  'keysNoBox',
  'keysBox',
  'keysType',
  'keysCurrency',
  'keysDown',
  'closing',
];

export const PICKERS: readonly PickerKey[] = ['type', 'zone', 'currency', 'group'];

export const stateOf = (raw?: string): SheetState =>
  STATES.find((state) => state === raw) ?? 'below';

export const pickerOf = (raw?: string): PickerKey | null =>
  PICKERS.find((picker) => picker === raw) ?? null;

export const FAR_DOWN = {
  type: 'corporate',
  zone: 'Asia/Tokyo',
  currency: 'XOF',
  group: 'g-table-9',
} as const;

/** A code the currency list does not offer, so nothing in it matches. */
export const ABSENT_CURRENCY = 'VEF';
export const UNMATCHED_SEARCH = 'Doubloon';

export interface FormValues {
  name: string;
  type: string;
  zone: string;
  currency: string;
  guest: string;
  group: string | null;
}

export const DRAFT: FormValues = {
  name: 'Adaeze and Tunde’s wedding',
  type: 'wedding',
  zone: 'Africa/Lagos',
  currency: 'NGN',
  guest: 'Mrs Folake Adeyemi',
  group: 'g-bride',
};

export interface Opening {
  values: FormValues;
  open: PickerKey | null;
  focused: 'name' | 'guest' | null;
  typed: string;
  toEnd: boolean;
  noGroups: boolean;
}

export function openingOf(state: SheetState, picker: PickerKey | null): Opening {
  const start: Opening = {
    values: DRAFT,
    open: null,
    focused: null,
    typed: '',
    toEnd: false,
    noGroups: false,
  };
  switch (state) {
    case 'below': {
      const open = picker ?? 'zone';
      return {
        ...start,
        values: {
          ...DRAFT,
          type: FAR_DOWN.type,
          zone: FAR_DOWN.zone,
          currency: FAR_DOWN.currency,
          group: FAR_DOWN.group,
        },
        open,
      };
    }
    case 'none':
      return { ...start, values: { ...DRAFT, currency: '' }, open: 'currency' };
    case 'absent':
      return { ...start, values: { ...DRAFT, currency: ABSENT_CURRENCY }, open: 'currency' };
    case 'empty':
      return picker === 'group'
        ? { ...start, values: { ...DRAFT, group: null }, open: 'group', noGroups: true }
        : { ...start, open: 'currency', typed: UNMATCHED_SEARCH };
    case 'scrolled':
      return { ...start, values: { ...DRAFT, zone: FAR_DOWN.zone }, open: 'zone', toEnd: true };
    case 'keysNoBox':
      return { ...start, values: { ...DRAFT, zone: FAR_DOWN.zone }, focused: 'name' };
    case 'keysBox':
      return { ...start, values: { ...DRAFT, group: FAR_DOWN.group }, focused: 'guest' };
    case 'keysType':
      return { ...start, values: { ...DRAFT, type: FAR_DOWN.type }, focused: 'name' };
    case 'keysCurrency':
      return { ...start, values: { ...DRAFT, currency: FAR_DOWN.currency }, focused: 'name' };
    case 'keysDown':
      return { ...start, open: picker == null || picker === 'zone' ? 'type' : picker };
    case 'closing':
      return { ...start, values: { ...DRAFT, zone: FAR_DOWN.zone } };
  }
}

/** The row the picker opens at: the current choice when the list holds it, or none, so it opens at the top with nothing selected and the form keeps its value. */
export function chosenAt<Key>(keys: readonly Key[], current: Key | null): number | null {
  if (current == null) return null;
  const at = keys.indexOf(current);

  return at < 0 ? null : at;
}

export const TITLE = 20;

/** The size nothing in the sheet is drawn larger than at the accessibility sizes, its title's own; null below them. */
export function sheetCap(fontScale: number): number | null {
  return atAccessibilitySizes(fontScale) ? titleSize(TITLE, fontScale) : null;
}

/** A search box as tall as the words typed in it are drawn, never under the kit's 48. */
export function searchHeight(fontScale: number): number {
  const drawn = Math.min(CONTROL_TEXT_SIZE * fontScale, sheetCap(fontScale) ?? Infinity);
  const words = Math.ceil(drawn * LABEL_LINE);

  return Math.max(tokens.sizeHitPhonePrimary, words + 2 * tokens.spaceXs);
}

/** How far to scroll so the chosen row shows whole just under the pinned head, a gap above it; none when it already shows whole from the top. */
export function scrollToChosen({
  rowTop,
  rowHeight,
  viewport,
  content,
  gap,
}: {
  rowTop: number;
  rowHeight: number;
  viewport: number;
  content: number;
  gap: number;
}): number {
  if (rowTop + rowHeight <= viewport) return 0;
  const most = Math.max(0, content - viewport);

  return Math.min(Math.max(0, rowTop - gap), most);
}

/** Group keeps its own frame on an iPad held sideways: the full-height panel docked at the right (sc-3785). Every other picker, and Group elsewhere, is the shared sheet. */
export function docksRight(picker: PickerKey, layout: 'phone' | 'portrait' | 'landscape'): boolean {
  return picker === 'group' && layout === 'landscape';
}

export interface SheetBox {
  key: string;
  enabled: boolean;
  designated: boolean;
}

/** Who takes the caret as a sheet opens over a field holding it: the sheet's designated text box, else its first enabled one in reading order, else nobody and the keys go down. */
export function sheetFocus(boxes: readonly SheetBox[]): string | null {
  const designated = boxes.find((box) => box.designated && box.enabled);
  if (designated != null) return designated.key;

  return boxes.find((box) => box.enabled)?.key ?? null;
}

export function boxesOf(picker: PickerKey): readonly SheetBox[] {
  switch (picker) {
    case 'zone':
      return [];
    case 'type':
    case 'currency':
      return [{ key: 'search', enabled: true, designated: true }];
    case 'group':
      return [{ key: 'chooseOrType', enabled: true, designated: true }];
  }
}
