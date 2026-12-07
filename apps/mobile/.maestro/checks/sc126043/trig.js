/* global http, json, output, ASK */
var r = http.get('http://127.0.0.1:13199' + ASK);
output.trig = json(r.body);
