/* global http, API_URL, EMAIL, PASSWORD, EV, PICKED, OTHER, TABLE, STEP -- what Maestro's runScript provides */
// sc-138459: a colleague on the API. STEP=reset unseats PICKED and OTHER; STEP=seat seats PICKED in TABLE's chair 2 and OTHER in chair 3.
var json = { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:10773' };
var login = http.post(API_URL + '/api/auth/login', {
  headers: json,
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
});
if (login.status !== 200) throw new Error('colleague sign-in: ' + login.status + ' ' + login.body);
var auth = {
  'Content-Type': 'application/json',
  Authorization: 'Bearer ' + JSON.parse(login.body).accessToken,
};
var base = API_URL + '/api/events/' + EV + '/seating-plan/guests/';
function send(path, body) {
  var r = http.post(base + path, { headers: auth, body: JSON.stringify(body) });
  if (r.status >= 300) throw new Error(path + ': ' + r.status + ' ' + r.body);
}
if (STEP === 'reset') {
  send('unseat', { guestIds: [PICKED, OTHER] });
} else {
  send('seat', { guestId: PICKED, kind: 'table', placeId: TABLE, seat: 2, justGuest: true });
  send('seat', { guestId: OTHER, kind: 'table', placeId: TABLE, seat: 3, justGuest: true });
}
