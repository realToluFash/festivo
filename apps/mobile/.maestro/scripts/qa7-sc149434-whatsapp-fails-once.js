/* global http, NUMBER -- sc-149434: the next WhatsApp code to +234 NUMBER answers 500 once, so Send a new code fails. Smocker on tester 7's stack. */
var mock =
  "- request:\n    method: POST\n    path: /whatsapp/v21.0/development/messages\n    body:\n      matcher: ShouldContainSubstring\n      value: '234" +
  NUMBER +
  '\'\n  context:\n    times: 1\n  response:\n    status: 500\n    headers:\n      Content-Type: [application/json]\n    body: \'{"error":{"message":"qa forced failure","code":131000}}\'\n';
var answer = http.post('http://127.0.0.1:13588/mocks?reset=false', {
  headers: { 'Content-Type': 'application/x-yaml' },
  body: mock,
});
if (!answer.ok) throw new Error('smocker refused the mock: ' + answer.body);
