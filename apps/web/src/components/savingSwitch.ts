/** A switch that saves the moment it is flipped (sc-3978's shape): what is saved, what it shows, and whether this person may change it. */
export interface SavingSwitch {
  saved: boolean;
  shown: boolean;
  busy: boolean;
  failed: boolean;
  canChange: boolean;
}

export function savingSwitch(saved: boolean, canChange: boolean): SavingSwitch {
  return { saved, shown: saved, busy: false, failed: false, canChange };
}

/** A press shows the new value at once; ignored for a person who may not change it, and while saving unless `lock` is off (sc-3991 saves the last flip). */
export function switchPressed(
  now: SavingSwitch,
  next: boolean,
  { lock = true }: { lock?: boolean } = {},
): SavingSwitch {
  if ((lock && now.busy) || !now.canChange) return now;

  return { ...now, shown: next, busy: true, failed: false };
}

/** Saved, it shows what the server holds; not saved, it goes back to what was saved and says so; refused, it goes back and is no longer this person's to change. */
export function switchSettled(
  now: SavingSwitch,
  answer: { saved: boolean } | 'failed' | 'refused',
): SavingSwitch {
  if (answer === 'refused')
    return { ...now, shown: now.saved, busy: false, failed: false, canChange: false };
  if (answer === 'failed') return { ...now, shown: now.saved, busy: false, failed: true };

  return { ...now, saved: answer.saved, shown: answer.saved, busy: false, failed: false };
}
