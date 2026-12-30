// Env: PROXY_STATE (a directory with state.json {event, owner: {email, password}}), PROXY_PORT, API_PORT, WEB_ORIGIN.
import http from 'node:http';
import fs from 'node:fs';

const here = new URL('.', import.meta.url).pathname;
const D = process.env.PROXY_STATE ?? '.qa/assistant-proxy';
const PORT = Number(process.env.PROXY_PORT ?? 28290);
const API_PORT = Number(process.env.API_PORT ?? 28080);
const ORIGIN = process.env.WEB_ORIGIN ?? 'http://127.0.0.1:25173';
const T = { host: '127.0.0.1', port: API_PORT };
const bodies = JSON.parse(fs.readFileSync(here + 'bodies.json', 'utf8'));
const partial = fs.readFileSync(here + 'partial.sse', 'utf8');
const log = (line) => fs.appendFileSync(D + '/proxy.log', `${new Date().toISOString()} ${line}\n`);
const take = () => {
  try {
    const m = fs.readFileSync(D + '/next', 'utf8').trim();
    fs.unlinkSync(D + '/next');
    return m || null;
  } catch {
    return null;
  }
};

async function spend() {
  const st = JSON.parse(fs.readFileSync(D + '/state.json', 'utf8'));
  const base = `http://127.0.0.1:${API_PORT}/api`;
  const login = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
    body: JSON.stringify({ email: st.owner.email, password: st.owner.password }),
  });
  const token = (await login.json()).accessToken;
  let retryAfter = null;
  for (let i = 0; i < 40 && retryAfter == null; i++) {
    const r = await fetch(`${base}/assistant/events/${st.event}/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Authorization: 'Bearer ' + token,
      },
      body: JSON.stringify({
        context: 'overview',
        messages: [{ role: 'user', content: '!busy' }],
        resources: [],
        sessionId: crypto.randomUUID(),
      }),
    });
    await r.text();
    if (r.status === 429) retryAfter = r.headers.get('retry-after');
  }
  log(`spent, Retry-After ${retryAfter}`);
}

const forward = (req, res, body) => {
  const p = http.request({ ...T, method: req.method, path: req.url, headers: req.headers }, (r) => {
    res.writeHead(r.statusCode, r.headers);
    r.pipe(res);
  });
  p.on('error', () => {
    res.writeHead(502);
    res.end();
  });
  p.end(body);
};

http
  .createServer((req, res) => {
    if (req.url.startsWith('/__next')) {
      const m = new URL(req.url, 'http://x').searchParams.get('m') || '';
      fs.writeFileSync(D + '/next', m);
      res.writeHead(200);
      return res.end('next=' + m);
    }
    if (req.url.startsWith('/__wait')) {
      return void setTimeout(() => {
        res.writeHead(200);
        res.end('waited');
      }, 10000);
    }
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      const m =
        req.method === 'POST' && /\/api\/assistant\/events\/[^/]+\/chat/.test(req.url)
          ? take()
          : null;
      if (!m) return forward(req, res, body);
      log(`${m} ${body.toString().slice(-160)}`);
      if (m === 'down') return req.socket.destroy();
      if (m === 'spend429') return spend().then(() => forward(req, res, body));
      if (m === 'cut') {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write(partial);
        return void setTimeout(() => res.socket.destroy(), 300);
      }
      const b = bodies[m];
      res.writeHead(b.status, b.headers);
      res.end(b.body);
    });
  })
  .listen(PORT, '127.0.0.1', () => process.stdout.write('proxy on ' + PORT + '\n'));
