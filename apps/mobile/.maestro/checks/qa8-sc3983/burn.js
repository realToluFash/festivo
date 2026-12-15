/* global http, API_URL, EV, TOKEN -- what Maestro's runScript provides */
var codes = [];
for (var i = 0; i < 30; i++) {
  var r = http.post(API_URL + '/api/assistant/events/' + EV + '/chat', {
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + TOKEN },
    body: '{}',
  });
  codes.push(r.status);
}
console.log('burn: ' + codes.join(','));
