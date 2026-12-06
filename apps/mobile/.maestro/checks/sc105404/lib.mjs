// Shared helpers for the sc-105404 retest on the qa2 stack.
import { readFileSync, existsSync } from 'node:fs';
export const API = 'http://127.0.0.1:28080';
export const DIR = new URL('.', import.meta.url).pathname;
export const state = () =>
  existsSync(DIR + 'state.json') ? JSON.parse(readFileSync(DIR + 'state.json', 'utf8')) : {};

export async function login(email, password) {
  const r = await fetch(API + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://qa2.localhost:25173' },
    body: JSON.stringify({ email, password }),
  });
  const b = await r.json();
  if (!r.ok) throw new Error('login ' + r.status + ' ' + JSON.stringify(b));
  return b.accessToken ?? b.token ?? b.access_token;
}

export async function call(path, { method = 'GET', token, body, lang } = {}) {
  const r = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Origin: 'http://qa2.localhost:25173',
      ...(lang ? { 'Accept-Language': lang } : {}),
      'Idempotency-Key': crypto.randomUUID(),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: r.status, body: json };
}

export async function ok(path, opts) {
  const r = await call(path, opts);
  if (r.status >= 300)
    throw new Error(`${opts?.method ?? 'GET'} ${path} ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
}
