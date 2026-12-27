// Shared helpers for the sc-105404 retest, on the stack QA_TESTER names, else this checkout's tester, else 1.
import { readFileSync, existsSync } from 'node:fs';
import { qaConfig, testerOf, testerOffset } from '../../../../../scripts/qa-env.mjs';
const CHECKOUT = new URL('../../../../../', import.meta.url).pathname.replace(/\/$/, '');
export const TESTER = Number(process.env.QA_TESTER) || testerOf(CHECKOUT) || 1;
const { urls } = qaConfig(TESTER);
export const TRIGGER_PORT = 28099 + (Number.isInteger(TESTER) ? testerOffset(TESTER) : 0);
export const API = urls.api;
const ORIGIN = urls.web;
export const DIR = new URL('.', import.meta.url).pathname;
export const state = () =>
  existsSync(DIR + 'state.json') ? JSON.parse(readFileSync(DIR + 'state.json', 'utf8')) : {};

export async function login(email, password) {
  const r = await fetch(API + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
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
      Origin: ORIGIN,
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
