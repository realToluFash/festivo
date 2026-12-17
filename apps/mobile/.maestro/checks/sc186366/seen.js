// Opens TOK's guest page and marks MSG seen, as the guest's page does.
var h = { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:25173' };
http.post('http://127.0.0.1:28080/api/guest-links/page', { headers: h, body: JSON.stringify({ token: TOK }) });
var r = http.post('http://127.0.0.1:28080/api/guest-links/messages/seen', { headers: h, body: JSON.stringify({ token: TOK, messages: [MSG] }) });
output.seen = r.status;
