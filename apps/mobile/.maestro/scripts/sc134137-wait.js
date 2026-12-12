/* global WAIT_MS -- what Maestro's runScript provides */
// Holds the flow for WAIT_MS: Maestro reads the screen too slowly to time a Cancel from what it sees (sc-134137).
const wait = Number(WAIT_MS);
if (!(wait > 0)) {
  throw new Error(`WAIT_MS must be a positive number of milliseconds, got ${WAIT_MS}`);
}
const end = Date.now() + wait;
while (Date.now() < end) {
  // spin: Maestro's script engine has no sleep
}
