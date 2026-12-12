import { createContext, useContext } from 'react';

import { usePhoneWidth } from '../phoneWidth.ts';

/** sc-160238: the shell heads its desk page with the product's phone bar at 640 px or narrower; a shell that fits a phone keeps its own top. */
export const PhoneBarContext = createContext(false);

export function usePhoneBar(): boolean {
  return useContext(PhoneBarContext);
}

/** The shell's class at a phone's width: its bar (`.dp-bar`), unless it fits a phone (`.dp-fit`). */
export function usePhoneShell(fit: boolean): boolean {
  return usePhoneWidth() && !fit;
}
