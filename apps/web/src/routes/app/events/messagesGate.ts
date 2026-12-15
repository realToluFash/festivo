import { createReadGate } from '@soirely/domain';

// Queue refreshes, audience and conversation reads so countdown starts can get a browser connection (sc-134137).
// Immediate New and follow-up Cancels bypass the gate so conversation reads can continue (sc-172489, sc-173263).
// Later and invitation Cancels stay gated. Change notices send immediately and never reach countdown Cancel.
export let gate = createReadGate();

/** A gate with nothing out, so a read or a write one test left unanswered holds no read in the next; every suite starts with one. */
export function forgetGate(): void {
  gate = createReadGate();
}
