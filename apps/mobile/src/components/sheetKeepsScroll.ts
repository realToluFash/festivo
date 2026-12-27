/**
 * Whether a sheet takes a scroll's finger rather than let it bubble past its modal to the screen's scroll, whose release would close the keys (sc-138190). Only while a finger is down: a momentum scroll that claimed it would hold the next tap away from the sheet's controls.
 */
export function sheetKeepsScroll(fingersDown: number): boolean {
  return fingersDown > 0;
}
