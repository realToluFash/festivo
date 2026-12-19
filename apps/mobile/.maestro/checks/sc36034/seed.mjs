// Writes team-product.state.json beside it, apart from the state.json side.mjs reads, and prints it.
import { spawnSync } from 'node:child_process';
import { writeFileSync, readFileSync } from 'node:fs';
import { login, ok } from '../sc105404/lib.mjs';

const DIR = new URL('.', import.meta.url).pathname;
const ROOT = new URL('../../../../../', import.meta.url).pathname;

const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')}\n${r.stdout}\n${r.stderr}`);
  return r.stdout;
};
const fixture = (...args) =>
  JSON.parse(
    run('docker', ['compose', 'exec', '-T', 'api', 'php', '--', ...args], {
      input: readFileSync(DIR + 'fixture.php', 'utf8'),
    }),
  );
const log = (...a) => console.error('·', ...a);

const accOut = run('node', ['scripts/qa-env.mjs', 'account', '--ready']);
const acc = {
  email: accOut.match(/email\s+(\S+)/)[1],
  password: accOut.match(/password\s+(\S+)/)[1],
};
const token = await login(acc.email, acc.password);
const { organisations } = await ok('/api/orgs', { token });
const org = organisations[0];
run('node', ['scripts/qa-env.mjs', 'paddle', 'subscription.created', `ORG=${org.id}`]);
log('owner', acc.email, 'org', org.id);

// Wall-clock times in the organisation's zone, which the event takes.
const zone = org.timezone ?? org.timeZone ?? 'Europe/London';
const wall = (date) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};
const now = new Date();
const day = wall(now).slice(0, 10);
const created = await ok(`/api/orgs/${org.id}/events`, {
  method: 'POST',
  token,
  body: { name: 'Owambe', type: 'wedding', startsAt: `${day}T00:30`, endsAt: `${day}T23:30` },
});
const event = created.event.id;
log('event', event);

const fx = fixture('setup', event);
log('fixture setup', JSON.stringify(fx));
const sections = fx.sections;

const T = (path) => `/api/events/${event}${path}`;
for (const name of ['Grill', 'Fryer'])
  await ok(T('/stations/places'), { method: 'POST', token, body: { name } });
let list = await ok(T('/staff'), { token });
const stationOf = (name) => {
  const all = list.stations?.places ?? list.stations;
  const found = (Array.isArray(all) ? all : Object.values(all).flat()).find(
    (s) => s?.name === name,
  );
  if (!found) throw new Error(`no station ${name} in ${JSON.stringify(list.stations)}`);
  return found.id;
};
const kitchen = { Grill: stationOf('Grill'), Fryer: stationOf('Fryer') };
await ok(T(`/stations/courses/${fx.course}/dished-at`), {
  method: 'PUT',
  token,
  body: { item: 'Suya', place: kitchen.Grill },
});
await ok(T(`/stations/courses/${fx.course}/dished-at`), {
  method: 'PUT',
  token,
  body: { item: 'Chips', place: kitchen.Fryer },
});

list = await ok(T('/staff/jobs'), { method: 'POST', token, body: { name: 'Crew', access: 'run' } });
const job = list.jobs.find((j) => j.name === 'Crew').id;
const startsAt = wall(new Date(now.getTime() - 60 * 60 * 1000)).slice(0, 14) + '00';
list = await ok(T('/staff/shifts'), {
  method: 'POST',
  token,
  body: { job, startsAt, endsAt: `${day}T23:30`, needed: 4 },
});
const shift = list.shifts[0].id;

const names = ['Kunle Ajayi', 'Bisi Okon', 'Tunde Bello', 'Amaka Nwosu'];
const staff = {};
for (const fullName of names) {
  const { staff: entry } = await ok(T('/staff'), {
    method: 'POST',
    token,
    body: { fullName, job, shift },
  });
  staff[fullName] = entry.id;
}
const people = fixture('people', event, shift, ...Object.values(staff));
log('fixture people', JSON.stringify(people));

const places = { ...sections, ...kitchen };
const own = {
  'Kunle Ajayi': places['Section A'],
  'Bisi Okon': places['Section A'],
  'Tunde Bello': places.Grill,
};
for (const [name, station] of Object.entries(own))
  await ok(T(`/stations/people/${staff[name]}`), { method: 'PUT', token, body: { station } });

await ok(T('/service/start'), { method: 'POST', token, body: {} });

await ok(T('/service/team/moves'), {
  method: 'POST',
  token,
  body: {
    person: staff['Bisi Okon'],
    station: places['Section B'],
    instead: false,
    seen: [places['Section A']],
  },
});

const team = await ok(T('/service/team'), { token });
const st = {
  email: acc.email,
  password: acc.password,
  org: org.id,
  event,
  staff,
  places,
  shift,
  job,
  shown: Object.fromEntries(team.here.map((p) => [p.id, p.name])),
  team: {
    places: team.places.map((p) => ({
      id: p.id,
      kind: p.kind,
      name: p.name,
      people: p.people.map((x) => x.name),
    })),
    here: team.here.map((p) => ({
      id: p.id,
      name: p.name,
      works: p.works,
      stations: p.stations.map((s) => s.name),
    })),
  },
};
writeFileSync(DIR + 'team-product.state.json', JSON.stringify(st, null, 2));
console.log(JSON.stringify(st, null, 2));
