// The sc105404-done-refused / done-stage checks' trigger on the stack QA_TESTER names (else the checkout's), on port 28099 plus the stack's offset: GET /flag?name=&a=, /tray?course=&table=, /mercure?to=stop|start.
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { state, login, call, TRIGGER_PORT } from './lib.mjs';
const s = state();
const root = new URL('../../../../../', import.meta.url).pathname;
const sh = (args, input) =>
  spawnSync('docker', ['compose', ...args], { cwd: root, encoding: 'utf8', input });
http
  .createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    let out = '';
    try {
      if (u.pathname === '/flag') {
        const r = sh(
          [
            'exec',
            '-T',
            'api',
            'php',
            '--',
            s.guests[u.searchParams.get('name')],
            u.searchParams.get('a'),
          ],
          readFileSync(new URL('./flag.php', import.meta.url), 'utf8'),
        );
        out = 'flag ' + r.stdout.trim() + r.stderr.trim();
      } else if (u.pathname === '/tray') {
        const t = await login(s.email, s.password);
        const course = s.courses[u.searchParams.get('course')] ?? u.searchParams.get('course');
        const r = await call(`/api/events/${s.event}/service/course/${course}/trays`, {
          method: 'POST',
          token: t,
          body: { table: s.tables[u.searchParams.get('table')] },
        });
        out = 'tray ' + r.status;
      } else if (u.pathname === '/mercure') {
        const r = sh([u.searchParams.get('to') === 'stop' ? 'pause' : 'unpause', 'mercure']);
        out = 'mercure ' + u.searchParams.get('to') + ' ' + r.status;
      }
    } catch (e) {
      out = 'error ' + e.message;
    }
    console.log(new Date().toISOString(), u.pathname + u.search, out);
    res.end(out);
  })
  .listen(TRIGGER_PORT, '127.0.0.1', () => console.log('trigger on ' + TRIGGER_PORT));
