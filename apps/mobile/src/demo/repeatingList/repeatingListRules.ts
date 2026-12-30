import type { Language } from '../writeToGuests/writeWords.ts';

export type ListKind = 'hosts' | 'companions';
export type ListState = 'empty' | 'one' | 'many' | 'full';

export const HOSTS_MOST = 6;
export const COMPANIONS_MOST = 10;

export const KINDS: readonly ListKind[] = ['hosts', 'companions'];
export const STATES: readonly { key: ListState; label: string }[] = [
  { key: 'empty', label: 'Empty' },
  { key: 'one', label: 'One item' },
  { key: 'many', label: 'Several items' },
  { key: 'full', label: 'At the limit' },
];

export const kindOf = (raw?: string): ListKind => KINDS.find((kind) => kind === raw) ?? 'hosts';

export const stateOf = (raw?: string): ListState =>
  STATES.find((state) => state.key === raw)?.key ?? 'many';

export interface Keyed {
  key: number;
}

export interface Removal<T extends Keyed> {
  item: T;
  at: number;
  name: string;
}

/** A form's repeating list as the draft holds it: removals edit only this, and the form's save applies them. */
export interface ListDraft<T extends Keyed> {
  items: readonly T[];
  removed: Removal<T> | null;
}

export function draftOf<T extends Keyed>(items: readonly T[]): ListDraft<T> {
  return { items, removed: null };
}

export function nextKey<T extends Keyed>(draft: ListDraft<T>): number {
  const keys = [...draft.items, ...(draft.removed == null ? [] : [draft.removed.item])].map(
    (one) => one.key,
  );

  return Math.max(0, ...keys) + 1;
}

/** An item that takes the last place ends Undo, which could only bring the list back past its limit. */
export function added<T extends Keyed>(draft: ListDraft<T>, item: T, most: number): ListDraft<T> {
  const items = [...draft.items, item];

  return { items, removed: items.length >= most ? null : draft.removed };
}

/** `name` is the item as the list called it before the removal, so Undo still says "host 3 of 3" once the list is shorter. */
export function removedAt<T extends Keyed>(
  draft: ListDraft<T>,
  at: number,
  name: string,
): ListDraft<T> {
  const item = draft.items[at];
  if (item == null) return draft;

  return { items: draft.items.filter((_, here) => here !== at), removed: { item, at, name } };
}

/** Puts the latest removal back where it was, or at the end if the list has since grown shorter. */
export function undone<T extends Keyed>(draft: ListDraft<T>): ListDraft<T> {
  if (draft.removed == null) return draft;
  const { item, at } = draft.removed;
  const where = Math.min(at, draft.items.length);

  return {
    items: [...draft.items.slice(0, where), item, ...draft.items.slice(where)],
    removed: null,
  };
}

const UNNAMED_REMOVED: Record<ListKind, string> = {
  hosts: 'Host removed.',
  companions: 'Companion removed.',
};

export const removedLine = (kind: ListKind, name: string): string =>
  name.trim() === '' ? UNNAMED_REMOVED[kind] : `${name.trim()} removed.`;

const HOST_REMOVED: Record<Exclude<Language, 'en'>, { named: string; blank: string }> = {
  es: { named: 'Se ha quitado a {{name}}.', blank: 'Se ha quitado un anfitrión.' },
  fr: { named: 'Vous avez retiré {{name}}.', blank: 'Vous avez retiré un hôte.' },
  pt: { named: 'Removeu {{name}}.', blank: 'Removeu um anfitrião.' },
};

export function hostRemovedLine(language: Language, name: string): string {
  if (language === 'en') return removedLine('hosts', name);
  const { named, blank } = HOST_REMOVED[language];

  return name.trim() === '' ? blank : named.replace('{{name}}', () => name.trim());
}

export function movedTo<T extends Keyed>(
  draft: ListDraft<T>,
  from: number,
  to: number,
): ListDraft<T> {
  const item = draft.items[from];
  const last = draft.items.length - 1;
  const target = Math.max(0, Math.min(to, last));
  if (item == null || target === from) return draft;
  const rest = draft.items.filter((_, here) => here !== from);

  return { ...draft, items: [...rest.slice(0, target), item, ...rest.slice(target)] };
}

export function settled<T extends Keyed>(draft: ListDraft<T>): ListDraft<T> {
  return { ...draft, removed: null };
}

/** What the list says of its own accord. Null stands where a language has no approved words for it yet. */
export interface ListWords {
  undo: string;
  undoNamed: (name: string) => string;
  undoBelow: string | null;
  back: ((name: string) => string) | null;
  moved: (name: string, place: number, count: number) => string;
  moveUp: string | null;
  moveDown: string | null;
  moveUpNamed: (name: string) => string;
  moveDownNamed: (name: string) => string;
  reorder: (name: string, place: number, count: number) => string;
  reorderHint: string | null;
  remove: string;
  removeNamed: (name: string) => string;
  keep: (name: string) => string;
}

