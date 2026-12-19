/* global http, output, API, TOKEN, MSG, SLEEPMS */
var r = http.post(API + '/api/guest-links/messages/seen', {
  headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:35173' },
  body: JSON.stringify({ token: TOKEN, messages: [MSG] }),
});
output.seen = r.status;
var ms = (typeof SLEEPMS !== 'undefined' && parseInt(SLEEPMS, 10)) || 6000;
var end = Date.now() + ms;
while (Date.now() < end) {
  continue;
}
