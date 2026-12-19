var r = http.post(API + '/api/guest-links/messages/seen', { headers: { 'Content-Type': 'application/json', 'Origin': 'http://127.0.0.1:35173' }, body: JSON.stringify({ token: TOKEN, messages: [MSG] }) });
output.seen = r.status;
var ms = 6000; try { ms = parseInt(SLEEPMS, 10) || 6000; } catch (e) {}
var end = Date.now() + ms; while (Date.now() < end) {}
