// sc-105404 retest seed: an owner on a paid plan, a live event today, the fixture's menu, tables and guests; service started. Writes state.json.
import { spawnSync } from 'node:child_process';
import { writeFileSync, readFileSync } from 'node:fs';
import { DIR, login, ok } from './lib.mjs';

const root = DIR + '../../../../../';
const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')}\n${r.stdout}\n${r.stderr}`);
  return r.stdout;
};

const accOut = run('node', ['scripts/qa-env.mjs', 'account', '--ready']);
const acc = {
  email: accOut.match(/email\s+(\S+)/)[1],
  password: accOut.match(/password\s+(\S+)/)[1],
};
const token = await login(acc.email, acc.password);
const { organisations } = await ok('/api/orgs', { token });
const org = organisations[0];
run('node', ['scripts/qa-env.mjs', 'paddle', 'subscription.created', `ORG=${org.id}`]);

const pad = (n) => String(n).padStart(2, '0');
const now = new Date();
const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const created = await ok(`/api/orgs/${org.id}/events`, {
  method: 'POST',
  token,
  body: { name: 'Owambe', type: 'wedding', startsAt: `${day}T00:30`, endsAt: `${day}T23:30` },
});
const event = created.event.id;

const fx = JSON.parse(
  run(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'api',
      'php',
      '--',
      event,
      JSON.parse(Buffer.from(token.split('.')[1], 'base64url')).username,
    ],
    { input: readFileSync(DIR + 'fixture.php', 'utf8') },
  ),
);
await ok(`/api/events/${event}/service/start`, { method: 'POST', token, body: {} });

const st = { email: acc.email, password: acc.password, org: org.id, event, ...fx };
writeFileSync(DIR + 'state.json', JSON.stringify(st, null, 2));
console.log(JSON.stringify(st, null, 2));
