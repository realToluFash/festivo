import { createServer } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';

import {
  activeAnswer,
  loadFixtures,
  matches,
  nextState,
  parseEndpoint,
  queryChange,
  startProxy,
  UsageError,
} from './qa-fixture-proxy.mjs';

describe('queryChange', () => {
  it('drops reset=false and keeps a bare reset', () => {
    expect(queryChange('?reset=false&status=503')).toEqual({ status: 503 });
    expect(queryChange('?reset')).toEqual({ reset: true });
  });
});

describe('which requests are answered from the fixture', () => {
  const endpoints = [parseEndpoint('GET ^/api/events/[^/]+/trays$'), parseEndpoint('^/api/ping$')];

  it('matches the named method and path, and any method when none is named', () => {
    expect(matches('GET', '/api/events/e1/trays?x=1', endpoints)).toBe(true);
    expect(matches('POST', '/api/events/e1/trays', endpoints)).toBe(false);
    expect(matches('DELETE', '/api/ping', endpoints)).toBe(true);
    expect(matches('GET', '/api/events/e1', endpoints)).toBe(false);
  });

  it('refuses an endpoint that is not a regex', () => {
    expect(() => parseEndpoint('GET (')).toThrow(UsageError);
  });
});

describe('the fixture file and the switch', () => {
  const fixtures = loadFixtures(
    JSON.stringify({ empty: { body: [] }, busy: { body: [1] }, down: { status: 503 } }),
  );
  const start = { fixture: 'empty', initial: 'empty', override: {} };

  it('refuses a fixture file that is not JSON or has a bad answer', () => {
    expect(() => loadFixtures('{')).toThrow(/not JSON/);
    expect(() => loadFixtures('{}')).toThrow(/no fixtures/);
    expect(() => loadFixtures('{"a":{"status":99}}')).toThrow(/100–599/);
  });

  it('switches fixture, then overrides the answer, then resets', () => {
    const busy = nextState(start, fixtures, { fixture: 'busy' });
    expect(activeAnswer(busy, fixtures)).toEqual({ status: 200, body: [1] });
    const slow = nextState(busy, fixtures, { delay: 2000, status: 500 });
    expect(activeAnswer(slow, fixtures)).toEqual({ status: 500, body: [1], delay: 2000 });
    expect(activeAnswer(nextState(slow, fixtures, { reset: true }), fixtures)).toEqual({
      status: 200,
      body: [],
    });
  });

  it('refuses an unknown fixture and a malformed answer, leaving the state alone', () => {
    expect(() => nextState(start, fixtures, { fixture: 'nope' })).toThrow(
      /unknown fixture.*empty, busy, down/,
    );
    expect(() => nextState(start, fixtures, { status: 'x' })).toThrow(/100–599/);
    expect(() => nextState(start, fixtures, { delay: -1 })).toThrow(/delay/);
    expect(() => nextState(start, fixtures, { colour: 1 })).toThrow(/unknown key/);
  });
});

describe('the running proxy', () => {
  const servers = [];
  afterEach(() => Promise.all(servers.splice(0).map((s) => new Promise((r) => s.close(r)))));

  async function setup() {
    const api = createServer((req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ from: 'api', path: req.url }));
    });
    await new Promise((r) => api.listen(0, '127.0.0.1', r));
    servers.push(api);
    const proxy = await startProxy({
      target: `http://127.0.0.1:${api.address().port}`,
      fixtures: loadFixtures(
        JSON.stringify({ empty: { body: [] }, busy: { body: [1, 2] }, down: { status: 503 } }),
      ),
      endpoints: [parseEndpoint('GET ^/api/trays$')],
    });
    servers.push(proxy);
    return `http://127.0.0.1:${proxy.address().port}`;
  }

  it('answers matched requests from the fixture and forwards the rest', async () => {
    const base = await setup();
    expect(await (await fetch(`${base}/api/trays`)).json()).toEqual([]);
    expect(await (await fetch(`${base}/api/other`)).json()).toEqual({
      from: 'api',
      path: '/api/other',
    });
  });

  it('switches while running, by GET and by POST', async () => {
    const base = await setup();
    await fetch(`${base}/__ctl?fixture=busy`);
    expect(await (await fetch(`${base}/api/trays`)).json()).toEqual([1, 2]);
    const down = await fetch(`${base}/__ctl`, {
      method: 'POST',
      body: JSON.stringify({ fixture: 'down' }),
    });
    expect((await down.json()).fixture).toBe('down');
    expect((await fetch(`${base}/api/trays`)).status).toBe(503);
    await fetch(`${base}/__ctl?reset`);
    expect(await (await fetch(`${base}/api/trays`)).json()).toEqual([]);
  });

  it('refuses a bad switch with a message and keeps the answer', async () => {
    const base = await setup();
    const unknown = await fetch(`${base}/__ctl?fixture=nope`);
    expect(unknown.status).toBe(400);
    expect(await unknown.text()).toMatch(/unknown fixture "nope"/);
    const malformed = await fetch(`${base}/__ctl`, { method: 'POST', body: '{' });
    expect(malformed.status).toBe(400);
    expect((await fetch(`${base}/__ctl?status=700`)).status).toBe(400);
    expect(await (await fetch(`${base}/api/trays`)).json()).toEqual([]);
  });

  it('holds an answer for the delay and drops the connection on drop', async () => {
    const base = await setup();
    await fetch(`${base}/__ctl?delay=150`);
    const began = Date.now();
    await fetch(`${base}/api/trays`);
    expect(Date.now() - began).toBeGreaterThanOrEqual(140);
    await fetch(`${base}/__ctl?drop=true`);
    await expect(fetch(`${base}/api/trays`)).rejects.toThrow();
  });
});
