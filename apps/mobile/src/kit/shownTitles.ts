const shown = new Map<string, string | null>();

/** Records the title a screen shows at its top, by its route's key, or null for a screen that shows none; the returned function takes it back as the screen goes (sc-108272). */
export function showTitle(key: string, title: string | null): () => void {
  shown.set(key, title);

  return () => {
    if (shown.get(key) === title) shown.delete(key);
  };
}

/** The title the screen under this route's key shows at its top: null for none, undefined for a screen that never said. */
export function titleShown(key: string): string | null | undefined {
  return shown.get(key);
}

/** The title a frame's page shows at its top: the frame's own, or where the frame draws none, the one its body draws, as tablet Check-in's; none while the paused card heads it (sc-108272). */
export function titleAtTop(page: {
  title: string;
  untitled: boolean;
  shownTitle: string | null;
  paused: boolean;
}): string | null {
  if (page.paused) return null;

  return page.untitled ? page.shownTitle : page.title;
}
