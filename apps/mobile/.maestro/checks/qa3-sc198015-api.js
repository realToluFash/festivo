/* global http, json, API, EMAIL, PASSWORD, METHOD, PATH, BODY */
// sc-198015 (qa3): one signed-in API call; a PATCH sends the resource's ETag as If-Match.
var h = { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:35173' };
var l = http.request(API + '/api/auth/login', {
  method: 'POST',
  headers: h,
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
});
var auth = {
  'Content-Type': 'application/json',
  Origin: 'http://127.0.0.1:35173',
  Authorization: 'Bearer ' + json(l.body).accessToken,
};
if (METHOD === 'PATCH') {
  var g = http.request(API + PATH, { method: 'GET', headers: auth });
  auth['If-Match'] = g.headers.ETag || g.headers.etag || g.headers.Etag;
}
var r = http.request(API + PATH, { method: METHOD, headers: auth, body: BODY || '' });
if (r.status >= 400) throw new Error(METHOD + ' ' + PATH + ' ' + r.status + ' ' + r.body);
