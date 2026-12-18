/* global http, output, DIRECT_URL, EV, TRAY, TOKEN, TO, WAITER -- Maestro's runScript */
// sc-34107 (qa): the lead gives ${TRAY} to ${TO} through the API, as ${WAITER}'s tray, with the lead's ${TOKEN}; for a race against the waiter's own tap.
var r = http.post(DIRECT_URL + '/api/events/' + EV + '/service/trays/' + TRAY + '/give', {
  headers: {
    'Content-Type': 'application/json',
    Authorization: 'Bearer ' + TOKEN,
    Origin: 'http://127.0.0.1:15173',
  },
  body: JSON.stringify({ to: TO, waiter: WAITER }),
});
output.give = r.status;
console.log('give ' + r.status + ' ' + r.body);
