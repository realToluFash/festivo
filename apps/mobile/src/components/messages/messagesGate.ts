import { createReadGate } from '@soirely/domain';

/** Every read of Messages takes its turn here, and a countdown's start and its Cancel make way through it, so neither waits behind a read (sc-134137). */
export const gate = createReadGate();
