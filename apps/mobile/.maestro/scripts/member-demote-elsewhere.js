/* global http, json, API_URL, WEB_URL, OWNER_EMAIL, OWNER_PASSWORD, ORG_ID, MEMBERSHIP_ID, EVENT_ID, ACTION -- what Maestro's runScript provides */
// A second session for checks/sc125680-offer-404.yaml: the owner, on the API, moves MEMBERSHIP_ID to Member and off EVENT_ID (demote), or back to Administrator (admin).
const login = http.post(`${API_URL}/api/auth/login`, {
  headers: { 'Content-Type': 'application/json', Origin: WEB_URL },
  body: JSON.stringify({ email: OWNER_EMAIL, password: OWNER_PASSWORD }),
});
const headers = {
  Authorization: `Bearer ${json(login.body).accessToken}`,
  'Content-Type': 'application/json',
  Origin: WEB_URL,
};
const seeded = ACTION === 'demote' ? 'member' : 'administrator';
const roles = json(http.get(`${API_URL}/api/orgs/${ORG_ID}/roles`, { headers }).body).roles;
const roleId = roles.filter((r) => r.seededAs === seeded)[0].id;
const changed = http.request(`${API_URL}/api/orgs/${ORG_ID}/members/${MEMBERSHIP_ID}`, {
  method: 'PATCH',
  headers,
  body: JSON.stringify({ roleId }),
});
if (!changed.ok) throw new Error('the role change was refused: ' + changed.body);
if (ACTION === 'demote') {
  const people = json(http.get(`${API_URL}/api/events/${EVENT_ID}/people`, { headers }).body);
  const mine = people.people.filter((p) => p.membershipId === MEMBERSHIP_ID)[0];
  if (mine) {
    const removed = http.request(`${API_URL}/api/events/${EVENT_ID}/people/${mine.id}`, {
      method: 'DELETE',
      headers,
    });
    if (!removed.ok)
      throw new Error('taking the member off the event was refused: ' + removed.body);
  }
}
