/* global http, P -- what Maestro's runScript provides */
// For checks/sc160678-*: asks scripts/sc160678-api-ctl.py to stop or start the API (P is `stop` or `start`).
http.get('http://127.0.0.1:38199/' + P);
