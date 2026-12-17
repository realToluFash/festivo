/* global http, ASK -- what Maestro's runScript provides */
// sc-140932 (qa4): asks the colleague driver on 127.0.0.1:13999 for ${ASK} (here, gone, choose, clear).
var response = http.get('http://127.0.0.1:13999' + ASK);
if (!response.ok) throw new Error('the colleague driver refused ' + ASK + ': ' + response.body);
