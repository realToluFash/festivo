import { createContext } from 'react';
import type { EdgeInsets } from 'react-native-safe-area-context';

/** Where iPadOS pins a sheet stacked on another sheet once the keys lift it: this much lower than a sheet over a full screen page, which the steps' lift is measured from (sc-145612). */
export const STACKED_SHEET_DROP = 10;

/** The demo itself is shown in a sheet, as it is when a link opens it over the product's Sign in sheet. */
export const DemoInSheet = createContext(false);

/** A frame shorter than the window is one a sheet holds. */
export function heldInSheet(frameHeight: number, windowHeight: number): boolean {
  return frameHeight > 0 && frameHeight < windowHeight - 1;
}

/** The insets the steps measure their sheet's place from, moved down by as much as a stacked sheet sits lower. */
export function stepInsets(insets: EdgeInsets, stacked: boolean): EdgeInsets {
  return stacked ? { ...insets, top: insets.top + STACKED_SHEET_DROP } : insets;
}
