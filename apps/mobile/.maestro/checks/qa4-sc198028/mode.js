/* global http, MODE, QA_API_URL */
// sc-198028: sets how the qa-slow-proxy in front of the roster request answers: off or status:<code>.
http.get(QA_API_URL + '/__qa/mode/' + MODE);
