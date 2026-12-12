/* global http, json, output, API_URL, EV, OWNER_EMAIL, OWNER_PASSWORD, TBL_KEY, LEAD */
// sc-114607: on ${EV}, sets the floor lead to staff ${LEAD} ('none' for nobody) and keeps one open moment at ${TBL_KEY}.
var r = http.post(API_URL + '/api/auth/login', {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: OWNER_EMAIL, password: OWNER_PASSWORD }),
});
if (r.status >= 300) throw new Error('login ' + r.status + ' ' + r.body);
var h = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + json(r.body).accessToken };
function call(method, path, body) {
  var o = { method: method, headers: h };
  if (method !== 'GET') o.body = JSON.stringify(body === undefined ? {} : body);
  var s = http.request(API_URL + '/api/events/' + EV + path, o);
  if (s.status >= 300) throw new Error(method + ' ' + path + ' ' + s.status + ' ' + s.body);
  return json(s.body);
}
call('PUT', '/stations/floor-lead', { lead: LEAD === 'none' ? null : LEAD });
var open = call('GET', '/service/floor').requests.filter(function (one) {
  return one.kind === 'moment' && one.closed === null;
});
if (open.length === 0)
  call('POST', '/service/requests', {
    table: TBL_KEY,
    seat: null,
    kind: 'moment',
    words: 'Toast for the couple',
  });
output.prep = 'ok';
