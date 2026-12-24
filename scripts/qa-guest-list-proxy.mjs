#!/usr/bin/env node
import { createServer } from 'node:http';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { forwarder } from './qa-forward.mjs';

const GUEST_LIST = /^\/api\/events\/[^/]+\/guests$/;

export function startProxy({ target, log, port = 0, host = '127.0.0.1' }) {
  const forward = forwarder(target, 'qa-guest-list-proxy');
  const say = (line) => appendFileSync(log, `${new Date().toISOString()} ${line}\n`);
  let mode = { result: 'real', delay: 0, hold: false };
  const waiting = new Set();

  const control = (query) => {
    if (query.has('result')) {
      mode = {
        result: query.get('result'),
        delay: Number(query.get('delay') ?? 0),
        hold: query.get('hold') === '1',
      };
    }
    if (query.has('mark')) say(`MARK ${query.get('mark')}`);
    if (query.has('arm')) {
      const armed = mode;
      setTimeout(
        () => {
          armed.hold = false;
          const held = [...waiting];
          waiting.clear();
          held.forEach((answer) => answer());
        },
        Number(query.get('arm')),
      );
    }
  };

  const server = createServer((req, res) => {
    const { pathname, searchParams } = new URL(req.url, 'http://proxy');
    if (pathname === '/ctl') {
      control(searchParams);
      req.resume();
      res.writeHead(200);
      return res.end('ok');
    }
    if (req.method !== 'GET' || !GUEST_LIST.test(pathname)) return forward(req, res);

    const { result, delay, hold } = mode;
    say(`LIST asked ${result} delay=${delay} hold=${hold}`);
    const answer = () => {
      say(`LIST answered ${result}`);
      if (result !== 'fail') return forward(req, res);
      req.resume();
      res.writeHead(500, { 'content-type': 'application/problem+json' });
      res.end('{"status":500,"title":"Internal Server Error"}');
    };
    if (hold) {
      waiting.add(answer);
      return res.on('close', () => waiting.delete(answer));
    }
    const timer = setTimeout(answer, delay);
    res.on('close', () => clearTimeout(timer));
  });

  return new Promise((resolve) => {
    server.listen(port, host, () => resolve(server));
  });
}

async function main() {
  const [target, port, log] = process.argv.slice(2);
  if (!target || !port || !log) {
    console.error('usage: node scripts/qa-guest-list-proxy.mjs <api url> <port> <log file>');
    process.exit(2);
  }
  await startProxy({ target, port: Number(port), log });
  console.log(`qa-guest-list-proxy: http://127.0.0.1:${port} → ${target}, log in ${log}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
