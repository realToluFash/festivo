/* global http, json, EMAIL, PASSWORD, API_URL, NUMBER -- sc-149434: removes the account's other numbers, adds NG NUMBER. */
var base = { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:15173' };
var login = http.post(API_URL + '/api/auth/login', {
  headers: base,
  body: JSON.stringify({ email: EMAIL, password: PASSWORD, refreshTokenIn: 'body' }),
});
if (!login.ok) throw new Error('sign-in refused: ' + login.body);
var auth = {
  'Content-Type': 'application/json',
  Origin: base.Origin,
  Authorization: 'Bearer ' + json(login.body).accessToken,
};
var phones = json(http.get(API_URL + '/api/auth/me', { headers: auth }).body).phoneNumbers || [];
for (var i = 0; i < phones.length; i++) {
  if (phones[i].primary) continue;
  http.request(API_URL + '/api/auth/phones/' + phones[i].id, { method: 'DELETE', headers: auth });
}
var answer = http.post(API_URL + '/api/auth/phones', {
  headers: auth,
  body: JSON.stringify({ countryCode: 'NG', number: NUMBER }),
});
if (!answer.ok) throw new Error('number refused: ' + answer.body);
