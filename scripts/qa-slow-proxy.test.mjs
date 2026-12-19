import { createServer } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';

import {
  holdMode,
  holds,
  holdSpecs,
  proxyConfig,
  readsMode,
  startProxy,
  UsageError,
} from './qa-slow-proxy.mjs';

const guests = /^\/api\/events\/[^/]+\/guests$/;

describe('which requests the proxy holds', () => {
  it('holds a GET of the guest list, with or without a query', () => {
    expect(holds('GET', '/api/events/ev1/guests', guests)).toBe(true);
    expect(holds('GET', '/api/events/ev1/guests?page=2', guests)).toBe(true);
  });

  it('lets other methods and other paths straight through', () => {
    expect(holds('POST', '/api/events/ev1/guests', guests)).toBe(false);
    expect(holds('GET', '/api/events/ev1/guests/export', guests)).toBe(false);
    expect(holds('GET', '/api/events/ev1', guests)).toBe(false);
  });

  it('holds only a request whose query matches --query, when one is given', () => {
    const events = /^\/api\/orgs\/[^/]+\/events$/;
    const past = /(^|&)finished=true(&|$)/;
    expect(holds('GET', '/api/orgs/o1/events?finished=true&page=1', events, 'GET', past)).toBe(
      true,
    );
    expect(holds('GET', '/api/orgs/o1/events?finished=false&page=1', events, 'GET', past)).toBe(
      false,
    );
    expect(holds('GET', '/api/orgs/o1/events', events, 'GET', past)).toBe(false);
    expect(holds('GET', '/api/orgs/o1/events/hosts?finished=true', events, 'GET', past)).toBe(
      false,
    );
  });

  it('holds the method it was given instead of GET', () => {
    expect(holds('POST', '/api/events/ev1/guests', guests, 'POST')).toBe(true);
    expect(holds('GET', '/api/events/ev1/guests', guests, 'POST')).toBe(false);
  });

  it('holds every method for --method *', () => {
    for (const method of ['GET', 'POST', 'DELETE']) {
      expect(holds(method, '/api/orgs/o1/messages', /./, '*')).toBe(true);
    }
  });
});

describe('what the options ask the proxy to do', () => {
  const target = 'http://127.0.0.1:8080';
  const read = (files) => (file) => files[file];

  it('holds for five seconds and forwards when it is only holding', () => {
    expect(proxyConfig({ target })).toEqual({
      answers: false,
      delay: 5000,
      status: undefined,
      body: undefined,
    });
  });

  it('answers at once when given a status or a body without a delay', () => {
    expect(proxyConfig({ target, status: '503' })).toMatchObject({
      answers: true,
      delay: 0,
      status: 503,
    });
    expect(
      proxyConfig({ target, body: 'a.json' }, read({ 'a.json': '{"guests":[]}' })),
    ).toMatchObject({
      answers: true,
      delay: 0,
      body: '{"guests":[]}',
    });
  });

  it('waits as long as --delay says when answering', () => {
    expect(proxyConfig({ target, status: '500', delay: '2000' }).delay).toBe(2000);
  });

  it('refuses a status that is not a three-digit code from 100 to 599', () => {
    for (const status of ['abc', '5OO', '99', '600', '2000', '']) {
      expect(() => proxyConfig({ target, status })).toThrow(UsageError);
    }
  });

  it('refuses a body that is not JSON, naming the file', () => {
    expect(() =>
      proxyConfig({ target, body: 'edit.json' }, read({ 'edit.json': '{"guests":[1,]}' })),
    ).toThrow(/edit\.json is not JSON/);
  });

  it('refuses to start without a target', () => {
    expect(() => proxyConfig({})).toThrow(UsageError);
  });
});

describe('the modes a running proxy accepts', () => {
  it('reads off, status:<code> and delay:<ms>, and nothing else', () => {
    expect(holdMode('off')).toEqual({ off: true });
    expect(holdMode('status:500')).toEqual({ status: 500 });
    expect(holdMode('delay:15000')).toEqual({ delay: 15000 });
    expect(holdMode('answer:2000')).toEqual({ answer: 2000 });
    expect(holdMode('answer:soon')).toBeUndefined();
    expect(holdMode('delay:soon')).toBeUndefined();
    expect(holdMode('status:5')).toBeUndefined();
    expect(holdMode('status:099')).toBeUndefined();
    expect(holdMode('status:600')).toBeUndefined();
  });
});

