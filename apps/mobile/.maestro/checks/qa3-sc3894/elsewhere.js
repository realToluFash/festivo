/* global http, json, output, API_URL, WEB_URL, EMAIL, PASSWORD, EV, DO, TARGET -- what Maestro's runScript provides */
// sc-3894 (qa3): a colleague's session on the same account does DO (edit, start, skip or delete) to TARGET on EV (a start or skip first marks the running item done), as another phone would while Move is open.
const login = http.post(API_URL + '/api/auth/login', {
  headers: { 'Content-Type': 'application/json', Origin: WEB_URL },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
});
const auth = {
  Authorization: 'Bearer ' + json(login.body).accessToken,
  'Content-Type': 'application/json',
};
const path = API_URL + '/api/events/' + EV + '/schedule/items/' + TARGET;
let r;
const schedule = json(
  http.get(API_URL + '/api/events/' + EV + '/schedule', { headers: auth }).body,
);
const items = (schedule.schedule || schedule).items;
if (DO === 'start' || DO === 'skip') {
  items
    .filter(function (i) {
      return i.startedAt && !i.endedAt && !i.skipped;
    })
    .forEach(function (i) {
      http.post(API_URL + '/api/events/' + EV + '/schedule/items/' + i.id + '/presses', {
        headers: Object.assign({ 'Idempotency-Key': 'qa3-done-' + Date.now() }, auth),
        body: JSON.stringify({ kind: 'done' }),
      });
    });
  r = http.post(path + '/presses', {
    headers: Object.assign({ 'Idempotency-Key': 'qa3-' + Date.now() }, auth),
    body: JSON.stringify({ kind: DO }),
  });
} else if (DO === 'delete') {
  r = http.request(path, { method: 'DELETE', headers: auth });
} else {
  const item = items.filter(function (i) {
    return i.id === TARGET;
  })[0];
  r = http.request(path, {
    method: 'PUT',
    headers: Object.assign({ 'If-Match': '"' + item.version + '"' }, auth),
    body: JSON.stringify({
      title: item.title,
      startsAt: item.startsAt.slice(0, 19),
      lengthMinutes: item.lengthMinutes,
      place: item.place,
      ownerName: item.ownerName,
      ownerRole: item.ownerRole,
      note: 'Changed by a colleague',
      fixedTime: item.fixedTime,
      showToGuests: item.showToGuests,
      courseId: item.courseId || null,
    }),
  });
}
if (r.status >= 300)
  throw new Error('the colleague could not ' + DO + ': ' + r.status + ' ' + r.body);
output.elsewhere = r.status;
