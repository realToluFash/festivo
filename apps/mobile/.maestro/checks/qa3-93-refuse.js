/* global http, output, API, ORIGIN, EVENT_ID, PAY_ID, TOKEN, TODAY -- what Maestro's runScript provides */
var r = http.post(API + '/api/events/' + EVENT_ID + '/budget/payments/' + PAY_ID + '/paid', {
  headers: {
    'Content-Type': 'application/json',
    Authorization: 'Bearer ' + TOKEN,
    Origin: ORIGIN,
  },
  body: JSON.stringify({ amount: '300.00', currency: 'GBP', paidOn: TODAY }),
});
output.status = r.status;
