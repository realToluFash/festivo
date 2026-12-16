/* global http, MODE, QA_API_URL */
// sc-87600: sets how the qa-slow-proxy in front of the API answers: off, status:<code>, delay:<ms> or reset.
http.get(QA_API_URL + '/__qa/mode/' + MODE);
