/* global API_TOKEN, API_URL, EV, FIRST, http, json, output */
const response = http.get(API_URL + '/api/events/' + encodeURIComponent(EV) + '/messages', {
  headers: { Authorization: 'Bearer ' + API_TOKEN },
});
if (response.status !== 200) throw new Error('Messages read returned ' + response.status);
const matches = json(response.body).messages.filter(
  (message) => message.follows === FIRST && message.firstLine === output.followUp,
);
if (matches.length !== 1) throw new Error('Expected one follow-up, found ' + matches.length);
const message = matches[0];
if (message.countdownShownAt == null) throw new Error('The API has no countdown shown timestamp');
const seconds = (Date.parse(message.sendsAt) - Date.parse(message.countdownShownAt)) / 1000;
if (!(seconds >= 10 && seconds <= 11)) throw new Error('Countdown window in seconds is ' + seconds);
