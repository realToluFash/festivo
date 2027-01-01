import { type ComponentProps, type Ref, useMemo } from 'react';
import type { ViewInstance } from 'react-native';

import { TapPressable } from '../components/TapPressable.tsx';

const rows = new WeakSet<object>();
const wholes = new WeakSet<object>();

export const isPressedRow = (view: object) => rows.has(view);
export const isWholeRow = (view: object) => wholes.has(view);

function marks(kind: WeakSet<object>, ref: Ref<ViewInstance> | undefined) {
  return (view: ViewInstance | null) => {
    if (view != null) kind.add(view);
    if (typeof ref === 'function') return ref(view);
    if (ref != null) ref.current = view;

    return undefined;
  };
}

/** For a button of the app's own, which draws its own Pressable. */
export function usePressedRow(ref?: Ref<ViewInstance>) {
  return useMemo(() => marks(rows, ref), [ref]);
}

/** For a row with words of its own beside what is pressed in it, which come into sight with that. */
export function useWholeRow(ref?: Ref<ViewInstance>) {
  return useMemo(() => marks(wholes, ref), [ref]);
}

/** A tap alone presses it, and a phone's page knows it for what is pressed in it (phoneFoot.tsx). */
export function Pressable({ ref, ...props }: ComponentProps<typeof TapPressable>) {
  return <TapPressable {...props} ref={usePressedRow(ref)} />;
}
