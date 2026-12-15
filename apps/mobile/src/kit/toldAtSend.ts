/** What the phone's banner shows once Send is pressed: the Cancelled banner comes down, refused or not, as the tablet's line does; any other stays (sc-170623). */
export function toldAtSend<Told extends { words: string }>(
  told: Told | null,
  cancelled: string,
): Told | null {
  return told?.words === cancelled ? null : told;
}
