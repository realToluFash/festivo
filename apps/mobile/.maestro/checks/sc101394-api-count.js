/* global http, EVENT, TOKEN, API_URL -- what Maestro's runScript provides */
var response = http.post(API_URL + '/api/events/' + EVENT + '/guests', {
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + TOKEN },
  body: JSON.stringify({ fullName: 'Late Arrival ' + Date.now() }),
});
if (!response.ok) throw new Error('add guest refused: ' + response.body);
