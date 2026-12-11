/* global http, json, output, API, ORIGIN, OTHER_EMAIL, OTHER_PASSWORD, EV, PLACE, NAME -- what Maestro's runScript provides */
var h = { 'Content-Type': 'application/json', Origin: ORIGIN };
var r = http.post(API + '/api/auth/login', {
  headers: h,
  body: JSON.stringify({ email: OTHER_EMAIL, password: OTHER_PASSWORD }),
});
h.Authorization = 'Bearer ' + json(r.body).accessToken;
var p = json(http.get(API + '/api/events/' + EV + '/seating-plan', { headers: h }).body);
var t = p.seating.plan.tables.filter(function (x) {
  return x.id === PLACE;
})[0];
h['If-Match'] = '"' + t.version + '"';
var s = http.request(API + '/api/events/' + EV + '/seating-plan/tables/' + PLACE, {
  method: 'PATCH',
  headers: h,
  body: JSON.stringify({ name: NAME }),
});
output.renamed = s.status;
