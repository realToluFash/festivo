/* global http, json, API, EVENT_ID, COURSE, ITEM, OTHER_EMAIL, OTHER_PASSWORD -- what Maestro's runScript provides */
// sc-179635: marks ${ITEM} run out on ${COURSE} of ${EVENT_ID} as ${OTHER_EMAIL}, so the API can be frozen before this device reads its details.
var h = { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:10573' };
var login = http.post(API + '/api/auth/login', {
  headers: h,
  body: JSON.stringify({ email: OTHER_EMAIL, password: OTHER_PASSWORD }),
});
if (login.status >= 300) throw new Error('login refused: ' + login.status + ' ' + login.body);
var token = json(login.body).accessToken;
var r = http.request(API + '/api/events/' + EVENT_ID + '/service/course/' + COURSE + '/items', {
  method: 'PUT',
  headers: Object.assign(
    { Authorization: 'Bearer ' + token, 'Idempotency-Key': String(Date.now()) },
    h,
  ),
  body: JSON.stringify({ item: ITEM, state: 'runOut', expected: { item: 'ready' } }),
});
if (r.status >= 300) throw new Error('mark refused: ' + r.status + ' ' + r.body);
