import { useEffect, useRef, useState } from 'react';

import { type FireState, type FireStateName, seed } from './serviceFire.ts';

export type Act = (next: FireState, focus?: string) => void;

/** The floor's state and its presses, the focus moved after each render that asks for it. */
export function useFloor(name: FireStateName): { s: FireState; act: Act } {
  const [s, setS] = useState<FireState>(() => seed(name));
  const focusTo = useRef('');

  useEffect(() => {
    if (focusTo.current === '') return;
    document.querySelector<HTMLElement>(focusTo.current)?.focus();
    focusTo.current = '';
  });

  function act(next: FireState, focus = ''): void {
    focusTo.current = focus;
    setS(next);
  }

  return { s, act };
}
