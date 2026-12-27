/* global http, json, output, API, ORG, MEMBERSHIP, OWNER_EMAIL, OWNER_PASSWORD, ROLE */
var loggedIn = http.post(API + '/api/auth/login', {
  headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:15173' },
  body: JSON.stringify({ email: OWNER_EMAIL, password: OWNER_PASSWORD }),
});
if (loggedIn.status !== 200)
  throw new Error('owner sign-in: ' + loggedIn.status + ' ' + loggedIn.body);
var login = json(loggedIn.body);
var changed = http.request(API + '/api/orgs/' + ORG + '/members/' + MEMBERSHIP, {
  method: 'PATCH',
  headers: {
    Authorization: 'Bearer ' + login.accessToken,
    'Content-Type': 'application/json',
    Origin: 'http://127.0.0.1:15173',
  },
  body: JSON.stringify({ roleId: ROLE }),
});
output.roleStatus = changed.status;
