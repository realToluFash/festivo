/* global http, json, output, ASK -- what Maestro's runScript provides */
// sc-3894 (qa4): asks the colleague driver on 127.0.0.1:47189 for ${ASK}; /new answers the night made, kept in output.night.
var response = http.get('http://127.0.0.1:47189' + ASK);
if (!response.ok) throw new Error('the driver refused ' + ASK + ': ' + response.body);
if (ASK.indexOf('/new') === 0) output.night = json(response.body);
