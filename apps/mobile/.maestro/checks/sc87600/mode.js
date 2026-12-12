/* global http, MODE */
// sc-87600: tells the QA proxy in front of the API how to answer Today's events read: off, 500 or delay:<ms>.
http.get('http://127.0.0.1:13699/__qa/mode/' + MODE);
