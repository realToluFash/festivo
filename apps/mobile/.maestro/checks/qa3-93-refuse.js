/* global http, output, API, EVENT_ID, PAY_ID, TOKEN, TODAY -- what Maestro's runScript provides */
var r = http.post(API + '/api/events/' + EVENT_ID + '/budget/payments/' + PAY_ID + '/paid', {
  headers: {
    'Content-Type': 'application/json',
    Authorization: 'Bearer ' + TOKEN,
    Origin: 'http://127.0.0.1:35173',
  },
  body: JSON.stringify({ amount: '300.00', currency: 'GBP', paidOn: TODAY }),
});
output.status = r.status;
