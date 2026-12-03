/* global http, json, API_URL, EV, OWNER_EMAIL, OWNER_PASSWORD, LEAD */
// sc-114604: sets ${EV}'s floor lead to staff ${LEAD} mid-check, as the plan's owner would on another device.
var r = http.post(API_URL + '/api/auth/login', {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: OWNER_EMAIL, password: OWNER_PASSWORD }),
});
var h = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + json(r.body).accessToken };
var s = http.request(API_URL + '/api/events/' + EV + '/stations/floor-lead', {
  method: 'PUT',
  headers: h,
  body: JSON.stringify({ lead: LEAD }),
});
if (s.status >= 300) throw new Error('lead ' + s.status + ' ' + s.body);
