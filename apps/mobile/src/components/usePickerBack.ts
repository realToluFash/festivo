import { useRef, useState } from 'react';

import { markBackTiming } from './backTiming.ts';
import type { KeysBackAsk } from './EscapeAsBack.tsx';

export function usePickerBack<Picker>(initial: Picker | null) {
  const [picker, setPicker] = useState(initial);
  const active = useRef(initial);

  function show(next: Picker | null): void {
    active.current = next;
    setPicker(next);
  }

  function keysBack(leave: () => void): KeysBackAsk {
    function afterPicker(): void {
      // Leave guards register after the choice and its dirty state have rendered.
      setTimeout(leave, 0);
    }

    return {
      asks: picker != null,
      onBack: () => {
        markBackTiming('js_picker_back_handler');
        if (active.current == null) afterPicker();
      },
      onWindowBack: (dismiss) => {
        if (active.current == null) afterPicker();
        else dismiss();
      },
    };
  }

  return { picker, show, keysBack };
}
