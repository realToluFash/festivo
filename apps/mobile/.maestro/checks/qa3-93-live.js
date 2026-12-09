/* global http, output, API, EVENT_ID, LINE_ID, TOKEN, AMOUNT -- what Maestro's runScript provides */
var r = http.put(API + '/api/events/' + EVENT_ID + '/budget/lines/' + LINE_ID, {
  headers: {
    'Content-Type': 'application/json',
    Authorization: 'Bearer ' + TOKEN,
    Origin: 'http://127.0.0.1:35173',
  },
  body: JSON.stringify({
    label: 'Hall hire',
    category: 'venue',
    basis: 'fixed',
    amount: AMOUNT,
    currency: 'GBP',
  }),
});
output.status = r.status;
