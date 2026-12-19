/* global http, output, QA_API_URL, ASK -- Maestro's runScript */
// sc-191004 (qa1): ASK is a slow-proxy control path (reset, holds/held, held, release); its answer lands in output.proxy.
var r = http.get(QA_API_URL + '/__qa/' + ASK);
if (!r.ok) throw new Error('qa-slow-proxy ' + ASK + ' ' + r.status + ' ' + r.body);
output.proxy = r.body;
