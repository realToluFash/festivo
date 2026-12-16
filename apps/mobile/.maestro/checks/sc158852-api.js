/* global http, json, output, API, EMAIL, PASSWORD, DO, EV, ORG, LAYOUT -- sc-158852: change the server under the open tablet (409: start a plan; 404: delete the layout) */
var h = { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:35173' };
var login = http.post(API + '/api/auth/login', {
  headers: h,
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
});
h.Authorization = 'Bearer ' + json(login.body).accessToken;
var r;
if (DO === 'plan')
  r = http.post(API + '/api/events/' + EV + '/seating-plan', {
    headers: h,
    body: JSON.stringify({ roomName: 'Made on the web', widthCm: 1200, lengthCm: 1500 }),
  });
if (DO === 'delete')
  r = http.request(API + '/api/orgs/' + ORG + '/seating-layouts/' + LAYOUT, {
    method: 'DELETE',
    headers: h,
  });
output.status = r.status;
if (r.status >= 300) throw new Error(DO + ' answered ' + r.status + ' ' + r.body);
