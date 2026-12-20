/* global http, json, output, API_URL, EMAIL, PASSWORD, EV, GUEST, HOW -- what Maestro's runScript provides */
var login = http.post(API_URL + '/api/auth/login', {
  headers: { 'Content-Type': 'application/json', 'User-Agent': 'QA other device' },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD, refreshTokenIn: 'body' }),
});
if (!login.ok) throw new Error('sign-in elsewhere refused: ' + login.body);
var auth = {
  Authorization: 'Bearer ' + json(login.body).accessToken,
  'Content-Type': 'application/json',
};
var base = API_URL + '/api/events/' + EV + '/guests';
var r;
if (HOW === 'together') {
  r = http.post(base + '/removals', { headers: auth, body: JSON.stringify({ guestIds: [GUEST] }) });
  if (r.status !== 200) throw new Error('removal refused: ' + r.status + ' ' + r.body);
  output.removal = json(r.body).removal;
} else if (HOW === 'undo') {
  r = output.removal
    ? http.request(base + '/removals/' + output.removal, { method: 'DELETE', headers: auth })
    : http.request(base + '/' + GUEST + '/removal', { method: 'DELETE', headers: auth });
  if (r.status !== 200) throw new Error('undo refused: ' + r.status + ' ' + r.body);
} else {
  r = http.request(base + '/' + GUEST, { method: 'DELETE', headers: auth });
  if (r.status !== 204) throw new Error('removal refused: ' + r.status + ' ' + r.body);
  if (HOW === 'erase') {
    r = http.post(base + '/' + GUEST + '/erasure', { headers: auth, body: '' });
    if (r.status !== 204) throw new Error('erasure refused: ' + r.status + ' ' + r.body);
  }
}