describe('the rereads a running proxy fails', () => {
  it('reads off, drop and status:<code>, and nothing else', () => {
    expect(readsMode('off')).toBeNull();
    expect(readsMode('drop')).toEqual({ drop: true });
    expect(readsMode('status:503')).toEqual({ status: 503 });
    expect(readsMode('status:600')).toBeUndefined();
    expect(readsMode('delay:100')).toBeUndefined();
  });
});

describe('the holds a running proxy queues', () => {
  it('reads <ms>, pre<ms> and drop, comma-separated, and nothing else', () => {
    expect(holdSpecs('')).toEqual([]);
    expect(holdSpecs('30000,pre5000,drop')).toEqual([
      { answer: 30000 },
      { pre: 5000 },
      { drop: true },
    ]);
    expect(holdSpecs('0')).toEqual([{ answer: 0 }]);
    expect(holdSpecs('held,drop,status:503')).toEqual([
      { held: true },
      { drop: true },
      { status: 503 },
    ]);
    expect(holdSpecs('status:600')).toBeUndefined();
    expect(holdSpecs('soon')).toBeUndefined();
    expect(holdSpecs('pre')).toBeUndefined();
    expect(holdSpecs('30000,')).toBeUndefined();
  });
});

describe('forwarding through the proxy', () => {
  const servers = [];
  afterEach(async () => {
    await Promise.all(servers.splice(0).map((s) => new Promise((done) => s.close(done))));
  });

  async function stack(delay, method, answer = {}) {
    const api = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        res.writeHead(201, { 'x-api': 'yes' });
        res.end(`${req.method} ${req.url} ${body}`);
      });
    });
    await new Promise((done) => api.listen(0, '127.0.0.1', done));
    servers.push(api);
    const proxy = await startProxy({
      target: `http://127.0.0.1:${api.address().port}`,
      delay,
      pattern: guests,
      method,
      ...answer,
    });
    servers.push(proxy);
    return `http://127.0.0.1:${proxy.address().port}`;
  }

  it('answers a held GET only after the delay, with the API’s status, headers and body', async () => {
    const base = await stack(300);
    const started = Date.now();
    const answer = await fetch(`${base}/api/events/ev1/guests?page=2`);
    expect(Date.now() - started).toBeGreaterThanOrEqual(290);
    expect(answer.status).toBe(201);
    expect(answer.headers.get('x-api')).toBe('yes');
    expect(await answer.text()).toBe('GET /api/events/ev1/guests?page=2 ');
  });

  it('switches the answer while running: a status, a delay, off, then back to its flags', async () => {
    const base = await stack(300);
    const guestsUrl = `${base}/api/events/ev1/guests`;
    expect((await fetch(`${base}/__qa/mode/status:500`)).status).toBe(200);
    expect((await fetch(guestsUrl)).status).toBe(500);
    await fetch(`${base}/__qa/mode/delay:600`);
    const slower = Date.now();
    expect((await fetch(guestsUrl)).status).toBe(201);
    expect(Date.now() - slower).toBeGreaterThanOrEqual(590);
    await fetch(`${base}/__qa/mode/off`);
    const quick = Date.now();
    expect((await fetch(guestsUrl)).status).toBe(201);
    expect(Date.now() - quick).toBeLessThan(250);
    await fetch(`${base}/__qa/mode/status:500`);
    await fetch(`${base}/__qa/mode/reset`);
    const again = Date.now();
    expect((await fetch(guestsUrl)).status).toBe(201);
    expect(Date.now() - again).toBeGreaterThanOrEqual(290);
    expect((await fetch(`${base}/__qa/mode/sideways`)).status).toBe(400);
  });

  it('forwards at once in answer mode and holds only the response', async () => {
    const reached = [];
    const api = createServer((req, res) => {
      reached.push(Date.now());
      res.writeHead(204);
      res.end();
    });
    await new Promise((done) => api.listen(0, '127.0.0.1', done));
    servers.push(api);
    const proxy = await startProxy({
      target: `http://127.0.0.1:${api.address().port}`,
      delay: 5000,
      pattern: guests,
    });
    servers.push(proxy);
    const base = `http://127.0.0.1:${proxy.address().port}`;
    await fetch(`${base}/__qa/mode/answer:400`);
    const started = Date.now();
    const answer = await fetch(`${base}/api/events/ev1/guests`);
    expect(answer.status).toBe(204);
    expect(reached[0] - started).toBeLessThan(250);
    expect(Date.now() - started).toBeGreaterThanOrEqual(390);
  });

  it('forwards anything else at once, body included', async () => {
    const base = await stack(5000);
    const started = Date.now();
    const answer = await fetch(`${base}/api/events/ev1/guests`, { method: 'POST', body: 'x=1' });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(await answer.text()).toBe('POST /api/events/ev1/guests x=1');
  });

  it('holds a POST, body included, when told to hold POST', async () => {
    const base = await stack(300, 'POST');
    const started = Date.now();
    const answer = await fetch(`${base}/api/events/ev1/guests`, { method: 'POST', body: 'x=1' });
    expect(Date.now() - started).toBeGreaterThanOrEqual(290);
    expect(await answer.text()).toBe('POST /api/events/ev1/guests x=1');
  });

  it('answers a matched request with the status it was given, without asking the API', async () => {
    const base = await stack(0, 'GET', { status: 500 });
    const answer = await fetch(`${base}/api/events/ev1/guests`);
    expect(answer.status).toBe(500);
    expect(answer.headers.get('x-api')).toBeNull();
    const other = await fetch(`${base}/api/events/ev1`);
    expect(other.status).toBe(201);
  });

  it('answers a matched request with the body it was given, 200 unless told otherwise', async () => {
    const base = await stack(0, 'GET', { body: '{"paused":["org1"]}' });
    const answer = await fetch(`${base}/api/events/ev1/guests`);
    expect(answer.status).toBe(200);
    expect(answer.headers.get('content-type')).toBe('application/json');
    expect(await answer.json()).toEqual({ paused: ['org1'] });
  });

  it('answers only the request whose query matches, forwarding the same path with another', async () => {
    const base = await stack(0, 'GET', { status: 500, query: /(^|&)page=2(&|$)/ });
    expect((await fetch(`${base}/api/events/ev1/guests?page=2`)).status).toBe(500);
    const other = await fetch(`${base}/api/events/ev1/guests?page=1`);
    expect(other.status).toBe(201);
    expect(await other.text()).toBe('GET /api/events/ev1/guests?page=1 ');
  });

  it('holds an answer of its own for the delay too', async () => {
    const base = await stack(300, 'GET', { status: 503 });
    const started = Date.now();
    const answer = await fetch(`${base}/api/events/ev1/guests`);
    expect(Date.now() - started).toBeGreaterThanOrEqual(290);
    expect(answer.status).toBe(503);
  });

  it('drops a matching request unanswered and forwards the rest', async () => {
    const base = await stack(0, 'GET', { drop: /^POST \/api\/events\/[^/]+\/guests$/ });
    await expect(
      fetch(`${base}/api/events/ev1/guests`, { method: 'POST', body: 'x=1' }),
    ).rejects.toThrow();
    const other = await fetch(`${base}/api/events/ev1/guests`);
    expect(other.status).toBe(201);
  });

  it('gives each queued hold to the next matching request once, then holds as before', async () => {
    const reached = [];
    const api = createServer((req, res) => {
      reached.push(Date.now());
      res.writeHead(204);
      res.end();
    });
    await new Promise((done) => api.listen(0, '127.0.0.1', done));
    servers.push(api);
    const proxy = await startProxy({
      target: `http://127.0.0.1:${api.address().port}`,
      delay: 0,
      pattern: guests,
      method: 'DELETE',
    });
    servers.push(proxy);
    const base = `http://127.0.0.1:${proxy.address().port}`;
    const cancel = () => fetch(`${base}/api/events/ev1/guests`, { method: 'DELETE' });
    expect((await fetch(`${base}/__qa/holds/400,pre400,drop`)).status).toBe(200);

    let started = Date.now();
    expect((await cancel()).status).toBe(204);
    expect(reached.at(-1) - started).toBeLessThan(250);
    expect(Date.now() - started).toBeGreaterThanOrEqual(390);

    started = Date.now();
    expect((await cancel()).status).toBe(204);
    expect(reached.at(-1) - started).toBeGreaterThanOrEqual(390);

    const before = reached.length;
    await expect(
      fetch(`${base}/api/events/ev1/guests`, {
        method: 'DELETE',
        signal: AbortSignal.timeout(400),
      }),
    ).rejects.toThrow();
    expect(reached.length).toBe(before);

    started = Date.now();
    expect((await cancel()).status).toBe(204);
    expect(Date.now() - started).toBeLessThan(250);
    expect(reached.length).toBe(before + 1);
  });

  it('holds a held answer until released, while failing the rereads it was told to', async () => {
    const reached = [];
    const api = createServer((req, res) => {
      reached.push(`${req.method} ${req.url}`);
      res.writeHead(req.method === 'DELETE' ? 204 : 200);
      res.end();
    });
    await new Promise((done) => api.listen(0, '127.0.0.1', done));
    servers.push(api);
    const countdown = /^\/api\/events\/[^/]+\/messages\/[^/]+\/countdown$/;
    const proxy = await startProxy({
      target: `http://127.0.0.1:${api.address().port}`,
      delay: 0,
      pattern: countdown,
      method: 'DELETE',
    });
    servers.push(proxy);
    const base = `http://127.0.0.1:${proxy.address().port}`;
    expect((await fetch(`${base}/__qa/holds/held`)).status).toBe(200);
    expect((await fetch(`${base}/__qa/reads/status:503`)).status).toBe(200);
    expect((await fetch(`${base}/api/events/ev1/messages`)).status).toBe(200);

    let answered = false;
    const cancel = fetch(`${base}/api/events/ev1/messages/m1/countdown`, {
      method: 'DELETE',
    }).then((answer) => {
      answered = true;
      return answer;
    });
    expect((await fetch(`${base}/api/events/ev1/messages`)).status).toBe(503);
    expect((await fetch(`${base}/api/events/ev1/conversations/c1`)).status).toBe(503);
    expect((await fetch(`${base}/api/events/ev1`)).status).toBe(200);
    await fetch(`${base}/__qa/sleep/300`);
    expect(reached).toContain('DELETE /api/events/ev1/messages/m1/countdown');
    expect(answered).toBe(false);

    expect((await fetch(`${base}/__qa/reads/off`)).status).toBe(200);
    expect((await fetch(`${base}/api/events/ev1/messages`)).status).toBe(200);
    expect((await fetch(`${base}/__qa/release`)).status).toBe(200);
    expect((await cancel).status).toBe(204);
    expect((await fetch(`${base}/__qa/reads/later`)).status).toBe(400);
  });

  it('says how many answers it holds and how many specs are still queued', async () => {
    const base = await stack(0, 'GET');
    await fetch(`${base}/__qa/holds/held,status:503`);
    expect(await (await fetch(`${base}/__qa/held`)).json()).toEqual({ held: 0, queued: 2 });
    const held = fetch(`${base}/api/events/ev1/guests`);
    await fetch(`${base}/__qa/sleep/200`);
    expect(await (await fetch(`${base}/__qa/held`)).json()).toEqual({ held: 1, queued: 1 });
    await fetch(`${base}/__qa/release`);
    expect((await held).status).toBe(201);
    expect(await (await fetch(`${base}/__qa/held`)).json()).toEqual({ held: 0, queued: 1 });
  });

  it('fails the rereads only while a dropped request is still open', async () => {
    const base = await stack(0, 'GET');
    await fetch(`${base}/__qa/holds/drop`);
    await fetch(`${base}/__qa/reads/status:503`);
    expect((await fetch(`${base}/api/events/ev1/messages`)).status).toBe(201);
    const dropped = new AbortController();
    const cancel = fetch(`${base}/api/events/ev1/guests`, { signal: dropped.signal }).catch(
      () => undefined,
    );
    await fetch(`${base}/__qa/sleep/100`);
    expect((await fetch(`${base}/api/events/ev1/messages`)).status).toBe(503);
    dropped.abort();
    await cancel;
    await fetch(`${base}/__qa/sleep/100`);
    expect((await fetch(`${base}/api/events/ev1/messages`)).status).toBe(201);
  });

  it('answers a queued status itself, once, then forwards', async () => {
    const base = await stack(0, 'GET');
    await fetch(`${base}/__qa/holds/status:503`);
    const refused = await fetch(`${base}/api/events/ev1/guests`);
    expect(refused.status).toBe(503);
    expect(refused.headers.get('x-api')).toBeNull();
    expect((await fetch(`${base}/api/events/ev1/guests`)).status).toBe(201);
  });

  it('puts everything back on reset, releasing what it held', async () => {
    const base = await stack(0, 'GET');
    await fetch(`${base}/__qa/holds/held,status:500`);
    await fetch(`${base}/__qa/mode/status:500`);
    await fetch(`${base}/__qa/reads/drop`);
    const held = fetch(`${base}/api/events/ev1/guests`);
    await fetch(`${base}/__qa/sleep/200`);
    expect((await fetch(`${base}/__qa/reset`)).status).toBe(200);
    expect((await held).status).toBe(201);
    expect((await fetch(`${base}/api/events/ev1/guests`)).status).toBe(201);
    expect((await fetch(`${base}/api/events/ev1/messages`)).status).toBe(201);
  });

  it('clears the queue on an empty list and refuses a hold it cannot read', async () => {
    const base = await stack(0, 'GET');
    await fetch(`${base}/__qa/holds/drop`);
    expect((await fetch(`${base}/__qa/holds/`)).status).toBe(200);
    expect((await fetch(`${base}/api/events/ev1/guests`)).status).toBe(201);
    expect((await fetch(`${base}/__qa/holds/later`)).status).toBe(400);
  });

  it('sleeps as long as asked before answering, without asking the API', async () => {
    const base = await stack(0, 'GET');
    const started = Date.now();
    const answer = await fetch(`${base}/__qa/sleep/300`);
    expect(answer.status).toBe(200);
    expect(answer.headers.get('x-api')).toBeNull();
    expect(Date.now() - started).toBeGreaterThanOrEqual(290);
  });

  it('answers 502 when the API is not there', async () => {
    const proxy = await startProxy({ target: 'http://127.0.0.1:1', delay: 0, pattern: guests });
    servers.push(proxy);
    const answer = await fetch(`http://127.0.0.1:${proxy.address().port}/api/health`);
    expect(answer.status).toBe(502);
  });
});

describe('the modes a check switches the whole API by', () => {
  it('switches a running proxy by /__qa/mode and drops a request when offline', async () => {
    const api = createServer((_, res) => res.end('api'));
    await new Promise((ok) => api.listen(0, '127.0.0.1', ok));
    const proxy = await startProxy({
      target: `http://127.0.0.1:${api.address().port}`,
      delay: 0,
      pattern: /^\/api\//,
      method: '*',
    });
    const base = `http://127.0.0.1:${proxy.address().port}`;
    try {
      expect(await (await fetch(`${base}/api/x`)).text()).toBe('api');
      await fetch(`${base}/__qa/mode/status:500`);
      expect((await fetch(`${base}/api/x`)).status).toBe(500);
      await fetch(`${base}/__qa/mode/drop`);
      await expect(fetch(`${base}/api/x`)).rejects.toThrow();
      await fetch(`${base}/__qa/mode/off`);
      expect(await (await fetch(`${base}/api/x`)).text()).toBe('api');
      expect((await fetch(`${base}/__qa/mode/sideways`)).status).toBe(400);
    } finally {
      proxy.close();
      api.close();
    }
  });
});
