/* global http, json, output, API, EV, WHO_EMAIL, WHO_PASSWORD, WORDS, ACT */
// sc-105569: closes the open request at ${EV} whose words are ${WORDS} as another device would, Done or Declined (ACT).
var r = http.post(API + '/api/auth/login', {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: WHO_EMAIL, password: WHO_PASSWORD }),
});
var token = json(r.body).accessToken;
var h = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token };
var floor = json(http.get(API + '/api/events/' + EV + '/service/floor', { headers: h }).body);
var open = floor.requests.filter(function (one) {
  return one.words === WORDS && one.closed === null;
});
var last = open[open.length - 1];
var path =
  API +
  '/api/events/' +
  EV +
  '/service/requests/' +
  last.id +
  (ACT === 'decline' ? '/declined' : '/done');
var s = http.post(path, {
  headers: h,
  body: JSON.stringify(ACT === 'decline' ? { reason: 'Closed on another device' } : {}),
});
output.act = s.status;
console.log('act ' + ACT + ' ' + WORDS + ' ' + s.status);
