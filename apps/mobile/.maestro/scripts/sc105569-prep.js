/* global http, json, output, API_URL, EV, OWNER_EMAIL, OWNER_PASSWORD, W1_EMAIL, W1_PASSWORD, W2_EMAIL, W2_PASSWORD, GUESTS, NAME */
// sc-105569, sc-109776: a fresh table named ${NAME} on ${EV} with four guests and five requests: two nobody has taken (A high chair, Ice please), one Grace (W1) took, one Tope (W2) took, and a moment. Leaves its name in output.tbl.
function login(email, password) {
  var r = http.post(API_URL + '/api/auth/login', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email, password: password }),
  });
  if (r.status >= 300) throw new Error('login ' + email + ' ' + r.status + ' ' + r.body);
  return json(r.body).accessToken;
}
function call(token, method, path, body, extra) {
  var headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token };
  if (extra) for (var k in extra) headers[k] = extra[k];
  var r = http.request(API_URL + '/api/events/' + EV + path, {
    method: method,
    headers: headers,
    body: JSON.stringify(body === undefined ? {} : body),
  });
  if (r.status >= 300) throw new Error(method + ' ' + path + ' ' + r.status + ' ' + r.body);
  return json(r.body);
}
var owner = login(OWNER_EMAIL, OWNER_PASSWORD);
var w1 = login(W1_EMAIL, W1_PASSWORD);
var w2 = login(W2_EMAIL, W2_PASSWORD);
var TN = NAME + String(Date.now()).slice(-4);
var t = call(owner, 'POST', '/seating-plan/tables', { shape: 'round' }).seating.plan.tables;
var tb = t[t.length - 1];
call(
  owner,
  'PATCH',
  '/seating-plan/tables/' + tb.id,
  { name: TN },
  { 'If-Match': '"' + tb.version + '"' },
);
var guests = GUESTS.split(',');
call(owner, 'POST', '/seating-plan/guests/assign-table', { guestIds: guests, tableId: tb.id });
var key = 'table:' + tb.id;
function add(token, kind, words, seat) {
  return call(token, 'POST', '/service/requests', {
    table: key,
    seat: seat,
    kind: kind,
    words: words,
  }).id;
}
add(w1, 'table', 'A high chair', null);
var g = add(w1, 'other', 'More napkins', '2');
call(w1, 'POST', '/service/requests/' + g + '/taken');
var tp = add(w2, 'other', 'Extra bread', '3');
call(w2, 'POST', '/service/requests/' + tp + '/taken');
add(w2, 'moment', 'Speech at table', '1');
add(w2, 'table', 'Ice please', null);
output.tbl = TN;
output.key = key;
console.log('prepared ' + TN + ' ' + key);
