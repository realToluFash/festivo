import { createReadGate } from '@soirely/domain';

/** Every read of Messages takes its turn here, and a countdown's start, its Cancel and the read that shows it make way through it: a browser opens six connections to Soirely, and the area's reads filled them while a countdown's start waited (qa7's #161653 on sc-134137). */
export let gate = createReadGate();

/** A gate with nothing out, so a read or a write one test left unanswered holds no read in the next; every suite starts with one. */
export function forgetGate(): void {
  gate = createReadGate();
}
