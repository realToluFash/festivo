/** What a drag, leaving the page or loading it again leaves of the room kept: nothing, so the room is what is asked then. */
export const NO_ROOM_KEPT = 0;

/** The room under the last card while the page rests: it grows at once with what a message asks and is never taken back, so nothing moves under a finger when a message leaves. */
export function roomKept(kept: number, asked: number): number {
  return Math.max(kept, asked);
}
