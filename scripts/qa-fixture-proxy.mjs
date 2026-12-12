#!/usr/bin/env node
import { request as httpRequest, createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { request as httpsRequest } from 'node:https';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

export class UsageError extends Error {}

const usage =
  'usage: node scripts/qa-fixture-proxy.mjs --target <api url> --fixture <file.json> --endpoint "[METHOD ]path-regex" [--endpoint …] [--active name] [--port n] [--host addr]';

export function parseEndpoint(text) {
  const named = /^(GET|POST|PUT|PATCH|DELETE|\*)\s+(.+)$/.exec(text);
  const method = named ? named[1] : '*';
  const source = named ? named[2] : text;
  try {
    return { method, pattern: new RegExp(source) };
  } catch (error) {
    throw new UsageError(`qa-fixture-proxy: --endpoint ${text} is not a regex: ${error.message}`);
  }
}

export function matches(method, url, endpoints) {
  const { pathname } = new URL(url, 'http://proxy');
  return endpoints.some(
    (e) => (e.method === '*' || e.method === method) && e.pattern.test(pathname),
  );
}

export function checkAnswer(answer, label = 'answer') {
  if (answer === null || typeof answer !== 'object' || Array.isArray(answer)) {
    throw new UsageError(`${label} must be an object with status, body, delay or drop`);
  }
  const known = ['status', 'body', 'delay', 'drop'];
  for (const key of Object.keys(answer)) {
    if (!known.includes(key)) throw new UsageError(`${label}: unknown key ${key}`);
  }
  const { status, delay, drop } = answer;
  if (status !== undefined && !(Number.isInteger(status) && status >= 100 && status <= 599)) {
    throw new UsageError(`${label}: status ${JSON.stringify(status)} is not 100–599`);
  }
  if (delay !== undefined && !(Number.isInteger(delay) && delay >= 0)) {
    throw new UsageError(`${label}: delay ${JSON.stringify(delay)} is not a number of ms`);
  }
  if (drop !== undefined && typeof drop !== 'boolean') {
    throw new UsageError(`${label}: drop must be true or false`);
  }
  return answer;
}

export function loadFixtures(text, file = 'fixture file') {
  let fixtures;
  try {
    fixtures = JSON.parse(text);
  } catch (error) {
    throw new UsageError(`qa-fixture-proxy: ${file} is not JSON: ${error.message}`);
  }
  if (fixtures === null || typeof fixtures !== 'object' || Array.isArray(fixtures)) {
    throw new UsageError(`qa-fixture-proxy: ${file} must map fixture names to answers`);
  }
  if (Object.keys(fixtures).length === 0) {
    throw new UsageError(`qa-fixture-proxy: ${file} holds no fixtures`);
  }
  for (const [name, answer] of Object.entries(fixtures)) {
    checkAnswer(answer, `qa-fixture-proxy: fixture ${name}`);
  }
  return fixtures;
}

export function nextState(state, fixtures, change) {
  if (change.reset === true)
    return { fixture: state.initial, initial: state.initial, override: {} };
  const { fixture, ...rest } = change;
  if (fixture !== undefined && !Object.hasOwn(fixtures, fixture)) {
    throw new UsageError(
      `unknown fixture ${JSON.stringify(fixture)}; known: ${Object.keys(fixtures).join(', ')}`,
    );
  }
  checkAnswer(rest, 'answer');
  return {
    ...state,
    fixture: fixture ?? state.fixture,
    override: fixture === undefined ? { ...state.override, ...rest } : rest,
  };
}

export function activeAnswer(state, fixtures) {
  return { status: 200, ...fixtures[state.fixture], ...state.override };
}

export function queryChange(search) {
  const params = new URLSearchParams(search);
  const change = {};
  for (const [key, value] of params) {
    if (key === 'fixture') change.fixture = value;
    else if (key === 'reset') change.reset = value !== 'false';
    else if (key === 'status' || key === 'delay')
      change[key] = /^\d+$/.test(value) ? Number(value) : value;
    else if (key === 'drop')
      change.drop = value === 'true' ? true : value === 'false' ? false : value;
    else if (key === 'body') {
      try {
        change.body = JSON.parse(value);
      } catch {
        throw new UsageError('body is not JSON');
      }
    } else throw new UsageError(`unknown key ${key}`);
  }
  return change;
}

export function startProxy({ target, fixtures, endpoints, active, port = 0, host = '127.0.0.1' }) {
  const upstream = new URL(target);
  const send = upstream.protocol === 'https:' ? httpsRequest : httpRequest;
  const first = active ?? Object.keys(fixtures)[0];
  if (!Object.hasOwn(fixtures, first)) {
    throw new UsageError(`qa-fixture-proxy: --active ${first} is not in the fixture file`);
  }
  let state = { fixture: first, initial: first, override: {} };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://proxy');
    if (url.pathname === '/__ctl') {
      const refuse = (message) => {
        res.writeHead(400, { 'content-type': 'text/plain' });
        res.end(`qa-fixture-proxy: ${message}\n`);
      };
      try {
        if (req.method === 'POST') {
          let text = '';
          for await (const chunk of req) text += chunk;
          let change;
          try {
            change = JSON.parse(text || '{}');
          } catch (error) {
            return refuse(`body is not JSON: ${error.message}`);
          }
          if (change === null || typeof change !== 'object' || Array.isArray(change)) {
            return refuse('body must be an object');
          }
          state = nextState(state, fixtures, change);
        } else if (req.method === 'GET') {
          req.resume();
          if (url.search) state = nextState(state, fixtures, queryChange(url.search));
        } else {
          req.resume();
          res.writeHead(405);
          return res.end();
        }
      } catch (error) {
        if (error instanceof UsageError) return refuse(error.message);
        throw error;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(
        JSON.stringify({
          fixture: state.fixture,
          answer: activeAnswer(state, fixtures),
          fixtures: Object.keys(fixtures),
        }),
      );
    }

    if (matches(req.method ?? 'GET', req.url ?? '/', endpoints)) {
      const answer = activeAnswer(state, fixtures);
      req.resume();
      if (answer.drop) return req.socket.destroy();
      const timer = setTimeout(() => {
        res.writeHead(answer.status, { 'content-type': 'application/json' });
        res.end(answer.body === undefined ? '' : JSON.stringify(answer.body));
      }, answer.delay ?? 0);
      res.on('close', () => clearTimeout(timer));
      return;
    }

    const out = send(
      {
        protocol: upstream.protocol,
        hostname: upstream.hostname,
        port: upstream.port,
        method: req.method,
        path: req.url,
        headers: { ...req.headers, host: upstream.host },
      },
      (answer) => {
        res.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(res);
      },
    );
    out.on('error', (error) => {
      if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' });
      res.end(`qa-fixture-proxy: ${error.message}\n`);
    });
    req.pipe(out);
  });

  return new Promise((resolve) => {
    server.listen(port, host, () => resolve(server));
  });
}

async function main() {
  const { values } = parseArgs({
    options: {
      target: { type: 'string' },
      fixture: { type: 'string' },
      endpoint: { type: 'string', multiple: true },
      active: { type: 'string' },
      port: { type: 'string', default: '0' },
      host: { type: 'string', default: '127.0.0.1' },
    },
  });
  let server;
  try {
    if (!values.target || !values.fixture || !values.endpoint?.length) throw new UsageError(usage);
    const fixtures = loadFixtures(readFileSync(values.fixture, 'utf8'), values.fixture);
    server = await startProxy({
      target: values.target,
      fixtures,
      endpoints: values.endpoint.map(parseEndpoint),
      active: values.active,
      port: Number(values.port),
      host: values.host,
    });
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    console.error(error.message);
    process.exit(2);
  }
  console.log(
    `qa-fixture-proxy: http://${values.host}:${server.address().port} → ${values.target}, ${values.endpoint.join(' | ')} answered from ${values.fixture}; switch at /__ctl`,
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
