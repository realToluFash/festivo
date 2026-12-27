/* global http, json, output, HELPER_URL, ASK -- what Maestro's runScript provides */
// Asks the harness (qa-env.mjs batch) for ${ASK}, again while it answers wait, and leaves
// its answer in output.helper. A two-factor code can be up to a step away. An ask the harness
// holds for the API is asked again for as long as the harness waits on it (10 minutes at most,
// then it answers with the service that is not back): about 8 s an ask, 100 asks is the cap.
var answer = null;
var waited = 0;
for (var i = 0; i < 100 && answer === null; i++) {
  var response = http.get(HELPER_URL + ASK);
  if (!response.ok) throw new Error('the harness refused ' + ASK + ': ' + response.body);
  var body = json(response.body);
  if (!body.wait) answer = body;
  else if (!body.api && ++waited >= 12) break;
}
if (answer === null) throw new Error('the harness never answered ' + ASK);
output.helper = answer;
