/** Where the panel stands under the room, brings its top edge into view; beside the room nothing scrolls (sc-215199). */
export function showPanel(title: HTMLElement): void {
  const side = title.closest('.sr-side');
  if (side != null && getComputedStyle(side).position === 'static') {
    side.scrollIntoView({ block: 'start' });
  }
}
