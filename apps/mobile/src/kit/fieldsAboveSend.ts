import { type LiftFromTop, heightFromFocus, liftNeeded, offsetAboveKeyboard } from './keyboard.ts';

/** Where a block sits inside the scroll content. */
export interface Placed {
  contentY: number;
  height: number;
}

export type EventField = 'name' | 'number';

export interface EventFields {
  /** The refusal above the fields, while it shows. */
  refusal: Placed | null;
  /** Your name: its label, the field and the line under it. */
  name: Placed;
  /** Country code and Mobile number: the row and the line under it. */
  number: Placed;
  focus: EventField;
  /** The input under the caret, while one reports it: where a block taller than the room keeps its view (sc-97734). */
  input?: Placed | null;
  /** How far into `input` its typed text starts, under a label drawn inside the box: that label is what scrolls under the top bar first. */
  textTop?: number;
}

function span(from: Placed, to: Placed): Placed {
  return { contentY: from.contentY, height: to.contentY + to.height - from.contentY };
}

/** The focused field's whole block, label and line included: what the step's dock rule is given (sc-7099), whatever tier the keys leave in view. */
export function focusedBlock({ name, number, focus }: EventFields): Placed {
  return focus === 'name' ? name : number;
}

/** The field the step has in focus: the one under the caret, else the last one that had it, as the Country code list takes no input focus and coming back from it the row it sits in keeps it. */
export function fieldInFocus(
  { name, number }: { name: Placed; number: Placed },
  focus: Placed | null,
  last: EventField,
): EventField {
  if (focus == null) return last;

  return focus.contentY >= number.contentY ? 'number' : 'name';
}

/** What the step's dock rule is told (sc-7099): the focused field's block height, whether or not the caret is reported at this moment. */
export function dockedHeight(
  fields: Omit<EventFields, 'focus'>,
  focus: Placed | null,
  last: EventField,
): number {
  return focusedBlock({ ...fields, focus: fieldInFocus(fields, focus, last) }).height;
}

const fits = (block: Placed, room: number, margin: number) => block.height + 2 * margin <= room;

/** The focused input with the line under it, where the block holding it is taller than the room: stacked at the largest text, the Country code row above would otherwise take the room and leave Mobile number under the keys. Where the input's box and its line do not fit, its typed text and the line do, the label inside the box going under the top bar; where neither fits it is the box alone, and where not even the box fits, its typed text alone (sc-97734, pm 1 and 2 Dec). */
function inputWithLine(
  block: Placed,
  input: Placed | null | undefined,
  textTop: number,
  room: number,
  margin: number,
): Placed {
  if (input == null) return block;
  const from = (contentY: number): Placed | null => {
    const height = heightFromFocus(block, contentY);

    return height == null ? null : { contentY, height };
  };
  const box = from(input.contentY);
  if (box == null) return block;
  const text = from(input.contentY + textTop);
  const typed = { contentY: input.contentY + textTop, height: input.height - textTop };

  return [box, text, input].find((tail) => tail != null && fits(tail, room, margin)) ?? typed;
}

/** The focused field the keys leave in view on its own: its whole block where it fits, else its input with the line under it (WCAG 2.2 SC 2.4.11). A status at the step's top is kept with this, never with the whole block, so Mobile number stacked under the Country code row is not left under the keys after a sign-out (sc-116575). */
export function focusedInView(fields: EventFields, room: number, margin: number): Placed {
  const field = focusedBlock(fields);

  return fits(field, room, margin)
    ? field
    : inputWithLine(field, fields.input, fields.textTop ?? 0, room, margin);
}

/** What the keys leave in view above Send code (sc-97734, pm 26 Nov): the refusal and both fields when they fit, else the refusal and the focused field, else the focused field (WCAG 2.2 SC 2.4.11), and where that block is taller than the room, its focused input with the line. */
export function keptInView(fields: EventFields, room: number, margin: number): Placed {
  const { refusal, name, number } = fields;
  const field = focusedBlock(fields);
  const tiers = [span(refusal ?? name, number), ...(refusal == null ? [] : [span(refusal, field)])];

  return tiers.find((tier) => fits(tier, room, margin)) ?? focusedInView(fields, room, margin);
}

export interface FieldsInScroll extends EventFields {
  /** The scroll view's height left in sight above Send code and the keys. */
  room: number;
  /** The offset the scroll sits at now. */
  offset: number;
  margin: number;
}

/** The offset that rests what the keys leave in view `margin` above Send code, or null when it already shows: the kit's lift (`offsetAboveKeyboard`, `liftNeeded`) on what `keptInView` keeps, the scroll's sight standing in for the window. Where only the field fits, it rests there even when it shows, so the other field is never half under Send code; where not even the field fits, its top shows. */
export function offsetAboveSend(at: FieldsInScroll): number | null {
  const { room, offset, margin } = at;
  const kept = keptInView(at, room, margin);
  const sight = { scrollTop: offset, keyboardTop: offset + room, margin };
  const y = offsetAboveKeyboard({ ...kept, ...sight });
  const shows = !liftNeeded({
    shown: sight.keyboardTop,
    group: { y: kept.contentY, height: kept.height },
    focusTop: kept.contentY,
    scrollTop: offset,
    margin,
  });
  const reachesNumber = kept.contentY + kept.height >= at.number.contentY + at.number.height;
  if (y === offset || (shows && reachesNumber)) return null;

  return y;
}

export interface StatusAndField {
  /** The offset the scroll would rest at otherwise. */
  offset: number;
  /** The status line's top inside the scroll content. */
  status: number;
  /** The focused field's block. */
  field: Placed;
  /** The scroll view's height left in sight above the keys and a docked foot. */
  room: number;
  margin: number;
}

/** The offset that keeps a status at the scroll's top in sight with the focused field, moving `offset` no further than that needs; where both do not fit, only far enough to show the field's whole box, and its top where even that does not fit (ux #108226). */
export function offsetKeepingStatus({
  offset,
  status,
  field,
  room,
  margin,
}: StatusAndField): number {
  const fieldShown = field.contentY + field.height + margin - room;
  if (fieldShown > status) return Math.max(0, Math.min(fieldShown, field.contentY));

  return Math.max(0, Math.min(Math.max(offset, fieldShown), status));
}

/** Where the step goes back to after a character is typed or the phone turns, from what the rule asks measured from the top, so a scroll offset not yet reported cannot stand in for it; null where it cannot tell. */
export function restingOffset(fromTop: LiftFromTop): number | null {
  return fromTop === 'stays' ? 0 : fromTop;
}
