/* global http, output, API, TOKEN, MSG, ORIGIN */
var r = http.post(API + '/api/guest-links/messages/seen', {
  headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
  body: JSON.stringify({ token: TOKEN, messages: [MSG] }),
});
output.seen = r.status;
