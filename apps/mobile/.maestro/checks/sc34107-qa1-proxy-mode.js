/* global http, output, PROXY_URL, MODE -- Maestro's runScript */
// sc-34107 (qa): switch the failure proxy in front of the app's API to ${MODE} (off, delay:<ms>, reset).
output.proxy = http.get(PROXY_URL + '/__qa/mode/' + MODE).status;
