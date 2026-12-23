/* global http, json, output, API_URL, AS_EMAIL, AS_PASSWORD, EVENT_ID, COURSE_ID, TABLE_KEY -- Maestro's runScript */
// sc-59426: starts a tray at TABLE_KEY as AS_EMAIL, from inside a flow, so a plate reaches Dishing between two taps.
var login = http.post(API_URL + '/api/auth/login', {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: AS_EMAIL, password: AS_PASSWORD }),
});
var token = json(login.body).accessToken;
var r = http.post(API_URL + '/api/events/' + EVENT_ID + '/service/course/' + COURSE_ID + '/trays', {
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
  body: JSON.stringify({ table: TABLE_KEY }),
});
if (r.status !== 201) throw new Error('tray not started: ' + r.status + ' ' + r.body);
output.tray = json(r.body).trayId;
