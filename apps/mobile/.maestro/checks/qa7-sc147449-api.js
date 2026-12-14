/* global http, json, output, API, EMAIL, PASSWORD, EVENT, DO, GUEST, TABLE -- Maestro's runScript */
// sc-147449 (qa7): change the plan behind the app's back, as a colleague would. DO=newSeat seats a new guest at TABLE; DO=seat seats GUEST at TABLE.
var H = { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:10673' };
var login = http.post(API + '/api/auth/login', {
  headers: H,
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
});
if (!login.ok) throw new Error('login ' + login.status + ' ' + login.body);
H.Authorization = 'Bearer ' + json(login.body).accessToken;
var guest = GUEST;
if (DO === 'newSeat') {
  var g = http.post(API + '/api/events/' + EVENT + '/guests', {
    headers: H,
    body: JSON.stringify({ fullName: 'Olu Latecomer', allowDuplicate: true }),
  });
  if (!g.ok) throw new Error('guest ' + g.status + ' ' + g.body);
  guest = json(g.body).guest.id;
  var r = http.post(API + '/api/events/' + EVENT + '/guests/' + guest + '/record-reply', {
    headers: H,
    body: JSON.stringify({ answer: 'coming', how: 'phone' }),
  });
  if (!r.ok) throw new Error('reply ' + r.status + ' ' + r.body);
}
var s = http.post(API + '/api/events/' + EVENT + '/seating-plan/guests/seat', {
  headers: H,
  body: JSON.stringify({ guestId: guest, kind: 'table', placeId: TABLE, justGuest: true }),
});
if (!s.ok) throw new Error('seat ' + s.status + ' ' + s.body);
output.seated = guest;
