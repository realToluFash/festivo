// The sc-36034 checks' moves on the stack QA_TESTER names (else the checkout's), on port 28098 plus the stack's offset, from `node side.mjs` beside a state.json of {event, email, password, run: {email, password}, people: {w1, w2, w3, run, cook, cook2, cook3}, places: {A, B, C, P, G, F}}: the first holds the lead's account, `run` another lead's, `people` and `places` are names as Team shows them.
// GET /?w1=AC&cook3=GF moves each named person onto those places (the first instead of where they were, the rest as well); by=run makes the moves as the other lead; cut=1 pauses the hub before the moves, mend=1 brings it back. It answers 500 on a refusal.
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { login, call, TESTER } from '../sc105404/lib.mjs';
import { testerOffset } from '../../../../../scripts/qa-env.mjs';
const s = JSON.parse(readFileSync(new URL('./state.json', import.meta.url), 'utf8'));
const root = new URL('../../../../../', import.meta.url).pathname;
const port = 28098 + (Number.isInteger(TESTER) ? testerOffset(TESTER) : 0);
const tokens = {};
const tokenOf = async (who) =>
  (tokens[who] ??= await login(
    ...(who === 'run' ? [s.run.email, s.run.password] : [s.email, s.password]),
  ));
const board = async (token) => {
  const r = await call(`/api/events/${s.event}/service/team`, { token });
  if (r.status !== 200) throw new Error('team ' + r.status);
  return r.body;
};
const hub = (verb) => {
  const r = spawnSync('docker', ['compose', verb, 'mercure'], { cwd: root, encoding: 'utf8' });
  if (r.status !== 0 && !(verb === 'unpause' && /not paused/i.test(r.stderr)))
    throw new Error(`${verb} mercure: ${r.stderr}`);
};

async function put(token, role, letters) {
  const { places, here } = await board(token);
  const person = here.find((one) => one.name === s.people[role]);
  if (!person) throw new Error(`${s.people[role]} is not here`);
  const want = [...letters].map((letter) => {
    const place = places.find((one) => one.name === s.places[letter]);
    if (!place) throw new Error(`no place ${s.places[letter]}`);
    return place.id;
  });
  const has = person.stations.map((one) => one.id);
  if (want.length === has.length && want.every((id, i) => id === has[i])) return;
  const kept = has.length > 0 && has.every((id, i) => id === want[i]);
  for (const [i, station] of want.entries()) {
    if (kept && i < has.length) continue;
    const instead = i === 0 && has.length > 0;
    const body = {
      person: person.id,
      station,
      seen: [...has],
      ...(has.length === 0 ? {} : { instead }),
    };
    const r = await call(`/api/events/${s.event}/service/team/moves`, {
      method: 'POST',
      token,
      body,
    });
    if (r.status >= 300)
      throw new Error(`${role} to ${station}: ${r.status} ${JSON.stringify(r.body)}`);
    has.splice(0, has.length, ...(instead || has.length === 0 ? [station] : [...has, station]));
  }
}

http
  .createServer(async (req, res) => {
    const q = new URL(req.url, 'http://x').searchParams;
    try {
      if (q.get('mend')) hub('unpause');
      if (q.get('cut')) hub('pause');
      const token = await tokenOf(q.get('by') === 'run' ? 'run' : 'lead');
      for (const role of Object.keys(s.people))
        if (q.get(role)) await put(token, role, q.get(role));
      res.end('ok');
    } catch (e) {
      console.log(new Date().toISOString(), req.url, e.message);
      res.statusCode = 500;
      res.end(e.message);
    }
  })
  .listen(port, '127.0.0.1', () => console.log('side on ' + port));
