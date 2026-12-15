import { createReadGate } from '@soirely/domain';

/** The area's refreshes, its audience book and a conversation's messages take their turn here, and a countdown's start, its Cancel and the read that shows it make way through it: a browser opens six connections to Soirely, and the area's reads filled them while a countdown's start waited (qa7's #161653 on sc-134137). An immediate follow-up's Cancel bypasses the gate so it cannot hold up other conversations (sc-172489). A preview, an audience match and a scheduled message's check go round it, so a read added beside them is outside it until it is passed through `gate`. */
export let gate = createReadGate();

/** A gate with nothing out, so a read or a write one test left unanswered holds no read in the next; every suite starts with one. */
export function forgetGate(): void {
  gate = createReadGate();
}
