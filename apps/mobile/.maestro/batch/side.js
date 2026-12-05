/* global http, json, output, SIDE -- what Maestro's runScript provides */
// sc-3963's refused saves: asks the side server named in ${SIDE} to change a message under an open Edit.
var response = http.get(SIDE);
if (!response.ok) throw new Error('the side server refused ' + SIDE + ': ' + response.body);
output.side = json(response.body);
