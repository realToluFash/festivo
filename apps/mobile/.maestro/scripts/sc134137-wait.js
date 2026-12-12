/* global WAIT_MS -- what Maestro's runScript provides */
// Holds the flow for WAIT_MS: Maestro reads the screen too slowly to time a Cancel from what it sees (sc-134137).
const end = Date.now() + Number(WAIT_MS);
while (Date.now() < end) {
  // spin: Maestro's script engine has no sleep
}
