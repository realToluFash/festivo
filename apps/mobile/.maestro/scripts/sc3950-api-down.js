/* global http, output, API_URL -- what Maestro's runScript provides */
// For checks/sc3950-a-notsaved.yaml: holds the flow until the API stops answering, so Save never reaches a live API.
const deadline = Date.now() + 120000;
let down = false;
while (!down && Date.now() < deadline) {
  try {
    down = http.get(`${API_URL}/api/health`).status >= 500;
  } catch (error) {
    down = true;
  }
}
output.apiDown = down;