export const LIST_WORDS: ListWords = {
  undo: 'Undo',
  undoNamed: (name) => `Undo removing ${name}`,
  undoBelow: 'Undo is under the list.',
  back: (name) => `${name} is back`,
  moved: (name, place, count) => `${name} moved to ${place} of ${count}`,
  moveUp: 'Move up',
  moveDown: 'Move down',
  moveUpNamed: (name) => `Move ${name} up`,
  moveDownNamed: (name) => `Move ${name} down`,
  reorder: (name, place, count) => `Reorder ${name}, ${place} of ${count}`,
  reorderHint: 'Drag to move, or double tap for Move up and Move down.',
  remove: 'Remove',
  removeNamed: (name) => `Remove ${name}`,
  keep: (name) => `Keep ${name}`,
};

export const reorders = (count: number): boolean => count >= 2;

export function movesOf(at: number, count: number): { up: boolean; down: boolean } {
  if (!reorders(count)) return { up: false, down: false };

  return { up: at > 0, down: at < count - 1 };
}

export interface RowBox {
  y: number;
  height: number;
}

/** Where a dragged row lands: past the middle of a row, it takes that row's place. */
export function dragTarget(from: number, dy: number, rows: readonly RowBox[]): number {
  const dragged = rows[from];
  if (dragged == null) return from;
  const middle = dragged.y + dy + dragged.height / 2;

  return rows.filter((row, here) => here !== from && row.y + row.height / 2 < middle).length;
}

export function shiftOf(at: number, from: number, target: number, span: number): number {
  if (from < target && at > from && at <= target) return -span;
  if (target < from && at >= target && at < from) return span;

  return 0;
}

export const SWIPE_REVEAL = 96;
const SWIPE_FLICK = 0.4;

/** A swipe left opens past half the button, or on a quick flick; anything else closes again and leaves the row as it was. */
export function swipeOpens(dx: number, vx: number, open: boolean): boolean {
  const at = (open ? -SWIPE_REVEAL : 0) + dx;
  if (vx < -SWIPE_FLICK) return true;
  if (vx > SWIPE_FLICK) return false;

  return at < -SWIPE_REVEAL / 2;
}

export function swipeOffset(dx: number, open: boolean): number {
  const at = (open ? -SWIPE_REVEAL : 0) + dx;
  if (at > 0) return 0;
  if (at < -SWIPE_REVEAL) return -SWIPE_REVEAL + (at + SWIPE_REVEAL) / 3;

  return at;
}

export const isSwipe = (dx: number, dy: number): boolean =>
  Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.5;

export interface Host extends Keyed {
  name: string;
}

export interface Companion extends Keyed {
  name: string;
  diet: readonly string[];
  note: string;
}

export const DIETS: readonly string[] = ['Vegetarian', 'Vegan', 'Halal', 'Kosher', 'Gluten free'];

/** Sample data only: an event's hosts, and a guest with the people they bring. */
export const SAMPLE = {
  eventName: 'Adaeze and Tunde’s wedding',
  hosts: [
    'Mrs Folake Adeyemi',
    'Mr Bayo Adeyemi',
    'Chief Emeka Okafor',
    'Mrs Ngozi Okafor',
    'Mrs Yewande Balogun',
    'Mr Segun Balogun',
  ],
  guest: 'Nadia Bello',
  companions: [
    { name: 'Kunle Bello', diet: ['Vegetarian'], note: '' },
    { name: 'Zara Bello', diet: [], note: 'Brings her own high chair.' },
    { name: '', diet: ['Halal'], note: '' },
    { name: 'Amina Bello', diet: ['Halal'], note: '' },
    { name: 'Sadiq Bello', diet: [], note: '' },
    { name: 'Halima Bello', diet: ['Gluten free'], note: '' },
    { name: 'Musa Bello', diet: [], note: '' },
    { name: 'Tola Adeniyi', diet: ['Vegan'], note: '' },
    { name: 'Femi Adeniyi', diet: [], note: '' },
    { name: '', diet: [], note: '' },
  ],
} as const;

const COUNT = { empty: 0, one: 1, many: 3 } as const;

const countOf = (state: ListState, most: number): number =>
  state === 'full' ? most : COUNT[state];

export function hostsOf(state: ListState): Host[] {
  return SAMPLE.hosts
    .slice(0, countOf(state, HOSTS_MOST))
    .map((name, at) => ({ key: at + 1, name }));
}

export function companionsOf(state: ListState): Companion[] {
  return SAMPLE.companions
    .slice(0, countOf(state, COMPANIONS_MOST))
    .map((one, at) => ({ key: at + 1, name: one.name, diet: [...one.diet], note: one.note }));
}

export function companionShown(companion: Companion, guest: string, blankNth: number): string {
  const name = companion.name.trim();
  if (name !== '') return name;

  return blankNth > 1 ? `${guest}’s guest ${blankNth}` : `${guest}’s guest`;
}

export function blankNth(companions: readonly Companion[], at: number): number {
  return companions.slice(0, at + 1).filter((one) => one.name.trim() === '').length;
}

export function needsLine(companion: Companion): string {
  const parts = [...companion.diet, ...(companion.note.trim() === '' ? [] : ['Private note'])];

  return parts.length === 0 ? 'None recorded' : parts.join(' · ');
}

export const placeWords = (at: number, count: number): string => `${at + 1} of ${count}`;
