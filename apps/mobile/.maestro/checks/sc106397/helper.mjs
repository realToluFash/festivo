// sc-106397: the HELPER the refusal checks call. Changes service state in the database behind the open screen.
// Run: COMPOSE_DIR=<stack checkout> node helper.mjs   (listens on 127.0.0.1:13199; pass HELPER=http://127.0.0.1:13199 to maestro)
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';

const uuid = /^[0-9a-f-]{36}$/;
const cwd = process.env.COMPOSE_DIR ?? process.cwd();
const sql = (q) =>
  execFileSync(
    'docker',
    ['compose', 'exec', '-T', 'postgres', 'psql', '-U', 'soirely', '-d', 'soirely', '-Atc', q],
    { cwd },
  ).toString();

const actions = {
  reset: (ev) =>
    `update events set status='live' where id='${ev}'; delete from service_firings where event_id='${ev}'; delete from service_runs where event_id='${ev}'; update menu_courses set suggest_at=80 where event_id='${ev}'`,
  draft: (ev) => `update events set status='draft' where id='${ev}'`,
  unstart: (ev) => `delete from service_runs where event_id='${ev}'`,
  end: (ev) =>
    `update service_runs set ended_at=now() - interval '1 minute' where event_id='${ev}'`,
  fire: (ev, c, t) =>
    `insert into service_firings(id,event_id,course_id,table_key,fired_at) values (gen_random_uuid(),'${ev}','${c}','table:${t}',now())`,
};

createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const [ev, c, t] = ['ev', 'course', 'table'].map((k) => url.searchParams.get(k) ?? '');
  const build = actions[url.pathname.slice(1)];
  const ok = build && uuid.test(ev) && (build !== actions.fire || (uuid.test(c) && uuid.test(t)));
  if (!ok) return res.writeHead(400).end();
  try {
    res.writeHead(200).end(sql(build(ev, c, t)));
  } catch (e) {
    res.writeHead(500).end(String(e.message));
  }
}).listen(13199, '127.0.0.1');
