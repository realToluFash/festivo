/* global http, json, output, API_URL, EV, SEC, LEAD_EMAIL, LEAD_PASSWORD, TABLE, MOVE */
// sc-36033: as the floor lead (LEAD_*), moves the place whose name is TABLE in section SEC's queue: MOVE is forward, up or down, or "reset" to put the queue back in its starting order.
var r = http.post(API_URL + '/api/auth/login', {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: LEAD_EMAIL, password: LEAD_PASSWORD }),
});
var tok = json(r.body).accessToken;
var h = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok };
var q = json(http.get(API_URL + '/api/events/' + EV + '/service/queues', { headers: h }).body);
var sec = q.sections.filter(function (s) {
  return s.id === SEC;
})[0];
var place = sec.places.filter(function (p) {
  return p.name === TABLE;
})[0];
var res = http.post(API_URL + '/api/events/' + EV + '/service/queues/' + SEC + '/moves', {
  headers: h,
  body: JSON.stringify({ table: place.key, move: MOVE }),
});
output.moved = res.status;
output.at = Date.now();
console.log('sc36033 moved ' + TABLE + ' ' + MOVE + ' status ' + res.status + ' at ' + output.at);
