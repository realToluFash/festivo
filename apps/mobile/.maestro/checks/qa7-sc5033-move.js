/* global http, json, EMAIL, PASSWORD, EV, ITEM -- what Maestro's runScript provides */
var API = 'http://127.0.0.1:13580';
var h = { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:10673' };
var r = http.post(API + '/api/auth/login', {
  headers: h,
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
});
h['Authorization'] = 'Bearer ' + json(r.body).accessToken;
var p = json(http.get(API + '/api/events/' + EV + '/seating-plan', { headers: h }).body).seating
  .plan;
var t = p.tables.filter(function (x) {
  return x.id === ITEM;
})[0];
var u = http.request(API + '/api/events/' + EV + '/seating-plan/furniture', {
  method: 'PATCH',
  headers: h,
  body: JSON.stringify({
    items: [{ kind: 'table', id: ITEM, version: t.version, xCm: 1000, yCm: 600 }],
  }),
});
console.log('moved ' + u.status);
