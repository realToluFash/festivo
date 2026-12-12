#!/usr/bin/env node
import { request as httpRequest, createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { request as httpsRequest } from 'node:https';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

export function holds(method, url, pattern, held = 'GET', query) {
  if (held !== '*' && method !== held) return false;
  const { pathname, search } = new URL(url, 'http://proxy');
  return pattern.test(pathname) && (query === undefined || query.test(search.slice(1)));
}

export function drops(method, url, pattern) {
  if (pattern === undefined) return false;
  return pattern.test(`${method} ${new URL(url, 'http://proxy').pathname}`);
}

export function holdMode(text) {
  if (text === 'off') return { off: true };
  const status = /^status:(\d{3})$/.exec(text);
  if (status && Number(status[1]) >= 100 && Number(status[1]) <= 599)
    return { status: Number(status[1]) };
  const delay = /^delay:(\d+)$/.exec(text);
  if (delay) return { delay: Number(delay[1]) };
  return undefined;
}

export function startProxy({
  target,
  delay,
  pattern,
  query,
  method = 'GET',
  status,
  body,
  drop,
  port = 0,
  host = '127.0.0.1',
}) {
  const upstream = new URL(target);
  let mode;
  const send = upstream.protocol === 'https:' ? httpsRequest : httpRequest;

  const server = createServer((req, res) => {
    const forward = () => {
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
        res.end(`qa-slow-proxy: ${error.message}\n`);
      });
      req.pipe(out);
    };

    const answer = (code, text) => {
      req.resume();
      res.writeHead(code, { 'content-type': 'application/json' });
      res.end(text ?? '');
    };

    const control = /^\/__qa\/mode\/(.*)$/.exec(req.url ?? '');
    if (control) {
      req.resume();
      const next = control[1] === 'reset' ? null : holdMode(decodeURIComponent(control[1]));
      if (next === undefined) {
        res.writeHead(400);
        return res.end('qa-slow-proxy: mode is off, status:<code>, delay:<ms> or reset\n');
      }
      mode = next ?? undefined;
      res.writeHead(200);
      return res.end('ok');
    }

    if (drops(req.method, req.url, drop)) {
      req.socket.destroy();
    } else if (!mode?.off && holds(req.method, req.url, pattern, method, query)) {
      const plan = mode
        ? { wait: mode.delay ?? 0, code: mode.status, text: '' }
        : { wait: delay, code: status ?? (body === undefined ? undefined : 200), text: body };
      req.pause();
      const held = setTimeout(() => {
        if (plan.code === undefined) {
          req.resume();
          forward();
        } else {
          answer(plan.code, plan.text);
        }
      }, plan.wait);
      res.on('close', () => clearTimeout(held));
    } else {
      forward();
    }
  });

  return new Promise((resolve) => {
    server.listen(port, host, () => resolve(server));
  });
}

const usage =
  'usage: node scripts/qa-slow-proxy.mjs --target <api url> [--delay ms] [--status code] [--body file.json] [--method GET|POST|…|*] [--path regex] [--query regex] [--drop "METHOD path-regex"] [--port n] [--host addr]';

export class UsageError extends Error {}

export function proxyConfig(values, read = (file) => readFileSync(file, 'utf8')) {
  if (!values.target) throw new UsageError(usage);
  const answers = values.status !== undefined || values.body !== undefined;
  const delay = Number(values.delay ?? (answers ? 0 : 5000));
  let status;
  if (values.status !== undefined) {
    status = Number(values.status);
    if (!/^\d{3}$/.test(values.status) || status < 100 || status > 599) {
      throw new UsageError(`qa-slow-proxy: --status ${values.status} is not 100–599\n${usage}`);
    }
  }
  let body;
  if (values.body !== undefined) {
    body = read(values.body);
    try {
      JSON.parse(body);
    } catch (error) {
      throw new UsageError(`qa-slow-proxy: ${values.body} is not JSON: ${error.message}`);
    }
  }
  return { answers, delay, status, body };
}

async function main() {
  const { values } = parseArgs({
    options: {
      target: { type: 'string' },
      delay: { type: 'string' },
      status: { type: 'string' },
      body: { type: 'string' },
      method: { type: 'string', default: 'GET' },
      path: { type: 'string', default: '^/api/events/[^/]+/guests$' },
      query: { type: 'string' },
      drop: { type: 'string' },
      port: { type: 'string', default: '0' },
      host: { type: 'string', default: '127.0.0.1' },
    },
  });
  let config;
  try {
    config = proxyConfig(values);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    console.error(error.message);
    process.exit(2);
  }
  const { answers, delay, status, body } = config;
  const server = await startProxy({
    target: values.target,
    delay,
    status,
    body,
    pattern: new RegExp(values.path),
    query: values.query === undefined ? undefined : new RegExp(values.query),
    method: values.method.toUpperCase(),
    drop: values.drop === undefined ? undefined : new RegExp(values.drop),
    port: Number(values.port),
    host: values.host,
  });
  const { port } = server.address();
  const outcome = answers
    ? `answered ${status ?? 200}${values.body ? ` with ${values.body}` : ''}`
    : 'forwarded';
  console.log(
    `qa-slow-proxy: http://${values.host}:${port} → ${values.target}, ${values.method.toUpperCase()} ${values.path}${values.query === undefined ? '' : ` ?${values.query}`} held ${delay} ms, then ${outcome}${values.drop === undefined ? '' : `; ${values.drop} dropped unanswered`}`,
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
