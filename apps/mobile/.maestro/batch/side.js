/* global http, SIDE -- what Maestro's runScript provides */
// Asks a check's own side server at ${SIDE} to change the world, and stops the check if it refuses.
var response = http.get(SIDE);
if (!response.ok) throw new Error('the side server refused ' + SIDE + ': ' + response.body);
