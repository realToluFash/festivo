/* global http, json, output, QAPI, QORIGIN, OTHER_EMAIL, OTHER_PASSWORD, EV, GUEST, PLACE, SEAT -- what Maestro's runScript provides */
var r = http.post(QAPI + '/api/auth/login', {
  headers: { 'Content-Type': 'application/json', Origin: QORIGIN },
  body: JSON.stringify({ email: OTHER_EMAIL, password: OTHER_PASSWORD }),
});
var token = json(r.body).accessToken;
var s = http.post(QAPI + '/api/events/' + EV + '/seating-plan/guests/seat', {
  headers: {
    'Content-Type': 'application/json',
    Origin: QORIGIN,
    Authorization: 'Bearer ' + token,
  },
  body: JSON.stringify({
    guestId: GUEST,
    kind: 'table',
    placeId: PLACE,
    seat: Number(SEAT),
    justGuest: true,
  }),
});
output.status = s.status;
