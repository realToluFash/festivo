/* global output, UNTIL */
// Waits until UNTIL ms after output.t0, the tap this check times from.
var end = output.t0 + Number(UNTIL);
while (Date.now() < end) {}
