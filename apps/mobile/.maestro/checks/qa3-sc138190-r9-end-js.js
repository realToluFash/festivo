var r = http.post(API + '/api/events/' + EVENT + '/end', {
  headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json', Origin: ORIGIN, 'Idempotency-Key': 'qa3-r9-end-' + EVENT },
  body: '{}',
});
output.endStatus = r.status;
