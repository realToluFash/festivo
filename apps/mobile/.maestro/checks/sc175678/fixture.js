/* global http, FX, QA_API_URL */
// sc-175678: moves the qa-fixture-proxy in front of the API to the Tell guests check named FX.
http.get(QA_API_URL + '/__ctl?fixture=' + FX);
