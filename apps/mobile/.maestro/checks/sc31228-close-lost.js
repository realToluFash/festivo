/* global http, json, output, API_URL, EMAIL, PASSWORD, ORG, ENQ -- what Maestro's runScript provides */
// sc-31228 (qa6): closes ENQ as Lost through the API, as another person would while the Book form is open.
var login = http.post(API_URL + '/api/auth/login', {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
});
var token = json(login.body).accessToken;
var closed = http.post(API_URL + '/api/orgs/' + ORG + '/enquiries/' + ENQ + '/close', {
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
  body: JSON.stringify({ reason: 'chose_someone_else' }),
});
output.closed = closed.status;
