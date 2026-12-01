/** Hands `tray`'s line to the screen reader and returns what takes it back unsaid; `said` runs once it is said, never before `say` returns. */
export type SayArrival<T> = (tray: T, said: () => void) => () => void;

export interface TrayArrivals<T extends { id: string }> {
  /** Says each tray newly here at the station shown; a station just opened says nothing, as its trays were here already. */
  show(station: string, here: readonly T[], say: SayArrival<T>): void;
  /** Takes back every line not yet said, and makes the next station shown an opening. */
  forget(): void;
}

/** A line handed over is taken back only by `forget`: TalkBack says it after a settle, and a re-read meanwhile must not lose it (sc-107769). */
export function trayArrivals<T extends { id: string }>(): TrayArrivals<T> {
  let seen: { station: string; ids: Set<string> } | null = null;
  const unsaid = new Set<() => void>();

  const forget = () => {
    unsaid.forEach((takeBack) => takeBack());
    unsaid.clear();
    seen = null;
  };

  return {
    show(station, here, say) {
      const ids = new Set(here.map((one) => one.id));
      if (seen?.station !== station) {
        forget();
        seen = { station, ids };
        return;
      }
      const before = seen.ids;
      seen = { station, ids };
      for (const tray of here) {
        if (before.has(tray.id)) continue;
        const takeBack = say(tray, () => unsaid.delete(takeBack));
        unsaid.add(takeBack);
      }
    },
    forget,
  };
}
