/* global http, json, output, API_URL, EV, SEC, LEAD_EMAIL, LEAD_PASSWORD, TABLE, MOVE */
// sc-36033: as the floor lead (LEAD_*), moves the place whose name is TABLE in section SEC's queue: MOVE is forward, up or down. Throws unless the move is answered 200.
function ok(res, what) {
  if (res.status !== 200) throw new Error('sc36033 ' + what + ' ' + res.status);
  return json(res.body);
}
var tok = ok(
  http.post(API_URL + '/api/auth/login', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: LEAD_EMAIL, password: LEAD_PASSWORD }),
  }),
  'login',
).accessToken;
var h = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok };
var q = ok(http.get(API_URL + '/api/events/' + EV + '/service/queues', { headers: h }), 'queues');
var sec = q.sections.filter(function (s) {
  return s.id === SEC;
})[0];
if (!sec) throw new Error('sc36033 no section ' + SEC);
var place = sec.places.filter(function (p) {
  return p.name === TABLE;
})[0];
if (!place) throw new Error('sc36033 no place ' + TABLE + ' in ' + SEC);
var res = http.post(API_URL + '/api/events/' + EV + '/service/queues/' + SEC + '/moves', {
  headers: h,
  body: JSON.stringify({ table: place.key, move: MOVE }),
});
ok(res, 'move ' + MOVE);
output.moved = res.status;
output.at = Date.now();
console.log('sc36033 moved ' + TABLE + ' ' + MOVE + ' status ' + res.status + ' at ' + output.at);
