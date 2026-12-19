/* global http, output, API, ORIGIN, EVENT_ID, PAY_ID, TOKEN -- what Maestro's runScript provides */
var r = http.post(
  API + '/api/events/' + EVENT_ID + '/budget/payments/' + PAY_ID + '/cancellation',
  {
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + TOKEN,
      Origin: ORIGIN,
    },
    body: '{}',
  },
);
output.status = r.status;
