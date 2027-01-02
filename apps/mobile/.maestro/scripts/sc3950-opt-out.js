/* global http, output, API_URL, WEB_URL, GUEST_TOKEN -- what Maestro's runScript provides */
// For checks/sc3950-host-409.yaml: the guest turns WhatsApp off on Your messages, as a host has the record open.
const r = http.request(`${API_URL}/api/your-messages`, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json', Origin: WEB_URL },
  body: JSON.stringify({ guestToken: GUEST_TOKEN, channel: 'whatsApp', on: false }),
});
output.optOutStatus = r.status;
