/* global http, json, API_URL, EV, EMAIL, PASSWORD */
// sc-120206 (qa3): another device adds "Straw" at three tables of ${EV} while Add request is open.
var t = json(
  http.post(API_URL + '/api/auth/login', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  }).body,
).accessToken;
var h = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t };
var tables = json(
  http.request(API_URL + '/api/events/' + EV + '/service/floor', { method: 'GET', headers: h })
    .body,
).room.tables;
for (var i = 1; i < 4; i++) {
  var r = http.post(API_URL + '/api/events/' + EV + '/service/requests', {
    headers: h,
    body: JSON.stringify({ table: tables[i].key, seat: null, kind: 'table', words: 'Straw' }),
  });
  if (r.status >= 300) throw new Error('add ' + r.status + ' ' + r.body);
}
