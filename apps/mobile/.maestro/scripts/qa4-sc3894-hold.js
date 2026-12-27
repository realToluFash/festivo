/* global http -- what Maestro's runScript provides */
// sc-3894 (qa4): holds the flow about 140 s, asking the driver on 127.0.0.1:47189 to answer after 20 s, seven times.
for (var i = 0; i < 7; i++) {
  var response = http.get('http://127.0.0.1:47189/hold?s=20');
  if (!response.ok) throw new Error('the driver refused /hold: ' + response.body);
}
