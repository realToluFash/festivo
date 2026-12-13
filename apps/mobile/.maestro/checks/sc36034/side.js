/* global http, SIDE, MOVE -- what Maestro's runScript provides */
// Asks side.mjs for the moves in ${MOVE} (a query string) and throws when it refuses, so a move that did not happen fails the step and not the screenshot after it.
var response = http.get(SIDE + MOVE);
if (!response.ok) throw new Error('side.mjs refused ' + MOVE + ': ' + response.body);
