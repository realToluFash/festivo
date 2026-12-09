/* global http, output, API, EVENT_ID, PAY_ID, TOKEN -- what Maestro's runScript provides */
var r = http.post(
  API + '/api/events/' + EVENT_ID + '/budget/payments/' + PAY_ID + '/cancellation',
  {
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + TOKEN,
      Origin: 'http://127.0.0.1:35173',
    },
    body: '{}',
  },
);
output.status = r.status;
