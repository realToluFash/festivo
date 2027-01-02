import { useEffect, useEffectEvent, useRef } from 'react';
import { type FocusEvent, Keyboard, Platform, TextInput, type ViewInstance } from 'react-native';

import { putKeysDownThen } from '../components/keyboardWatch.ts';
import { useScreenReaderOn } from '../components/screenReaderFocus.ts';
import { outFrom } from '../components/viewsOut.ts';

const SETTLES_MS = 160;
const FIELD = /TextInput/u;
const nothing = () => undefined;

interface Focus {
  settled: (view: ViewInstance) => void;
  field?: (view: ViewInstance) => void;
}

/** `onFocus` for a page: `settled` hears what a key's focus went to, once nothing is moving. Tab leaves Android's keys up as it goes on from a field, or has them rise after it has gone on, and either way over what it goes to, so they are put away first (sc-204075). A screen reader's page stays as it is. */
export function useFocusSettled({ settled, field = nothing }: Focus): (event: FocusEvent) => void {
  const reader = useScreenReaderOn();
  const typed = useRef<ViewInstance | null>(null);
  const on = useRef<ViewInstance | null>(null);
  const cancel = useRef<() => void>(nothing);

  const settle = (view: ViewInstance) => {
    cancel.current();
    if (Platform.OS === 'android' && !reader && typed.current != null && Keyboard.isVisible()) {
      cancel.current = putKeysDownThen(() => settled(view), SETTLES_MS, typed.current);
      return;
    }
    const wait = setTimeout(() => settled(view), SETTLES_MS);
    cancel.current = () => clearTimeout(wait);
  };
  const rose = useEffectEvent(() => {
    if (on.current != null && TextInput.State.currentlyFocusedInput() == null) settle(on.current);
  });
  useEffect(() => {
    const shown =
      Platform.OS === 'android' ? Keyboard.addListener('keyboardDidShow', () => rose()) : null;

    return () => {
      shown?.remove();
      cancel.current();
    };
  }, []);

  return ({ target }) => {
    const [view] = outFrom(target);
    if (view == null) return;
    cancel.current();
    const isField = FIELD.test(view.tagName);
    on.current = isField ? null : view;
    if (!isField) return settle(view);
    typed.current = view;

    return field(view);
  };
}
