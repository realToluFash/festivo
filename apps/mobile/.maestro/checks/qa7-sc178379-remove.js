/* global http, json, API_URL, EMAIL, PASSWORD, EV, GUEST -- what Maestro's runScript provides */
// sc-178379: removes GUEST, the follow-up's last recipient, from EV while the composer is still open on the phone.
var login = http.post(API_URL + '/api/auth/login', {
  headers: { 'Content-Type': 'application/json', 'User-Agent': 'QA other device' },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD, refreshTokenIn: 'body' }),
});
if (!login.ok) throw new Error('sign-in elsewhere refused: ' + login.body);
var token = json(login.body).accessToken;
var removed = http.request(API_URL + '/api/events/' + EV + '/guests/' + GUEST, {
  method: 'DELETE',
  headers: { Authorization: 'Bearer ' + token },
});
if (removed.status !== 204)
  throw new Error('removal refused: ' + removed.status + ' ' + removed.body);
