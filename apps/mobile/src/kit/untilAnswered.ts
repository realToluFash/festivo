/** Runs a send and ignores the rest until it settles. State alone cannot: a press landing before the re-render still reads the old value and sends again (sc-215981). */
export function untilAnswered(): (send: () => Promise<void>) => Promise<void> {
  let going = false;

  return async (send) => {
    if (going) return;
    going = true;
    try {
      await send();
    } finally {
      going = false;
    }
  };
}
