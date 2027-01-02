import { type ComponentProps, type Ref, type RefObject, useMemo } from 'react';
import type { ViewInstance } from 'react-native';

import { TapPressable } from '../components/TapPressable.tsx';

export type Measured = Pick<ViewInstance, 'measureInWindow'>;
type Label = RefObject<Measured | null>;

const rows = new WeakSet<object>();
const wholes = new WeakSet<object>();
const labels = new WeakMap<object, Label>();

export const isPressedRow = (view: object) => rows.has(view);
export const isWholeRow = (view: object) => wholes.has(view);
export const labelOf = (row: object) => labels.get(row)?.current ?? null;

function marks(kind: WeakSet<object>, ref: Ref<ViewInstance> | undefined, label?: Label) {
  return (view: ViewInstance | null) => {
    if (view != null) kind.add(view);
    if (view != null && label != null) labels.set(view, label);
    if (typeof ref === 'function') return ref(view);
    if (ref != null) ref.current = view;

    return undefined;
  };
}

/** For a button of the app's own, which draws its own Pressable. */
export function usePressedRow(ref?: Ref<ViewInstance>, label?: Label) {
  return useMemo(() => marks(rows, ref, label), [ref, label]);
}

/** For a row with words of its own beside what is pressed in it, which come into sight with that. */
export function useWholeRow(ref?: Ref<ViewInstance>) {
  return useMemo(() => marks(wholes, ref), [ref]);
}

/** A tap alone presses it, and a phone's page knows it for what is pressed in it (phoneFoot.tsx). */
export function Pressable({
  ref,
  label,
  ...props
}: ComponentProps<typeof TapPressable> & {
  /** Its words: once they are all over the fade it is pressed, however little of the rest is. */
  label?: Label;
}) {
  return <TapPressable {...props} ref={usePressedRow(ref, label)} />;
}
