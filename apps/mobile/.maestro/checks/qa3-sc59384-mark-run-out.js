/* global http, json, output, API, EVENT_ID, COURSE, ITEM, OTHER_EMAIL, OTHER_PASSWORD -- what Maestro's runScript provides */
// sc-59384: marks ${ITEM} run out on ${COURSE} of ${EVENT_ID} as ${OTHER_EMAIL}, as a second disher would while this device's confirmation is open.
const h = { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:35173' };
const login = http.post(API + '/api/auth/login', {
  headers: h,
  body: JSON.stringify({ email: OTHER_EMAIL, password: OTHER_PASSWORD }),
});
const token = json(login.body).accessToken;
const r = http.request(API + '/api/events/' + EVENT_ID + '/service/course/' + COURSE + '/items', {
  method: 'PUT',
  headers: Object.assign(
    { Authorization: 'Bearer ' + token, 'Idempotency-Key': String(Date.now()) },
    h,
  ),
  body: JSON.stringify({ item: ITEM, state: 'runOut', expected: { item: 'ready' } }),
});
output.marked = r.status;
