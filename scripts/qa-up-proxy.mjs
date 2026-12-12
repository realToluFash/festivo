import http from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
const MODE = new URL('./mode', import.meta.url);
const mode = () => {
  try {
    return readFileSync(MODE, 'utf8').trim();
  } catch {
    return 'off';
  }
};
http
  .createServer((req, res) => {
    if (req.url.startsWith('/__qa/mode/')) {
      writeFileSync(MODE, decodeURIComponent(req.url.slice(11)));
      res.writeHead(200);
      return res.end('ok');
    }
    const m = mode();
    const hit = req.method === 'GET' && /^\/api\/orgs\/[^/]+\/events(\?|$)/.test(req.url);
    const go = () => {
      const up = http.request(
        {
          host: '127.0.0.1',
          port: 13680,
          path: req.url,
          method: req.method,
          headers: { ...req.headers, host: '127.0.0.1:13680' },
        },
        (r) => {
          res.writeHead(r.statusCode, r.headers);
          r.pipe(res);
        },
      );
      up.on('error', () => {
        res.writeHead(502);
        res.end();
      });
      req.pipe(up);
    };
    if (hit) console.log(new Date().toISOString(), m, req.url);
    if (hit && m === '500') {
      req.resume();
      res.writeHead(500, { 'Content-Type': 'application/problem+json' });
      return res.end(
        JSON.stringify({ type: 'about:blank', title: 'Internal Server Error', status: 500 }),
      );
    }
    if (hit && m.startsWith('delay:')) return setTimeout(go, Number(m.slice(6)));
    go();
  })
  .listen(13699, '127.0.0.1', () => console.log('proxy on 13699'));
