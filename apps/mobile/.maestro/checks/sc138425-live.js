/* global http, json, output, API, ORIGIN, OTHER_EMAIL, OTHER_PASSWORD, EV, GUEST, PLACE, SEAT -- what Maestro's runScript provides */
var r = http.post(API + '/api/auth/login', {
  headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
  body: JSON.stringify({ email: OTHER_EMAIL, password: OTHER_PASSWORD }),
});
var token = json(r.body).accessToken;
var s = http.post(API + '/api/events/' + EV + '/seating-plan/guests/seat', {
  headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Authorization: 'Bearer ' + token },
  body: JSON.stringify({
    guestId: GUEST,
    kind: 'table',
    placeId: PLACE,
    seat: Number(SEAT),
    justGuest: true,
  }),
});
output.status = s.status;
