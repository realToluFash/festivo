import { type RefObject, useEffect, useState } from 'react';
import { Keyboard, type TextInputInstance } from 'react-native';

/** Whether the on-screen keyboard is up for `field`. Android Back puts the keyboard away and leaves the field focused, so focus alone does not say. */
export function useKeysOn(field: RefObject<TextInputInstance | null>): boolean {
  const [up, setUp] = useState(false);

  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () =>
      setUp(field.current?.isFocused() === true),
    );
    const hidden = Keyboard.addListener('keyboardDidHide', () => setUp(false));

    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [field]);

  return up;
}
