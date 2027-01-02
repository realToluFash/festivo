/* global http, APPROVER_TOKEN, API_URL, ORG -- what Maestro's runScript provides */
// sc-138902: the only other owner or admin leaves ORG now, so the next recovery press is refused with recovery_nobody_to_approve.
var left = http.post(API_URL + '/api/orgs/' + ORG + '/leave', {
  headers: { Authorization: 'Bearer ' + APPROVER_TOKEN, 'Content-Type': 'application/json' },
  body: '{}',
});
if (left.status !== 204)
  throw new Error('the approver did not leave: ' + left.status + ' ' + left.body);
