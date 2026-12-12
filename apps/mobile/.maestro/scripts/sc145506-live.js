/* global http, json, output, API, ORIGIN, OTHER_EMAIL, OTHER_PASSWORD, EV, ACTS */
var r = http.post(API + '/api/auth/login', {
  headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
  body: JSON.stringify({ email: OTHER_EMAIL, password: OTHER_PASSWORD }),
});
var token = json(r.body).accessToken;
var headers = {
  'Content-Type': 'application/json',
  Origin: ORIGIN,
  Authorization: 'Bearer ' + token,
};
var plan = API + '/api/events/' + EV + '/seating-plan/guests/';
var statuses = [];
ACTS.split(';').forEach(function (act) {
  var p = act.split(':');
  var s =
    p[0] === 'unseat'
      ? http.post(plan + 'unseat', { headers: headers, body: JSON.stringify({ guestIds: [p[1]] }) })
      : http.post(plan + 'seat', {
          headers: headers,
          body: JSON.stringify({
            guestId: p[0],
            kind: p[1],
            placeId: p[2],
            seat: p[3] === '-' ? null : Number(p[3]),
            justGuest: false,
          }),
        });
  statuses.push(s.status);
});
output.statuses = statuses.join(',');
