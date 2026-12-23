import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { startProxy } from './qa-guest-list-proxy.mjs';

describe('the guest list proxy', () => {
  const servers = [];
  let dir;
  let log;
  let base;
  let reached;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'qa-guest-list-'));
    log = join(dir, 'proxy.log');
    reached = [];
    const api = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        reached.push(`${req.method} ${req.url}`);
        res.writeHead(201, { 'x-api': 'yes' });
        res.end(`${req.method} ${req.url} ${body}`);
      });
    });
    await new Promise((done) => api.listen(0, '127.0.0.1', done));
    servers.push(api);
    const proxy = await startProxy({ target: `http://127.0.0.1:${api.address().port}`, log });
    servers.push(proxy);
    base = `http://127.0.0.1:${proxy.address().port}`;
  });

  afterEach(async () => {
    await Promise.all(
      servers.splice(0).map(
        (server) =>
          new Promise((done) => {
            server.close(done);
            server.closeAllConnections();
          }),
      ),
    );
    rmSync(dir, { recursive: true, force: true });
  });

  const control = (query) => fetch(`${base}/ctl?${query}`);
  const guests = (init) => fetch(`${base}/api/events/ev1/guests?page=2`, init);
  const lines = () =>
    readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map((line) => line.replace(/^\S+Z /, ''));

  it('lets the list through for real until it is told otherwise', async () => {
    const answer = await guests();
    expect(answer.status).toBe(201);
    expect(answer.headers.get('x-api')).toBe('yes');
    expect(await answer.text()).toBe('GET /api/events/ev1/guests?page=2 ');
  });

  it('holds the list for the delay, then answers it for real', async () => {
    await control('result=real&delay=300&hold=0');
    const started = Date.now();
    expect((await guests()).status).toBe(201);
    expect(Date.now() - started).toBeGreaterThanOrEqual(290);
  });

  it('answers the list 500 after the delay, without asking the API', async () => {
    await control('result=fail&delay=300');
    const started = Date.now();
    const answer = await guests();
    expect(Date.now() - started).toBeGreaterThanOrEqual(290);
    expect(answer.status).toBe(500);
    expect(await answer.json()).toEqual({ status: 500, title: 'Internal Server Error' });
    expect(reached).toEqual([]);
  });

  it('holds the list until it is armed, then lets the next one straight through', async () => {
    await control('result=real&delay=0&hold=1');
    const held = guests();
    await vi.waitFor(() => expect(lines()).toContain('LIST asked real delay=0 hold=true'));
    await new Promise((done) => setTimeout(done, 200));
    expect(reached).toEqual([]);
    const armed = Date.now();
    await control('arm=300&mark=armed');
    expect((await held).status).toBe(201);
    expect(Date.now() - armed).toBeGreaterThanOrEqual(290);
    expect((await guests()).status).toBe(201);
  });

  it('forgets a held list whose app has quit, so the next launch logs only its own', async () => {
    await control('result=real&hold=1');
    const quit = new AbortController();
    const abandoned = guests({ signal: quit.signal }).catch(() => 'quit');
    await vi.waitFor(() => expect(lines()).toHaveLength(1));
    quit.abort();
    expect(await abandoned).toBe('quit');
    await new Promise((done) => setTimeout(done, 100));
    await control('arm=0');
    await new Promise((done) => setTimeout(done, 100));
    expect(lines()).toEqual(['LIST asked real delay=0 hold=true']);
    expect(reached).toEqual([]);
  });

  it('logs each mark, and when each list was asked for and answered, in order', async () => {
    await control('result=fail&delay=10&hold=0&mark=a1-start');
    await guests();
    await control('mark=TRIAL-a1-hit-settled-yes');
    expect(lines()).toEqual([
      'MARK a1-start',
      'LIST asked fail delay=10 hold=false',
      'LIST answered fail',
      'MARK TRIAL-a1-hit-settled-yes',
    ]);
  });

  it('forwards every other request at once, whatever the list is doing', async () => {
    await control('result=fail&delay=5000&hold=1');
    const posted = await fetch(`${base}/api/events/ev1/guests`, { method: 'POST', body: 'x=1' });
    expect(await posted.text()).toBe('POST /api/events/ev1/guests x=1');
    expect((await fetch(`${base}/api/events/ev1/guests/export`)).status).toBe(201);
    expect((await fetch(`${base}/api/events/ev1`)).status).toBe(201);
  });
});
