/* global http, json, output, API_URL, WEB_URL, EMAIL, PASSWORD, SRC, DO */
// sc-160122: what the layouts check asks of the API while the app looks on. DO is seed, delete, plan or unplan.
var origin = WEB_URL;
function call(method, path, token, body) {
  var headers = { 'Content-Type': 'application/json', Origin: origin };
  if (token) headers.Authorization = 'Bearer ' + token;
  var r = http.request(API_URL + path, {
    method: method,
    headers: headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status >= 400) throw new Error(method + ' ' + path + ' ' + r.status + ' ' + r.body);
  return r.body ? json(r.body) : {};
}
var token =
  DO === 'mode'
    ? null
    : call('POST', '/api/auth/login', null, { email: EMAIL, password: PASSWORD }).accessToken;
if (DO === 'seed' || DO === 'event') {
  var org = call('GET', '/api/orgs', token).organisations[0].id;
  var ev = call('POST', '/api/orgs/' + org + '/events', token, {
    name: 'Layouts ' + Date.now(),
    type: 'wedding',
    startsAt: '2027-06-12T14:00:00',
    endsAt: '2027-06-12T23:00:00',
  });
  output.ev = (ev.event || ev).id;
  output.org = org;
  if (DO === 'seed')
    output.gone = call('POST', '/api/events/' + SRC + '/seating-layouts', token, {
      name: 'Gone soon ' + Date.now(),
    }).layout.id;
} else if (DO === 'delete') {
  call('DELETE', '/api/orgs/' + output.org + '/seating-layouts/' + output.gone, token);
} else if (DO === 'plan') {
  call('POST', '/api/events/' + output.ev + '/seating-plan', token, {
    roomName: 'Elsewhere',
    widthCm: 1500,
    lengthCm: 1000,
  });
} else if (DO === 'unplan') {
  call('DELETE', '/api/events/' + output.ev + '/seating-plan', token);
}
/* global MODE */
if (DO === 'mode')
  http.get(
    'http://127.0.0.1:28091/__qa/mode/' +
      { pass: 'off', 'fail-use': 'status:500', 'fail-list': 'status:500', conflict: 'delay:8000' }[
        MODE
      ],
  );
