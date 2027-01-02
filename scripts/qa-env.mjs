#!/usr/bin/env node
// A separate stack for QA. How to use it: .claude/skills/soirely-qa-tester, section 4.
import { spawn, spawnSync } from 'node:child_process';
import {
  createHash,
  createHmac,
  createSign,
  randomBytes,
  randomUUID,
  X509Certificate,
} from 'node:crypto';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import {
  chmodSync,
  closeSync,
  copyFileSync,
  cpSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { cpus, homedir, hostname, loadavg, networkInterfaces, tmpdir } from 'node:os';
import { basename, dirname, extname, join, posix, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync, inflateSync } from 'node:zlib';

export const DEVELOPMENT_PORTS = {
  POSTGRES_PORT: 5432,
  REDIS_PORT: 6379,
  MERCURE_PORT: 3000,
  API_PORT: 8080,
  WEB_PORT: 5173,
  MAILPIT_UI_PORT: 8025,
  MAILPIT_SMTP_PORT: 1025,
  SMOCKER_MOCK_PORT: 8086,
  SMOCKER_UI_PORT: 8088,
  OIDC_PORT: 8089,
  STORAGE_PORT: 4566,
  METRO_PORT: 8081,
  AGENT_GATEWAY_PORT: 8095,
};

// The failure proxy `qa-env proxy` runs: 13491 on the development stack, up by the stack's offset.
// The lan stack's offset takes it past the last port, so that stack has no proxy.
export const PROXY_BASE_PORT = 13491;
const proxyPortFor = (offset) =>
  PROXY_BASE_PORT + offset <= 65535 ? PROXY_BASE_PORT + offset : null;

export const SHARED_PROJECT = 'soirely-shared';
export const SHARED_OIDC_PORTS = { developers: 8189, testers: 8190 };
export const STACK_DATABASE_PASSWORD = 'STACK_DATABASE_PASSWORD';
const PASSWORD_SLOT = `{{${STACK_DATABASE_PASSWORD}}}`;

export const TESTERS = [1, 2, 3, 4, 5, 6, 7, 8];

// At 5000, Mercure's 8000 was another project's on this machine. 5300 is developer 5's. From tester 7, n×10000 is past the last port.
const OFFSETS = { 4: 5100, 5: 5200, 6: 5400, 7: 5500, 8: 5600 };

export function testerOffset(tester) {
  return OFFSETS[tester] ?? tester * 10000;
}

// The stack a person on the QA team tests on, from their own phone and laptop: soirely-qa-lan,
// served on the machine's network address. Only a plan run touches it.
export const LAN = 'lan';
const LAN_OFFSET = 55000;

const PRIVATE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
// Docker, VMware, VPN, bridge and Apple peer-to-peer interfaces carry addresses no phone reaches.
const VIRTUAL = /^(docker|br-|bridge|veth|vmnet|virbr|tun|tap|utun|wg|lo|awdl|llw|anpi)/;

export function networkAddress(interfaces, wifi = []) {
  const candidates = Object.entries(interfaces)
    .filter(([name]) => !VIRTUAL.test(name))
    .flatMap(([name, addresses]) =>
      (addresses ?? [])
        .filter((a) => a.family === 'IPv4' && !a.internal && PRIVATE.test(a.address))
        .map((a) => ({ name, address: a.address })),
    );
  const wireless = candidates.find(({ name }) => wifi.includes(name) || /^wl/.test(name));
  return (wireless ?? candidates[0])?.address ?? null;
}

export function lanAddress(env = process.env, interfaces = networkInterfaces()) {
  if (env.QA_LAN_ADDRESS) return env.QA_LAN_ADDRESS;
  const found = networkAddress(interfaces);
  if (!found) throw new Error('no private network address: set QA_LAN_ADDRESS');
  return found;
}

// Only a build that carries Google's account chooser takes it: Expo Go has no such module, and
// the id would send its Google sign-in to a chooser it cannot show (sc-135116).
export const TESTING_GOOGLE_WEB_CLIENT_ID =
  '264396322822-kvqpve6ggmr4fmdf2p7erub7gpglmgss.apps.googleusercontent.com';

// 127.0.0.1, not localhost: a cookie ignores the port, so a QA browser on localhost
// would overwrite a developer's session. One host for web and API keeps SameSite.
// A phone passes the machine's network address instead: on a phone, 127.0.0.1 is the phone.
// WebAuthn refuses an address, so a browser host names what a browser reaches. The app, the
// harness and the store stay on the address: a simulator may not resolve the name.
// One compose project with every port moved up by offset. QA and the second developer use it.
export function stackConfig(
  project,
  offset,
  address = '127.0.0.1',
  { secure = false, browserHost = null, shared = null } = {},
) {
  const scheme = secure ? 'https' : 'http';
  const HOST = `${scheme}://${address}`;
  const BROWSER = `${scheme}://${browserHost ?? address}`;
  const PLAIN = `http://${address}`;
  const ports = Object.fromEntries(
    Object.entries(DEVELOPMENT_PORTS).map(([key, port]) => [key, port + offset]),
  );
  if (shared) ports.OIDC_PORT = SHARED_OIDC_PORTS[shared];
  const urls = {
    api: `${HOST}:${ports.API_PORT}`,
    web: `${BROWSER}:${ports.WEB_PORT}`,
    mailpit: `${HOST}:${ports.MAILPIT_UI_PORT}`,
    smocker: `${PLAIN}:${ports.SMOCKER_UI_PORT}`,
    mercure: `${HOST}:${ports.MERCURE_PORT}/.well-known/mercure`,
    metro: `exp://${address}:${ports.METRO_PORT}`,
    oidc: `${HOST}:${ports.OIDC_PORT}`,
    proxy: proxyPortFor(offset) === null ? null : `${PLAIN}:${proxyPortFor(offset)}`,
  };
  const browser = {
    api: `${BROWSER}:${ports.API_PORT}`,
    mercure: `${BROWSER}:${ports.MERCURE_PORT}/.well-known/mercure`,
    oidc: `${BROWSER}:${ports.OIDC_PORT}`,
  };
  const issuers = (provider, ...more) =>
    [...new Set([browser.oidc, urls.oidc, 'http://oidc:8080'])]
      .map((origin) => `${origin}/${provider}`)
      .concat(more)
      .join(',');
  // The sandbox signs a token with the address it was reached at: this stack's port from a
  // browser or simulator, oidc:8080 from the API. The issuer lists accept both.
  const overrides = {
    COMPOSE_PROJECT_NAME: project,
    ...ports,
    MERCURE_PUBLIC_URL: browser.mercure,
    MERCURE_CORS_ORIGINS: `${urls.web} ${PLAIN}:${ports.METRO_PORT}`,
    STORAGE_PUBLIC_ENDPOINT: `${HOST}:${ports.STORAGE_PORT}`,
    OAUTH_GOOGLE_ISSUERS: issuers('google', 'https://accounts.google.com', 'accounts.google.com'),
    OAUTH_APPLE_ISSUERS: issuers('apple', 'https://appleid.apple.com'),
    SOIRELY_GOOGLE_AUTHORIZE_URL: `${browser.oidc}/google/authorize`,
    SOIRELY_APPLE_AUTHORIZE_URL: `${browser.oidc}/apple/authorize`,
    OAUTH_APPLE_RETURN_URI: `${urls.api}/api/auth/oauth/apple/return`,
    // Google lists localhost, never 127.0.0.1; the emulator reaches either through adb reverse (sc-135116).
    OAUTH_GOOGLE_RETURN_URI: `http://localhost:${ports.API_PORT}/api/auth/oauth/google/return`,
    DEFAULT_URI: urls.api,
    SSO_SERVICE_ORIGIN: urls.api,
    SSO_SANDBOX_ORIGINS: `http://oidc:8080=${browser.oidc}`,
    SOIRELY_API_URL: browser.api,
    SOIRELY_MERCURE_URL: browser.mercure,
    CORS_WEB_ORIGIN: urls.web,
    WEBAUTHN_RP_ID: browserHost ?? address,
    CORS_EXPO_WEB_ORIGIN: `${PLAIN}:${ports.METRO_PORT}`,
    MAILPIT_URL: urls.mailpit,
    ...(shared ? sharedOverrides(project, shared) : {}),
  };
  // Expo reads these when the bundler starts, not from the stack's .env.
  const app = {
    EXPO_PUBLIC_API_URL: urls.api,
    EXPO_PUBLIC_MERCURE_URL: urls.mercure,
    // The app's Terms link opens the stack's own web client (sc-150522).
    EXPO_PUBLIC_WEB_URL: `${HOST}:${ports.WEB_PORT}`,
    EXPO_PUBLIC_GOOGLE_AUTHORIZE_URL: `${urls.oidc}/google/authorize`,
    EXPO_PUBLIC_GOOGLE_TOKEN_URL: `${urls.oidc}/google/token`,
    EXPO_PUBLIC_APPLE_AUTHORIZE_URL: `${urls.oidc}/apple/authorize`,
    EXPO_PUBLIC_APPLE_TOKEN_URL: `${urls.oidc}/apple/token`,
  };
  return { project, ports, urls, browser, overrides, app };
}

export const defaultBrowserHost = (tester) => `qa${tester}.localhost`;
export const BROWSER_HOST_FILE = '.qa/browser-host';

export function browserHostOf(text) {
  const host = String(text).trim().toLowerCase();
  if (!/^([a-z0-9-]+\.)*localhost$/.test(host)) {
    throw new Error(`browser host ${text} is not localhost or a name under .localhost`);
  }
  return host;
}

// Tester n is its own compose project and worktree, soirely-qa<n>, with every port up n×10000.
export function qaConfig(
  tester = 1,
  address = undefined,
  { browserHost = null, push = null, realPush = null, project: renamed = null } = {},
) {
  const lan = tester === LAN;
  if (!lan && !TESTERS.includes(tester)) {
    throw new Error(`no QA tester ${tester}: one of ${TESTERS}, ${LAN}`);
  }
  if (lan && browserHost) {
    throw new Error('the lan stack is reached at its network address over https: no browser host');
  }
  const host = browserHost ? browserHostOf(browserHost) : null;
  const worktree = lan ? 'soirely-qa-lan' : tester === 1 ? 'soirely-qa' : `soirely-qa${tester}`;
  const { project, ports, urls, browser, overrides, app } = stackConfig(
    renamed ?? worktree,
    lan ? LAN_OFFSET : testerOffset(tester),
    lan ? (address ?? lanAddress()) : '127.0.0.1',
    { secure: lan, browserHost: host, shared: lan ? null : 'testers' },
  );
  // The person brings the phone: setup makes none of its simulators or emulators.
  // The lan stack kept slot 4 when tester 4 came.
  const slot = lan ? 4 : tester >= 4 ? tester + 1 : tester;
  // Expo names this address in the QR code, so the person's phone reaches Metro.
  if (lan) app.REACT_NATIVE_PACKAGER_HOSTNAME = new URL(urls.api).hostname;
  if (lan && push) {
    if (push.EXPO_PUSH_API_BASE) overrides.EXPO_PUSH_API_BASE = push.EXPO_PUSH_API_BASE;
    if (push.EXPO_ACCESS_TOKEN) overrides.EXPO_ACCESS_TOKEN = push.EXPO_ACCESS_TOKEN;
    if (push.EAS_PROJECT_ID) app.EAS_PROJECT_ID = push.EAS_PROJECT_ID;
  }
  if (realPush && !lan) {
    overrides.EXPO_PUSH_API_BASE = realPush.push.EXPO_PUSH_API_BASE ?? 'https://exp.host';
    if (realPush.push.EXPO_ACCESS_TOKEN)
      overrides.EXPO_ACCESS_TOKEN = realPush.push.EXPO_ACCESS_TOKEN;
    app.EAS_PROJECT_ID = realPush.push.EAS_PROJECT_ID;
  }
  if (lan) overrides.COMPOSE_FILE = `compose.yaml:${LAN_PROXY_COMPOSE}`;
  overrides.DEPLOY_KIND = 'qa';
  // No scheduler profile: `qa-env scheduler on` starts it for a story that needs a timed job.
  // Its jobs start every minute, and stacks on one machine must not start theirs together.
  overrides.SCHEDULER_DELAY_SECONDS = String((slot - 1) * 6);
  // Two test owners signing in with Google must be two accounts, not the sandbox's one user.
  overrides.OIDC_CONFIG = 'interactive.json';
  const android = lan ? androidRoute(ports, new URL(urls.api).hostname) : null;
  if (android) {
    // The sandbox signs a token with the address the phone reached it at, which the API accepts.
    for (const key of ['OAUTH_GOOGLE_ISSUERS', 'OAUTH_APPLE_ISSUERS']) {
      const provider = key.includes('GOOGLE') ? 'google' : 'apple';
      overrides[key] = `${android.urls.oidc}/${provider},${overrides[key]}`;
    }
  }
  const label = lan ? 'Soirely QA LAN' : tester === 1 ? 'Soirely QA' : `Soirely QA${tester}`;
  const simulators = {
    phone: { name: `${label} iPhone`, type: 'iPhone 17 Pro' },
    ipad: { name: `${label} iPad`, type: 'iPad Pro 13-inch (M5)' },
    se: { name: `${label} iPhone SE`, type: 'iPhone SE (3rd generation)' },
  };
  const avd = label.replace(/ /g, '_');
  const emulators = {
    phone: { name: `${avd}_Phone`, device: 'pixel_8', ramMb: 4096 },
    tablet: { name: `${avd}_Tablet`, device: 'pixel_tablet', ramMb: 4096 },
  };
  // Inside 5554–5584, the only consoles adb finds, and clear of 5554, where one started by hand lands.
  // Tester 8 would be past 5584, so it takes 5556, below tester 1.
  const emulatorPort = lan ? null : tester <= 7 ? 5570 + 2 * tester : 5540 + 2 * tester;
  return {
    tester,
    simulated: !lan,
    nativeApp: lan
      ? {}
      : {
          EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: TESTING_GOOGLE_WEB_CLIENT_ID,
          ...(realPush ? { GOOGLE_SERVICES_JSON: realPush.firebaseFile } : {}),
        },
    realPush: Boolean(realPush),
    project,
    worktree,
    ports,
    urls,
    android,
    browser,
    browserHost: host,
    overrides,
    app,
    simulators,
    emulators,
    emulatorPort,
    chromePort: 9221 + slot,
    // Maestro's iOS driver answers every run on its port; 22087, its default, is left to a run by hand.
    driverPort: 22087 + slot,
    helperPort: 22190 + slot,
  };
}

// Behind the lan stack's proxy: a browser on another machine is a secure context only over
// https, and drops the API's Secure cookies without it (sc-24356). Metro and Smocker stay http.
export const PROXIED = {
  API_PORT: 'api:80',
  WEB_PORT: 'web:80',
  MERCURE_PORT: 'mercure:80',
  OIDC_PORT: 'oidc:8080',
  STORAGE_PORT: 'storage:4566',
  MAILPIT_UI_PORT: 'mailpit:8025',
};
// Android ignores a CA the person installs, so Expo Go there reaches the three services the app
// calls over plain http, on a port of its own: the https port plus 1000 (sc-137927). The web and
// Mailpit have none.
export const PLAIN_OFFSET = 1000;
export const PLAIN_PROXIED = ['API_PORT', 'MERCURE_PORT', 'OIDC_PORT'];

export function androidRoute(ports, address) {
  const plain = Object.fromEntries(
    [...PLAIN_PROXIED, 'METRO_PORT'].map((key) => [key, ports[key] + PLAIN_OFFSET]),
  );
  const host = `http://${address}`;
  const urls = {
    api: `${host}:${plain.API_PORT}`,
    mercure: `${host}:${plain.MERCURE_PORT}/.well-known/mercure`,
    oidc: `${host}:${plain.OIDC_PORT}`,
    metro: `exp://${address}:${plain.METRO_PORT}`,
  };
  const app = {
    EXPO_PUBLIC_API_URL: urls.api,
    EXPO_PUBLIC_MERCURE_URL: urls.mercure,
    EXPO_PUBLIC_GOOGLE_AUTHORIZE_URL: `${urls.oidc}/google/authorize`,
    EXPO_PUBLIC_GOOGLE_TOKEN_URL: `${urls.oidc}/google/token`,
    EXPO_PUBLIC_APPLE_AUTHORIZE_URL: `${urls.oidc}/apple/authorize`,
    EXPO_PUBLIC_APPLE_TOKEN_URL: `${urls.oidc}/apple/token`,
    REACT_NATIVE_PACKAGER_HOSTNAME: address,
  };
  return { ports: plain, urls, app };
}

const PROXY_IMAGE = 'caddy:2.11.9-alpine';
const PROXY_HEALTH_PORT = 8000;
export const LAN_PROXY_COMPOSE = '.qa/lan/compose.tls.yaml';

export function lanCaDir(env = process.env, home = homedir()) {
  return env.SOIRELY_QA_LAN_CA ?? join(home, '.soirely/qa-lan-ca');
}

export function lanProxy(ports, address, caDir, fingerprint = '') {
  const sites = Object.entries(PROXIED).map(
    ([key, upstream]) =>
      `https://:${ports[key]} {\n\ttls /certs/server.crt /certs/server.key\n\treverse_proxy ${upstream}\n}`,
  );
  const plainSites = PLAIN_PROXIED.map(
    (key) => `http://:${ports[key] + PLAIN_OFFSET} {\n\treverse_proxy ${PROXIED[key]}\n}`,
  );
  const caddyfile = [
    `{\n\tadmin off\n\tauto_https off\n\tdefault_sni ${address}\n\tservers {\n\t\ttimeouts {\n\t\t\twrite_idle 10m\n\t\t}\n\t}\n}`,
    `http://:${PROXY_HEALTH_PORT} {\n\trespond "ok"\n}`,
    ...sites,
    ...plainSites,
    '',
  ].join('\n\n');
  const services = Object.values(PROXIED).map((upstream) => upstream.split(':')[0]);
  const compose = [
    '# Generated by scripts/qa-env.mjs for the lan stack. Edits do not survive a checkout.',
    'services:',
    ...services
      .filter((name) => name !== 'mailpit')
      .flatMap((name) => [`  ${name}:`, '    ports: !reset []']),
    '  mailpit:',
    '    ports: !override',
    `      - '${ports.MAILPIT_SMTP_PORT}:1025'`,
    '  tls-proxy:',
    `    image: ${PROXY_IMAGE}`,
    '    restart: unless-stopped',
    // Compose ignores a change inside a mounted file and `admin off` rules out a reload, so a
    // changed label is what recreates the proxy to load a new certificate or Caddyfile.
    '    labels:',
    `      soirely.certificate: '${fingerprint}'`,
    `      soirely.caddyfile: '${createHash('sha256').update(caddyfile).digest('hex')}'`,
    '    depends_on:',
    ...services.map((name) => `      - ${name}`),
    '    ports:',
    ...Object.keys(PROXIED).map((key) => `      - '${ports[key]}:${ports[key]}'`),
    ...PLAIN_PROXIED.map((key) => {
      const port = ports[key] + PLAIN_OFFSET;
      return `      - '${port}:${port}'`;
    }),
    '    volumes:',
    // Compose resolves a path in every file from the project directory, not the file's own.
    `      - ./${dirname(LAN_PROXY_COMPOSE)}/Caddyfile:/etc/caddy/Caddyfile:ro`,
    `      - ${join(caDir, 'server.crt')}:/certs/server.crt:ro`,
    `      - ${join(caDir, 'server.key')}:/certs/server.key:ro`,
    '    healthcheck:',
    `      test: ['CMD', 'wget', '-qO-', 'http://127.0.0.1:${PROXY_HEALTH_PORT}/']`,
    '      interval: 5s',
    '      timeout: 3s',
    '      retries: 10',
    '',
  ].join('\n');
  return { caddyfile, compose };
}

export function serverExtensions(address) {
  return [
    'basicConstraints=critical,CA:FALSE',
    'keyUsage=critical,digitalSignature,keyEncipherment',
    'extendedKeyUsage=serverAuth',
    `subjectAltName=IP:${address}`,
    '',
  ].join('\n');
}

const RENEW_BEFORE_MS = 30 * 24 * 3600 * 1000;

export function certCovers(serverPem, caPem, address, now = Date.now()) {
  if (!serverPem || !caPem) return false;
  const server = new X509Certificate(serverPem);
  const ca = new X509Certificate(caPem);
  const ips = (server.subjectAltName ?? '').split(', ');
  return (
    ips.includes(`IP Address:${address}`) &&
    server.checkIssued(ca) &&
    server.verify(ca.publicKey) &&
    Date.parse(server.validTo) - now > RENEW_BEFORE_MS
  );
}

const readIf = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null);

// The CA is made once per machine and outlives every checkout, so a phone trusts it once.
// No key is printed: openssl's output is captured and only its exit status read.
export function ensureLanCertificate(dir, address, openssl = 'openssl') {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const at = (name) => join(dir, name);
  const ssl = (args) => {
    const result = spawnSync(openssl, args, { cwd: dir, encoding: 'utf8' });
    if (result.status !== 0) throw new Error(`openssl ${args[0]} failed (exit ${result.status})`);
  };
  let made = false;
  if (!existsSync(at('ca.key')) || !existsSync(at('ca.crt'))) {
    ssl([
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-sha256',
      '-days',
      '3650',
      '-keyout',
      at('ca.key'),
      '-out',
      at('ca.crt'),
      '-subj',
      `/O=Soirely QA/CN=Soirely QA LAN CA (${hostname()})`,
      '-addext',
      'basicConstraints=critical,CA:TRUE',
      '-addext',
      'keyUsage=critical,keyCertSign,cRLSign',
    ]);
    chmodSync(at('ca.key'), 0o600);
    made = true;
  }
  const issued = certCovers(readIf(at('server.crt')), readIf(at('ca.crt')), address);
  if (!issued) {
    writeFileSync(at('server.ext'), serverExtensions(address));
    ssl([
      'req',
      '-new',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      at('server.key'),
      '-out',
      at('server.csr'),
      '-subj',
      `/CN=${address}`,
    ]);
    chmodSync(at('server.key'), 0o600);
    ssl([
      'x509',
      '-req',
      '-sha256',
      '-days',
      '397',
      '-in',
      at('server.csr'),
      '-CA',
      at('ca.crt'),
      '-CAkey',
      at('ca.key'),
      '-set_serial',
      `0x${randomBytes(16).toString('hex')}`,
      '-extfile',
      at('server.ext'),
      '-out',
      at('server.crt'),
    ]);
    rmSync(at('server.csr'), { force: true });
  }
  return { ca: at('ca.crt'), made, issued: !issued };
}

function writeLanProxy(root) {
  const address = new URL(CONFIG.urls.api).hostname;
  const dir = lanCaDir();
  const { ca, made, issued } = ensureLanCertificate(dir, address);
  const fingerprint = new X509Certificate(readFileSync(join(dir, 'server.crt'))).fingerprint256;
  const { caddyfile, compose } = lanProxy(CONFIG.ports, address, dir, fingerprint);
  mkdirSync(join(root, dirname(LAN_PROXY_COMPOSE)), { recursive: true });
  writeFileSync(join(root, dirname(LAN_PROXY_COMPOSE), 'Caddyfile'), caddyfile);
  writeFileSync(join(root, LAN_PROXY_COMPOSE), compose);
  console.log(`  https on ${address}, CA certificate ${ca}`);
  if (made) console.log('  a new CA: every phone and Mac trusts it again, once');
  else if (issued) console.log(`  certificate re-issued for ${address}`);
}

export const {
  project: COMPOSE_PROJECT,
  ports: QA_PORTS,
  urls: QA_URLS,
  overrides: QA_OVERRIDES,
  simulators: QA_SIMULATORS,
} = qaConfig(1);

const EXPO_GO = 'host.exp.Exponent';
const EXPO_GO_ANDROID = 'host.exp.exponent';
const ACCOUNT_ORGANISATION = 'QA Organisation';

// Not in .env.example: a person puts them in the stack's .env (sc-135116), so a rewrite carries them.
export const KEPT_SECRETS = [
  'OAUTH_GOOGLE_WEB_CLIENT_SECRET',
  'GOOGLE_TEST_ACCOUNT_EMAIL',
  'GOOGLE_TEST_ACCOUNT_PASSWORD',
];

// The stack's own .env first, then the owner's testing file where that machine has one (sc-135116).
export function keptSecretSource(root, home = homedir()) {
  const own = existsSync(join(root, '.env')) ? readFileSync(join(root, '.env'), 'utf8') : '';
  const file = join(home, '.config/soirely/google-testing.env');
  return `${own}\n${existsSync(file) ? readFileSync(file, 'utf8') : ''}`;
}

export function writeSecretEnv(path, content) {
  writeFileSync(path, content, { mode: 0o600 });
  chmodSync(path, 0o600);
}

export function renderQaEnv(
  example,
  overrides = QA_OVERRIDES,
  project = COMPOSE_PROJECT,
  heading = [
    '# Generated by scripts/qa-env.mjs on every checkout. Edits do not survive one.',
    `# A QA stack: compose project ${project}, with ports of its own.`,
  ],
  previous = '',
  keptKeys = KEPT_SECRETS,
) {
  const remaining = new Map(Object.entries(withStackPassword(overrides, previous)));
  for (const key of keptKeys) {
    const line = previous.split('\n').find((l) => l.startsWith(`${key}=`));
    if (line !== undefined && !remaining.has(key)) remaining.set(key, line.slice(key.length + 1));
  }

  const lines = example.split('\n').map((line) => {
    const key = /^([A-Z][A-Z0-9_]*)=/.exec(line)?.[1];
    if (key === undefined || !remaining.has(key)) return line;
    const value = remaining.get(key);
    remaining.delete(key);
    return `${key}=${value}`;
  });

  const header = [...heading, ''];
  const appended = [...remaining].map(([key, value]) => `${key}=${value}`);
  const body = lines.join('\n').replace(/\n*$/, '\n');

  return [
    ...header,
    body,
    ...(appended.length ? ['# ── This stack only ──', ...appended, ''] : []),
  ].join('\n');
}

export function parseTarget(arg) {
  const value = (arg ?? 'main').trim();
  const pr = /^#?(\d+)$/.exec(value);
  if (pr) return { kind: 'pr', number: Number(pr[1]) };
  const story = /^sc-(\d+)$/i.exec(value);
  if (story) return { kind: 'story', id: `sc-${story[1]}` };
  if (/^[0-9a-f]{7,40}$/i.test(value) && /[a-f]/i.test(value)) {
    return { kind: 'commit', sha: value.toLowerCase() };
  }
  return { kind: 'branch', name: value.replace(/^origin\//, '') };
}

export function commitTarget(sha, { verify, remoteBranchesWith }) {
  if (verify(`${sha}^{commit}`) === null) {
    throw new Error(`no commit ${sha} in the QA worktree after fetching origin`);
  }
  if (!remoteBranchesWith(sha)?.trim()) {
    throw new Error(`no branch on origin holds ${sha}; was it force-pushed away?`);
  }
  return { ref: sha, label: sha };
}

const EXPO_PUSH_PATH = '/expo/--/api/v2/push/send';

// Smocker's history, oldest first, as the product's Expo messages, newest first.
export function expoPushes(history) {
  return history
    .filter(({ request }) => request?.method === 'POST' && request.path === EXPO_PUSH_PATH)
    .flatMap(({ request }) => {
      const body = typeof request.body === 'string' ? JSON.parse(request.body) : request.body;
      return Array.isArray(body) ? body : [body];
    })
    .reverse();
}

// Expo's message as the APNs payload Expo would hand Apple; expo-notifications reads data from `body`.
export function apnsPayload(message) {
  const aps = {
    alert: { title: message.title ?? '', body: message.body ?? '' },
    ...(message.sound ? { sound: message.sound } : {}),
    ...(message.threadId ? { 'thread-id': message.threadId } : {}),
    ...(message.interruptionLevel ? { 'interruption-level': message.interruptionLevel } : {}),
  };
  return { aps, body: message.data ?? {} };
}

export function pushPick(args) {
  const picked = args.find((arg) => /^[1-9]\d*$/.test(arg));
  return picked === undefined ? 1 : Number(picked);
}

// One of a tester's simulators runs at a time: the phone unless --ipad or --se asks otherwise.
export function simulatorFor(args) {
  const open = ['ipad', 'se'].find((key) => args.includes(`--${key}`)) ?? 'phone';
  return { open, shut: ['phone', 'ipad', 'se'].filter((key) => key !== open) };
}

// One per machine, shared by its testers: the launch screen's compat splash runs only below Android 12 (sc-39005).
export const API30_EMULATOR = { name: 'Soirely_QA_Phone_API30', device: 'pixel_8', ramMb: 4096 };

export function api30Image(arch = process.arch) {
  return `system-images;android-30;google_apis;${emulatorAbi(arch)}`;
}

// One per machine too: Android 15 sends a Back on a menu to the background (sc-104924).
export const API35_EMULATOR = { name: 'Soirely_QA_Phone_API35', device: 'pixel_8', ramMb: 4096 };

export function api35Image(arch = process.arch) {
  return `system-images;android-35;google_apis;${emulatorAbi(arch)}`;
}

export function emulatorFor(args) {
  if (args.includes('--api30')) return { open: 'api30', shut: 'phone' };
  if (args.includes('--api35')) return { open: 'api35', shut: 'phone' };
  return args.includes('--tablet')
    ? { open: 'tablet', shut: 'phone' }
    : { open: 'phone', shut: 'tablet' };
}

export const emulatorNamed = (open, emulators = CONFIG.emulators) =>
  open === 'api30'
    ? API30_EMULATOR.name
    : open === 'api35'
      ? API35_EMULATOR.name
      : emulators[open].name;

// The emulator refuses a second instance of an AVD, and says only that it exited.
export function avdHolder(devices, nameOn, name, ours) {
  const serials = [...(devices ?? '').matchAll(/^(emulator-\d+)\t/gm)].map((m) => m[1]);
  const serial = serials
    .filter((s) => s !== ours)
    .find((s) => (nameOn(s) ?? '').split('\n')[0].trim() === name);
  if (!serial) return null;
  const port = Number(serial.slice('emulator-'.length));
  return { serial, tester: TESTERS.find((t) => qaConfig(t).emulatorPort === port) ?? null };
}

export const heldAvdMessage = (name, { serial, tester }) =>
  `${name} is already running on ${serial}${tester ? `, tester ${tester}'s console` : ''}. ` +
  'One per machine: wait for it to finish, or open your own phone without --api30 or --api35.';

// An emulator's 127.0.0.1 is itself; reversed, these reach the host's, as on a simulator.
export function reversedPorts(ports, env = process.env) {
  const reached = [
    'METRO_PORT',
    'API_PORT',
    'OIDC_PORT',
    'MERCURE_PORT',
    'STORAGE_PORT',
    'MAILPIT_UI_PORT',
    'WEB_PORT',
  ];
  return [...reached.map((key) => ports[key]), ...proxyPort(env.QA_API_URL)];
}

function proxyPort(url) {
  if (!url) return [];
  const { hostname, port } = new URL(url);
  return ['127.0.0.1', 'localhost'].includes(hostname) && port ? [Number(port)] : [];
}

// `adb reverse --list` prints `<serial> tcp:<device> tcp:<host>`, or `(reverse) …` on older adb.
export function unreversed(list, ports) {
  const held = new Set([...(list ?? '').matchAll(/tcp:(\d+)\s+tcp:/g)].map((m) => Number(m[1])));
  return ports.filter((port) => !held.has(Number(port)));
}

export function androidSdk(env = process.env, platform = process.platform, home = homedir()) {
  return (
    env.ANDROID_HOME ??
    env.ANDROID_SDK_ROOT ??
    join(home, platform === 'darwin' ? 'Library/Android/sdk' : 'Android/Sdk')
  );
}

// Headless on Linux, the host GPU path goes through X's DRI3 and dumps core where that fails.
export function emulatorGpu(platform = process.platform, env = process.env) {
  return env.SOIRELY_QA_EMULATOR_GPU || (platform === 'linux' ? 'swangle_indirect' : 'host');
}

export function testerRole(tester) {
  return tester === 1 ? 'qa' : `qa${tester}`;
}

export function agentsFile(env = process.env, home = homedir()) {
  return join(env.SOIRELY_CONFIG ?? join(home, '.config/soirely'), 'agents.json');
}

const WINDOWS_SDK = '%LOCALAPPDATA%\\Android\\Sdk';

// `emulatorHost` (docs/agents/machines.md): a Windows computer, over ssh. Unset, it runs here.
// With `borrow`, the host is the one of that role instead, for a window and without a change to the file.
export function emulatorHostOf(agents, tester, borrow = null) {
  const role = borrow ?? testerRole(tester);
  const value = agents?.roles?.[role]?.emulatorHost;
  if (value === undefined || value === null) {
    if (borrow) throw new Error(`${borrow} has no emulatorHost in agents.json to borrow`);
    return null;
  }
  const entry = typeof value === 'string' ? { ssh: value } : value;
  if (typeof entry !== 'object' || typeof entry.ssh !== 'string' || !entry.ssh.trim()) {
    throw new Error(
      `emulatorHost of ${role} in agents.json is not an ssh destination such as "me@laptop"`,
    );
  }
  return {
    ssh: entry.ssh,
    name: entry.name ?? entry.ssh.replace(/^.*@/, ''),
    sdk: entry.sdk ?? WINDOWS_SDK,
    gpu: entry.gpu ?? 'host',
  };
}

export const BORROW_FILE = '.qa/emulator-borrow';

export function lenderTester(role) {
  const match = /^qa(\d*)$/.exec(role ?? '');
  if (!match) throw new Error(`--borrow takes a tester role such as qa4, not ${role}`);
  return match[1] ? Number(match[1]) : 1;
}

// ConnectTimeout covers the handshake too, and a host on Wi-Fi can take over 10 s for it.
export const SSH_OPTIONS = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=30'];
export const REACH_TIMEOUT_MS = 45000;

// Windows' OpenSSH ends the emulator with the session, so stopping the unit stops all three.
export function remoteEmulatorCommand(host, port, args) {
  return [
    'ssh',
    ...SSH_OPTIONS,
    '-o',
    'ExitOnForwardFailure=yes',
    '-o',
    'ServerAliveInterval=15',
    '-o',
    'ServerAliveCountMax=4',
    '-L',
    `${port}:127.0.0.1:${port}`,
    '-L',
    `${port + 1}:127.0.0.1:${port + 1}`,
    host.ssh,
    `${host.sdk}\\emulator\\emulator.exe ${args.join(' ')}`,
  ];
}

export function remoteEmulatorScript(port, kill = false) {
  const found = `Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(emulator|qemu-system)' -and $_.CommandLine -like '*-port ${port}*' }`;
  const stop = kill
    ? ` | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; Start-Sleep -Seconds 2; @(${found})`
    : '';
  return `powershell -NoProfile -Command "@(${found}${stop}).Count"`;
}

// adb scans for emulators only as it starts; one elsewhere is announced to it instead.
export function adbAnnouncement(port) {
  const message = `host:emulator:${port + 1}`;
  return message.length.toString(16).padStart(4, '0') + message;
}

export function pickPlayImage(paths, abi) {
  const installed = paths
    .map((path) => path.split(/[\\/]/))
    .filter(([, tag, arch]) => tag?.startsWith('google_apis_playstore') && arch === abi)
    .map(([version, tag]) => ({
      version,
      tag,
      api: Number.parseFloat(version.replace('android-', '')),
    }))
    .filter(({ api }) => Number.isFinite(api));
  installed.sort((a, b) => b.api - a.api || a.tag.length - b.tag.length);
  const { version, tag } = installed[0] ?? { version: 'android-35', tag: 'google_apis_playstore' };
  return `system-images;${version};${tag};${abi}`;
}

export function setupAgain(tester) {
  return `\`node scripts/qa-env.mjs setup${tester === 1 ? '' : ` --tester ${tester}`}\` again`;
}

export function missingRemoteTools(host, what, tester = CONFIG.tester) {
  return [
    `  ${host.name} (${host.ssh}) has no ${what} in ${host.sdk}`,
    `  install it there, then run ${setupAgain(tester)}:`,
    '    - Android Studio > Settings > Languages & Frameworks > Android SDK > SDK Tools:',
    '      tick "Android SDK Command-line Tools (latest)" and "Android Emulator", and apply',
    '    - SDK Platforms, Show Package Details: tick a "Google Play" x86_64 system image',
    '  docs/agents/machines.md, An emulator on another computer, lists the rest it needs.',
  ].join('\n');
}

// avdmanager is a Java program: a host without Android Studio has no JDK for it either.
export function missingAvdTools(host, { tools, jdk }, avds) {
  const lacks = [
    !tools && 'the Android SDK Command-line Tools',
    !jdk && 'a JDK (17 or later)',
  ].filter(Boolean);
  return [
    `  ${avds.join(' and ')}: not made on ${host.name} (${host.ssh}), which lacks ${lacks.join(' and ')}`,
    `  install ${lacks.length > 1 ? 'them' : 'it'} there, then run \`node scripts/qa-env.mjs setup\` again:`,
    ...(tools
      ? []
      : [
          '    - the Command-line Tools zip from developer.android.com/studio, unpacked so that',
          `      ${host.sdk}\\cmdline-tools\\latest\\bin\\avdmanager.bat exists`,
        ]),
    ...(jdk ? [] : ['    - a JDK, such as Eclipse Temurin 17, with java on PATH or JAVA_HOME set']),
    '  docs/agents/machines.md, An emulator on another computer, lists the rest it needs.',
  ].join('\n');
}

// The system image and the release APK both read this: an APK for another ABI is refused on install.
export function emulatorAbi(arch = process.arch) {
  return arch === 'arm64' ? 'arm64-v8a' : 'x86_64';
}

export function androidPackage(appConfig) {
  const id = /android:\s*\{\s*package:\s*'([^']+)'/.exec(appConfig)?.[1];
  if (!id) throw new Error('no android.package in apps/mobile/app.config.ts');
  return id;
}

// A build that carries the Firebase file is kept apart, so a build without it is never reused for real push.
export function releaseApk(root, sha, realPush = false) {
  return join(root, '.qa/release', `soirely-${sha.slice(0, 12)}${realPush ? '-push' : ''}.apk`);
}

export function releaseBuildLog(root, sha, realPush = false) {
  return join(root, '.qa/release', `build-${sha.slice(0, 12)}${realPush ? '-push' : ''}.log`);
}

export function releaseBuildUnit(project, sha) {
  return `soirely-release-${project}-${sha.slice(0, 12)}`;
}

// A unit starts with the user manager's environment, not the caller's.
const BUILD_ENV =
  /^(PATH|HOME|LANG|NODE_OPTIONS|EAS_PROJECT_ID|GOOGLE_SERVICES_JSON|(ANDROID|JAVA|GRADLE|SOIRELY|EXPO_PUBLIC)_\w+)$/;

export function releaseUnitArgs({ unit, log, root, sha, env, node, script, tester }) {
  return [
    '--user',
    '--quiet',
    '--collect',
    `--unit=${unit}`,
    '-p',
    'MemoryMax=10G',
    '-p',
    `StandardOutput=append:${log}`,
    '-p',
    `StandardError=append:${log}`,
    '--working-directory',
    root,
    ...Object.entries(env)
      .filter(([name]) => BUILD_ENV.test(name))
      .map(([name, value]) => `--setenv=${name}=${value}`),
    node,
    script,
    '--tester',
    String(tester),
    'release-build',
    sha,
    root,
  ];
}

// A log left without its apk reads as a failed build, so it goes when the apk does.
export function staleLogs(builds) {
  return builds
    .filter((name) => name.endsWith('.apk'))
    .map((name) => name.replace(/^soirely-(.*)\.apk$/, 'build-$1.log'));
}

// What this run does about a release build of one commit.
export function releaseDecision({ apk, rebuild, running, log }) {
  if (running) return 'wait';
  if (apk && !rebuild) return 'built';
  if (log && !apk) return 'failed';
  return 'build';
}

export function releaseApp(root, sha) {
  return join(root, '.qa/release', `soirely-${sha.slice(0, 12)}.app`);
}

export function launchVideo(root, sha, platform, device) {
  return join(root, '.qa/release', `launch-${sha.slice(0, 12)}.${platform}.${device}.mp4`);
}

export function physicalSize(wmSize) {
  const found = /Physical size: (\d+)x(\d+)/.exec(wmSize ?? '');
  return found ? { width: Number(found[1]), height: Number(found[2]) } : null;
}

// An API 37 tablet lists inactive viewports, all at orientation 0, before the display's own (sc-164665).
export function surfaceOrientation(dumpsysInput) {
  const found =
    /Viewport INTERNAL:[^\n]*\borientation=([0-3])[^\n]*isActive=\[1\]/.exec(dumpsysInput ?? '') ??
    /Viewport INTERNAL: displayId=0,[^\n]*\borientation=([0-3])/.exec(dumpsysInput ?? '') ??
    /Viewport INTERNAL:[^\n]*\borientation=([0-3])/.exec(dumpsysInput ?? '') ??
    /SurfaceOrientation: ([0-3])/.exec(dumpsysInput ?? '');
  return found ? Number(found[1]) : 0;
}

// At the tablet's 1600 × 2560 the emulator's encoder records 0.05 s; halved it records it all (sc-24660).
// screenrecord letterboxes a --size that is not in the display's current orientation.
export function recordingSize(wmSize, rotation = 0) {
  const size = physicalSize(wmSize);
  if (!size) return null;
  let { width, height } = size;
  if (rotation % 2 === 1) [width, height] = [height, width];
  if (Math.min(width, height) <= 1080) return null;
  while (Math.min(width, height) > 1080) [width, height] = [width / 2, height / 2];
  const even = (side) => 2 * Math.round(side / 2);
  return `${even(width)}x${even(height)}`;
}

// The movie header's duration, found by walking the boxes to moov › mvhd; null when the file has
// none, as a recording cut short may not.
export function mp4Duration(bytes) {
  const mvhd =
    bytes && mp4Box(bytes, mp4Box(bytes, { start: 0, end: bytes.length }, 'moov'), 'mvhd');
  if (!mvhd) return null;
  const v1 = bytes[mvhd.start] === 1;
  if (mvhd.start + (v1 ? 32 : 20) > mvhd.end) return null;
  const scale = bytes.readUInt32BE(mvhd.start + (v1 ? 20 : 12));
  const length = v1
    ? Number(bytes.readBigUInt64BE(mvhd.start + 24))
    : bytes.readUInt32BE(mvhd.start + 16);
  return scale > 0 ? length / scale : null;
}

function mp4Box(bytes, within, type) {
  if (!within) return null;
  let at = within.start;
  while (at + 8 <= within.end) {
    let size = bytes.readUInt32BE(at);
    let header = 8;
    if (size === 1) {
      if (at + 16 > within.end) return null;
      size = Number(bytes.readBigUInt64BE(at + 8));
      header = 16;
    } else if (size === 0) {
      size = within.end - at;
    }
    if (size < header) return null;
    const end = Math.min(at + size, within.end);
    if (bytes.toString('latin1', at + 4, at + 8) === type) return { start: at + header, end };
    at += size;
  }
  return null;
}

// A slow first launch makes am start -W give up at about ten seconds with Status: timeout and no
// TotalTime, though the activity goes on starting (sc-24660). Then nobody knows when it drew.
export function launchTime(amStartW) {
  const total = /TotalTime: (\d+)/.exec(amStartW ?? '');
  return total ? Number(total[1]) : null;
}

// Expo Go's "Something went wrong" page is an ExperienceActivity too, so a resumed one only
// counts as the link shown unless the bundler it names refuses connections (sc-18367). A bundler
// that is up but busy answers late and still counts as there.
export async function bundlerRefuses(port, get = fetch, within = 3000) {
  try {
    await get(`http://127.0.0.1:${port}/status`, { signal: AbortSignal.timeout(within) });
    return false;
  } catch (error) {
    return !['TimeoutError', 'AbortError'].includes(error?.name);
  }
}

export const linkedBundlerRefuses = (url, refuses = bundlerRefuses, within) =>
  refuses(new URL(url.replace(/^exp:/, 'http:')).port, undefined, within);

export function experienceShown({ url, activities, refuses = bundlerRefuses }) {
  return async (left = 3000) =>
    experienceResumed(activities() ?? '') &&
    !(await linkedBundlerRefuses(url, refuses, Math.max(1, Math.min(3000, left))));
}

// am start says Error on stdout and still exits 0, and a timed-out launch may since have crashed.
export function launchStarted(amStartW, pid) {
  const output = amStartW ?? '';
  if (/TotalTime: \d+/.test(output)) return true;
  return /Status: timeout/.test(output) && Boolean(pid?.trim());
}

// Under load the emulator's encoder can stop in the first second (sc-24660). screenrecord writes
// frames only on change, so a short video can be a still screen; one that ends before the app has
// drawn its first screen is not.
export function launchRecorded(seconds, leadMs, launchMs) {
  return seconds !== null && seconds * 1000 >= leadMs + launchMs;
}

// A Mac keeps an APK and an app side by side: each build replaces only its own kind.
export function staleBuilds(names, build) {
  const kind = extname(build);
  return names.filter(
    (name) =>
      /^soirely-[0-9a-f]{12}(-push)?\.(apk|app)$/.test(name) &&
      extname(name) === kind &&
      name !== basename(build),
  );
}

// On a Mac the simulator, as maestro does, unless --android asks for the emulator.
export function releasePlatform(args, platform = process.platform) {
  return platform === 'darwin' && !args.includes('--android') ? 'ios' : 'android';
}

// The first launch after the fresh install is this link rather than the app's icon.
export function releaseLink(args, platform = releasePlatform(args)) {
  const at = args.indexOf('--link');
  if (at === -1) return null;
  if (platform !== 'ios')
    throw new Error('--link is iOS only: release on Android launches the app');
  const url = args[at + 1] ?? '';
  if (!/^[a-z][a-z0-9+.-]*:\S/i.test(url))
    throw new Error(`--link needs a URL with a scheme, such as soirely://sign-in, not "${url}"`);
  return url;
}

// An accessibility pass can leave a simulator at its largest text size.
const DEFAULT_TEXT_SIZE = (udid) => ['simctl', 'ui', udid, 'content_size', 'large'];

export const bootCommands = (udid) => [
  ['simctl', 'bootstatus', udid, '-b'],
  DEFAULT_TEXT_SIZE(udid),
];
// content_size needs a booted device, so the shut one is reset before it goes down.
export const shutCommands = (udid) => [DEFAULT_TEXT_SIZE(udid), ['simctl', 'shutdown', udid]];

export function simulatorArch(arch = process.arch) {
  return arch === 'arm64' ? 'arm64' : 'x86_64';
}

export function iosBundle(appConfig) {
  const id = /ios:\s*\{[^}]*bundleIdentifier:\s*'([^']+)'/.exec(appConfig)?.[1];
  if (!id) throw new Error('no ios.bundleIdentifier in apps/mobile/app.config.ts');
  return id;
}

// CocoaPods fails on ASCII-8BIT strings when the calling shell has no UTF-8 locale.
export function iosBuildEnv(appConfig) {
  return {
    ...appConfig,
    EXPO_PUBLIC_ENVIRONMENT: 'qa',
    CI: '1',
    LANG: 'en_US.UTF-8',
    LC_ALL: 'en_US.UTF-8',
  };
}

// Signed ad hoc, never unsigned: an unsigned .app has no application-identifier, so the Keychain
// refuses the refresh token and a cold start signs the user out. Re-signing afterwards will not launch.
export function iosReleaseBuildArgs(workspace, scheme, derived, arch = process.arch) {
  return [
    '-workspace',
    workspace,
    '-scheme',
    scheme,
    '-configuration',
    'Release',
    '-sdk',
    'iphonesimulator',
    '-destination',
    'generic/platform=iOS Simulator',
    '-derivedDataPath',
    derived,
    `ARCHS=${simulatorArch(arch)}`,
    'CODE_SIGN_IDENTITY=-',
    'CODE_SIGNING_REQUIRED=NO',
    'build',
  ];
}

export function xcodeWorkspace(names) {
  const found = names.filter((name) => name.endsWith('.xcworkspace'));
  if (found.length !== 1) {
    throw new Error(`expected one .xcworkspace in ios/, found ${found.length}`);
  }
  return found[0];
}

// A simulator shares the Mac's network, so offline is the stack the app reaches, stopped.
export const APP_SERVICES = ['api', 'mercure', 'storage', 'oidc'];

export function defaultNetwork(dump) {
  const network = /^Active default network: (\S+)/m.exec(dump)?.[1];
  if (!network) throw new Error('dumpsys connectivity names no default network');
  return network === 'none' ? null : network;
}

// A release build refuses http, and a QA stack serves nothing else.
export function allowCleartext(manifest) {
  const decided = /android:usesCleartextTraffic="([^"]*)"/.exec(manifest)?.[1];
  if (decided === 'true') return manifest;
  if (decided !== undefined) {
    throw new Error(`the manifest sets usesCleartextTraffic="${decided}": the QA stack is http`);
  }
  if (!manifest.includes('<application ')) throw new Error('no <application> in the manifest');
  return manifest.replace('<application ', '<application android:usesCleartextTraffic="true" ');
}

// statSync follows a symlinked image directory, which a Dirent would report as a file.
const directoriesIn = (path) =>
  existsSync(path)
    ? readdirSync(path).filter((name) =>
        statSync(join(path, name), { throwIfNoEntry: false })?.isDirectory(),
      )
    : [];

// Only a Play image carries TalkBack, and a host may have any released version of one.
export function playImage(sdk, arch = process.arch) {
  const root = join(sdk, 'system-images');
  const paths = directoriesIn(root).flatMap((version) =>
    directoriesIn(join(root, version)).flatMap((tag) =>
      directoriesIn(join(root, version, tag)).map((abi) => join(version, tag, abi)),
    ),
  );
  return pickPlayImage(paths, emulatorAbi(arch));
}

export function expoSdkMajor(expoRange) {
  return /(\d+)\./.exec(expoRange)?.[1];
}

export const expoGoFits = (installed, expoRange) =>
  Boolean(installed) && installed.split('.')[0] === expoSdkMajor(expoRange);

function expoGoClient(versions, expoRange, platform, label) {
  const major = expoSdkMajor(expoRange);
  const sdk = (versions.data ?? versions).sdkVersions?.[`${major}.0.0`];
  if (!sdk?.[`${platform}ClientUrl`]) throw new Error(`no Expo Go for ${label} for SDK ${major}`);
  return { url: sdk[`${platform}ClientUrl`], version: sdk[`${platform}ClientVersion`] };
}

export const expoGoApk = (versions, expoRange) =>
  expoGoClient(versions, expoRange, 'android', 'Android');

export const expoGoIosClient = (versions, expoRange) =>
  expoGoClient(versions, expoRange, 'ios', 'iOS');

// What a flow reaches the stack by, a runScript's second session included (sc-21340).
export const flowUrls = (urls) => ({
  METRO_URL: urls.metro,
  MAILPIT_URL: urls.mailpit,
  SMOCKER_URL: urls.smocker,
  API_URL: urls.api,
  WEB_URL: urls.web,
  ...(urls.proxy ? { PROXY_URL: urls.proxy } : {}),
});

// Android's package is lower case, and every flow, an old commit's included, names iOS's.
// Maestro's openLink names no package, and an emulator can hand exp:// to Expo Go's own home
// rather than the experience, so the harness opens the link instead (sc-3594).
export function forAndroid(flow) {
  return flow
    .replace(/\bhost\.exp\.Exponent\b/g, EXPO_GO_ANDROID)
    .replace(
      /^(\s*)- openLink: \$\{METRO_URL\}(\S*)$/gm,
      (_, indent, path) =>
        `${indent}- evalScript: \${(function (r) { if (!r.ok) ` +
        `throw new Error('the harness could not open ' + ${scriptOf(path)} + ', ' + r.body); ` +
        `return r.body; })(http.get(HELPER_URL + '/open?path=' + ` +
        `encodeURIComponent(${scriptOf(path)})))}`,
    );
}

// A link's ${VAR}s become the script's own variables, which Maestro already defines.
const scriptOf = (link) =>
  link
    .split(/\$\{([^}]+)\}/)
    .map((part, i) => (i % 2 ? `(${part})` : `'${part.replaceAll("'", "\\'")}'`))
    .filter((part) => part !== "''")
    .join(' + ') || "''";

// The whole directory, so a flow's runFlow and runScript paths still resolve, rewritten too.
export function androidFlows(source, target) {
  rmSync(target, { recursive: true, force: true });
  cpSync(source, target, { recursive: true });
  for (const entry of readdirSync(target, { recursive: true })) {
    if (!/\.ya?ml$/.test(entry)) continue;
    const path = join(target, entry);
    writeFileSync(path, forAndroid(readFileSync(path, 'utf8')));
  }
}

// Expo Go owns exp:// but not the app's own scheme, so a redirect to it is handed to the
// running experience directly; FLAG_ACTIVITY_SINGLE_TOP delivers it to that one, not a new one.
export function linkIntent(url) {
  if (!/^soirely:\/\//.test(url ?? '')) {
    throw new Error('which link? `link soirely://oauth/…`, copied from the sandbox redirect');
  }
  return [
    'shell',
    'am',
    'start',
    '-a',
    'android.intent.action.VIEW',
    '-f',
    '0x20000000',
    '-n',
    `${EXPO_GO_ANDROID}/host.exp.exponent.experience.ExperienceActivity`,
    '-d',
    `'${url.replaceAll("'", "'\\''")}'`,
  ];
}

export function openIntent(url) {
  return [
    'shell',
    'am',
    'start',
    '-a',
    'android.intent.action.VIEW',
    '-d',
    `'${url.replaceAll("'", "'\\''")}'`,
    EXPO_GO_ANDROID,
  ];
}

export function experienceResumed(activities) {
  const app = EXPO_GO_ANDROID.replaceAll('.', '\\.');
  return new RegExp(
    `^\\s*(?:topResumedActivity|mResumedActivity)[=:].*\\s${app}/(?:${app})?\\.experience\\.ExperienceActivity\\s`,
    'm',
  ).test(activities);
}

// Expo Go drops a link sent before its kernel has loaded, as it is just after launchApp
// cold-starts it, and stays on Home (sc-18603). The deadline counts the adb calls too, so the
// answer beats the helper's ten seconds. A link never shown fails the Maestro step (sc-18367).
export async function openUntilShown({
  link,
  send,
  shown,
  wait = pause,
  now = Date.now,
  within = 8000,
  every = 2500,
  poll = 500,
}) {
  const deadline = now() + within;
  send();
  let sent = 1;
  let last = now();
  for (let left = deadline - now(); left > poll; left = deadline - now()) {
    await wait(poll);
    if (await shown(deadline - now())) return sent;
    if (now() - last >= every && deadline - now() > poll) {
      send();
      sent++;
      last = now();
    }
  }
  throw new Error(`Expo Go never showed ${link}, sent ${sent} times within ${within / 1000} s`);
}

// am start says Error on stdout and still exits 0.
function openOnEmulator(url) {
  const tools = androidTools();
  return openUntilShown({
    link: url,
    send: () => {
      const said = adbOut(tools, openIntent(url));
      if (said === null || /^Error/m.test(said)) throw new Error(`could not open ${url}: ${said}`);
    },
    shown: experienceShown({
      url,
      activities: () => adbOut(tools, ['shell', 'dumpsys', 'activity', 'activities']),
    }),
  });
}

export function branchForStory(id, remoteBranches) {
  const matches = remoteBranches
    .map((b) => b.trim().replace(/^origin\//, ''))
    .filter((b) => b.split('/').includes(id));
  if (matches.length === 1) return matches[0];
  if (matches.length === 0) throw new Error(`no remote branch names ${id}`);
  throw new Error(`several remote branches name ${id}: ${matches.join(', ')} — pick one`);
}

// The api container mounts services/api, so its compiled container outlives a checkout
// and can name a service the new commit removed. It is emptied through a container: Docker
// Desktop's VM keeps a directory deleted on the host as a ghost nothing can be written into,
// and the api answers 500 or never boots.
export const CACHE_CLEARER = 'busybox:1.36';

// A running api or worker rewrites the cache while it is emptied, and rm fails on a directory
// that filled again (sc-72307). The stack is brought up again further on.
export function servicesMountingApi(services, root) {
  const api = resolve(root, 'services/api');
  return Object.entries(services ?? {})
    .filter(([, service]) =>
      (service.volumes ?? []).some(
        (volume) => volume.type === 'bind' && resolve(root, volume.source ?? '') === api,
      ),
    )
    .map(([name]) => name);
}

function stopApiMounts(root) {
  let services;
  try {
    services = composeServices(root);
  } catch {
    return;
  }
  const names = servicesMountingApi(services, root);
  if (names.length > 0) run('docker', ['compose', 'stop', ...names], { cwd: root, optional: true });
  return names;
}

// A checkout that fails would leave the tester's api stopped with nothing to bring it back.
export function withApiStopped(checkout, { stop, start }) {
  const stopped = stop() ?? [];
  try {
    return checkout();
  } catch (error) {
    if (stopped.length > 0) start(stopped);
    throw error;
  }
}

export function clearApiCache(root, exec = run) {
  const cache = join(root, 'services/api/var/cache');
  if (!existsSync(cache)) return;
  exec('docker', [
    'run',
    '--rm',
    '--volume',
    `${resolve(cache)}:/cache`,
    CACHE_CLEARER,
    'find',
    '/cache',
    '-mindepth',
    '1',
    '-maxdepth',
    '1',
    '-exec',
    'rm',
    '-rf',
    '{}',
    '+',
  ]);
}

// Docker Desktop's VM can go on serving a mounted file's old bytes after a checkout rewrote
// it on the host, and nothing short of writing through the mount refreshes it (sc-60846).
export function staleInContainer(hostHashes, sha256sumOutput) {
  const served = new Map(
    sha256sumOutput
      .split('\n')
      .map((line) => /^([0-9a-f]{64}) [ *](.+)$/.exec(line))
      .filter(Boolean)
      .map(([, hash, path]) => [path.replace(/^\.\//, ''), hash]),
  );
  return [...hostHashes].filter(([path, hash]) => served.get(path) !== hash).map(([path]) => path);
}

export function execOutput(result, label, accepted = [0]) {
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  if (!accepted.includes(result.status)) {
    throw new Error(`${label} exited ${result.status}: ${String(result.stderr ?? '').trim()}`);
  }
  return String(result.stdout ?? '');
}

function apiServedHashes(root, paths) {
  const result = spawnSync(
    'docker',
    ['compose', 'exec', '-T', 'api', 'sh', '-c', 'cd /app && xargs -0 sha256sum'],
    { cwd: root, input: paths.join('\0'), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  // xargs exits 123 when sha256sum could not open a file the container has not got yet; those
  // files are absent from the output and so count as stale.
  return execOutput(result, 'docker compose exec api sha256sum', [0, 123]);
}

function proveApiMount(root) {
  step('The api container, serving this commit');
  const api = join(root, 'services/api');
  const hostHashes = new Map(
    git(['ls-files', '-z'], api)
      .split('\0')
      .filter((path) => path && existsSync(join(api, path)))
      .map((path) => [path, hashOf(join(api, path))]),
  );
  const paths = [...hostHashes.keys()];
  const stale = staleInContainer(hostHashes, apiServedHashes(root, paths));
  if (stale.length === 0) {
    console.log(`  api container matches the commit (${paths.length} files)`);
    return;
  }
  for (const path of stale) {
    console.log(`  stale in the container, rewritten: ${path}`);
    execOutput(
      spawnSync(
        'docker',
        [
          'compose',
          'exec',
          '-T',
          'api',
          'sh',
          '-c',
          'mkdir -p "$(dirname "$1")" && cat > "$1"',
          'sh',
          `/app/${path}`,
        ],
        { cwd: root, input: readFileSync(join(api, path)), encoding: 'utf8' },
      ),
      `docker compose exec api rewrite ${path}`,
    );
  }
  const still = staleInContainer(
    new Map(stale.map((path) => [path, hostHashes.get(path)])),
    apiServedHashes(root, stale),
  );
  if (still.length > 0) {
    throw new Error(
      `the api container still serves old bytes of:\n  ${still.join('\n  ')}\n` +
        'Restart Docker Desktop and run the checkout again.',
    );
  }
  console.log(`  api container matches the commit after rewriting ${stale.length} files`);
}

const HERE = dirname(fileURLToPath(import.meta.url));

// QA runs the copy in .qa/bin, gitignored, so checking out an old commit keeps the harness.
const INSTALLED = basename(HERE) === 'bin' && basename(dirname(HERE)) === '.qa';

const AFTER_MIGRATIONS = 'soirely.after-migrations';

const lasting = (service) => service.restart !== 'no';
const afterMigrating = (service) => service.labels?.[AFTER_MIGRATIONS] === 'true';

/** --wait fails when a one-shot init container exits 0, and on a service waiting for migrations. */
export function servicesToWait(services) {
  return Object.entries(services ?? {})
    .filter(([, service]) => lasting(service) && !afterMigrating(service))
    .map(([name]) => name);
}

export function servicesAfterMigrations(services) {
  return Object.entries(services ?? {})
    .filter(([, service]) => lasting(service) && afterMigrating(service))
    .map(([name]) => name);
}

export function sharedDatabaseName(project) {
  const name = project.replace(/-/g, '_');
  if (!/^[a-z][a-z0-9_]{0,40}$/.test(name)) throw new Error(`no database name for ${project}`);
  return name;
}

export function sharedOverrides(project, network) {
  if (!Object.hasOwn(SHARED_OIDC_PORTS, network)) throw new Error(`no shared network ${network}`);
  const name = sharedDatabaseName(project);
  return {
    SHARED_NETWORK: `soirely-shared-${network}`,
    DATABASE_URL: `postgresql://${name}:${PASSWORD_SLOT}@postgres:5432/${name}?serverVersion=17&charset=utf8`,
  };
}

export function withStackPassword(
  overrides,
  previous,
  fresh = () => randomBytes(24).toString('hex'),
) {
  if (!Object.values(overrides).some((value) => String(value).includes(PASSWORD_SLOT))) {
    return overrides;
  }
  const kept = new RegExp(`^${STACK_DATABASE_PASSWORD}=([0-9a-f]{16,})$`, 'm').exec(previous)?.[1];
  const password = kept ?? fresh();
  const filled = Object.fromEntries(
    Object.entries(overrides).map(([key, value]) => [
      key,
      String(value).replaceAll(PASSWORD_SLOT, password),
    ]),
  );
  return { ...filled, [STACK_DATABASE_PASSWORD]: password };
}

export function stackDatabase(envText) {
  if (!envValue(envText, 'SHARED_NETWORK')) return null;
  const url = new URL(envValue(envText, 'DATABASE_URL'));
  const name = url.pathname.slice(1);
  if (url.username !== name || !/^[0-9a-f]{16,}$/.test(url.password)) {
    throw new Error(`DATABASE_URL is not a shared stack's: role ${url.username}, database ${name}`);
  }
  sharedDatabaseName(name);
  return { name, password: url.password };
}

// A database the role makes later (a reset, the test setup) stays open to connect until `lock` runs.
export const MOVING = 'soirely: moving';
export const MOVED = 'soirely: moved';

export function lockSql(name) {
  return `SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', datname) FROM pg_database
  WHERE datdba = (SELECT oid FROM pg_roles WHERE rolname = '${name}')\\gexec
`;
}

// A database still marked as moving was left half-read by an interrupted move, so it is made again.
export function provisionSql({ name, password }) {
  return `DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${name}') THEN CREATE ROLE "${name}"; END IF;
END $$;
ALTER ROLE "${name}" WITH LOGIN CREATEDB NOSUPERUSER NOCREATEROLE PASSWORD '${password}';
SELECT format('DROP DATABASE %I WITH (FORCE)', datname) FROM pg_database
  WHERE datname = '${name}' AND shobj_description(oid, 'pg_database') = '${MOVING}'\\gexec
SELECT 'created' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '${name}');
SELECT format('CREATE DATABASE %I OWNER %I', '${name}', '${name}'),
  format('COMMENT ON DATABASE %I IS %L', '${name}', '${MOVING}')
  WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '${name}')\\gexec
${lockSql(name)}`;
}

export function emptySql({ name, password }) {
  return `SELECT format('DROP DATABASE %I WITH (FORCE)', datname) FROM pg_database
  WHERE datdba = (SELECT oid FROM pg_roles WHERE rolname = '${name}')\\gexec
${provisionSql({ name, password })}COMMENT ON DATABASE "${name}" IS '${MOVED}';
`;
}

export function sharedDbMoves(compose, name) {
  const psql = (sql) => [
    ...compose,
    'exec',
    '-T',
    'postgres',
    'psql',
    '-U',
    'postgres',
    '-qAt',
    '-v',
    'ON_ERROR_STOP=1',
    '-c',
    sql,
  ];
  return {
    down: psql(
      `ALTER DATABASE "${name}" ALLOW_CONNECTIONS false; SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity WHERE datname = '${name}'`,
    ),
    up: psql(`ALTER DATABASE "${name}" ALLOW_CONNECTIONS true`),
  };
}

const SHARED_SOURCES = ['infra/shared', 'infra/oidc'];

function sharedDir(root) {
  return join(resolve(root, git(['rev-parse', '--git-common-dir'], root)), 'soirely-shared');
}

// From origin/main, so stacks on older branches never recreate it under each other.
export function syncSharedFiles(root) {
  const dir = sharedDir(root);
  const ref = ['origin/main', 'HEAD'].find(
    (candidate) =>
      spawnSync('git', ['cat-file', '-e', `${candidate}:infra/shared/compose.yaml`], { cwd: root })
        .status === 0,
  );
  if (!ref) throw new Error('neither origin/main nor this checkout has infra/shared/compose.yaml');
  const names = git(['ls-tree', '-r', '--name-only', ref, '--', ...SHARED_SOURCES], root);
  for (const name of names.split('\n').filter(Boolean)) {
    const content = spawnSync('git', ['show', `${ref}:${name}`], { cwd: root }).stdout;
    const target = join(dir, name);
    if (existsSync(target) && readFileSync(target).equals(content)) continue;
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  const envFile = join(dir, '.env');
  if (!existsSync(envFile)) {
    writeSecretEnv(envFile, `SHARED_POSTGRES_PASSWORD=${randomBytes(24).toString('hex')}\n`);
  }
  return dir;
}

export function sharedCompose(root) {
  const dir = sharedDir(root);
  if (!existsSync(join(dir, '.env'))) syncSharedFiles(root);
  return [
    '-p',
    SHARED_PROJECT,
    '-f',
    join(dir, 'infra/shared/compose.yaml'),
    '--env-file',
    join(dir, '.env'),
  ];
}

// Made from the checkout's services, since an older branch has fewer.
export function sharedOverlay(services, network) {
  const overlay = {
    services: {
      postgres: { profiles: ['own-postgres'] },
      oidc: { profiles: ['own-oidc'] },
    },
    networks: { shared: { external: true, name: network } },
  };
  for (const [name, service] of Object.entries(services)) {
    if (!Object.hasOwn(service.depends_on ?? {}, 'postgres')) continue;
    overlay.services[name] = {
      depends_on: { postgres: { condition: 'service_healthy', required: false } },
      networks: ['default', 'shared'],
    };
  }
  return overlay;
}

export function withComposeFile(envText, value) {
  const line = `COMPOSE_FILE=${value}`;
  if (/^COMPOSE_FILE=.*$/m.test(envText)) return envText.replace(/^COMPOSE_FILE=.*$/m, line);
  return `${envText.replace(/\n*$/, '\n')}${line}\n`;
}

// Run after every write of a shared stack's .env, which leaves its COMPOSE_FILE out.
export function pinSharedOverlay(root) {
  const env = stackEnvText(root);
  if (!stackDatabase(env)) return null;
  const dir = syncSharedFiles(root);
  const config = spawnSync('docker', ['compose', '--profile', '*', 'config', '--format', 'json'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, COMPOSE_FILE: 'compose.yaml' },
  });
  if (config.status !== 0) throw new Error(`docker compose config failed: ${config.stderr}`);
  const project = envValue(env, 'COMPOSE_PROJECT_NAME');
  const file = join(dir, 'stacks', `${project}.yaml`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(
    file,
    `${JSON.stringify(sharedOverlay(JSON.parse(config.stdout).services, envValue(env, 'SHARED_NETWORK')), null, 2)}\n`,
  );
  const pinned = withComposeFile(env, `compose.yaml:${file}`);
  if (pinned !== env) writeSecretEnv(join(root, '.env'), pinned);
  return file;
}

export function stackEnvText(root) {
  return existsSync(join(root, '.env')) ? readFileSync(join(root, '.env'), 'utf8') : '';
}

export function ownServices(names, services) {
  return names.filter((name) => Object.hasOwn(services, name));
}

function sharedServer(root, quiet) {
  const shared = sharedCompose(root);
  const up = spawnSync('docker', ['compose', ...shared, 'up', '-d', '--wait', '--quiet-pull'], {
    stdio: quiet ? 'pipe' : 'inherit',
  });
  if (up.status !== 0) throw new Error(`the shared services did not come up: ${up.stderr ?? ''}`);
  const run = (sql) => {
    const done = spawnSync(
      'docker',
      [...superPsql(shared), '-d', 'postgres', '-qAt', '-v', 'ON_ERROR_STOP=1'],
      { input: sql, encoding: 'utf8' },
    );
    if (done.status !== 0) throw new Error(`the shared server refused: ${done.stderr.trim()}`);
    return done.stdout.trim();
  };
  return { shared, run };
}

function superPsql(shared) {
  return ['compose', ...shared, 'exec', '-T', 'postgres', 'psql', '-U', 'postgres'];
}

// The first time, the stack's own Postgres is read into its new database; its volume stays (sc-46141).
export function ensureShared(root, { quiet = false } = {}) {
  const database = stackDatabase(stackEnvText(root));
  if (!database) return false;
  pinSharedOverlay(root);
  const say = (line) => quiet || console.log(`  ${line}`);
  const { shared, run } = sharedServer(root, quiet);
  if (run(provisionSql(database)) === 'created') {
    say(`database ${database.name} made on the shared server`);
    moveOwnDatabase(root, shared, database, say);
    run(`COMMENT ON DATABASE "${database.name}" IS '${MOVED}';`);
  }
  removeOwnContainers(root, say);
  return true;
}

export function lockShared(root) {
  const database = stackDatabase(stackEnvText(root));
  if (!database) return false;
  sharedServer(root, true).run(lockSql(database.name));
  return true;
}

// The old volume is kept for going back (sc-46141).
export function downHardShared(root) {
  const database = stackDatabase(stackEnvText(root));
  if (!database) return false;
  sharedServer(root, true).run(emptySql(database));
  const project = envValue(stackEnvText(root), 'COMPOSE_PROJECT_NAME');
  const listed = spawnSync(
    'docker',
    ['volume', 'ls', '-q', '--filter', `label=com.docker.compose.project=${project}`],
    { encoding: 'utf8' },
  );
  const volumes = listed.stdout
    .split('\n')
    .filter((volume) => volume && volume !== `${project}_postgres-data`);
  if (volumes.length > 0) spawnSync('docker', ['volume', 'rm', ...volumes], { stdio: 'inherit' });
  return true;
}

export function stackPsql(root) {
  const database = stackDatabase(stackEnvText(root));
  if (!database)
    return ['compose', 'exec', '-T', 'postgres', 'psql', '-U', 'soirely', '-d', 'soirely'];
  return [
    'compose',
    ...sharedCompose(root),
    'exec',
    '-T',
    'postgres',
    'psql',
    '-U',
    database.name,
    '-d',
    database.name,
  ];
}

function stackDbMoves(root) {
  const database = stackDatabase(stackEnvText(root));
  return database ? sharedDbMoves(sharedCompose(root), database.name) : DB_MOVES;
}

const OWN = ['compose', '--profile', 'own-postgres', '--profile', 'own-oidc'];

function ownVolume(root) {
  const project = envValue(stackEnvText(root), 'COMPOSE_PROJECT_NAME');
  const volume = `${project}_postgres-data`;
  const found = spawnSync('docker', ['volume', 'inspect', volume], { stdio: 'ignore' });
  return found.status === 0 ? volume : null;
}

function moveOwnDatabase(root, shared, { name }, say) {
  const volume = ownVolume(root);
  if (!volume) return say('no database of its own to move: the stack migrates from nothing');
  const env = stackEnvText(root);
  const user = envValue(env, 'POSTGRES_USER') || 'soirely';
  const db = envValue(env, 'POSTGRES_DB') || 'soirely';
  const started = spawnSync('docker', [...OWN, 'up', '-d', '--wait', '--no-deps', 'postgres'], {
    cwd: root,
    stdio: 'inherit',
  });
  const dump =
    started.status === 0 &&
    spawnSync(
      'docker',
      [
        ...OWN,
        'exec',
        '-T',
        'postgres',
        'pg_dump',
        '-U',
        user,
        '-d',
        db,
        '--no-owner',
        '--no-privileges',
        '--exclude-extension=*',
      ],
      { cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 ** 3 },
    );
  const restored =
    dump?.status === 0 &&
    spawnSync(
      'docker',
      [
        'compose',
        ...shared,
        'exec',
        '-T',
        'postgres',
        'psql',
        '-q',
        '-U',
        name,
        '-d',
        name,
        '-v',
        'ON_ERROR_STOP=1',
      ],
      { input: dump.stdout, encoding: 'utf8', maxBuffer: 64 * 1024 ** 2 },
    );
  if (restored?.status === 0) return say(`${volume} read into ${name}; the volume stays`);
  say(`${volume} could not be read into ${name}, so it starts empty and migrates as a reset would`);
  const reason = (restored || dump || started).stderr;
  if (reason) say(String(reason).trim().split('\n').slice(-3).join('\n  '));
  const again = [...superPsql(shared), '-qAt', '-v', 'ON_ERROR_STOP=1'];
  spawnSync('docker', [...again, '-c', `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`], {
    stdio: 'inherit',
  });
  spawnSync('docker', [...again, '-d', 'postgres'], {
    input: provisionSql({ name, password: stackDatabase(env).password }),
    stdio: ['pipe', 'ignore', 'inherit'],
  });
}

function removeOwnContainers(root, say) {
  const standing = spawnSync('docker', [...OWN, 'ps', '-aq', 'postgres', 'oidc'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (!standing.stdout?.trim()) return;
  spawnSync('docker', [...OWN, 'rm', '-sf', 'postgres', 'oidc'], { cwd: root, stdio: 'ignore' });
  say('its own postgres and oidc removed; the shared ones stand in');
}

export function composeServices(cwd) {
  const result = spawnSync('docker', ['compose', 'config', '--format', 'json'], {
    cwd,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(`docker compose config failed: ${result.stderr}`);
  }
  return JSON.parse(result.stdout).services;
}

// An older commit's compose.yaml may not name the worker, and compose leaves its container
// running, connected to the database the checkout drops.
export const SCHEDULER_OFF = ['compose', '--profile', 'scheduler', 'rm', '-sf', 'scheduler'];
export const REBUILD = ['compose', 'up', '-d', '--build', '--remove-orphans'];

// A service a `compose run` stand-in answers for is left out, as startServices leaves it, with
// --no-deps so nothing that needs it recreates it over the dead record Docker Desktop keeps.
export function rebuildCommands(services, standing = []) {
  const wait = servicesToWait(services);
  if (standing.length === 0) {
    return [REBUILD, ['compose', 'up', '-d', '--wait', '--no-recreate', ...wait]];
  }
  const rest = (names) => names.filter((name) => !standing.includes(name));
  return [
    [...REBUILD, '--no-deps', ...rest(Object.keys(services))],
    ['compose', 'up', '-d', '--wait', '--no-recreate', '--no-deps', ...rest(wait)],
  ];
}

export function testerOf(worktree) {
  const match = /^soirely-qa(\d*|-lan)$/.exec(basename(worktree));
  if (!match) return null;
  return match[1] === '-lan' ? LAN : Number(match[1] || 1);
}

// Run from a QA worktree, installed or not, the harness is that worktree's tester.
const OWN_TESTER = testerOf(resolve(HERE, INSTALLED ? '../..' : '..'));

let CONFIG = qaConfig(OWN_TESTER ?? 1);

function git(args, cwd) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr.trim()}`);
  return result.stdout.trim();
}

function mainCheckout() {
  const from = INSTALLED ? resolve(HERE, '../..') : resolve(HERE, '..');
  return dirname(resolve(from, git(['rev-parse', '--git-common-dir'], from)));
}

function qaWorktree(project = CONFIG.worktree) {
  if (INSTALLED) return resolve(HERE, '../..');
  return process.env.SOIRELY_QA_WORKTREE ?? join(dirname(mainCheckout()), project);
}

export function savedBrowserHost(root, read = readFileSync) {
  try {
    return browserHostOf(read(join(root, BROWSER_HOST_FILE), 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

// The LAN stack's push keys, kept outside the repository on the machine that runs it (sc-67111).
export const LAN_PUSH_KEYS = ['EXPO_PUSH_API_BASE', 'EXPO_ACCESS_TOKEN', 'EAS_PROJECT_ID'];

export function lanPushFile(env = process.env, home = homedir()) {
  return env.SOIRELY_QA_LAN_PUSH ?? join(home, '.soirely/qa-lan-push.env');
}

export function lanPushValues(text) {
  const values = {};
  for (const line of String(text).split('\n')) {
    const match = /^\s*(?:export\s+)?([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match || !LAN_PUSH_KEYS.includes(match[1])) continue;
    const value = match[2].replace(/^(['"])(.*)\1$/, '$2');
    if (value) values[match[1]] = value;
  }
  return Object.keys(values).length ? values : null;
}

export function savedLanPush(file = lanPushFile(), read = readFileSync) {
  try {
    return lanPushValues(read(file, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

// Real push for one checkout (sc-147507): the marker is written by a `checkout --real-push` and
// removed by the next checkout. It holds no key; the keys are read from their files each time.
export const REAL_PUSH_FILE = '.qa/real-push';

export function firebaseFile(env = process.env, home = homedir()) {
  return env.SOIRELY_GOOGLE_SERVICES_JSON ?? join(home, '.config/soirely/google-services.json');
}

// Names what is missing, so the tester knows what to put on this machine; never a key's value.
export function realPushMissing({ pushFile, push, firebase, hasFirebase }) {
  const missing = [];
  if (!push) missing.push(`the push file ${pushFile}`);
  else if (!push.EAS_PROJECT_ID) missing.push(`EAS_PROJECT_ID in ${pushFile}`);
  if (!hasFirebase) missing.push(`the Firebase file ${firebase}`);
  return missing;
}

export function realPushKeys({
  env = process.env,
  home = homedir(),
  read = readFileSync,
  exists = existsSync,
  asked = true,
} = {}) {
  const pushFile = lanPushFile(env, home);
  const firebase = firebaseFile(env, home);
  const push = savedLanPush(pushFile, read);
  const missing = realPushMissing({ pushFile, push, firebase, hasFirebase: exists(firebase) });
  if (missing.length && !asked) {
    throw new Error(
      `This stack is on real push for this checkout, and it lacks ${missing.join(', and ')}. ` +
        'Run `checkout <target>` without --real-push to go back to the mock.',
    );
  }
  if (missing.length) {
    throw new Error(
      `--real-push needs ${missing.join(', and ')}, which this machine lacks. ` +
        'Nothing was checked out, and the stack is as it was.',
    );
  }
  return { push, firebaseFile: firebase };
}

// A plain checkout is how a stack leaves real push, so it must start without the keys.
export function startupOptions(command) {
  return command === 'checkout' ? { realPush: null } : {};
}

// A tester whose usual compose project cannot start (Docker holds a dead container record for it)
// names another in SOIRELY_QA_COMPOSE_PROJECT. The worktree keeps its name; the stack gets a fresh database.
export function composeProjectOverride(tester, env = process.env) {
  const name = env.SOIRELY_QA_COMPOSE_PROJECT?.trim();
  if (!name) return null;
  if (tester === LAN) throw new Error('the lan stack keeps its compose project');
  const usual = qaConfig(tester).project;
  if (name === usual) return null;
  if (!new RegExp(`^${usual}-?[a-z][a-z0-9_-]*$`).test(name)) {
    throw new Error(
      `SOIRELY_QA_COMPOSE_PROJECT ${name} is not a compose project name built from ${usual} (such as ${usual}b)`,
    );
  }
  const taken = [...TESTERS, LAN].find((other) => qaConfig(other).project === name);
  if (taken !== undefined && taken !== tester) {
    throw new Error(`SOIRELY_QA_COMPOSE_PROJECT ${name} is the usual project of another stack`);
  }
  return name;
}

export function configFor(
  tester,
  root = null,
  read = readFileSync,
  { realPush } = {},
  env = process.env,
) {
  const project = composeProjectOverride(tester, env);
  const plain = qaConfig(tester, undefined, { project });
  if (!plain.simulated) {
    return qaConfig(tester, undefined, { push: savedLanPush(lanPushFile(), read) });
  }
  const worktree = root ?? qaWorktree(plain.worktree);
  const browserHost = savedBrowserHost(worktree, read);
  let keys = realPush ?? null;
  if (realPush === undefined) {
    let marked = true;
    try {
      read(join(worktree, REAL_PUSH_FILE), 'utf8');
    } catch {
      marked = false;
    }
    keys = marked ? realPushKeys({ read, asked: false }) : null;
  }
  return browserHost || keys
    ? qaConfig(tester, undefined, { browserHost, realPush: keys, project })
    : plain;
}

function browserHost([asked]) {
  if (!CONFIG.simulated) throw new Error('the lan stack takes no browser host');
  const root = qaWorktree();
  assertQaStack(root);
  const file = join(root, BROWSER_HOST_FILE);
  if (asked === 'off') rmSync(file, { force: true });
  else {
    const host = browserHostOf(asked ?? defaultBrowserHost(CONFIG.tester));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${host}\n`);
  }
  CONFIG = configFor(CONFIG.tester);
  step('The environment');
  announceProjectSwitch(root);
  writeSecretEnv(
    join(root, '.env'),
    renderQaEnv(
      readFileSync(join(root, '.env.example'), 'utf8'),
      CONFIG.overrides,
      CONFIG.project,
      undefined,
      keptSecretSource(root),
    ),
  );
  assertQaStack(root);
  step('The stack, on the new environment');
  ensureShared(root);
  run('docker', ['compose', 'up', '-d'], { cwd: root });
  console.log(`\nWeb ${CONFIG.urls.web}, API ${CONFIG.browser.api} from a browser.`);
  console.log(`The app stays on ${CONFIG.urls.api}.`);
}

function step(label) {
  process.stdout.write(`\n▸ ${label}\n`);
}

function run(command, args, { cwd, env, optional = false, timeout, name } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, ...env },
    timeout,
  });
  const failure = stepFailure(result, { command, args, optional, timeout, name });
  if (failure) throw failure;
  return result.status === 0;
}

// Killing the docker client leaves the command it exec'd running in the container.
export function stepFailure(result, { command, args, optional = false, timeout, name }) {
  if (optional) return null;
  if (result.error?.code === 'ETIMEDOUT') {
    return new Error(
      `${name ?? `${command} ${args.join(' ')}`} ran past ${timeout / 1000} s; it may still be running in the container, so wait for it to end before rerunning`,
    );
  }
  if (result.status !== 0) return new Error(`${command} ${args.join(' ')} exited ${result.status}`);
  return null;
}

export function capture(command, args, { stderr = false, ...options } = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...options });
  if (result.status !== 0) return null;
  return (stderr ? `${result.stdout}${result.stderr}` : result.stdout).trim();
}

function hashOf(path) {
  return existsSync(path) ? createHash('sha256').update(readFileSync(path)).digest('hex') : null;
}

function assertQaStack(root) {
  if (resolve(root) === resolve(mainCheckout())) {
    throw new Error(`${root} is the main checkout, not the QA worktree`);
  }
  const env = existsSync(join(root, '.env')) ? readFileSync(join(root, '.env'), 'utf8') : '';
  if (!env.includes(`COMPOSE_PROJECT_NAME=${CONFIG.project}\n`)) {
    throw new Error(`${root}/.env does not name the ${CONFIG.project} compose project`);
  }
}

function announceProjectSwitch(root) {
  const earlier = envValue(stackEnvText(root), 'COMPOSE_PROJECT_NAME');
  if (earlier && earlier !== CONFIG.project) {
    console.log(
      `  was ${earlier}, now ${CONFIG.project}: set SOIRELY_QA_COMPOSE_PROJECT=${earlier} to stay on it`,
    );
  }
}

function setup() {
  const root = qaWorktree();
  const main = mainCheckout();

  step(`The worktree, at ${root}`);
  if (existsSync(join(root, '.git'))) {
    console.log('  already there');
  } else {
    git(['fetch', '--quiet', 'origin'], main);
    // Detached: git refuses a branch that is checked out in the developer's worktree.
    git(['worktree', 'add', '--detach', root, 'origin/main'], main);
  }

  step('The harness, into .qa/bin');
  mkdirSync(join(root, '.qa/bin'), { recursive: true });
  copyFileSync(fileURLToPath(import.meta.url), join(root, '.qa/bin/qa-env.mjs'));

  const settings = join(main, '.claude/settings.local.json');
  if (existsSync(settings) && !existsSync(join(root, '.claude/settings.local.json'))) {
    copyFileSync(settings, join(root, '.claude/settings.local.json'));
  }

  if (!CONFIG.simulated) {
    checkout(['main']);
    return;
  }

  step('Maestro');
  checkMaestro();

  step('The simulators');
  if (capture('xcrun', ['--version']) === null) {
    console.log('  no Xcode here');
  } else {
    for (const sim of Object.values(CONFIG.simulators)) {
      if (simulatorId(sim.name)) {
        console.log(`  ${sim.name}: already there`);
      } else {
        const id = capture('xcrun', ['simctl', 'create', sim.name, sim.type]);
        console.log(id ? `  ${sim.name}: created ${id}` : `  ${sim.name}: could not create one`);
      }
    }
    withOnScreenKeys();
  }

  step('The emulators');
  createEmulators();

  checkout(['main']);
}

function androidTools() {
  const sdk = androidSdk();
  // Every tool on the SDK's adb: a second adb of another version kills this one's server,
  // and the emulator drops offline mid-flow.
  const vars = {
    ANDROID_HOME: sdk,
    ANDROID_SDK_ROOT: sdk,
    ANDROID_AVD_HOME: process.env.ANDROID_AVD_HOME ?? join(homedir(), '.android/avd'),
    PATH: `${join(sdk, 'platform-tools')}:${process.env.PATH}`,
  };
  return {
    sdk,
    adb: join(sdk, 'platform-tools/adb'),
    emulator: join(sdk, 'emulator/emulator'),
    avdmanager: join(sdk, 'cmdline-tools/latest/bin/avdmanager'),
    vars,
    env: { ...process.env, ...vars, ...maestroDriverEnv(true, remoteHost(), process.env) },
  };
}

// An emulator on another computer boots, and starts Maestro's driver, far more slowly under load (sc-138873).
export const bootTries = (host) => (host ? 360 : 180);

export const REMOTE_DRIVER_STARTUP_MS = 2 * 60_000;

// Maestro's own two minutes is not enough for the iOS driver on a Mac other testers load (sc-37041).
export const IOS_DRIVER_STARTUP_MS = 5 * 60_000;

// 0 leaves the driver to Maestro's own default.
export const driverStartupMs = (onAndroid, host, env) =>
  Number(env.MAESTRO_DRIVER_STARTUP_TIMEOUT) ||
  (onAndroid ? (host ? REMOTE_DRIVER_STARTUP_MS : 0) : IOS_DRIVER_STARTUP_MS);

export const maestroDriverEnv = (onAndroid, host, env) => {
  const ms = driverStartupMs(onAndroid, host, env);
  return ms && !env.MAESTRO_DRIVER_STARTUP_TIMEOUT
    ? { MAESTRO_DRIVER_STARTUP_TIMEOUT: String(ms) }
    : {};
};

const maestroEnv = (onAndroid) =>
  onAndroid ? androidTools().env : maestroDriverEnv(false, null, process.env);

export function missingCmdlineTools({ sdk, avdmanager }, tester = CONFIG.tester) {
  return [
    `  no Android SDK command-line tools in ${sdk}`,
    `  expected avdmanager at ${avdmanager}`,
    `  install them either way, then run ${setupAgain(tester)}:`,
    '    - Android Studio: Settings > Languages & Frameworks > Android SDK > SDK Tools,',
    '      tick "Android SDK Command-line Tools (latest)" and apply',
    '    - or download the command-line tools zip from https://developer.android.com/studio#command-tools',
    `      and unzip it so its bin/ sits at ${dirname(avdmanager)}`,
  ].join('\n');
}

function createRemoteEmulators(host) {
  reachHost(host);
  const listed = onHost(host, `${host.sdk}\\emulator\\emulator.exe -list-avds`);
  const existing = (listed.stdout ?? '').split(/\r?\n/).map((line) => line.trim());
  const missing = Object.values(CONFIG.emulators).filter((avd) => !existing.includes(avd.name));
  for (const avd of Object.values(CONFIG.emulators)) {
    if (!missing.includes(avd)) console.log(`  ${avd.name}: already there on ${host.name}`);
  }
  if (missing.length) {
    const avdmanager = `${host.sdk}\\cmdline-tools\\latest\\bin\\avdmanager.bat`;
    const has = onHost(host, `if exist ${avdmanager} (echo found) else (echo missing)`);
    const java = onHost(
      host,
      'if defined JAVA_HOME (if exist "%JAVA_HOME%\\bin\\java.exe" (echo found) else (echo missing)) else (where java >nul 2>nul && echo found || echo missing)',
    );
    const found = { tools: has.stdout?.trim() === 'found', jdk: java.stdout?.trim() === 'found' };
    if (!found.tools || !found.jdk) {
      console.log(
        missingAvdTools(
          host,
          found,
          missing.map((avd) => avd.name),
        ),
      );
    } else {
      const images = onHost(
        host,
        `powershell -NoProfile -Command "Get-ChildItem -Directory -Path '${host.sdk}\\system-images\\*\\*\\*' | ForEach-Object { $_.FullName.Substring($_.FullName.IndexOf('system-images') + 14) }"`,
      );
      const image = pickPlayImage((images.stdout ?? '').split(/\r?\n/).filter(Boolean), 'x86_64');
      for (const avd of missing) {
        const created = onHost(
          host,
          `echo no| ${avdmanager} create avd -n ${avd.name} -k "${image}" -d ${avd.device}`,
          { timeout: 180000 },
        );
        console.log(
          created.status === 0
            ? `  ${avd.name}: created on ${image} on ${host.name}`
            : `  ${avd.name}: could not create one on ${host.name}. Is ${image} installed there?`,
        );
      }
    }
  }
  for (const avd of Object.values(CONFIG.emulators)) {
    if (avd.ramMb) raiseRemoteAvdRam(host, avd);
  }
  checkConsoleToken(host);
}

function raiseRemoteAvdRam(host, avd) {
  const file = `%USERPROFILE%\\.android\\avd\\${avd.name}.avd\\config.ini`;
  const read = onHost(host, `type ${file}`);
  if (read.status !== 0) return;
  const before = read.stdout.replace(/\r\n/g, '\n');
  const after = withAvdRam(before, avd.ramMb);
  if (after === before) return;
  const wrote = onHost(
    host,
    `powershell -NoProfile -Command "[Console]::In.ReadToEnd() | Set-Content -NoNewline -Encoding ascii -Path '${file}'"`,
    { input: after.replace(/\n/g, '\r\n') },
  );
  console.log(
    wrote.status === 0
      ? `  ${avd.name}: RAM raised to ${avd.ramMb} MB on ${host.name}; it takes effect on its next cold boot`
      : `  ${avd.name}: could not raise its RAM to ${avd.ramMb} MB on ${host.name}`,
  );
}

function checkConsoleToken(host) {
  const local = join(homedir(), '.emulator_console_auth_token');
  const theirs = onHost(host, 'type %USERPROFILE%\\.emulator_console_auth_token');
  const ours = existsSync(local) ? readFileSync(local, 'utf8').trim() : null;
  if (ours && theirs.status === 0 && theirs.stdout.trim() === ours) {
    console.log(`  console token: the same on ${host.name}`);
    return;
  }
  console.log(
    `  console token: ${host.name}'s differs from ${local}, so \`adb emu\` cannot stop its emulator.\n` +
      '  docs/agents/machines.md, An emulator on another computer, says how to copy it over.',
  );
}

function createEmulators() {
  const host = remoteHost();
  if (host) {
    createRemoteEmulators(host);
    return;
  }
  const tools = androidTools();
  const existing = (capture(tools.emulator, ['-list-avds'], { env: tools.env }) ?? '').split('\n');
  setUpLocalEmulators(
    tools,
    [
      ...Object.values(CONFIG.emulators),
      { ...API30_EMULATOR, image: api30Image() },
      { ...API35_EMULATOR, image: api35Image() },
    ],
    existing,
  );
}

export function setUpLocalEmulators(tools, emulators, existing) {
  const canCreate = existsSync(tools.avdmanager);
  if (!canCreate) console.log(missingCmdlineTools(tools));
  const playStore = canCreate ? playImage(tools.sdk) : null;
  for (const avd of emulators) {
    const image = avd.image ?? playStore;
    if (existing.includes(avd.name)) {
      console.log(`  ${avd.name}: already there`);
    } else if (
      avd.image &&
      !existsSync(join(tools.sdk, 'system-images', ...image.split(';').slice(1)))
    ) {
      console.log(`  ${avd.name}: not made, ${image} is not installed: sdkmanager "${image}"`);
    } else if (canCreate) {
      const created = spawnSync(
        tools.avdmanager,
        ['create', 'avd', '-n', avd.name, '-k', image, '-d', avd.device],
        { input: 'no\n', env: tools.env },
      );
      console.log(
        created.status === 0
          ? `  ${avd.name}: created on ${image} in ${tools.vars.ANDROID_AVD_HOME}`
          : `  ${avd.name}: could not create one. Is the image installed? sdkmanager "${image}"`,
      );
    }
    if (avd.ramMb) raiseAvdRam(join(tools.vars.ANDROID_AVD_HOME, `${avd.name}.avd`), avd);
  }
}

// At avdmanager's 2 GB the Pixel Tablet's launcher and System UI stop answering mid-batch (sc-43225),
// and the phone with Expo Go loaded keeps stopping TalkBack (sc-52641).
export function withAvdRam(config, mb) {
  const current = Number(/^hw\.ramSize\s*=\s*(\d+)/m.exec(config)?.[1] ?? 0);
  if (current >= mb) return config;
  const line = `hw.ramSize=${mb}`;
  return /^hw\.ramSize\s*=.*$/m.test(config)
    ? config.replace(/^hw\.ramSize\s*=.*$/m, line)
    : `${config.replace(/\n?$/, '\n')}${line}\n`;
}

function raiseAvdRam(dir, avd) {
  const file = join(dir, 'config.ini');
  if (!existsSync(file)) return;
  const before = readFileSync(file, 'utf8');
  const after = withAvdRam(before, avd.ramMb);
  if (after === before) return;
  writeFileSync(file, after);
  console.log(
    `  ${avd.name}: RAM raised to ${avd.ramMb} MB; it takes effect on its next cold boot`,
  );
}

function checkout(args) {
  const root = qaWorktree();
  const keepData = args.includes('--keep-data');
  // Before anything is touched: a tester who asked for real push never lands on the mock.
  const realPush = args.includes('--real-push') ? realPushKeys() : null;
  if (realPush && !CONFIG.simulated) throw new Error('the lan stack has real push already');
  if (CONFIG.simulated) CONFIG = configFor(CONFIG.tester, root, readFileSync, { realPush });
  const target = parseTarget(args.find((a) => !a.startsWith('--')));

  if (!existsSync(join(root, '.git'))) {
    throw new Error(`no QA worktree at ${root} — run \`node scripts/qa-env.mjs setup\` first`);
  }

  const dirty = git(['status', '--porcelain', '--untracked-files=no'], root);
  if (dirty) throw new Error(`the QA worktree has edits to tracked files:\n${dirty}`);

  step('What to check out');
  git(['fetch', '--quiet', '--prune', 'origin'], root);
  let ref;
  let label;
  if (target.kind === 'pr') {
    const pr = JSON.parse(
      capture('gh', ['pr', 'view', String(target.number), '--json', 'headRefName,headRefOid'], {
        cwd: root,
      }) ?? 'null',
    );
    if (pr === null) throw new Error(`gh could not find pull request #${target.number}`);
    git(['fetch', '--quiet', 'origin', pr.headRefName], root);
    ref = pr.headRefOid;
    label = `#${target.number} (${pr.headRefName})`;
  } else if (target.kind === 'commit') {
    ({ ref, label } = commitTarget(target.sha, {
      verify: (rev) => capture('git', ['rev-parse', '--verify', '--quiet', rev], { cwd: root }),
      remoteBranchesWith: (rev) =>
        capture('git', ['branch', '-r', '--contains', rev], { cwd: root }),
    }));
  } else {
    const name =
      target.kind === 'story'
        ? branchForStory(target.id, git(['branch', '-r'], root).split('\n'))
        : target.name;
    ref = `origin/${name}`;
    label = name;
  }
  if (!capture('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd: root })) {
    throw new Error(`${label} names no commit in the QA worktree`);
  }
  withApiStopped(() => git(['checkout', '--quiet', '--detach', ref], root), {
    stop: () => stopApiMounts(root),
    start: (names) => run('docker', ['compose', 'start', ...names], { cwd: root, optional: true }),
  });
  const head = git(['rev-parse', '--short', 'HEAD'], root);
  console.log(`  ${label} at ${head}`);
  clearApiCache(root);

  step('The environment');
  announceProjectSwitch(root);
  writeSecretEnv(
    join(root, '.env'),
    renderQaEnv(
      readFileSync(join(root, '.env.example'), 'utf8'),
      CONFIG.overrides,
      CONFIG.project,
      undefined,
      keptSecretSource(root),
    ),
  );
  assertQaStack(root);
  pinSharedOverlay(root);
  console.log(`  .env for compose project ${CONFIG.project}`);
  if (CONFIG.project !== CONFIG.worktree) {
    console.log(
      `  ${CONFIG.project} stands in for ${CONFIG.worktree}: a new project, so a fresh QA database; ${CONFIG.worktree}'s database and volumes are kept`,
    );
  }
  if (CONFIG.simulated) {
    const marker = join(root, REAL_PUSH_FILE);
    if (realPush) {
      mkdirSync(dirname(marker), { recursive: true });
      writeFileSync(marker, 'real push, for this checkout\n');
      console.log('  push through Expo, for this checkout only');
    } else {
      rmSync(marker, { force: true });
    }
  }
  if (!CONFIG.simulated) writeLanProxy(root);

  const statePath = join(root, '.qa/state.json');
  const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : {};
  const npmLock = hashOf(join(root, 'package-lock.json'));
  const composerLock = hashOf(join(root, 'services/api/composer.lock'));

  const steps = dependencySteps(
    state.npmLock === npmLock && existsSync(join(root, 'node_modules')),
    state.composerLock === composerLock && stalePackages(root).length === 0,
  );
  for (const entry of steps) {
    if (entry === 'clearApiCache') {
      clearApiCache(root);
      continue;
    }
    step(entry.step);
    if (entry.run) run(...entry.run, { cwd: root });
    else console.log('  lockfile unchanged');
  }
  writeFileSync(statePath, JSON.stringify({ npmLock, composerLock, head, label }, null, 2));

  step('The stack, rebuilt from this commit');
  // A scheduler left up by an earlier story stays up through a rebuild; each story turns it on itself.
  ensureShared(root);
  run('docker', SCHEDULER_OFF, { cwd: root });
  // A store from before its files were kept holds them in memory only; copy them out before the rebuild recreates it (sc-205453).
  if (existsSync(join(root, 'scripts/seed-storage-volume.mjs'))) {
    run('node', ['scripts/seed-storage-volume.mjs'], { cwd: root });
  }
  const built = composeServices(root);
  for (const args of rebuildCommands(built, Object.keys(built).filter(runStandsIn))) {
    run('docker', args, { cwd: root });
  }

  proveApiMount(root);

  const console_ = ['compose', 'exec', '-T', 'api', 'php', 'bin/console'];
  run('docker', [...console_, 'lexik:jwt:generate-keypair', '--skip-if-exists'], { cwd: root });

  step(keepData ? 'The database, migrated' : 'The database, from nothing');
  const services = composeServices(root);
  const afterMigrations = servicesAfterMigrations(services);
  for (const args of databaseCommands(console_, afterMigrations, keepData, 'redis' in services)) {
    run('docker', args, { cwd: root, timeout: DATABASE_STEP_MS, name: databaseStepName(args) });
  }
  sellPlansSelfServe(root, console_);

  status();
  console.log(
    '\nA bundler already running is serving the previous checkout. Restart `ios` or `android`.',
  );
}

// Compares versions, not directories: an install that died partway (sc-126590) and a lock that
// moved a package both leave vendor short of what composer.lock names.
export function stalePackages(root) {
  const api = join(root, 'services/api');
  const lockPath = join(api, 'composer.lock');
  if (!existsSync(lockPath)) return [];
  const versions = (packages) => new Map(packages.map((entry) => [entry.name, entry.version]));
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
  const wanted = versions([...(lock.packages ?? []), ...(lock['packages-dev'] ?? [])]);
  const installedPath = join(api, 'vendor/composer/installed.json');
  const installed = existsSync(installedPath)
    ? versions(JSON.parse(readFileSync(installedPath, 'utf8')).packages ?? [])
    : new Map();
  return [...wanted].filter(([name, version]) => installed.get(name) !== version).map(([n]) => n);
}

// The api cache is cleared again once the new vendor is in: a worker restarting during the
// install compiles a container against the old vendor, dropping what it cannot load.
export function dependencySteps(npmUnchanged, composerUnchanged) {
  return [
    {
      step: 'Node dependencies',
      run: npmUnchanged ? null : ['npm', ['ci', '--no-audit', '--no-fund']],
    },
    {
      step: 'PHP dependencies',
      run: composerUnchanged ? null : ['node', ['scripts/php-tool.mjs', 'composer', 'install']],
    },
    'clearApiCache',
  ];
}

// A step that overruns fails by name; the checkout is recovered by running it again (sc-119717).
export const DATABASE_STEP_MS = 300_000;

export function databaseStepName(args) {
  const command = args.find((arg) => /^doctrine:/.test(arg));
  if (command) return `${command}${args.includes('--env=test') ? ' (test)' : ''}`;
  return `docker ${args.slice(0, 2).join(' ')}`;
}

// With no names, compose stop and up act on the whole stack, so an old commit with no
// worker skips both. Redis is emptied with the database: a cached row, such as the catalogue
// versions, names ids the new database no longer has, and the API answers 500 (sc-46032).
export function databaseCommands(console_, afterMigrations, keepData, redis = false) {
  const waiting = afterMigrations.length > 0;
  return [
    // From nothing: an edited unreleased migration leaves a migrated database wrong.
    ...(keepData
      ? []
      : [
          // Postgres refuses to drop a database the worker is still connected to.
          ...(waiting ? [['compose', 'stop', ...afterMigrations]] : []),
          [...console_, 'doctrine:database:drop', '--if-exists', '--force'],
          [...console_, 'doctrine:database:create'],
          ...(redis ? [['compose', 'exec', '-T', 'redis', 'redis-cli', 'FLUSHALL']] : []),
        ]),
    // A checkout stopped after the drop leaves no database; a rerun keeping the data makes one.
    ...(keepData ? [[...console_, 'doctrine:database:create', '--if-not-exists']] : []),
    [...console_, 'doctrine:migrations:migrate', '-n', '--allow-no-migration'],
    // Recreated, so a health check failed while waiting for the schema does not end --wait at once.
    ...(waiting ? [['compose', 'up', '-d', '--wait', '--force-recreate', ...afterMigrations]] : []),
    // The test database holds nothing worth keeping, so --keep-data never spares it.
    [...console_, 'doctrine:database:drop', '--env=test', '--if-exists', '--force'],
    [...console_, 'doctrine:database:create', '--env=test'],
    [...console_, 'doctrine:migrations:migrate', '--env=test', '-n', '--allow-no-migration'],
  ];
}

function status() {
  const root = qaWorktree();
  const state = existsSync(join(root, '.qa/state.json'))
    ? JSON.parse(readFileSync(join(root, '.qa/state.json'), 'utf8'))
    : {};
  const head = capture('git', ['log', '-1', '--format=%h %s'], { cwd: root });
  const ca = join(lanCaDir(), 'ca.crt');
  const trust = !CONFIG.simulated && existsSync(ca) ? ['--cacert', ca] : [];
  const health = capture('curl', [
    ...trust,
    '-sf',
    '-o',
    '/dev/null',
    '-w',
    '%{http_code}',
    `${CONFIG.urls.api}/api/health`,
  ]);

  console.log(`
QA environment, tester ${CONFIG.tester} — ${root}
  Checked out  ${state.label ?? '?'} — ${head ?? 'no worktree'}
  API          ${CONFIG.urls.api}   ${health === '200' ? 'answering' : 'NOT answering'}${CONFIG.browserHost ? `\n  API, browser ${CONFIG.browser.api}` : ''}
  Web          ${CONFIG.urls.web}
  App          ${CONFIG.urls.metro}   (node .qa/bin/qa-env.mjs ios, or android)
  Mailpit      ${CONFIG.urls.mailpit}
  Smocker      ${CONFIG.urls.smocker}
  Postgres     docker ${stackPsql(root).join(' ')}   (from the worktree)`);
  const stackEnv = existsSync(join(root, '.env')) ? readFileSync(join(root, '.env'), 'utf8') : '';
  const pushBase = stackEnv.match(/^EXPO_PUSH_API_BASE=(.+)$/m)?.[1].trim();
  console.log(
    `  Push         ${pushBase && !pushBase.includes('smocker') ? pushBase : 'the mock, Smocker'}`,
  );
  if (!CONFIG.simulated) {
    console.log(
      `  CA           ${ca}   (each phone and Mac trusts it once: qa-tester skill, A plan for a person)`,
    );
  }
}

function simulatorDevice(name) {
  const list = JSON.parse(
    capture('xcrun', ['simctl', 'list', 'devices', 'available', '-j']) ?? '{}',
  );
  for (const devices of Object.values(list.devices ?? {})) {
    const found = devices.find((d) => d.name === name);
    if (found) return found;
  }
  return null;
}

function simulatorId(name) {
  return simulatorDevice(name)?.udid ?? null;
}

// iOS offers to save a password after every sign-in, and on an iPad Maestro cannot see the
// sheet to dismiss it. The restriction a device profile would set turns the offer off; the
// simulator reads it when it boots.
export function passwordAutoFillFiles(device) {
  const profiles = join(device, 'data/Library/UserConfigurationProfiles');
  return [
    join(profiles, 'UserSettings.plist'),
    join(profiles, 'EffectiveUserSettings.plist'),
    join(profiles, 'PublicInfo/PublicEffectiveUserSettings.plist'),
  ];
}

export function passwordAutoFillOff(file) {
  return [
    ['-insert', 'restrictedBool', '-dictionary', file],
    ['-insert', 'restrictedBool.allowPasswordAutoFill', '-dictionary', file],
    ['-replace', 'restrictedBool.allowPasswordAutoFill.value', '-bool', 'NO', file],
  ];
}

const simulatorDir = (udid) => join(homedir(), 'Library/Developer/CoreSimulator/Devices', udid);

const deviceFiles = (udid) => passwordAutoFillFiles(simulatorDir(udid));

const passwordAutoFillIsOff = (udid) =>
  deviceFiles(udid).every(
    (file) =>
      capture('plutil', ['-extract', 'restrictedBool.allowPasswordAutoFill.value', 'raw', file]) ===
      'false',
  );

// An -insert fails on a key that already exists, which is the usual case, so its output is
// dropped; a -replace that fails still prints.
function applyPlistSteps(steps) {
  for (const step of steps) {
    if (step[0] === '-insert') capture('plutil', step);
    else run('plutil', step, { optional: true });
  }
}

// Without this iOS asks "Open in Expo Go?" first, as Expo CLI also avoids, and Maestro's driver
// timed out behind the question (sc-41582). It is written inside the booted simulator, through
// its own cfprefsd: the Mac's defaults, given the plist path, never wrote the file (sc-37204).
const SCHEME_APPROVAL = 'com.apple.launchservices.schemeapproval';
const EXPO_GO_LINK = 'com.apple.CoreSimulator.CoreSimulatorBridge-->exp';

export function expoGoLinkApproval(udid) {
  return [
    'simctl',
    'spawn',
    udid,
    'defaults',
    'write',
    SCHEME_APPROVAL,
    EXPO_GO_LINK,
    '-string',
    EXPO_GO,
  ];
}

export function expoGoLinkApproved(udid) {
  return ['simctl', 'spawn', udid, 'defaults', 'read', SCHEME_APPROVAL, EXPO_GO_LINK];
}

function approveExpoGoLinks(udid) {
  run('xcrun', expoGoLinkApproval(udid), { optional: true });
  if (capture('xcrun', expoGoLinkApproved(udid)) === EXPO_GO) return;
  console.warn(
    `  The simulator ${udid} did not keep the exp:// approval, so iOS may still ask` +
      ' "Open in Expo Go?" and leave Maestro behind it.',
  );
}

function withoutPasswordAutoFill(udid) {
  if (passwordAutoFillIsOff(udid)) return;
  const files = deviceFiles(udid);
  run('xcrun', ['simctl', 'shutdown', udid], { optional: true });
  for (const file of files) {
    mkdirSync(dirname(file), { recursive: true });
    if (!existsSync(file)) run('plutil', ['-create', 'xml1', file]);
    applyPlistSteps(passwordAutoFillOff(file));
  }
}

// Simulator.app connects the Mac's keyboard, so no on-screen keyboard shows. It writes its
// preferences back when it quits, so they are changed only while it is not running.
export const SIMULATOR_PREFERENCES = 'com.apple.iphonesimulator';

export function hardwareKeyboardOff(file, udids) {
  return [
    ['-replace', 'ConnectHardwareKeyboard', '-bool', 'NO', file],
    ['-insert', 'DevicePreferences', '-dictionary', file],
    ...udids.flatMap((udid) => [
      ['-insert', `DevicePreferences.${udid}`, '-dictionary', file],
      ['-replace', `DevicePreferences.${udid}.ConnectHardwareKeyboard`, '-bool', 'NO', file],
    ]),
  ];
}

function withSoftwareKeyboard(udids) {
  if (!udids.length) return;
  if (capture('pgrep', ['-x', 'Simulator']) !== null) {
    console.log(
      '  Simulator.app is open, so its keyboard setting is left alone. For the on-screen keyboard,' +
        ' turn off I/O > Keyboard > Connect Hardware Keyboard (Cmd+Shift+K) in the device window.',
    );
    return;
  }
  const dir = mkdtempSync(join(tmpdir(), 'qa-sim-prefs-'));
  const file = join(dir, 'prefs.plist');
  try {
    if (!run('defaults', ['export', SIMULATOR_PREFERENCES, file], { optional: true }))
      run('plutil', ['-create', 'xml1', file]);
    applyPlistSteps(hardwareKeyboardOff(file, udids));
    run('defaults', ['import', SIMULATOR_PREFERENCES, file]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Xcode 27 replaced Simulator.app with DeviceHub, which reads neither preference above. Its
// keyboard switch is CoreSimulator's own, per device, and reaches a headless simulator too.
// CoreSimulator ignores a connect while it already counts the keyboard connected, even after iOS
// has shown the on-screen keys again, so keys off disconnects first and connects after. Sent in
// one call, back to back, iOS misses the disconnect and the keys stay (qa7, sc-100501 #145973).
// A second was enough on the iPhone 17 Pro; on the iPhone SE just after a cold launch of Expo Go
// it was not, and the keys stayed (qa8, sc-167478).
export const KEYBOARD_SETTLE_MS = 2000;
// iOS takes the connected keyboard seconds after the connect, as with the first chord after a boot.
export const KEYBOARD_ATTACH_MS = 3000;

export const HARDWARE_KEYBOARD_SCRIPT = `function run([udid, state, developer]) {
  ObjC.import('Foundation');
  $.NSBundle.bundleWithPath('/Library/Developer/PrivateFrameworks/CoreSimulator.framework').load;
  const context = $.NSClassFromString('SimServiceContext').sharedServiceContextForDeveloperDirError(developer, null);
  const device = context.defaultDeviceSetWithError(null).devicesByUDID.objectForKey($.NSUUID.alloc.initWithUUIDString(udid));
  if (device.isNil()) throw new Error('no simulator ' + udid);
  if (!device.setHardwareKeyboardEnabledKeyboardTypeError(state === 'on', 0, null)) throw new Error('the keyboard did not switch on ' + udid);
  return 'ok';
}`;

export const hardwareKeyboardCommand = (udid, state, developer) => [
  'osascript',
  ['-l', 'JavaScript', '-e', HARDWARE_KEYBOARD_SCRIPT, udid, state, developer],
];

export const hardwareKeyboardCalls = (udid, connected, developer) =>
  (connected ? ['off', 'on'] : ['off']).map((state) =>
    hardwareKeyboardCommand(udid, state, developer),
  );

export const usesDeviceHub = (xcodeVersion) =>
  Number(/Xcode (\d+)/.exec(xcodeVersion ?? '')?.[1]) >= 27;

const xcodeVersion = () => capture('xcodebuild', ['-version']);

export function connectHardwareKeyboard(
  udid,
  connected,
  {
    run = capture,
    sleep = (ms) => sleepSync(ms),
    developer = capture('xcode-select', ['-p']),
  } = {},
) {
  return hardwareKeyboardCalls(udid, connected, developer).every((command, i) => {
    if (i > 0) sleep(KEYBOARD_SETTLE_MS);
    return run(...command) === 'ok';
  });
}

export function onScreenKeysSteps(xcodeVersion, own, developer) {
  if (!usesDeviceHub(xcodeVersion))
    return [{ simulatorPreferences: own.map((device) => device.udid) }];
  return own
    .filter((device) => device.state === 'Booted')
    .map((device) => ({ device, command: hardwareKeyboardCommand(device.udid, 'off', developer) }));
}

function withOnScreenKeys() {
  const steps = onScreenKeysSteps(xcodeVersion(), ownSimulators(), capture('xcode-select', ['-p']));
  for (const { simulatorPreferences, device, command } of steps) {
    if (simulatorPreferences) {
      withSoftwareKeyboard(simulatorPreferences);
      continue;
    }
    if (capture(...command) !== 'ok')
      console.log(
        `  ${device.name}: the on-screen keys did not switch on; carrying on.` +
          ` Try qa-env keys on${device.key === 'phone' ? '' : ` --${device.key}`}.`,
      );
  }
}

const ownSimulators = () =>
  Object.entries(CONFIG.simulators).flatMap(([key, sim]) => {
    const device = simulatorDevice(sim.name);
    return device ? [{ key, name: sim.name, udid: device.udid, state: device.state }] : [];
  });

export const KEYS_USAGE =
  'usage: qa-env keys off|on [--se | --ipad | <UDID>]  (neither names the iPhone)';

export function keysRequest(args, own) {
  const [action, ...named] = args;
  if (!['off', 'on'].includes(action)) return { refused: KEYS_USAGE };
  const listing = own.map(
    (device) =>
      `  ${device.name}  ${device.key === 'phone' ? '(no flag)' : `--${device.key}`}  ${device.udid}`,
  );
  const known = () => [`not one of this tester's iOS simulators. Yours:`, ...listing].join('\n');
  if (named.length > 1) return { refused: `${named.join(' ')}: ${known()}` };
  const [asked] = named;
  const key = asked === undefined ? 'phone' : /^--(se|ipad)$/.exec(asked)?.[1];
  const device = key
    ? own.find((d) => d.key === key)
    : own.find((d) => d.udid.toLowerCase() === asked.toLowerCase());
  if (!device) return { refused: `${asked ?? '--phone'}: ${known()}` };
  if (device.state !== 'Booted') {
    const flag = device.key === 'phone' ? '' : ` --${device.key}`;
    return { refused: `${device.name} is not booted. Run qa-env ios${flag} first.` };
  }
  return { device, connected: action === 'off' };
}

function keys(args) {
  const asked = keysRequest(args, ownSimulators());
  if (asked.refused) {
    console.error(asked.refused);
    process.exit(2);
  }
  const { device, connected } = asked;
  if (!connectHardwareKeyboard(device.udid, connected))
    throw new Error(`the keyboard on ${device.name} did not switch`);
  console.log(
    connected
      ? `${device.name}: on-screen keys off, as with a hardware keyboard, until keys on or the next ios.`
      : `${device.name}: on-screen keys on.`,
  );
}

// Hardware key chords go to a booted simulator through tools/sim-keys/hid/sim-hid-keys.m, with
// a screenshot after each, so a bullet about Tab order or Full Keyboard Access reads from pictures.
export const PRESS_USAGE =
  'usage: qa-env press [--se | --ipad | <UDID>] <chord>...  (tab, shift+tab, space, return, escape, up, down, left, right)';
const PRESS_KEYS = ['tab', 'space', 'return', 'escape', 'up', 'down', 'left', 'right'];
const PRESS_MODIFIERS = ['shift', 'ctrl', 'alt', 'cmd'];

export function pressRequest(args, own) {
  const [first, ...rest] = args;
  const flagged = /^--(se|ipad)$/.exec(first ?? '')?.[1];
  const byUdid = own.find((d) => d.udid.toLowerCase() === (first ?? '').toLowerCase());
  const named = flagged || byUdid;
  const chords = (named ? rest : args).map((chord) => chord.toLowerCase());
  if (!chords.length) return { refused: PRESS_USAGE };
  const bad = chords.find((chord) => {
    const parts = chord.split('+');
    return (
      !PRESS_KEYS.includes(parts.at(-1)) ||
      !parts.slice(0, -1).every((m) => PRESS_MODIFIERS.includes(m))
    );
  });
  if (bad) return { refused: `${bad}: not a chord I can send.\n${PRESS_USAGE}` };
  const device = flagged
    ? own.find((d) => d.key === flagged)
    : (byUdid ?? own.find((d) => d.key === 'phone'));
  if (!device)
    return { refused: `${first ?? '--phone'}: not one of this tester's iOS simulators.` };
  if (device.state !== 'Booted') {
    const flag = device.key === 'phone' ? '' : ` --${device.key}`;
    return { refused: `${device.name} is not booted. Run qa-env ios${flag} first.` };
  }
  return { device, chords };
}

export const pressShotName = (index, chord) =>
  `${String(index + 1).padStart(2, '0')}-${chord.replaceAll('+', '-')}.png`;

// The first chord after a boot lands only once iOS has attached the hardware keyboard, seconds later.
export const PRESS_SETTLE_SECONDS = 3;

export const pressUnchangedNote = (chords) =>
  `No visible change after: ${chords.join(' ')}, even ${PRESS_SETTLE_SECONDS} s later. The picture is byte-identical to the one before, so the key may not have arrived, or it changed nothing on screen (the driver cannot tell whether a chord landed; sc-144449). Exit 3.`;

export function hardwareTextChords(text) {
  if (!text.length || text.length > 32 || /[^A-Za-z .]/.test(text))
    throw new Error('hardware text takes 1–32 ASCII letters, spaces and periods');
  return [...text].map((letter) => {
    if (letter === ' ') return 'space';
    if (letter === '.') return 'period';
    return letter === letter.toLowerCase() ? letter : `shift+${letter.toLowerCase()}`;
  });
}

function buildHardwareKeyDriver(binary) {
  const source = join(qaWorktree(), 'tools/sim-keys/hid/sim-hid-keys.m');
  if (!existsSync(source))
    throw new Error(`${source} is not there: checkout a commit that has tools/sim-keys`);
  run('clang', ['-fobjc-arc', '-framework', 'Foundation', '-o', binary, source]);
}

function typeHardwareKeys(device, chords) {
  const scratch = mkdtempSync(join(tmpdir(), 'qa-hardware-keys-'));
  try {
    const binary = join(scratch, 'sim-hid-keys');
    buildHardwareKeyDriver(binary);
    const developer = capture('xcode-select', ['-p']);
    run(binary, [device, ...chords], {
      env: { DEVELOPER_DIR: developer },
      name: 'hardware text input',
    });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

function press(args) {
  const asked = pressRequest(args, ownSimulators());
  if (asked.refused) {
    console.error(asked.refused);
    process.exit(2);
  }
  const { device, chords } = asked;
  const out = join(qaWorktree(), '.qa/keys', new Date().toISOString().replace(/[:.]/g, '-'));
  mkdirSync(out, { recursive: true });
  const binary = join(dirname(out), 'sim-hid-keys');
  buildHardwareKeyDriver(binary);
  const shoot = (name) => {
    screenshotDevice(device.udid, false, join(out, name));
    return createHash('sha256')
      .update(readFileSync(join(out, name)))
      .digest('hex');
  };
  let previous = shoot('00-start.png');
  const developer = capture('xcode-select', ['-p']);
  const unchanged = [];
  chords.forEach((chord, index) => {
    run(binary, [device.udid, chord], { env: { DEVELOPER_DIR: developer } });
    spawnSync('sleep', ['0.6']);
    let current = shoot(pressShotName(index, chord));
    if (current === previous) {
      spawnSync('sleep', [String(PRESS_SETTLE_SECONDS)]);
      current = shoot(pressShotName(index, chord));
    }
    if (current === previous) unchanged.push(chord);
    previous = current;
  });
  console.log(`${device.name}: sent ${chords.join(' ')}. A picture after each, in ${out}`);
  if (unchanged.length) {
    console.error(pressUnchangedNote(unchanged));
    process.exit(3);
  }
}

const appVersion = (app) =>
  capture('plutil', ['-extract', 'CFBundleShortVersionString', 'raw', join(app, 'Info.plist')]);

// openurl never offers Expo Go an upgrade, so a client older than the app's SDK stays until replaced.
async function ensureExpoGo(udid, expo) {
  const installed = capture('xcrun', ['simctl', 'get_app_container', udid, EXPO_GO, 'app']);
  if (installed && expoGoFits(appVersion(installed), expo)) return true;
  if (installed) uninstallIos(udid, EXPO_GO);
  const list = JSON.parse(capture('xcrun', ['simctl', 'list', 'devices', 'booted', '-j']) ?? '{}');
  for (const device of Object.values(list.devices ?? {}).flat()) {
    const app = capture('xcrun', ['simctl', 'get_app_container', device.udid, EXPO_GO, 'app']);
    if (app && expoGoFits(appVersion(app), expo))
      return run('xcrun', ['simctl', 'install', udid, app], { optional: true });
  }
  const versions = await fetch('https://api.expo.dev/v2/versions').then((r) => r.json());
  const client = expoGoIosClient(versions, expo);
  const archive = await cachedExpoGo(client);
  const app = join(dirname(archive), `Expo-Go-${client.version}.app`);
  if (!existsSync(app)) {
    mkdirSync(`${app}.part`, { recursive: true });
    run('tar', ['-xzf', archive, '-C', `${app}.part`]);
    renameSync(`${app}.part`, app);
  }
  return run('xcrun', ['simctl', 'install', udid, app], { optional: true });
}

function installedIosRelease(root) {
  return join(root, '.qa/release/ios-release-on');
}

// A release build on the simulator not opened still owns soirely:// there. simctl
// uninstalls only on a booted device, so that one is booted for it, then shut.
function shutSimulator(root, key, id) {
  const udid = simulatorId(CONFIG.simulators[key].name);
  if (!udid) return;
  const [reset, shutdown] = shutCommands(udid);
  run('xcrun', reset, { optional: true });
  if (iosReleaseOn(root, key)) {
    const gone = uninstallHeld({
      boot: () => bootIos(udid),
      installed: () => capture('xcrun', ['simctl', 'get_app_container', udid, id]) !== null,
      uninstall: () => uninstallIos(udid, id),
      shut: () => run('xcrun', ['simctl', 'shutdown', udid], { optional: true }),
    });
    if (gone) clearIosRelease(root, key);
    else
      console.warn(
        `  ${id} is still on the ${key} after ${UNINSTALL_BOOTS} boots; next run retries`,
      );
  }
  run('xcrun', shutdown, { optional: true });
}

export const UNINSTALL_BOOTS = 4;

// An uninstall exits 0 and lists the app gone, yet the next boots can bring it back from
// the registry. Only a boot that comes up and finds it gone says the uninstall held.
export function uninstallHeld({ boot, installed, uninstall, shut }, boots = UNINSTALL_BOOTS) {
  for (let attempt = 0; attempt < boots; attempt++) {
    if (!boot()) {
      shut();
      continue;
    }
    if (!installed()) return true;
    uninstall();
    shut();
  }
  return false;
}

// simctl boot returns before the device is up, and an uninstall made then may not last.
function bootIos(udid) {
  return run('xcrun', bootCommands(udid)[0], { optional: true });
}

// Xcode 27 ships no Simulator.app; its devices show in DeviceHub, which `open -a` cannot name.
function openSimulatorApp() {
  if (!usesDeviceHub(xcodeVersion())) run('open', ['-a', 'Simulator'], { optional: true });
}

function openSimulator(udid) {
  for (const command of bootCommands(udid)) run('xcrun', command, { optional: true });
}

function uninstallIos(udid, id) {
  run('xcrun', ['simctl', 'terminate', udid, id], { optional: true });
  run('xcrun', ['simctl', 'uninstall', udid, id], { optional: true });
}

// A line per device, so a release on one does not drop a failed uninstall on the other.
export function iosReleases(root) {
  const recorded = installedIosRelease(root);
  return existsSync(recorded) ? readFileSync(recorded, 'utf8').split('\n').filter(Boolean) : [];
}

const iosReleaseOn = (root, key) => iosReleases(root).includes(key);

export function recordIosRelease(root, key) {
  if (!iosReleaseOn(root, key))
    writeFileSync(installedIosRelease(root), [...iosReleases(root), key, ''].join('\n'));
}

export function clearIosRelease(root, key) {
  const rest = iosReleases(root).filter((device) => device !== key);
  if (rest.length) writeFileSync(installedIosRelease(root), [...rest, ''].join('\n'));
  else rmSync(installedIosRelease(root), { force: true });
}

async function ios(args) {
  if (args.includes('--stop')) return stopBundler();
  const root = qaWorktree();
  assertQaStack(root);
  const { open, shut } = simulatorFor(args);
  const id = iosBundle(readFileSync(join(root, 'apps/mobile/app.config.ts'), 'utf8'));
  for (const key of shut) shutSimulator(root, key, id);
  // An offline release launch stopped these; a release build owns soirely:// while installed.
  startAppServices(root);
  const expo = mobileExpoRange(root);
  const devices = [];
  for (const key of [open]) {
    const udid = simulatorId(CONFIG.simulators[key].name);
    if (!udid) throw new Error(`no ${CONFIG.simulators[key].name} simulator — run setup`);
    withoutPasswordAutoFill(udid);
    openSimulator(udid);
    // The record stays: only a later boot that finds the app gone says the uninstall held.
    uninstallIos(udid, id);
    if (!(await ensureExpoGo(udid, expo)))
      throw new Error(`Expo Go for SDK ${expoSdkMajor(expo)} did not install on the ${key}`);
    approveExpoGoLinks(udid);
    devices.push(udid);
  }
  withOnScreenKeys();
  openSimulatorApp();

  for (const command of iosExpoGoStops(args, devices)) run('xcrun', command, { optional: true });
  const metro = await startBundler(root, process.env, args);
  for (const udid of devices)
    run('xcrun', ['simctl', 'openurl', udid, CONFIG.urls.metro], { optional: true });
  console.log(`\nBundler on ${CONFIG.urls.metro}, open on the ${open}. Leave it running.`);

  await new Promise((done) => metro.on('exit', done));
}

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

function usesSystemd() {
  return process.platform === 'linux' && capture('systemd-run', ['--version']) !== null;
}

// A process over its cap is stopped alone, before systemd-oomd stops the whole desktop session.
function capped(memory, command, args) {
  if (!usesSystemd()) return [command, args];
  return [
    'systemd-run',
    ['--user', '--scope', '--quiet', '-p', `MemoryMax=${memory}`, command, ...args],
  ];
}

// CI=1 turns off Metro's file watcher, which runs out of inotify watches beside an IDE.
// QA_API_URL puts a proxy in front of the API, to rewrite a response no account can produce.
export function bundlerEnv(env, app) {
  const api = env.QA_API_URL ? { EXPO_PUBLIC_API_URL: env.QA_API_URL } : {};
  return { ...env, ...app, ...api, EXPO_PUBLIC_ENVIRONMENT: 'qa', CI: '1' };
}

function bundlerStartupEnv(env, app) {
  const inheritedApiUrl = env.QA_API_URL;
  if (inheritedApiUrl && ![app.EXPO_PUBLIC_API_URL, CONFIG.urls.proxy].includes(inheritedApiUrl)) {
    step(`Metro is using QA_API_URL=${inheritedApiUrl}`);
  }
  return bundlerEnv(env, app);
}

// --clear: Metro's cache keeps the EXPO_PUBLIC_ values of the build before.
// --go: with expo-dev-client installed, a bare start serves the development build, not Expo Go.
export function bundlerArgs(port, args = []) {
  return [
    'expo',
    'start',
    '--go',
    '--port',
    String(port),
    ...(args.includes('--clear') ? ['--clear'] : []),
  ];
}

export function serveSpawnOptions(root, env, processEnv, log) {
  return {
    cwd: join(root, 'apps/mobile'),
    detached: true,
    stdio: ['ignore', log, log],
    env: { ...withoutRunMark(processEnv), ...env },
  };
}

// sq's end_run stops every process that carries SQ_RUN_DIR; a bundler left running must not.
export function withoutRunMark(env) {
  const { SQ_RUN_DIR: _mark, ...rest } = env;
  return rest;
}

export function bundlerSpawnOptions(root, env, log) {
  return {
    cwd: join(root, 'apps/mobile'),
    detached: true,
    stdio: ['ignore', log, log],
    env,
  };
}

// Not inherited: a bundler writing to a terminal that closed dies on the first line it prints.
export function bundlerLog(root, suffix = '') {
  mkdirSync(join(root, '.qa'), { recursive: true });
  return openSync(join(root, `.qa/metro${suffix}.log`), 'a');
}

async function startBundler(root, env = process.env, args = []) {
  await replaceBundler(CONFIG.ports.METRO_PORT);
  const log = bundlerLog(root);
  const [command, bundler] = capped('4G', 'npx', bundlerArgs(CONFIG.ports.METRO_PORT, args));
  const metro = spawn(
    command,
    bundler,
    bundlerSpawnOptions(root, bundlerStartupEnv(env, CONFIG.app), log),
  );
  // The whole group: npx dies on a signal and leaves the bundler it started holding the port.
  const stop = (signal) => {
    try {
      process.kill(-metro.pid, signal);
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  };
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop(signal));
  // A closed terminal or a finished parent shell must not take the bundler from a batch under way.
  process.on('SIGHUP', () => {});
  process.on('exit', () => stop('SIGTERM'));

  await bundlerUp();
  return metro;
}

// Only this tester's: whatever listens on its own Metro port, with the group it leads.
export function bundlerGroups(port, look = capture) {
  const pids = (look('lsof', ['-nP', '-t', `-iTCP:${port}`, '-sTCP:LISTEN']) ?? '').split('\n');
  const groups = pids
    .filter(Boolean)
    .map((pid) => Number((look('ps', ['-o', 'pgid=', '-p', pid]) ?? '').trim()))
    .filter((group) => group > 1);
  return [...new Set(groups)];
}

export function stopGroups(groups, kill = process.kill, signal = 'SIGTERM') {
  for (const group of groups) {
    try {
      kill(-group, signal);
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  }
}

// A bundler left from the other platform, or an earlier checkout, would answer for the new one.
export async function replaceBundler(
  port,
  { look = capture, kill = process.kill, wait = pause, tries = 20 } = {},
) {
  const groups = bundlerGroups(port, look);
  if (!groups.length) return false;
  stopGroups(groups, kill);
  for (let i = 0; i < tries && bundlerGroups(port, look).length; i++) await wait(500);
  const survivors = bundlerGroups(port, look);
  if (survivors.length) {
    stopGroups(survivors, kill, 'SIGKILL');
    for (let i = 0; i < tries && bundlerGroups(port, look).length; i++) await wait(500);
  }
  if (bundlerGroups(port, look).length) {
    throw new Error(`The bundler on ${port} would not stop; stop it by hand and run again.`);
  }
  console.log(`A bundler already on ${port} is stopped, and a new one started for this run.`);
  return true;
}

function stopBundler() {
  const port = CONFIG.ports.METRO_PORT;
  const groups = bundlerGroups(port);
  stopGroups(groups);
  console.log(groups.length ? `Stopped the bundler on ${port}.` : `No bundler on ${port}.`);
}

async function bundlerUp(seconds = 120, port = CONFIG.ports.METRO_PORT) {
  for (let i = 0; i < seconds; i++) {
    if (await bundlerAnswers(port)) return true;
    await pause(1000);
  }
  return false;
}

// The timeout also covers reading the body, which a Metro busy bundling sends late.
export async function bundlerAnswers(port = CONFIG.ports.METRO_PORT, get = fetch) {
  const answer = await get(`http://127.0.0.1:${port}/status`, {
    signal: AbortSignal.timeout(3000),
  })
    .then((r) => r.text())
    .catch(() => '');
  return answer.includes('running');
}

export const bundlerCommand = (onAndroid) => (onAndroid ? 'android' : 'ios');

export const noBundler = ({ port, command }) =>
  `no bundler on ${port}: start it with \`node .qa/bin/qa-env.mjs ${command}\``;

// Every check reloads through the bundler, so without one each Maestro start fails the same way.
export async function assertBundler(bundler, answers = bundlerAnswers) {
  if (!(await answers(bundler.port))) throw new Error(noBundler(bundler));
}

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const COLOUR_TYPE = { 1: 0, 3: 2, 4: 6 };
const CHANNELS = { 0: 1, 2: 3, 6: 4 };

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);

  return Buffer.concat([head, data, tail]);
}

/** A square 8-bit PNG of grey (1 channel), RGB (3) or RGBA (4) bytes, rows unfiltered. */
export function encodePng({ size, channels, data }) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = COLOUR_TYPE[channels];
  const stride = size * channels;
  const rows = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    data.copy(rows, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** A PNG `encodePng` wrote, read back: its size, channels and unfiltered bytes. */
export function decodePng(png) {
  const size = png.readUInt32BE(16);
  const channels = CHANNELS[png[25]];
  const parts = [];
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at);
    if (png.toString('ascii', at + 4, at + 8) === 'IDAT') {
      parts.push(png.subarray(at + 8, at + 8 + length));
    }
    at += length + 12;
  }
  const rows = inflateSync(Buffer.concat(parts));
  const stride = size * channels;
  const data = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    if (rows[y * (stride + 1)] !== 0) {
      throw new Error('Only the unfiltered rows encodePng writes can be read back.');
    }
    rows.copy(data, y * stride, y * (stride + 1) + 1, (y + 1) * (stride + 1));
  }

  return { size, channels, data };
}

export function qrPng(modules, scale = 8, margin = 4) {
  const size = Math.sqrt(modules.length);
  const side = (size + 2 * margin) * scale;
  const data = Buffer.alloc(side * side, 255);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const [mx, my] = [Math.floor(x / scale) - margin, Math.floor(y / scale) - margin];
      const dark = mx >= 0 && my >= 0 && mx < size && my < size && modules[my * size + mx];
      if (dark) data[y * side + x] = 0;
    }
  }
  return encodePng({ size: side, channels: 1, data });
}

// Outlives the plan run, for a person's phone. Restarted each time: with no file watcher,
// it would go on serving the commit it started on.
async function serve() {
  const root = qaWorktree();
  assertQaStack(root);
  const env = bundlerStartupEnv(
    { PATH: process.env.PATH, HOME: homedir(), ...proxyEnv(root) },
    CONFIG.app,
  );
  const npx = join(dirname(process.execPath), 'npx');

  step('The bundler, left running');
  const iphone = await serveBundler(root, npx, env, CONFIG.ports.METRO_PORT, '');
  const { toQR } = await import('toqr');
  const qr = join(root, '.qa/expo-go-qr.png');
  writeFileSync(qr, qrPng(toQR(CONFIG.urls.metro)));
  console.log(`\nExpo Go: ${CONFIG.urls.metro}\nQR code: ${qr}\nTo stop it: ${iphone.stop}`);

  // An Android phone trusts no CA the person installs: its own bundler gives the app plain http.
  if (CONFIG.android) {
    const android = CONFIG.android;
    const androidEnv = bundlerStartupEnv(
      { PATH: process.env.PATH, HOME: homedir(), ...proxyEnv(root) },
      { ...CONFIG.app, ...android.app },
    );
    const started = await serveBundler(root, npx, androidEnv, android.ports.METRO_PORT, '-android');
    const androidQr = join(root, '.qa/expo-go-android-qr.png');
    writeFileSync(androidQr, qrPng(toQR(android.urls.metro)));
    console.log(
      `\nAndroid: ${android.urls.metro}\nQR code: ${androidQr}\nTo stop it: ${started.stop}`,
    );
  }
}

async function serveBundler(root, npx, env, port, suffix) {
  const unit = `${CONFIG.project}-metro${suffix}`;
  const pidFile = join(root, `.qa/metro${suffix}.pid`);
  if (usesSystemd()) {
    run('systemctl', ['--user', 'stop', unit], { optional: true });
    run('systemd-run', [
      '--user',
      `--unit=${unit}`,
      '--collect',
      '--quiet',
      '-p',
      'MemoryMax=4G',
      `--working-directory=${join(root, 'apps/mobile')}`,
      ...Object.entries(env).map(([key, value]) => `--setenv=${key}=${value}`),
      npx,
      ...bundlerArgs(port),
    ]);
  } else {
    if (existsSync(pidFile)) {
      try {
        process.kill(-Number(readFileSync(pidFile, 'utf8')), 'SIGTERM');
      } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
    }
    const log = bundlerLog(root, suffix);
    const metro = spawn(npx, bundlerArgs(port), serveSpawnOptions(root, env, process.env, log));
    writeFileSync(pidFile, String(metro.pid));
    metro.unref();
  }
  if (!(await bundlerUp(120, port))) {
    const logs = usesSystemd()
      ? `journalctl --user -u ${unit}`
      : join(root, `.qa/metro${suffix}.log`);
    throw new Error(`the bundler did not answer on port ${port}: see ${logs}`);
  }
  const stop = usesSystemd() ? `systemctl --user stop ${unit}` : `kill -- -$(cat ${pidFile})`;
  return { stop };
}

const LAUNCH_RECORDING = '/sdcard/soirely-launch.mp4';

let REMOTE;
let BORROW = null;
function savedBorrow() {
  const file = join(qaWorktree(), BORROW_FILE);
  return existsSync(file) ? readFileSync(file, 'utf8').trim() || null : null;
}

function borrowedRole() {
  return BORROW ?? savedBorrow();
}

function remoteHost() {
  if (REMOTE === undefined) {
    const file = agentsFile();
    const borrow = borrowedRole();
    if (borrow) lenderTester(borrow);
    REMOTE = existsSync(file)
      ? emulatorHostOf(JSON.parse(readFileSync(file, 'utf8')), CONFIG.tester, borrow)
      : null;
    if (!REMOTE && borrow)
      throw new Error(`${borrow} has no emulatorHost in agents.json to borrow`);
  }
  return REMOTE;
}

// The lender's own emulators keep their ports on that host, so a borrower waits until they are stopped.
export function assertLenderIdle(host, role, ask = onHost, tester = CONFIG.tester) {
  const lender = lenderTester(role);
  if (lender === tester) return;
  const answer = ask(host, remoteEmulatorScript(qaConfig(lender).emulatorPort));
  const count = Number(answer.stdout?.trim());
  if (answer.status !== 0 || !Number.isFinite(count)) {
    throw new Error(`${host.name} could not be asked whether ${role} has emulators running on it`);
  }
  if (count > 0) {
    throw new Error(
      `${role} has ${count} emulator process(es) running on ${host.name}: ask them to stop them (\`android --stop\`), then borrow it`,
    );
  }
}

function onHost(host, command, { input, timeout = 60000 } = {}) {
  return spawnSync('ssh', [...SSH_OPTIONS, host.ssh, command], {
    encoding: 'utf8',
    input,
    timeout,
  });
}

function reachHost(host) {
  const exe = `${host.sdk}\\emulator\\emulator.exe`;
  const tried = `ssh ${SSH_OPTIONS.join(' ')} ${host.ssh} "if exist ${exe} echo found"`;
  const answer = onHost(host, `if exist ${exe} (echo found) else (echo missing)`, {
    timeout: REACH_TIMEOUT_MS,
  });
  if (answer.error || answer.status !== 0) {
    const why =
      answer.error?.code === 'ETIMEDOUT'
        ? `no answer in ${REACH_TIMEOUT_MS / 1000} s`
        : (answer.stderr || '').trim();
    throw new Error(
      `the emulator host ${host.name} (${host.ssh}) could not be reached: ${why || `ssh exited ${answer.status}`}\n` +
        `  tried: ${tried}\n` +
        "  is it awake, on mains power and on this network, with OpenSSH Server running and this machine's key?",
    );
  }
  if (answer.stdout.trim() !== 'found')
    throw new Error(missingRemoteTools(host, 'Android Emulator'));
}

function remoteEmulators(host, kill = false) {
  const answer = onHost(host, remoteEmulatorScript(CONFIG.emulatorPort, kill));
  const count = Number(answer.stdout?.trim());
  return answer.status === 0 && Number.isFinite(count) ? count : null;
}

function announceEmulator(tools) {
  capture(tools.adb, ['start-server'], { env: tools.env });
  const script =
    'const s=require("net").connect(5037,"127.0.0.1",()=>s.end(process.argv[1]));s.on("error",()=>{})';
  spawnSync(process.execPath, ['-e', script, adbAnnouncement(CONFIG.emulatorPort)]);
}

export function shouldAnnounce({ remote, online, unit }) {
  return remote && !online() && unit() === 'active';
}

let SEEN = false;
function seeRemoteEmulator(tools, { again = false } = {}) {
  if (SEEN && !again) return;
  SEEN = true;
  const due = shouldAnnounce({
    remote: Boolean(remoteHost()),
    online: () => emulatorOnline(tools),
    unit: () => unitState(`${CONFIG.project}-emulator`),
  });
  if (!due) return;
  announceEmulator(tools);
  for (let i = 0; i < 20 && !emulatorOnline(tools); i++) spawnSync('sleep', ['0.25']);
}

// A dropped serial is announced again; once the ssh session ends nothing brings it back, so the
// run stops. Patience is seconds on the clock, since one re-announce can itself take ten.
export function keepAnnounced({
  remote,
  online,
  announce,
  session = () => true,
  lost = () => {},
  dropped = () => {},
  every = 1000,
  patience = 20,
  now = Date.now,
  timers = globalThis,
}) {
  if (!remote) return () => {};
  let busy = false;
  let goneSince = null;
  const give = (cause) => {
    timers.clearInterval(timer);
    lost(cause);
  };
  const timer = timers.setInterval(async () => {
    if (busy) return;
    if (online()) {
      goneSince = null;
      return;
    }
    if (!session()) return give('session');
    if (goneSince === null) {
      goneSince = now();
      dropped();
    }
    if (now() - goneSince > patience * 1000) return give('silent');
    busy = true;
    try {
      await announce();
    } catch {
      // the next tick tries again
    } finally {
      busy = false;
    }
  }, every);
  return () => timers.clearInterval(timer);
}

export function droppedSerialNotice(hostName, serial) {
  return `${serial} on ${hostName} dropped off adb: announcing it again and restoring its reverses`;
}

export function lostSessionReason(hostName, port) {
  return `the emulator on ${hostName} is gone: its ssh session, which forwards adb on ports ${port} and ${port + 1}, ended`;
}

export function silentEmulatorReason(hostName, seconds) {
  return `the emulator on ${hostName} stopped answering adb for ${seconds} s while its ssh session stayed up: its own network dropped adb`;
}

function keepEmulatorReachable(
  tools,
  onAndroid,
  { lost = (why) => console.error(`\n  ${why}`) } = {},
) {
  const host = onAndroid ? remoteHost() : null;
  const patience = 20;
  return keepAnnounced({
    remote: Boolean(host),
    online: () => emulatorOnline(tools),
    announce: () => reannounceEmulator(tools),
    session: () => unitState(`${CONFIG.project}-emulator`) === 'active',
    dropped: () => console.error(`\n  ${droppedSerialNotice(host.name, emulatorSerial())}`),
    patience,
    lost: (cause) =>
      lost(
        cause === 'session'
          ? lostSessionReason(host.name, CONFIG.emulatorPort)
          : silentEmulatorReason(host.name, patience),
      ),
  });
}

export async function reannounceEmulator(
  tools,
  { announce = announceEmulator, restore = restoreReverses } = {},
) {
  announce(tools);
  await restore((args) => adbOut(tools, args), reversedPorts(CONFIG.ports));
}

function emulatorSerial() {
  return `emulator-${CONFIG.emulatorPort}`;
}

function adbOut(tools, args) {
  seeRemoteEmulator(tools);
  return capture(tools.adb, ['-s', emulatorSerial(), ...args], { env: tools.env });
}

function adbSaid(tools, args) {
  seeRemoteEmulator(tools);
  return capture(tools.adb, ['-s', emulatorSerial(), ...args], { env: tools.env, stderr: true });
}

function emulatorOnline(tools) {
  return (capture(tools.adb, ['devices'], { env: tools.env }) ?? '').includes(
    `${emulatorSerial()}\tdevice`,
  );
}

// Maestro's adb client throws on any unauthorized device on the shared server, ours or not (sc-47688).
export function unauthorizedWarning(devices, ours) {
  const others = [...devices.matchAll(/^(\S+)\tunauthorized$/gm)].map((m) => m[1]);
  if (!others.length) return null;
  return [
    `  adb here sees ${others.join(', ')} as unauthorized: maestro will then report ${ours} as not connected`,
    '  authorize it (docs/agents/machines.md, An emulator on another computer, step 2), or have',
    '  whoever forwarded it disconnect it, then run this again',
  ].join('\n');
}

function warnUnauthorized(tools) {
  const said = unauthorizedWarning(
    capture(tools.adb, ['devices'], { env: tools.env }) ?? '',
    emulatorSerial(),
  );
  if (said) console.warn(said);
}

function unitState(unit) {
  return spawnSync('systemctl', ['--user', 'is-active', unit], { encoding: 'utf8' }).stdout.trim();
}

// adbd can still be settling once boot completes, and a reverse made then is dropped without an error (sc-35453).
// The emulator dropping offline for a moment loses them too, so a batch puts them back before each run (sc-71513).
export async function restoreReverses(adb, ports, { wait = pause } = {}) {
  let missing = unreversed(adb(['reverse', '--list']), ports);
  for (let i = 0; i < 10 && missing.length; i++) {
    if (i) await wait(1000);
    for (const port of missing) adb(['reverse', `tcp:${port}`, `tcp:${port}`]);
    missing = unreversed(adb(['reverse', '--list']), ports);
  }
  return missing;
}

// Another tester's command can restart the shared adb server mid-batch, which forgets ours (sc-76877).
export async function reversePorts(
  tools,
  {
    see = seeRemoteEmulator,
    adb = (args) => adbOut(tools, args),
    ports = reversedPorts(CONFIG.ports, proxyEnv(qaWorktree())),
    wait = pause,
  } = {},
) {
  see(tools, { again: true });
  const missing = await restoreReverses(adb, ports, { wait });
  if (missing.length) {
    throw new Error(
      `${emulatorSerial()} still has ${missing.join(', ')} unreversed after ten seconds`,
    );
  }
}

export const STOP_UNIT_AT = 15;

export async function waitForEmulatorStop({
  online,
  stopping,
  stopUnit,
  wait = pause,
  seconds = 60,
}) {
  for (let i = 0; i < seconds; i++) {
    if (!online() && !stopping()) return true;
    if (i === STOP_UNIT_AT) stopUnit();
    await wait(1000);
  }
  return false;
}

// A unit that outlived its emulator keeps its name, and systemd-run --unit= then refuses to reuse it.
export function clearEmulatorUnit(unit, { state, stop, reset }) {
  const was = state(unit);
  if (!was || was === 'inactive') return;
  stop(unit);
  if (was === 'failed' || state(unit) === 'failed') reset(unit);
}

export function emulatorUnitStopper(unit, { systemd, stop }) {
  return () => systemd() && stop(unit);
}

async function stopEmulator(tools) {
  const unit = `${CONFIG.project}-emulator`;
  adbOut(tools, ['emu', 'kill']);
  const stopped = await waitForEmulatorStop({
    online: () => emulatorOnline(tools),
    stopping: () =>
      usesSystemd() && ['active', 'activating', 'deactivating'].includes(unitState(unit)),
    stopUnit: emulatorUnitStopper(unit, {
      systemd: usesSystemd,
      stop: (name) => capture('systemctl', ['--user', 'stop', name]),
    }),
  });
  if (!stopped) throw new Error(`the emulator on ${emulatorSerial()} did not stop within a minute`);
  const host = remoteHost();
  if (!host) return;
  capture('systemctl', ['--user', 'stop', unit]);
  const left = remoteEmulators(host, true);
  if (left !== 0) {
    throw new Error(
      `${host.name} ${left === null ? 'could not be asked whether' : `still runs ${left} emulator process(es)`} on console ${CONFIG.emulatorPort}`,
    );
  }
}

function leftoverUnit(unit) {
  clearEmulatorUnit(unit, {
    state: unitState,
    stop: (name) => capture('systemctl', ['--user', 'stop', name]),
    reset: (name) => capture('systemctl', ['--user', 'reset-failed', name]),
  });
}

async function bootEmulator(tools, name) {
  const running = adbOut(tools, ['emu', 'avd', 'name'])?.split('\n')[0].trim();
  if (running === name) {
    console.log(`  ${name}: already running on ${emulatorSerial()}`);
    return;
  }
  const holder = avdHolder(
    capture(tools.adb, ['devices'], { env: tools.env }),
    (serial) => capture(tools.adb, ['-s', serial, 'emu', 'avd', 'name'], { env: tools.env }),
    name,
    emulatorSerial(),
  );
  if (holder) throw new Error(heldAvdMessage(name, holder));
  if (running) await stopEmulator(tools);

  const args = [
    '-avd',
    name,
    '-port',
    String(CONFIG.emulatorPort),
    '-no-window',
    '-no-audio',
    '-no-boot-anim',
    '-gpu',
    emulatorGpu(),
    '-no-snapshot-save',
  ];
  const unit = `${CONFIG.project}-emulator`;
  let gone;
  const host = remoteHost();
  if (host) {
    if (!usesSystemd()) throw new Error('an emulator on another computer needs systemd here');
    reachHost(host);
    const borrowed = borrowedRole();
    if (borrowed) {
      assertLenderIdle(host, borrowed);
      if (!BORROW) {
        console.log(`  borrowing ${borrowed}'s host, \`android --stop\` ends it`);
      }
    }
    leftoverUnit(unit);
    remoteEmulators(host, true);
    const since = Math.floor(Date.now() / 1000);
    const remoteArgs = args.map((arg) => (arg === emulatorGpu() ? host.gpu : arg));
    run('systemd-run', [
      '--user',
      `--unit=${unit}`,
      '--collect',
      '--quiet',
      ...remoteEmulatorCommand(host, CONFIG.emulatorPort, remoteArgs),
    ]);
    console.log(`  ${name}: starting on ${host.name}`);
    gone = () => {
      if (!emulatorOnline(tools)) announceEmulator(tools);
      return emulatorUnitGone(
        unit,
        unitState(unit),
        () => capture('journalctl', emulatorJournalArgs(unit, since)) ?? '(no journal lines)',
      );
    };
  } else if (usesSystemd()) {
    const env = Object.entries(tools.vars).map(([key, value]) => `--setenv=${key}=${value}`);
    leftoverUnit(unit);
    const since = Math.floor(Date.now() / 1000);
    run('systemd-run', [
      '--user',
      `--unit=${unit}`,
      '--collect',
      '--quiet',
      '-p',
      'MemoryMax=6G',
      ...env,
      tools.emulator,
      ...args,
    ]);
    gone = () =>
      emulatorUnitGone(
        unit,
        unitState(unit),
        () => capture('journalctl', emulatorJournalArgs(unit, since)) ?? '(no journal lines)',
      );
  } else {
    const logPath = join(qaWorktree(), '.qa/emulator.log');
    const log = openSync(logPath, 'a');
    let exit = null;
    const child = spawn(tools.emulator, args, {
      detached: true,
      stdio: ['ignore', log, log],
      env: tools.env,
    });
    child.on('exit', (code, signal) => (exit = signal ?? `code ${code}`));
    child.unref();
    gone = () => exit && `the emulator exited (${exit}) before it booted; see ${logPath}`;
  }

  await waitForBoot({
    name,
    booted: () => adbOut(tools, ['shell', 'getprop', 'sys.boot_completed']) === '1',
    gone,
    pause,
    tries: bootTries(host),
    unauthorized: () =>
      (capture(tools.adb, ['devices'], { env: tools.env }) ?? '').includes(
        `${emulatorSerial()}\tunauthorized`,
      )
        ? emulatorSerial()
        : null,
  });
  console.log(`  ${name}: booted on ${emulatorSerial()}`);
  if (host && BORROW) {
    mkdirSync(join(qaWorktree(), '.qa'), { recursive: true });
    writeFileSync(join(qaWorktree(), BORROW_FILE), `${BORROW}\n`);
  }
}

export function emulatorJournalArgs(unit, since) {
  return ['--user', '-u', unit, `--since=@${since}`, '-n', '20', '--no-pager'];
}

export function emulatorUnitGone(unit, state, journal) {
  if (['active', 'activating'].includes(state)) return null;
  return `the emulator unit ${unit} stopped (${state || 'gone'}) before it booted:\n${journal()}`;
}

// A device that has not accepted this machine's adb key refuses getprop, so it never reads as booted (sc-48212).
export async function waitForBoot({
  name,
  booted,
  gone,
  pause,
  unauthorized = () => null,
  tries = 180,
  everyMs = 1000,
  unauthorizedTries = 30,
}) {
  let refused = 0;
  for (let i = 0; i < tries; i++) {
    const reason = gone();
    if (reason) throw new Error(`${name}: ${reason}`);
    if (booted()) return;
    const serial = unauthorized();
    refused = serial ? refused + 1 : 0;
    if (refused >= unauthorizedTries) {
      throw new Error(
        `${name}: adb here sees ${serial} as unauthorized, so it cannot tell whether it booted; accept this machine's adb key (docs/agents/machines.md, An emulator on another computer, step 2), then run this again`,
      );
    }
    await pause(everyMs);
  }
  throw new Error(`${name} did not boot within ${(tries * everyMs) / 60_000} minutes`);
}

const mobileExpoRange = (root) =>
  JSON.parse(readFileSync(join(root, 'apps/mobile/package.json'), 'utf8')).dependencies.expo;

async function cachedExpoGo(client) {
  const cache = join(homedir(), '.cache/soirely/expo-go');
  const file = join(cache, basename(new URL(client.url).pathname));
  if (!existsSync(file)) {
    console.log(`  downloading Expo Go ${client.version}`);
    mkdirSync(cache, { recursive: true });
    const response = await fetch(client.url);
    if (!response.ok) throw new Error(`Expo Go download: HTTP ${response.status}`);
    await pipeline(Readable.fromWeb(response.body), createWriteStream(`${file}.part`));
    renameSync(`${file}.part`, file);
  }
  return file;
}

async function ensureAndroidExpoGo(tools, root) {
  const expo = mobileExpoRange(root);
  const dumped = adbOut(tools, ['shell', 'dumpsys', 'package', EXPO_GO_ANDROID]) ?? '';
  if (expoGoFits(/versionName=(\S+)/.exec(dumped)?.[1], expo)) return false;

  const versions = await fetch('https://api.expo.dev/v2/versions').then((r) => r.json());
  const file = await cachedExpoGo(expoGoApk(versions, expo));
  run(tools.adb, ['-s', emulatorSerial(), 'install', '-r', file], { env: tools.env });
  return true;
}

// 2.8.0's iOS driver never started under Xcode 26.6 and iOS 26.5, where 2.11.0's does (sc-30091).
export const MAESTRO_MINIMUM = '2.11.0';
const MAESTRO_INSTALL = 'curl -fsSL "https://get.maestro.mobile.dev" | bash';

export function maestroVersion(output) {
  const found = [...String(output ?? '').matchAll(/\b(\d+)\.(\d+)\.(\d+)\b/g)].at(-1);
  return found ? found.slice(1, 4).map(Number) : null;
}

export function maestroTooOld(output, minimum = MAESTRO_MINIMUM) {
  const have = maestroVersion(output);
  const need = maestroVersion(minimum);
  if (!have) return true;
  const differ = have.findIndex((part, i) => part !== need[i]);
  return differ !== -1 && have[differ] < need[differ];
}

function checkMaestro() {
  const binary = maestroBin();
  if (binary === null) {
    throw new Error(
      `Maestro is not installed, and ${MAESTRO_MINIMUM} or later is needed. Install with: ${MAESTRO_INSTALL}`,
    );
  }
  const output = capture(binary, ['--version']);
  if (maestroVersion(output) === null) {
    throw new Error(
      `Maestro printed no version, so it did not run. It needs Java; check \`java -version\`. ${MAESTRO_MINIMUM} or later is needed. Upgrade with: ${MAESTRO_INSTALL}`,
    );
  }
  if (maestroTooOld(output)) {
    throw new Error(
      `Maestro ${output.trim()} is older than ${MAESTRO_MINIMUM}. Upgrade with: ${MAESTRO_INSTALL}`,
    );
  }
  console.log(`  ${output.trim()}`);
}

function maestroBin() {
  if (capture('sh', ['-c', 'command -v maestro']) !== null) return 'maestro';
  const local = join(homedir(), '.maestro/bin/maestro');
  return existsSync(local) ? local : null;
}

// Expo Go lays its developer menu over the app once per install, and hides the app from a flow.
function dismissExpoGoIntro(tools, root) {
  const flow = join(root, '.qa/expo-go-intro.yaml');
  writeFileSync(
    flow,
    [
      `appId: ${EXPO_GO_ANDROID}`,
      '---',
      '- extendedWaitUntil:',
      "    visible: 'Continue'",
      '    timeout: 180000',
      '    optional: true',
      '- tapOn:',
      "    text: 'Continue'",
      '    optional: true',
      '',
    ].join('\n'),
  );
  const binary = maestroBin();
  const ok =
    binary !== null &&
    run(binary, ['--device', emulatorSerial(), 'test', flow], { env: tools.env, optional: true });
  if (!ok) console.log('  Expo Go shows its developer menu once: tap Continue before a flow runs.');
}

// A screen reader left on by an accessibility pass turns every later swipe into explore-by-touch.
export const SCREEN_READER_OFF = [
  ['shell', 'settings', 'delete', 'secure', 'enabled_accessibility_services'],
  ['shell', 'settings', 'put', 'secure', 'accessibility_enabled', '0'],
];

// A large-text pass leaves the text size up, which pushes buttons a flow taps below the fold (sc-88284).
// A display-size override (`wm density`) scales text the same way and font_scale does not undo it (sc-121974).
export const TEXT_SIZE_RESET = [
  ['shell', 'settings', 'put', 'system', 'font_scale', '1.0'],
  ['shell', 'wm', 'density', 'reset'],
];

// Console-sent touches open Gboard's stylus tryout over the app (sc-43614).
export const STYLUS_HANDWRITING_OFF = [
  ['shell', 'settings', 'put', 'secure', 'stylus_handwriting_enabled', '0'],
];

// Expo Go keeps the JS it already has until it is stopped.
export const iosExpoGoStops = (args, devices) =>
  args.includes('--clear') ? devices.map((udid) => ['simctl', 'terminate', udid, EXPO_GO]) : [];

export const startParts = (args) =>
  ANDROID_START.filter((part) => !part.when || args.includes(part.when));

// android's start once the emulator is up, in order: nothing swipes or taps before the screen reader is off.
// A part with `when` runs only when android is given that flag.
export const ANDROID_START = [
  { name: 'release build removed', run: ({ tools, root }) => removeRelease(tools, root) },
  { name: 'airplane mode off', run: ({ tools }) => airplaneMode(tools, false) },
  {
    name: 'screen reader off',
    adb: SCREEN_READER_OFF,
    say: '  TalkBack is off: turn it on again in Settings for a screen-reader pass.',
  },
  {
    name: 'text size reset',
    adb: TEXT_SIZE_RESET,
    say: '  Text size is back to default: set it again in Settings for a large-text pass.',
  },
  { name: 'stylus handwriting off', adb: STYLUS_HANDWRITING_OFF },
  {
    name: 'Expo Go installed',
    run: async (s) => {
      s.fresh = await ensureAndroidExpoGo(s.tools, s.root);
    },
  },
  {
    name: 'ports reversed',
    run: ({ tools }) => reversePorts(tools),
  },
  {
    name: 'Expo Go stopped',
    when: '--clear',
    adb: [['shell', 'am', 'force-stop', EXPO_GO_ANDROID]],
  },
  {
    name: 'bundler started',
    run: async (s) => {
      step('The bundler');
      s.metro = await startBundler(s.root, { ...s.tools.env, ...proxyEnv(s.root) }, s.args);
    },
  },
  {
    name: 'Expo Go launched',
    run: ({ tools }) =>
      adbOut(tools, [
        'shell',
        'am',
        'start',
        '-a',
        'android.intent.action.VIEW',
        '-d',
        CONFIG.urls.metro,
        EXPO_GO_ANDROID,
      ]),
  },
  {
    name: 'Expo Go menu dismissed',
    run: (s) => s.fresh && dismissExpoGoIntro(s.tools, s.root),
  },
];

// Expo Go's floating Tools button sits over a list's Done, where a tap opens its menu instead.
export const TOOLS_BUTTON = 'EXDevMenuShowFloatingActionButton';

// After a reboot Expo Go's dev-menu intro covers the app until somebody taps it (sc-41961).
export const MENU_ONBOARDED = 'EXDevMenuIsOnboardingFinished';

const TOOLS_OFF = "  Expo Go's Tools button is off.";
const TOOLS_TURNED_OFF = "  Expo Go's Tools button turned off for the batch.";
const TOOLS_FAILED = "  Could not turn Expo Go's Tools button off: turn it off in Expo Go's menu.";
const READY = "  Expo Go's Tools button is off and its dev-menu intro is seen.";
const INTRO_SEEN = "  Expo Go's dev-menu intro marked seen for the batch.";
const INTRO_FAILED = "  Could not mark Expo Go's dev-menu intro seen: tap through it in Expo Go.";

// What a batch resets on its device before signing in: TalkBack, Expo Go's Tools button and its
// dev-menu intro. Both live in Expo Go's container, which `defaults write host.exp.Exponent` misses.
export function batchReset(onAndroid, device, { prefs, toolsButton, onboarded } = {}) {
  if (onAndroid) return { adb: SCREEN_READER_OFF, say: '  TalkBack is off for the batch.' };
  if (!prefs) return { say: '  Expo Go is not installed: run `ios` first.' };
  const write = (key, value) => [
    'simctl',
    'spawn',
    device,
    'defaults',
    'write',
    prefs,
    key,
    '-bool',
    value,
  ];
  const writes = [];
  if (toolsButton !== '0') {
    writes.push({
      command: write(TOOLS_BUTTON, 'NO'),
      say: TOOLS_TURNED_OFF,
      failed: TOOLS_FAILED,
    });
  }
  if (onboarded !== '1') {
    writes.push({ command: write(MENU_ONBOARDED, 'YES'), say: INTRO_SEEN, failed: INTRO_FAILED });
  }
  if (!writes.length) return { say: READY };
  return { terminate: ['simctl', 'terminate', device, EXPO_GO], writes };
}

const centre = ([left, top, right, bottom]) => [(left + right) / 2, (top + bottom) / 2];

// On Android the setting is in Expo Go's private storage, which a Play image lets nobody else write,
// so the batch flips the switch in Expo Go's menu. The switch reports no state to uiautomator:
// its thumb sits right of the track's centre when on. Row label, then track, then thumb.
export function toolsSwitch(dump) {
  const nodes = [...(dump ?? '').matchAll(/<node [^>]*>/g)].map(([node]) => ({
    text: /\btext="([^"]*)"/.exec(node)?.[1],
    bounds: /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node)?.slice(1).map(Number),
  }));
  const label = nodes.findIndex((node) => node.text === 'Tools button');
  const [track, thumb] = [nodes[label + 1]?.bounds, nodes[label + 2]?.bounds];
  if (label < 0 || !track || !thumb) return null;
  const [x, y] = centre(thumb);
  return { on: x > centre(track)[0], tap: ['shell', 'input', 'tap', String(x), String(y)] };
}

export function androidToolsReset(before, after) {
  if (!before) return { say: TOOLS_FAILED };
  if (!before.on) return { say: TOOLS_OFF };
  return { tap: before.tap, say: after && !after.on ? TOOLS_TURNED_OFF : TOOLS_FAILED };
}

export const EXPO_GO_MENU = ['shell', 'input', 'keyevent', 'KEYCODE_MENU'];

// Up the middle of the screen as it is drawn, from three quarters of its height to one quarter.
export function expoGoMenuScroll(wmSize, rotation = 0) {
  const size = physicalSize(wmSize);
  if (!size) return null;
  let { width, height } = size;
  if (rotation % 2 === 1) [width, height] = [height, width];
  const [x, from, to] = [width / 2, height * 0.75, height * 0.25].map((n) => String(Math.round(n)));
  return ['shell', 'input', 'swipe', x, from, x, to, '400'];
}
export const EXPO_GO_MENU_CLOSE = ['shell', 'input', 'keyevent', 'KEYCODE_BACK'];

// The menu slides up, so each step waits for it before reading the screen.
async function expoGoMenuSwitch(tools) {
  const read = async () => {
    await pause(1500);
    const dumped = adbOut(tools, ['shell', 'uiautomator', 'dump', '/sdcard/qa-window.xml']);
    return dumped === null
      ? null
      : toolsSwitch(adbOut(tools, ['exec-out', 'cat', '/sdcard/qa-window.xml']));
  };
  const shown = await read();
  if (shown) return shown;
  const scroll = expoGoMenuScroll(
    adbOut(tools, ['shell', 'wm', 'size']),
    surfaceOrientation(adbOut(tools, ['shell', 'dumpsys', 'input'])),
  );
  if (!scroll) return null;
  adbOut(tools, scroll);
  return read();
}

async function androidToolsButtonOff(tools) {
  // Menu and the swipe go to whatever is in front, and on the launcher the swipe opens its drawer.
  if (!experienceResumed(adbOut(tools, ['shell', 'dumpsys', 'activity', 'activities']) ?? '')) {
    console.log(androidToolsReset(null, null).say);
    return;
  }
  adbOut(tools, EXPO_GO_MENU);
  const before = await expoGoMenuSwitch(tools);
  if (before?.on) adbOut(tools, before.tap);
  const after = before?.on ? await expoGoMenuSwitch(tools) : before;
  // Back with no menu open would leave the app.
  if (before) adbOut(tools, EXPO_GO_MENU_CLOSE);
  console.log(androidToolsReset(before, after).say);
}

export const expoGoPrefs = (container) =>
  container && join(container, 'Library/Preferences', EXPO_GO);

async function resetForBatch(onAndroid, device) {
  const prefs = onAndroid
    ? null
    : expoGoPrefs(capture('xcrun', ['simctl', 'get_app_container', device, EXPO_GO, 'data']));
  const read = (key) =>
    prefs && capture('xcrun', ['simctl', 'spawn', device, 'defaults', 'read', prefs, key]);
  const reset = batchReset(onAndroid, device, {
    prefs,
    toolsButton: read(TOOLS_BUTTON),
    onboarded: read(MENU_ONBOARDED),
  });
  for (const command of reset.adb ?? []) adbOut(androidTools(), command);
  if (reset.terminate) run('xcrun', reset.terminate, { optional: true });
  if (reset.say) console.log(reset.say);
  for (const { command, say, failed } of reset.writes ?? []) {
    console.log(run('xcrun', command, { optional: true }) ? say : failed);
  }
  if (onAndroid) await androidToolsButtonOff(androidTools());
}

async function android(args) {
  if (!CONFIG.simulated) throw new Error('the lan stack runs no emulator: use a tester stack');
  const tools = androidTools();
  const host = remoteHost();
  if (!existsSync(host ? tools.adb : tools.emulator)) {
    throw new Error(`no Android ${host ? 'adb' : 'emulator'} in ${tools.sdk}: set ANDROID_HOME`);
  }
  if (args.includes('--stop')) {
    await stopEmulator(tools);
    rmSync(join(qaWorktree(), BORROW_FILE), { force: true });
    console.log(`Stopped the emulator on ${emulatorSerial()}${host ? `, on ${host.name}` : ''}.`);
    return;
  }
  const root = qaWorktree();
  assertQaStack(root);
  const { open } = emulatorFor(args);
  startAppServices(root);

  step(`The ${open}`);
  await bootEmulator(tools, emulatorNamed(open));
  const started = { tools, root, args };
  for (const part of startParts(args)) {
    for (const command of part.adb ?? []) adbOut(tools, command);
    if (part.say) console.log(part.say);
    await part.run?.(started);
  }
  console.log(
    `\nBundler on ${CONFIG.urls.metro}, open on the ${open} (${emulatorSerial()}). Leave it running.`,
  );

  await new Promise((done) => started.metro.on('exit', done));
}

// The sandbox's sign-in page is open in Chrome on the emulator, and Android does not hand its
// soirely:// redirect back to Expo Go. Chrome's devtools list the tab; the form is posted from
// here and the redirect it answers with goes to the experience as `link` does (sc-98774).
export function sandboxTab(tabs) {
  const tab = tabs.find(
    (t) => t.type === 'page' && /\/(google|apple)\/authorize\?/.test(t.url ?? ''),
  );
  if (!tab)
    throw new Error('no Chrome tab on the sandbox sign-in page: open it from the app first');
  return tab.url;
}

export function sandboxForm(who) {
  const name = String(who ?? '')
    .trim()
    .replace(/\s+/g, '-');
  if (!name) throw new Error('who signs in? `sandbox-return owner-a`');
  const email = name.includes('@') ? name : `${name}@example.com`;
  return new URLSearchParams({
    username: name,
    claims: JSON.stringify({ email, email_verified: true }),
  });
}

export function sandboxRedirect(status, location) {
  if (status >= 300 && status < 400 && /^soirely:\/\//.test(location ?? '')) return location;
  throw new Error(
    `the sandbox answered ${status}${location ? ` to ${location}` : ''}, not a soirely:// redirect`,
  );
}

async function sandboxReturn(args) {
  const tools = androidTools();
  if (!emulatorOnline(tools)) {
    throw new Error(`no emulator on ${emulatorSerial()} — run \`android\` first`);
  }
  const port = adbOut(tools, ['forward', 'tcp:0', 'localabstract:chrome_devtools_remote']);
  if (!/^\d+$/.test(port ?? '')) throw new Error('adb gave no port for Chrome on the emulator');
  try {
    const tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    const seen = new URL(sandboxTab(tabs));
    const open = tabs.filter((t) => /\/(google|apple)\/authorize\?/.test(t.url ?? '')).length;
    if (open > 1) console.log(`${open} sandbox tabs are open; using the first Chrome lists.`);
    const url = new URL(`${seen.pathname}${seen.search}`, CONFIG.urls.oidc);
    const answer = await fetch(url, {
      method: 'POST',
      redirect: 'manual',
      body: sandboxForm(args.find((a) => !a.startsWith('--'))),
    });
    const target = sandboxRedirect(answer.status, answer.headers.get('location'));
    run(tools.adb, ['-s', emulatorSerial(), ...linkIntent(target)], { env: tools.env });
  } finally {
    run(tools.adb, ['-s', emulatorSerial(), 'forward', '--remove', `tcp:${port}`], {
      env: tools.env,
      optional: true,
    });
  }
}

function link(args) {
  const intent = linkIntent(args.find((a) => !a.startsWith('--')));
  const tools = androidTools();
  if (!emulatorOnline(tools)) {
    throw new Error(`no emulator on ${emulatorSerial()} — run \`android\` first`);
  }
  run(tools.adb, ['-s', emulatorSerial(), ...intent], { env: tools.env });
}

// TalkBack is driven through the emulator's console, authenticated here with the token in
// ~/.emulator_console_auth_token: `event mouse X Y 0 1|0` is a finger down or up. A tap
// released at once does not touch-explore, so `touch` holds (sc-18590).
export const TALKBACK_HOLD_MS = 700;
const TALKBACK_TAP_GAP_MS = 80;
const TALKBACK_NUDGE_PX = 2;
const TALKBACK_NUDGE_MS = 100;
const TALKBACK_SWIPE_STEPS = 6;

const fingerAt = (x, y, down) => ({
  emu: ['event', 'mouse', String(x), String(y), '0', down ? '1' : '0'],
});

// Any panel turned to rotation 1 or 3 takes console points in its native frame.
export function talkbackConsoleRotation(wmSize, rotation) {
  if (!physicalSize(wmSize)) return 0;
  return rotation === 1 || rotation === 3 ? rotation : 0;
}

// At rotation 1 the point x,y of an upright screen `height` tall is sent as height-y, x; at 3,
// the other way round, as y, width-x.
export function talkbackSteps(
  command,
  { x, y, width = 1080, height = 2400, consoleRotation = 0 } = {},
) {
  const finger = (px, py, down) => {
    if (consoleRotation === 1) return fingerAt(height - py, px, down);
    if (consoleRotation === 3) return fingerAt(py, width - px, down);
    return fingerAt(px, py, down);
  };
  const middle = [Math.round(width / 2), Math.round(height / 2)];
  const swipe = (from, to) => {
    const row = Math.round(height / 2);
    const moves = Array.from({ length: TALKBACK_SWIPE_STEPS }, (_, i) =>
      finger(Math.round(from + ((to - from) * (i + 1)) / TALKBACK_SWIPE_STEPS), row, true),
    );
    return [finger(from, row, true), ...moves, finger(to, row, false)];
  };
  switch (command) {
    case 'touch': {
      if (!Number.isInteger(x) || !Number.isInteger(y)) {
        throw new Error('where? `talkback touch <x> <y>`, in screen pixels');
      }
      // TalkBack 17 explores a finger that moves, not one held still (sc-164665).
      const nudged = x >= TALKBACK_NUDGE_PX ? x - TALKBACK_NUDGE_PX : x + TALKBACK_NUDGE_PX;
      return [
        finger(x, y, true),
        { wait: TALKBACK_NUDGE_MS },
        finger(nudged, y, true),
        { wait: TALKBACK_NUDGE_MS },
        finger(x, y, true),
        { wait: TALKBACK_HOLD_MS },
        finger(x, y, false),
      ];
    }
    case 'double-tap':
      return [
        finger(...middle, true),
        finger(...middle, false),
        { wait: TALKBACK_TAP_GAP_MS },
        finger(...middle, true),
        finger(...middle, false),
      ];
    case 'next':
      return swipe(Math.round(width * 0.2), Math.round(width * 0.8));
    case 'prev':
      return swipe(Math.round(width * 0.8), Math.round(width * 0.2));
    default:
      throw new Error('talkback: one of touch <x> <y>, double-tap, next, prev, said');
  }
}

// TalkBack logs what it hands the speech engine as `Speaking fragment text=… key=value …`, and
// TalkBack 17 as `Speaking fragment text="…", key=value, …` (sc-164665).
export function talkbackSaid(logcat) {
  return [...logcat.matchAll(/Speaking fragment text=(?:"(.*?)",|(.*?)(?= \w+=|$))/gm)]
    .map((m) => m[1] ?? (m[2].trim().replace(/,$/, '') === 'null' ? '' : m[2]))
    .map((text) => text.trim())
    .filter(Boolean);
}

// The console events for a command, from the panel's size and the display's rotation as the
// device reports them, with x,y in the screenshot's own coordinates.
export function talkbackPlan(command, [x, y] = [], { wmSize, dumpsysInput }) {
  const size = physicalSize(wmSize);
  const rotation = surfaceOrientation(dumpsysInput);
  const turned = rotation % 2 === 1;
  return talkbackSteps(command, {
    x: x === undefined ? undefined : Number(x),
    y: y === undefined ? undefined : Number(y),
    consoleRotation: talkbackConsoleRotation(wmSize, rotation),
    ...(size
      ? { width: turned ? size.height : size.width, height: turned ? size.width : size.height }
      : {}),
  });
}

function talkback(args) {
  const [command, ...rest] = args;
  const tools = androidTools();
  if (!emulatorOnline(tools)) {
    throw new Error(`no emulator on ${emulatorSerial()} — run \`android\` first`);
  }
  if (command === 'said') {
    const lines = talkbackSaid(adbOut(tools, ['logcat', '-d']) ?? '');
    console.log(lines.length ? lines.join('\n') : '(nothing spoken since the last command)');
    return;
  }
  const steps = talkbackPlan(command, rest, {
    wmSize: adbOut(tools, ['shell', 'wm', 'size']),
    dumpsysInput: adbOut(tools, ['shell', 'dumpsys', 'input']),
  });
  adbOut(tools, ['logcat', '-c']);
  const token = readFileSync(join(homedir(), '.emulator_console_auth_token'), 'utf8').trim();
  return sendConsoleSteps({ port: CONFIG.emulatorPort, token, steps });
}

// One `adb emu` process per event is too slow under load: TalkBack takes a double-tap for two
// touches. The events go down one console connection instead, back to back.
export function sendConsoleSteps({
  port,
  token,
  steps,
  host = '127.0.0.1',
  replyTimeoutMs = 5000,
}) {
  return new Promise((resolvePromise, reject) => {
    const socket = connect({ host, port });
    let sentAll = false;
    let silence;
    const fail = (error) => {
      clearTimeout(silence);
      socket.destroy();
      reject(error);
    };
    const queue = [`auth ${token}`, ...steps.map((s) => (s.wait ? s : s.emu.join(' ')))];
    let buffer = '';
    const next = () => {
      const item = queue.shift();
      if (item === undefined) {
        sentAll = true;
        clearTimeout(silence);
        return socket.end();
      }
      if (typeof item === 'object') return void setTimeout(next, item.wait);
      socket.write(`${item}\n`);
      arm();
    };
    const arm = () => {
      clearTimeout(silence);
      silence = setTimeout(
        () => fail(new Error(`emulator console did not answer in ${replyTimeoutMs}ms`)),
        replyTimeoutMs,
      );
    };
    socket.setEncoding('utf8');
    socket.on('error', fail);
    socket.on('close', () => {
      if (sentAll) return resolvePromise();
      fail(new Error('emulator console closed before every event was sent'));
    });
    arm();
    socket.on('data', (chunk) => {
      buffer += chunk;
      if (/^KO/m.test(buffer)) {
        return fail(new Error(`emulator console refused: ${buffer.trim().split('\n').pop()}`));
      }
      if (!/^OK\r?$/m.test(buffer)) return;
      buffer = '';
      next();
    });
  });
}

// The bundle and fonts inside, so the app runs without Metro, offline from first launch.
function buildRelease(tools, root, apk, { inUnit = false } = {}) {
  const mobile = join(root, 'apps/mobile');
  const env = {
    ...tools.env,
    ...CONFIG.app,
    ...CONFIG.nativeApp,
    EXPO_PUBLIC_ENVIRONMENT: 'qa',
    CI: '1',
  };

  // prebuild rewrites the start scripts in package.json to expo run:*, a change nobody asked for.
  const pkg = join(mobile, 'package.json');
  const scripts = readFileSync(pkg, 'utf8');
  try {
    run('npx', ['expo', 'prebuild', '--platform', 'android', '--no-install', '--clean'], {
      cwd: mobile,
      env,
    });
  } finally {
    writeFileSync(pkg, scripts);
  }
  const manifest = join(mobile, 'android/app/src/main/AndroidManifest.xml');
  writeFileSync(manifest, allowCleartext(readFileSync(manifest, 'utf8')));

  const gradle = [
    'assembleRelease',
    '--no-daemon',
    '--max-workers=4',
    `-PreactNativeArchitectures=${emulatorAbi()}`,
    '-Dorg.gradle.jvmargs=-Xmx4g',
  ];
  const [command, args] = inUnit ? ['./gradlew', gradle] : capped('10G', './gradlew', gradle);
  run(command, args, { cwd: join(mobile, 'android'), env: { ...env, NODE_ENV: 'production' } });

  mkdirSync(dirname(apk), { recursive: true });
  copyFileSync(join(mobile, 'android/app/build/outputs/apk/release/app-release.apk'), apk);
  rmSync(join(mobile, 'android'), { recursive: true, force: true });
  const stale = staleBuilds(readdirSync(dirname(apk)), apk);
  for (const name of [...stale, ...staleLogs(stale)]) {
    rmSync(join(dirname(apk), name), { force: true });
  }
}

function unitRunning(unit) {
  return spawnSync('systemctl', ['--user', 'is-active', '--quiet', unit]).status === 0;
}

// Its own unit, so the worker run that started it can end without ending the build.
function startReleaseUnit(tools, root, sha) {
  const unit = releaseBuildUnit(CONFIG.project, sha);
  const log = releaseBuildLog(root, sha, CONFIG.realPush);
  mkdirSync(dirname(log), { recursive: true });
  writeFileSync(log, '');
  run(
    'systemd-run',
    releaseUnitArgs({
      unit,
      log,
      root,
      sha,
      env: tools.env,
      node: process.execPath,
      script: process.argv[1],
      tester: CONFIG.tester,
    }),
  );
}

async function releaseBuildInUnit([sha, root]) {
  buildRelease(androidTools(), root, releaseApk(root, sha, CONFIG.realPush), { inUnit: true });
}

async function buildReleaseApk(tools, root, sha, apk, rebuild) {
  if (!usesSystemd()) {
    buildRelease(tools, root, apk);
    return;
  }
  const unit = releaseBuildUnit(CONFIG.project, sha);
  const log = releaseBuildLog(root, sha, CONFIG.realPush);
  const decision = releaseDecision({
    apk: existsSync(apk),
    rebuild,
    running: unitRunning(unit),
    log: existsSync(log),
  });
  if (decision === 'built') {
    console.log(`  already built: ${apk}`);
    return;
  }
  if (decision === 'failed') {
    console.log(`  the last release build of ${sha.slice(0, 12)} failed: ${log}`);
  }
  if (decision === 'wait') {
    console.log(`  a build of ${sha.slice(0, 12)} is under way: ${unit}, log ${log}`);
  } else {
    rmSync(apk, { force: true });
    startReleaseUnit(tools, root, sha);
    console.log(`  building in ${unit}, log ${log}`);
  }
  while (unitRunning(unit)) await pause(5000);
  if (!existsSync(apk)) throw new Error(`the release build of ${sha.slice(0, 12)} failed: ${log}`);
}

function airplaneMode(tools, on) {
  adbOut(tools, ['shell', 'cmd', 'connectivity', 'airplane-mode', on ? 'enable' : 'disable']);
}

// Airplane mode returns once the setting is written; Wi-Fi and the modem drop afterwards.
async function waitOffline(tools) {
  for (let i = 0; i < 20; i++) {
    const dump = adbOut(tools, ['shell', 'dumpsys', 'connectivity']);
    if (dump && defaultNetwork(dump) === null) return;
    await pause(500);
  }
  throw new Error('the emulator still has a network ten seconds after airplane mode went on');
}

function installedRelease(root) {
  return join(root, '.qa/release/installed');
}

// It owns soirely://; the package is read from the record, as this harness copy predates the config.
// The record stays: the build is on one AVD, and an uninstall on another finds nothing.
function removeRelease(tools, root) {
  const recorded = installedRelease(root);
  if (!existsSync(recorded)) return;
  adbOut(tools, ['uninstall', readFileSync(recorded, 'utf8').trim()]);
}

function recordLaunch(tools) {
  const size = recordingSize(
    adbOut(tools, ['shell', 'wm', 'size']),
    surfaceOrientation(adbOut(tools, ['shell', 'dumpsys', 'input'])),
  );
  const recorder = spawn(
    tools.adb,
    [
      '-s',
      emulatorSerial(),
      'shell',
      'screenrecord',
      '--time-limit',
      '15',
      ...(size ? ['--size', size] : []),
      LAUNCH_RECORDING,
    ],
    { stdio: 'ignore', env: tools.env },
  );
  return new Promise((done) => {
    recorder.on('error', () => done());
    recorder.on('exit', () => done());
  });
}

const RECORDING_LEAD_MS = 1000;

// Each take that did not show the first screen gets one more: an encoder that died under load, a
// failed pull, a short video and a timed-out start can all go right the second time.
const RETAKE_REASONS = {
  'not recorded': 'no video came off the emulator',
  'cut short': 'the recording ended before the app drew its first screen',
  'timed out': 'am start timed out before the app drew its first screen',
};

export function retakeReason(take) {
  return RETAKE_REASONS[take] ?? null;
}

// A fresh install every time, so the launch is the app's first, with no cache.
async function recordFirstLaunch(tools, root, apk, id, video) {
  removeRelease(tools, root);
  adbOut(tools, ['uninstall', id]);
  run(tools.adb, ['-s', emulatorSerial(), 'install', apk], { env: tools.env });
  writeFileSync(installedRelease(root), id);

  const recording = recordLaunch(tools);
  await pause(RECORDING_LEAD_MS);
  const started = adbOut(tools, ['shell', 'am', 'start', '-W', '-n', `${id}/.MainActivity`]);
  await recording;
  rmSync(video, { force: true });
  adbOut(tools, ['pull', LAUNCH_RECORDING, video]);
  adbOut(tools, ['shell', 'rm', '-f', LAUNCH_RECORDING]);
  if (!launchStarted(started, adbOut(tools, ['shell', 'pidof', id]))) {
    rmSync(video, { force: true });
    throw new Error(
      `${id}/.MainActivity did not start: ${started?.trim() || 'am start said nothing'}`,
    );
  }
  if (!existsSync(video)) return 'not recorded';
  const launchMs = launchTime(started);
  if (launchMs === null) return 'timed out';
  return launchRecorded(mp4Duration(readFileSync(video)), RECORDING_LEAD_MS, launchMs)
    ? 'recorded'
    : 'cut short';
}

function releaseCommit(root) {
  assertQaStack(root);
  if (git(['status', '--porcelain', '--untracked-files=no'], root) !== '') {
    throw new Error(`${root} has uncommitted changes: a release build names one commit`);
  }
  const sha = git(['rev-parse', 'HEAD'], root);
  const subject = git(['log', '-1', '--format=%s', sha], root);
  const onMain =
    spawnSync('git', ['merge-base', '--is-ancestor', sha, 'origin/main'], {
      cwd: root,
    }).status === 0;
  step(`A release build of ${sha.slice(0, 12)} (${subject})`);
  if (!onMain) console.log('  not on origin/main: this is a branch build');
  return sha;
}

function release(args) {
  releaseLink(args);
  return releasePlatform(args) === 'ios' ? releaseIos(args) : releaseAndroid(args);
}

async function releaseAndroid(args) {
  const tools = androidTools();
  if (!existsSync(tools.emulator)) {
    throw new Error(`no Android emulator in ${tools.sdk}: set ANDROID_HOME`);
  }
  const root = qaWorktree();
  const sha = releaseCommit(root);
  const { open } = emulatorFor(args);
  const offline = args.includes('--offline');

  const apk = releaseApk(root, sha, CONFIG.realPush);
  startAppServices(root);
  if (!usesSystemd() && existsSync(apk) && !args.includes('--rebuild')) {
    console.log(`  already built: ${apk}`);
  } else {
    await buildReleaseApk(tools, root, sha, apk, args.includes('--rebuild'));
  }

  step(`The ${open}`);
  await bootEmulator(tools, emulatorNamed(open));
  const id = androidPackage(readFileSync(join(root, 'apps/mobile/app.config.ts'), 'utf8'));
  airplaneMode(tools, offline);
  if (offline) {
    adbOut(tools, ['reverse', '--remove-all']);
    await waitOffline(tools);
  } else {
    await reversePorts(tools);
  }

  const video = launchVideo(root, sha, 'android', open);
  let take = await recordFirstLaunch(tools, root, apk, id, video);
  const reason = retakeReason(take);
  if (reason) {
    console.log(`  ${reason}: recording again`);
    take = await recordFirstLaunch(tools, root, apk, id, video);
  }
  console.log(
    `\nSoirely ${sha.slice(0, 12)}, a release build, on its first launch on the ${open}` +
      ` (${emulatorSerial()}), ${offline ? 'offline: no default network, no stack' : 'online'}.` +
      `\n${existsSync(video) ? `Its first 15 seconds: ${video}` : 'The launch was not recorded.'}` +
      (existsSync(video) && take === 'cut short'
        ? '\nWarning: both takes ended before the app drew its first screen; the host may be under load.'
        : '') +
      (existsSync(video) && take === 'timed out'
        ? '\nWarning: am start timed out on the second take, so the first screen may come after the video ends.'
        : '') +
      `\nThe next \`android\` removes it and turns airplane mode off.`,
  );
}

// The same bundle as on Android, and Release, so the JS and fonts are inside and Metro is not asked.
function buildIosRelease(root, app) {
  if (capture('pod', ['--version']) === null) {
    throw new Error('no CocoaPods on this Mac: brew install cocoapods');
  }
  const mobile = join(root, 'apps/mobile');
  const env = iosBuildEnv(CONFIG.app);

  const pkg = join(mobile, 'package.json');
  const scripts = readFileSync(pkg, 'utf8');
  try {
    run('npx', ['expo', 'prebuild', '--platform', 'ios', '--no-install', '--clean'], {
      cwd: mobile,
      env,
    });
  } finally {
    writeFileSync(pkg, scripts);
  }
  const ios = join(mobile, 'ios');
  run('pod', ['install'], { cwd: ios, env });
  const workspace = xcodeWorkspace(readdirSync(ios));
  const scheme = basename(workspace, '.xcworkspace');
  // A release build refuses http, and a QA stack serves nothing else.
  run('plutil', [
    '-replace',
    'NSAppTransportSecurity',
    '-json',
    '{"NSAllowsArbitraryLoads":true}',
    join(ios, scheme, 'Info.plist'),
  ]);

  const derived = join(ios, 'build');
  run('xcodebuild', iosReleaseBuildArgs(workspace, scheme, derived), {
    cwd: ios,
    env: { ...env, NODE_ENV: 'production' },
  });

  mkdirSync(dirname(app), { recursive: true });
  rmSync(app, { recursive: true, force: true });
  cpSync(join(derived, 'Build/Products/Release-iphonesimulator', `${scheme}.app`), app, {
    recursive: true,
  });
  rmSync(ios, { recursive: true, force: true });
  for (const name of staleBuilds(readdirSync(dirname(app)), app)) {
    rmSync(join(dirname(app), name), { recursive: true, force: true });
  }
}

// A shared sandbox stays up: the other stacks sign in through it.
function stopAppServices(root) {
  const own = ownServices(APP_SERVICES, composeServices(root));
  run('docker', ['compose', 'stop', ...own], { cwd: root });
}

const lines = (out) =>
  (out ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// Makes what a `down` removed, where `start` fails on a stack with no containers. `up` refuses a
// paused container, and a batch killed while a check held the API leaves it paused, unhealthy
// until its next probe: `up --wait` gives up on that at once.
export function startServices(
  services,
  {
    run,
    capture,
    sleep = sleepSync,
    now = Date.now,
    ms = 90_000,
    served = () => false,
    needs = [],
  },
) {
  const paused = lines(capture(['ps', '--status', 'paused', '--format', '{{.Service}}']));
  if (paused.length) {
    run(['unpause', ...paused]);
    const health = ['ps', '--format', '{{.Service}} {{.Health}}', ...paused];
    const unhealthy = () => lines(capture(health)).some((line) => line.endsWith(' unhealthy'));
    for (const deadline = now() + ms; now() < deadline && unhealthy();) sleep(1000);
  }
  // A service an older `compose run` container already answers for under its alias is left alone:
  // when Docker Desktop keeps a dead record of it, `up` fails on the record (sc-107455).
  const standing = services.filter(served);
  if (standing.length === 0) return run(['up', '-d', '--wait', '--no-recreate', ...services]);
  // `--no-deps` also skips what the rest need that is not in the list (the database), so those are
  // named too; when everything is standing there is nothing to name, and `up` must not get none.
  const names = [...needs, ...services.filter((name) => !standing.includes(name))];
  if (names.length === 0) return;
  run(['up', '-d', '--wait', '--no-recreate', '--no-deps', ...names]);
}

function runStandsIn(name) {
  return lines(
    capture('docker', [
      'ps',
      '--filter',
      `name=^${CONFIG.project}-${name}-run`,
      '--format',
      '{{.Names}}',
    ]),
  ).some((container) =>
    lines(
      capture('docker', [
        'inspect',
        '--format',
        '{{range .NetworkSettings.Networks}}{{range .Aliases}}{{.}}{{"\\n"}}{{end}}{{end}}',
        container,
      ]),
    ).includes(name),
  );
}

function startAppServices(root) {
  ensureShared(root, { quiet: true });
  const services = composeServices(root);
  startServices(ownServices(APP_SERVICES, services), {
    needs: ownServices(['postgres', 'redis'], services),
    served: runStandsIn,
    run: (args) => run('docker', ['compose', ...args], { cwd: root }),
    capture: (args) => capture('docker', ['compose', ...args], { cwd: root }),
  });
}

function recordSimulator(udid, video) {
  rmSync(video, { force: true });
  const recorder = spawn('xcrun', ['simctl', 'io', udid, 'recordVideo', '--force', video], {
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  const stopped = new Promise((done) => {
    recorder.on('error', () => done());
    recorder.on('exit', () => done());
  });
  // simctl takes seconds to start writing; a launch before then loses the launch screen (sc-24660).
  const started = new Promise((done) => {
    let said = '';
    recorder.stderr.on('data', (chunk) => {
      said += chunk;
      if (said.includes('Recording started')) done();
    });
    stopped.then(done);
    pause(10000).then(done);
  });
  return {
    started,
    stop: async () => {
      await pause(15000);
      recorder.kill('SIGINT');
      await stopped;
    },
  };
}

async function releaseIos(args) {
  const root = qaWorktree();
  const sha = releaseCommit(root);
  const { open, shut } = simulatorFor(args);
  const offline = args.includes('--offline');
  const link = releaseLink(args, 'ios');

  const app = releaseApp(root, sha);
  if (existsSync(app) && !args.includes('--rebuild')) {
    console.log(`  already built: ${app}`);
  } else {
    buildIosRelease(root, app);
  }

  step(`The ${open}`);
  const id = iosBundle(readFileSync(join(root, 'apps/mobile/app.config.ts'), 'utf8'));
  for (const key of shut) shutSimulator(root, key, id);
  const udid = simulatorId(CONFIG.simulators[open].name);
  if (!udid) throw new Error(`no ${CONFIG.simulators[open].name} simulator — run setup`);
  withoutPasswordAutoFill(udid);
  openSimulator(udid);
  openSimulatorApp();
  // A fresh install every time, so the launch below is the app's first, with no cache.
  uninstallIos(udid, id);
  run('xcrun', ['simctl', 'install', udid, app]);
  recordIosRelease(root, open);
  if (offline) stopAppServices(root);
  else startAppServices(root);

  const video = launchVideo(root, sha, 'ios', open);
  const recording = recordSimulator(udid, video);
  await recording.started;
  await pause(1000);
  run('xcrun', link ? ['simctl', 'openurl', udid, link] : ['simctl', 'launch', udid, id]);
  await recording.stop();
  console.log(
    `\nSoirely ${sha.slice(0, 12)}, a release build, on its first launch on the ${open}` +
      (link ? `, opened by ${link}` : '') +
      `, ${offline ? `offline: ${APP_SERVICES.join(', ')} stopped` : 'online'}.` +
      `\n${existsSync(video) ? `Its first 15 seconds: ${video}` : 'The launch was not recorded.'}` +
      `\nThe next \`ios\` removes it and starts the stack again.` +
      (offline
        ? `\nWeb and android see the stack stopped too, until \`ios\`, \`android\` or \`release\` without --offline starts it.`
        : ''),
  );
}

function maestroDevice(args) {
  if (args.includes('--android')) {
    if (!emulatorOnline(androidTools())) {
      throw new Error(`no emulator on ${emulatorSerial()} — run \`android\` first`);
    }
    return emulatorSerial();
  }
  const device = CONFIG.simulators[simulatorFor(args).open];
  const udid = simulatorId(device.name);
  if (!udid) throw new Error(`no ${device.name} simulator — run setup`);
  return udid;
}

export function maestroTarget(device, onAndroid, driverPort) {
  const target = ['--device', device];
  return onAndroid ? target : [...target, '--driver-host-port', String(driverPort)];
}

async function hierarchy(args) {
  const onAndroid = args.includes('--android');
  const device = maestroDevice(args);
  await clearDriver(onAndroid, device);
  const ok = run(
    maestroBin() ?? 'maestro',
    [...maestroTarget(device, onAndroid, CONFIG.driverPort), 'hierarchy'],
    {
      cwd: qaWorktree(),
      optional: true,
      env: maestroEnv(onAndroid),
    },
  );
  if (!ok) process.exitCode = 1;
}

async function maestro(args) {
  const root = qaWorktree();
  const onAndroid = args.includes('--android');
  const [flow, ...vars] = args.filter((a) => !a.startsWith('--'));
  if (!flow) throw new Error('which flow? `maestro sign-in EMAIL=… PASSWORD=…`');
  checkOrientation(parseVars(vars));
  const device = maestroDevice(args);

  const env = [...Object.entries(flowUrls(CONFIG.urls)).map(([k, v]) => `${k}=${v}`), ...vars];
  const apiState = composeApi(root, onAndroid);
  // A run killed while its flow held the API or the database left them held.
  await apiState.db('up');
  await apiState.move('up');
  const helper = await aloneHelper({ apiState, vars: parseVars(vars), device, onAndroid });
  env.push(`HELPER_URL=http://127.0.0.1:${CONFIG.helperPort}`);
  const out = join(root, '.qa', flow);
  spawnSync('rm', ['-rf', out]);
  mkdirSync(out, { recursive: true });

  const flows = join(root, onAndroid ? '.qa/.maestro-android' : '.qa/.maestro');
  aloneFlows(join(root, 'apps/mobile/.maestro'), flows, {
    catalogues: catalogues(root),
    email: vars.find((v) => v.startsWith('EMAIL='))?.slice('EMAIL='.length),
    onAndroid,
  });
  const file = join(flows, `${flow}.yaml`);
  await clearDriver(onAndroid, device);
  if (onAndroid) warnUnauthorized(androidTools());
  // An emulator that went offline comes back with only the API port reversed.
  if (onAndroid) await reversePorts(androidTools());

  const tools = onAndroid ? androidTools() : null;
  const lost = new AbortController();
  const stopKeeping = keepEmulatorReachable(tools, onAndroid, { lost: (why) => lost.abort(why) });
  const ok = await runAsync(
    maestroBin() ?? 'maestro',
    [
      ...maestroTarget(device, onAndroid, CONFIG.driverPort),
      'test',
      '--debug-output',
      out,
      ...env.flatMap((e) => ['-e', e]),
      file,
    ],
    {
      cwd: root,
      env: maestroEnv(onAndroid),
      timeoutMs: maestroBudgetMs(1, driverStartupMs(onAndroid, remoteHost(), process.env)),
      signal: lost.signal,
    },
  );
  stopKeeping();
  await helper.close();
  spawnSync('sh', ['-c', `find "${out}" -mindepth 2 -name '*.png' -exec cp {} "${out}/" \\;`]);
  trimMaestroLogs(out, { failed: !ok });
  console.log(`\nEvidence in ${out}`);
  if (!ok) process.exitCode = 1;
}

export const KEPT_LOG_BYTES = 5 * 1024 * 1024;

// Maestro's debug logs run to hundreds of MB a run (sc-63635, sc-64887). A failed run keeps the
// newest of each kind, its tail.
export const MAESTRO_LOGS = [
  'maestro.log',
  'device-simulator.log',
  'device-logcat.txt',
  'device-xctest.log',
  /^xctest_runner_.*\.log$/,
];

const logKind = (name) =>
  MAESTRO_LOGS.find((kind) => (typeof kind === 'string' ? kind === name : kind.test(name)));

export function trimMaestroLogs(out, { since = 0, failed = false } = {}) {
  if (!existsSync(out)) return;
  const logs = readdirSync(out, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && logKind(entry.name))
    .map((entry) => join(entry.parentPath, entry.name))
    .map((path) => ({ path, kind: logKind(basename(path)), stat: statSync(path) }))
    .filter((log) => log.stat.mtimeMs >= since)
    .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs);
  const kept = new Map();
  for (const log of logs) {
    if (failed && !kept.has(log.kind)) kept.set(log.kind, log);
    else rmSync(log.path, { force: true });
  }
  for (const log of kept.values()) keepTail(log);
}

function keepTail({ path, stat }) {
  if (stat.size <= KEPT_LOG_BYTES) return;
  const tail = Buffer.alloc(KEPT_LOG_BYTES);
  const fd = openSync(path, 'r');
  try {
    readSync(fd, tail, 0, KEPT_LOG_BYTES, stat.size - KEPT_LOG_BYTES);
  } finally {
    closeSync(fd);
  }
  writeFileSync(path, tail);
}

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export const STEP_MS = 30_000;

// RFC 6238 as the API reads it: SHA-1, six digits, 30-second steps.
export function totp(secret, step) {
  const bits = [...secret.toUpperCase().replace(/[\s=]/g, '')]
    .map((char) => {
      const at = BASE32.indexOf(char);
      if (at === -1) throw new Error('a two-factor secret is base32');
      return at.toString(2).padStart(5, '0');
    })
    .join('');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', key).update(counter).digest();
  const offset = mac[mac.length - 1] & 0xf;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

// The API refuses a code at or before the last step it accepted, so each code is a step past it.
export function codeStep(now, last) {
  const current = Math.floor(now / STEP_MS);
  const step = last == null ? current : Math.max(current, last + 1);
  return { step, waitMs: Math.max(0, step * STEP_MS - now) };
}

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The app draws an address with a zero-width space after its @ so it can wrap (breakableEmail).
const filledPattern = (name, value) =>
  name === 'email' ? escapeRegex(value).replace('@', '@\\u200B?') : escapeRegex(value);

// `{{t:key}}` is the batch language's string and `{{t:any:key}}` any language's, as a Maestro
// regex inside single quotes. `|email` fills the account's address in; any other value is `.*`.
export function localise(flow, catalogues, language, values = {}) {
  return flow.replace(/\{\{t:(any:)?([\w.]+)((?:\|\w+)*)\}\}/g, (_, any, key, given) => {
    const filled = given.split('|').filter(Boolean);
    const languages = any || language === 'any' ? Object.keys(catalogues) : [language];
    const patterns = languages.map((code) => {
      const text = key.split('.').reduce((node, part) => node?.[part], catalogues[code]);
      if (typeof text !== 'string') throw new Error(`no ${key} in the ${code} catalogue`);
      return text
        .split(/(\{\{\w+\}\})/)
        .map((part) => {
          const name = /^\{\{(\w+)\}\}$/.exec(part)?.[1];
          if (name === undefined) return escapeRegex(part);
          return filled.includes(name) && values[name] != null
            ? filledPattern(name, values[name])
            : '.*';
        })
        .join('');
    });
    const unique = [...new Set(patterns)];
    const pattern = unique.length === 1 ? unique[0] : `(?:${unique.join('|')})`;
    return pattern.replaceAll("'", "''");
  });
}

export const checkId = (check, language) => (language === 'any' ? check : `${check}.${language}`);

// A check named twice in one batch runs twice, and each run passes or fails under its own id.
export const runId = ({ check, language, repeat = 1 }) =>
  repeat === 1 ? checkId(check, language) : `${checkId(check, language)}.run${repeat}`;

const helperStep = (ask, file) =>
  ['- runScript:', `    file: ${file}`, '    env:', `      ASK: '${ask}'`, ''].join('\n');

const prefixShots = (flow, id) =>
  flow.replace(/^(\s*-\s*takeScreenshot:\s*)(['"]?)([^'"\s]+)\2\s*$/gm, `$1${id}-$3`);

export function batchCheck(flow, check, language, { reset, repeat = 1, hideKeys = false }) {
  const at = flow.indexOf('\n---\n');
  if (at === -1) throw new Error(`${check}: no --- between its config and its commands`);
  const id = runId({ check, language, repeat });
  const commands = prefixShots(flow.slice(at + 5), id).trimEnd();
  return [
    flow.slice(0, at + 5),
    helperStep(`/started?check=${encodeURIComponent(id)}`, '../batch/helper.js'),
    reset ? '- runFlow: ../batch/reset.yaml\n' : '',
    hideKeys ? helperStep('/hide-keys', '../batch/helper.js') : '',
    `${commands}\n`,
    helperStep(`/passed?check=${encodeURIComponent(id)}`, '../batch/helper.js'),
  ].join('');
}

export const batchRuns = (checks, languages) =>
  languages.flatMap((language) =>
    checks.map((check, index) => ({
      check,
      language,
      repeat: checks.slice(0, index + 1).filter((named) => named === check).length,
    })),
  );

export function batchFlow({ checks, languages, cold, runs = batchRuns(checks, languages) }) {
  const lines = [`appId: ${EXPO_GO}`, '---', '- launchApp:', `    appId: ${EXPO_GO}`];
  lines.push(`    stopApp: ${cold ? 'true' : 'false'}`);
  if (cold) {
    // An earlier run left on its side hides Sign out in Settings, so it is put upright first.
    lines.push('- setOrientation: PORTRAIT', helperStep('/portrait', 'batch/helper.js').trimEnd());
    lines.push('- runFlow: batch/sign-out.yaml');
  } else lines.push(helperStep('/reload', 'batch/helper.js').trimEnd());
  lines.push('- runFlow: batch/session.yaml');
  runs.forEach((run, index) => {
    if (index > 0 && run.language !== runs[index - 1].language)
      lines.push(helperStep(`/language?to=${run.language}`, 'batch/helper.js').trimEnd());
    lines.push('- runFlow:', `    file: _checks/${runId(run)}.yaml`, '    optional: true');
  });
  return `${lines.join('\n')}\n`;
}

// A flow run alone has no batch language, so every `{{t:…}}` in it matches any language.
export function aloneFlows(source, target, { catalogues, email, onAndroid, skipChecks = false }) {
  if (onAndroid) androidFlows(source, target);
  else {
    rmSync(target, { recursive: true, force: true });
    cpSync(source, target, { recursive: true });
  }
  for (const entry of readdirSync(target, { recursive: true })) {
    if (!/\.ya?ml$/.test(entry) || (skipChecks && entry.startsWith('checks'))) continue;
    const path = join(target, entry);
    writeFileSync(path, localise(readFileSync(path, 'utf8'), catalogues, 'any', { email }));
  }
}

// A screenshot is taken on a screen the check has shown to be there. The step before it, with
// waitForAnimationToEnd and other screenshots skipped over, must be an extendedWaitUntil or an
// assert*; a check whose screenshot follows anything else is refused (sc-108268).
export function bareScreenshots(flow) {
  const bare = [];
  let guard = null;
  flow.split('\n').forEach((line, index) => {
    const step = /^\s*-\s*(\w+)/.exec(line)?.[1];
    if (step === undefined || step === 'waitForAnimationToEnd') return;
    if (step === 'takeScreenshot') {
      if (!/^(extendedWaitUntil|assert\w*)$/.test(guard ?? '')) bare.push(index + 1);
      return;
    }
    guard = step;
  });
  return bare;
}

// Checks written before the rule are named in screenshot-baseline.txt, one per line, and pass.
export function refuseBareScreenshots(source, name, flow) {
  const file = join(source, 'screenshot-baseline.txt');
  const known = existsSync(file) ? readFileSync(file, 'utf8').split('\n') : [];
  const bare = bareScreenshots(flow);
  if (bare.length === 0 || known.includes(name)) return;
  throw new Error(
    `${name}: takeScreenshot with no extendedWaitUntil or assert before it, on line ${bare.join(', ')}. ` +
      'Put an extendedWaitUntil or an assert on what the screen shows before it (.maestro/README.md).',
  );
}

// A check's words match the batch's language only through `{{t:key}}`. A matcher written in
// English that reads one of the app's strings, and not its es, fr or pt string, is refused
// with the key to use (sc-134137).
const MATCHER =
  /^\s*-?\s*(?:visible|notVisible|text|assertVisible|assertNotVisible|tapOn|doubleTapOn|longPressOn):[ \t]*(?:'((?:[^']|'')*)'|"((?:[^"\\]|\\.)*)"|([^'"\s#{[][^#\n]*?))\s*$/;

const INLINE_MATCHER =
  /[{,]\s*(?:visible|notVisible|text)\s*:[ \t]*(?:'((?:[^']|'')*)'|"((?:[^"\\]|\\.)*)"|([^'"\s,}{#][^,}#\n]*?))\s*(?=[,}])/g;

const matcherValues = (line) => {
  const match = MATCHER.exec(line);
  if (match) return [match[1]?.replaceAll("''", "'") ?? match[2] ?? match[3]];
  return [...line.matchAll(INLINE_MATCHER)].map(
    (inline) => inline[1]?.replaceAll("''", "'") ?? inline[2] ?? inline[3],
  );
};

const leaves = (node, path = []) =>
  typeof node === 'string'
    ? [[path.join('.'), node]]
    : node && typeof node === 'object'
      ? Object.entries(node).flatMap(([key, value]) => leaves(value, [...path, key]))
      : [];

const LEAVES = new WeakMap();

const sampled = (text) => text.replace(/\{\{[^}]*\}\}/g, '1');

export function englishMatchers(flow, catalogues) {
  const { en, ...others } = catalogues;
  if (!en || Object.keys(others).length === 0) return [];
  if (!LEAVES.has(en)) LEAVES.set(en, leaves(en));
  const strings = LEAVES.get(en);
  const found = [];
  flow.split('\n').forEach((line, index) => {
    for (const value of matcherValues(line)) {
      if (!value || value.includes('{{') || value.includes('${')) continue;
      let pattern;
      try {
        pattern = new RegExp(`^(?:${value})$`, 's');
      } catch {
        continue;
      }
      const key = strings.find(
        ([name, text]) =>
          pattern.test(sampled(text)) &&
          Object.values(others).some((catalogue) => {
            const other = name.split('.').reduce((node, part) => node?.[part], catalogue);
            return typeof other === 'string' && !pattern.test(sampled(other));
          }),
      )?.[0];
      if (key && !found.some((hit) => hit.line === index + 1 && hit.key === key)) {
        found.push({ line: index + 1, key });
      }
    }
  });
  return found;
}

// Checks written before the rule are named in english-baseline.txt, one per line, and pass.
export function refuseEnglishMatchers(source, name, flow, catalogues) {
  const file = join(source, 'english-baseline.txt');
  const known = existsSync(file) ? readFileSync(file, 'utf8').split('\n') : [];
  const found = englishMatchers(flow, catalogues);
  if (found.length === 0 || known.includes(name)) return;
  throw new Error(
    `${name}: text in English, which a batch in another language never shows: ` +
      found.map(({ line, key }) => `line ${line} ({{t:${key}}})`).join(', ') +
      '. Write it as {{t:key}}, or in all four languages where the string has a formatted ' +
      'placeholder (.maestro/README.md).',
  );
}

export function composeBatch(
  source,
  target,
  { checks, languages, cold, catalogues, email, onAndroid, keyTo },
) {
  const finish = (flow) => (onAndroid ? forAndroid(flow) : flow);
  aloneFlows(source, target, { catalogues, email, onAndroid, skipChecks: true });
  mkdirSync(join(target, '_checks'));
  cpSync(join(source, 'checks'), join(target, '_checks'), {
    recursive: true,
    filter: (path) => statSync(path).isDirectory() || !/\.ya?ml$/.test(path),
  });
  const subFlows = (flow, language, caller, chain, dir = '') =>
    flow.replace(
      /^(\s*(?:-\s*runFlow:\s*\{[^\n]*?\bfile|-\s*runFlow|file):\s*)(['"]?)([\w./-]+)\.ya?ml\2(?=\s*$|\s*[,}])/gm,
      (line, key, quote, ref) => {
        const name = posix.relative('checks', posix.join('checks', dir, ref));
        if (name.startsWith('../') || !existsSync(join(source, 'checks', `${name}.yaml`)))
          return line;
        if (chain.includes(name))
          throw new Error(`${[...chain, name].join(' → ')}: a check runs itself`);
        const id = `${caller}.${name.replaceAll('/', '.')}`;
        const file = posix.join(posix.dirname(name), `${id}.flow.yaml`);
        const path = join(target, '_checks', file);
        if (!existsSync(path)) {
          const sub = readFileSync(join(source, 'checks', `${name}.yaml`), 'utf8');
          refuseBareScreenshots(source, name, sub);
          refuseEnglishMatchers(source, name, sub, catalogues);
          mkdirSync(dirname(path), { recursive: true });
          writeFileSync(
            path,
            finish(
              prefixShots(
                subFlows(
                  localise(sub, catalogues, language, { email }),
                  language,
                  id,
                  [...chain, name],
                  posix.dirname(name),
                ),
                id,
              ),
            ),
          );
        }
        return `${key}${posix.relative(dir, file)}`;
      },
    );
  for (const check of new Set(checks)) {
    const flow = readFileSync(join(source, 'checks', `${check}.yaml`), 'utf8');
    refuseBareScreenshots(source, check, flow);
    refuseEnglishMatchers(source, check, flow, catalogues);
  }
  for (const run of batchRuns(checks, languages)) {
    const { check, language, repeat } = run;
    const id = runId(run);
    const flow = subFlows(
      localise(
        readFileSync(join(source, 'checks', `${check}.yaml`), 'utf8'),
        catalogues,
        language,
        {
          email,
        },
      ),
      language,
      id,
      [check],
    );
    writeFileSync(
      join(target, '_checks', `${id}.yaml`),
      finish(
        batchCheck(flow, check, language, {
          reset: !cold,
          repeat,
          hideKeys: onAndroid && keyTo === 'off',
        }),
      ),
    );
    if (cold) {
      writeFileSync(join(target, `_cold.${id}.yaml`), finish(batchFlow({ runs: [run], cold })));
    }
  }
  if (!cold) writeFileSync(join(target, '_batch.yaml'), finish(batchFlow({ checks, languages })));
}

const isVar = (arg) => /^[A-Z][A-Z0-9_]*=/.test(arg);

export function parseVars(args) {
  return Object.fromEntries(
    args
      .filter(isVar)
      .map((arg) => [arg.slice(0, arg.indexOf('=')), arg.slice(arg.indexOf('=') + 1)]),
  );
}

const ORIENTATIONS = ['PORTRAIT', 'LANDSCAPE_LEFT', 'LANDSCAPE_RIGHT', 'UPSIDE_DOWN'];

// Maestro fails a bare LANDSCAPE only when it reaches setOrientation, deep in a batch (sc-85143).
// A lowercase ORIENT is a flow's own label for its screenshots, and passes.
export function checkOrientation({ ORIENT: orient }) {
  if (orient == null || orient !== orient.toUpperCase() || ORIENTATIONS.includes(orient)) return;
  throw new Error(`ORIENT=${orient} is no Maestro orientation: use ${ORIENTATIONS.join(', ')}`);
}

export function checkKeyTo({ KEYTO: keyTo }) {
  if (keyTo == null || keyTo === 'off' || keyTo === 'on') return;
  throw new Error(`KEYTO=${keyTo} is neither off nor on`);
}

export function parseBatch(args) {
  const positional = [];
  let languages = ['any'];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--lang') languages = (args[++i] ?? '').split(',').filter(Boolean);
    else if (arg.startsWith('--')) continue;
    else if (!isVar(arg)) positional.push(arg);
  }
  const [name, ...checks] = positional;
  if (!name || checks.length === 0 || languages.length === 0) {
    throw new Error(
      'which batch? `batch <name> <check>… EMAIL=… PASSWORD=… [SSO=true] [KEYTO=off] [--lang en,es] [--cold]`',
    );
  }
  const vars = parseVars(args);
  checkOrientation(vars);
  checkKeyTo(vars);
  return { name, checks, languages, vars, cold: args.includes('--cold') };
}

async function api(path, { method = 'POST', body, token } = {}) {
  const response = await fetch(`${CONFIG.urls.api}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'Soirely-QA/1.0 (scripts/qa-env.mjs)',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const answer = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(
      `${path} answered ${response.status}: ${answer?.detail ?? answer?.title ?? response.statusText}`,
    );
    error.status = response.status;
    throw error;
  }
  return answer;
}

// Founding accepts the Terms in force, so a request sends the date the app would (sc-150522).
async function termsAccepted() {
  const terms = await api('/api/terms', { method: 'GET' });
  return terms ? { termsAccepted: terms.effectiveOn } : {};
}

// Kept across runs: five batches in a row are five processes, and each must use a later step.
function usedSteps() {
  const file = join(qaWorktree(), '.qa/two-factor-steps.json');
  return { file, used: existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {} };
}

async function nextCode(email, secret) {
  const { waitMs } = codeStep(Date.now(), usedSteps().used[email]);
  await pause(waitMs);
  const { file, used } = usedSteps();
  const { step } = codeStep(Date.now(), used[email]);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ ...used, [email]: step }, null, 2));
  return totp(secret, step);
}

// The web has no batch to type a code into, so a tester signs in there with this one.
export function parseCode(args) {
  const { EMAIL: email, TOTP_SECRET: secret } = parseVars(args);
  if (!email || !secret) throw new Error('whose code? EMAIL=… TOTP_SECRET=…, from `account`');
  totp(secret, 0);
  return { email, secret };
}

async function code(args) {
  const { email, secret } = parseCode(args);
  const value = await nextCode(email, secret);
  const left = Math.round((STEP_MS - (Date.now() % STEP_MS)) / 1000);
  process.stderr.write(`valid for about ${left}s; batches for ${email} skip past it\n`);
  console.log(value);
}

// The local WhatsApp mock answers each send with a message id of its own and Meta's webhook is not running
// here, so a code falls back to SMS after 30 s. This is Meta's "delivered" report, signed as Meta
// signs it, so a tester can keep a code on WhatsApp the way production does (sc-99215).
export function deliveredReport(messageId, status = 'delivered') {
  return JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'development',
        changes: [{ field: 'messages', value: { statuses: [{ id: messageId, status }] } }],
      },
    ],
  });
}

export const NEWEST_WHATSAPP_MESSAGE_SQL = `SELECT whats_app_message_id FROM verification_challenges
  WHERE whats_app_message_id IS NOT NULL ORDER BY created_at DESC LIMIT 1`;

function newestWhatsAppMessageId(root) {
  const id = stackSql(root, NEWEST_WHATSAPP_MESSAGE_SQL);
  if (!id) throw new Error('no code has gone by WhatsApp on this stack: send one, or pass ID=…');
  return id;
}

async function whatsappDelivered(args) {
  const { ID: given, STATUS: status = 'delivered' } = parseVars(args);
  const id = given ?? newestWhatsAppMessageId(qaWorktree());
  const secret = process.env.WHATSAPP_APP_SECRET ?? 'development-app-secret';
  const body = deliveredReport(id, status);
  const response = await fetch(`${CONFIG.urls.api}/api/webhooks/whatsapp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Hub-Signature-256': `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`,
    },
    body,
  });
  if (!response.ok) throw new Error(`the webhook answered ${response.status}`);
  console.log(`Reported ${id} ${status}: its code stays on WhatsApp.`);
}

// No provider runs on a QA stack, so a sent email never hears it was delivered, and no guest's reply
// arrives. These are SES's own events, posted as SNS posts them and signed with the key a local
// stack's API trusts (sc-184098, sc-218916).
const SNS_CERTIFICATE =
  'https://sns.eu-west-1.amazonaws.com/SimpleNotificationService-00000000000000000000000000000000.pem';

const MAIL_EVENTS = {
  delivered: () => ({ eventType: 'Delivery', delivery: { smtpResponse: '250 ok' } }),
  bounced: () => ({ eventType: 'Bounce', bounce: bounceOf('General') }),
  complained: () => ({ eventType: 'Complaint', complaint: { complaintFeedbackType: 'abuse' } }),
  blocked: () => ({ eventType: 'Bounce', bounce: bounceOf('Suppressed') }),
};

const bounceOf = (bounceSubType) => ({
  bounceType: 'Permanent',
  bounceSubType,
  bouncedRecipients: [{ status: '5.1.1' }],
});

export function snsPost(message, topic, key) {
  const fields = {
    Message: JSON.stringify(message),
    MessageId: randomUUID(),
    Timestamp: new Date().toISOString(),
    TopicArn: `arn:aws:sns:eu-west-1:000000000000:${topic}`,
    Type: 'Notification',
  };
  const signed = Object.entries(fields)
    .map(([name, value]) => `${name}\n${value}\n`)
    .join('');
  return JSON.stringify({
    ...fields,
    SignatureVersion: '2',
    Signature: createSign('RSA-SHA256').update(signed).sign(key, 'base64'),
    SigningCertURL: SNS_CERTIFICATE,
  });
}

export function mailEvent(event, { delivery, address }) {
  if (!Object.hasOwn(MAIL_EVENTS, event))
    throw new Error(`EVENT=${event} is none of ${Object.keys(MAIL_EVENTS).join(', ')}`);
  return {
    ...MAIL_EVENTS[event](),
    mail: {
      destination: [address],
      tags: { delivery: [delivery] },
    },
  };
}

export function mailReceived({ from, to, text, id, spam }) {
  const raw = [
    `From: ${from}`,
    `To: ${to}`,
    'Subject: Re: The event',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(text).toString('base64'),
  ].join('\r\n');
  return {
    notificationType: 'Received',
    mail: { messageId: id },
    receipt: {
      recipients: [to],
      spamVerdict: { status: spam },
      virusVerdict: { status: 'PASS' },
      action: { type: 'SNS', encoding: 'BASE64' },
    },
    content: Buffer.from(raw).toString('base64'),
  };
}

export function reportableEmailsSql(message, event = 'delivered') {
  if (message !== undefined && !UUID.test(message)) throw new Error(`MESSAGE=${message} is no id`);
  return `SELECT d.id, COALESCE(d.address, '')
  FROM notification_deliveries d
  WHERE d.channel = 'email' AND d.status = 'sent'${
    event === 'delivered' ? ' AND d.provider_report IS NULL' : ''
  }${message ? ` AND d.source_id = '${message}'` : ''} ORDER BY d.created_at`;
}

async function postMail(path, message, topic) {
  const key = readFileSync(join(qaWorktree(), 'services/api/config/sns-stand-in/key.pem'), 'utf8');
  const response = await fetch(`${CONFIG.urls.api}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain; charset=UTF-8' },
    body: snsPost(message, topic, key),
  });
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
}

async function mailDelivered(args) {
  const { MESSAGE: message, EVENT: event = 'delivered', ADDRESS: given } = parseVars(args);
  if (event !== 'delivered' && !message) throw new Error(`EVENT=${event} needs MESSAGE=<id>`);
  const rows = lines(stackSql(qaWorktree(), reportableEmailsSql(message, event)));
  if (rows.length === 0) {
    console.log(`No sent email is waiting on a report${message ? ` for ${message}` : ''}.`);
    return;
  }
  for (const row of rows) {
    const [delivery, kept] = row.split('|');
    const address = kept || given || (event === 'delivered' ? 'unknown@example.test' : '');
    if (!address) throw new Error(`${delivery} kept no address: pass ADDRESS=<where it went>`);
    await postMail('/api/webhooks/mail', mailEvent(event, { delivery, address }), 'mail-events');
  }
  console.log(`Reported ${rows.length} email${rows.length === 1 ? '' : 's'} ${event}.`);
}

async function mailReply(args) {
  const { TO: to, FROM: from, TEXT: text, ID: id, SPAM: spam = 'PASS' } = parseVars(args);
  if (!to || !from || !text)
    throw new Error("mail-reply needs TO=<the notice's Reply-To> FROM=<the guest> TEXT=<words>");
  const received = mailReceived({ from, to, text, id: id ?? randomUUID(), spam });
  await postMail('/api/webhooks/mail/inbound', received, 'mail-inbound');
  console.log(`Handed over the reply ${received.mail.messageId}: pass it as ID to replay it.`);
}

async function signIn(email, password, secret) {
  const answer = await api('/api/auth/login', { body: { email, password } });
  if (typeof answer.twoFactorChallenge !== 'string') return answer;
  if (!secret) throw new Error(`${email} has two-factor on: pass TOTP_SECRET=…`);
  const code = await nextCode(email, secret);
  return api('/api/auth/two-factor/verify', {
    body: { challenge: answer.twoFactorChallenge, code },
  });
}

// A cold batch outlives an access token: a 401 renews the session and asks once more (sc-17974).
export function renewingSession({ open, refresh }) {
  let current = null;
  // A failed sign-in is not kept, so the next call tries again rather than rethrowing it.
  const keep = (session) => {
    const kept = session.catch((error) => {
      if (current === kept) current = null;
      throw error;
    });
    return kept;
  };
  return async (request) => {
    current ??= keep(open());
    const held = current;
    const { accessToken } = await held;
    try {
      return await request(accessToken);
    } catch (error) {
      if (error.status !== 401) throw error;
      // A refresh token presented twice ends the whole session, so callers share one renewal.
      if (current === null) current = keep(open());
      else if (current === held)
        current = keep(held.then(({ refreshToken }) => refresh(refreshToken)).catch(open));
      return request((await current).accessToken);
    }
  };
}

function apiSession(email, password, secret) {
  const session = renewingSession({
    open: () => signIn(email, password, secret),
    refresh: (refreshToken) => api('/api/auth/refresh', { body: { refreshToken } }),
  });
  return (path, options) => session((token) => api(path, { ...options, token }));
}

export const MEMBERSHIP_CHANGES = [
  'join',
  'alone',
  'pause',
  'suspend',
  'remove',
  'delete',
  'clear',
];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const SERVICE_CHANGES = ['reset', 'draft', 'unstart', 'end', 'fire', 'toserve'];
// Changes that go in while the API is held, so a kept step meets them when it comes back.
export const SERVICE_CHANGES_HELD = ['toserve'];

// The service state a refusal check sets behind the open screen, one statement each.
export function serviceStatement({ change, event, course = '', table = '', guest = '' }) {
  if (!SERVICE_CHANGES.includes(change))
    throw new Error(`no service change ${change}: ${SERVICE_CHANGES.join(', ')}`);
  if (!UUID.test(event)) throw new Error(`whose service? /service?event=<id> gave ${event}`);
  if (change === 'fire' && !(UUID.test(course) && UUID.test(table)))
    throw new Error(`fire which course at which table? gave ${course} and ${table}`);
  if (change === 'toserve' && !UUID.test(guest))
    throw new Error(`whose plate? /service?change=toserve&guest=<id> gave ${guest}`);
  return {
    reset: `UPDATE events SET status = 'live' WHERE id = '${event}'; DELETE FROM service_firings WHERE event_id = '${event}'; DELETE FROM service_runs WHERE event_id = '${event}'; UPDATE menu_courses SET suggest_at = 80 WHERE event_id = '${event}'`,
    draft: `UPDATE events SET status = 'draft' WHERE id = '${event}'`,
    unstart: `DELETE FROM service_runs WHERE event_id = '${event}'`,
    end: `UPDATE service_runs SET ended_at = now() - interval '1 minute' WHERE event_id = '${event}'`,
    fire: `INSERT INTO service_firings (id, event_id, course_id, table_key, fired_at) VALUES (gen_random_uuid(), '${event}', '${course}', 'table:${table}', now())`,
    toserve: `UPDATE service_plates SET stage = 'toServe', tray_id = NULL, marks = '[]', marked_at = '{}', to_follow = '[]' WHERE event_id = '${event}' AND guest_id = '${guest}'`,
  }[change];
}

// A colleague with the seating plan open (sc-133063): a second account, made a member of the
// event's organisation, holds a hub line on the plan's topic, which the hub lists, and says it is
// here every beat. `gone` closes the line and takes the membership away again.
export const COLLEAGUE_BEAT_MS = 5_000;

export function colleagueOnPlan({ member, colleague, hub, open, every }) {
  let held = null;
  const leave = async () => {
    if (held === null) return;
    const { stop, org, email } = held;
    held = null;
    stop();
    const { members } = await member(`/api/orgs/${org}/members`, { method: 'GET' });
    const mine = members.find((m) => m.user.email === email)?.id;
    if (mine) await member(`/api/orgs/${org}/members/${mine}`, { method: 'DELETE' });
  };
  return {
    here: async (event) => {
      if (!UUID.test(event)) throw new Error(`on whose plan? /colleague?event=<id> gave ${event}`);
      await leave();
      const {
        event: { organisationId: org },
      } = await member(`/api/events/${event}`, { method: 'GET' });
      const { email, session } = await colleague();
      const { members } = await member(`/api/orgs/${org}/members`, { method: 'GET' });
      if (!members.some((m) => m.user.email === email)) {
        await inviteAndAccept({ inviter: member, org, seededAs: 'administrator', email, session });
      }
      const { token } = await session(`/api/events/${event}/seating-plan/subscriptions`, {});
      const close = open(`${hub}?topic=${encodeURIComponent(`events/${event}/seating`)}`, token);
      const beat = () =>
        session(`/api/events/${event}/seating-plan/here`, {}).catch(() => undefined);
      await beat();
      const stopBeating = every(COLLEAGUE_BEAT_MS, beat);
      held = {
        org,
        email,
        stop: () => {
          stopBeating();
          close();
        },
      };
      const { id: userId } = await session('/api/auth/me', { method: 'GET' });
      return { colleague: email, userId };
    },
    gone: async () => {
      await leave();
      return { colleague: 'gone' };
    },
  };
}

// The hub's answer is read and dropped: the line only has to stay open to be listed.
function openHubLine(url, token) {
  const stop = new AbortController();
  fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: stop.signal })
    .then(async (response) => {
      const reader = response.body?.getReader();
      while (reader && !(await reader.read()).done);
    })
    .catch(() => undefined);
  return () => stop.abort();
}

// Owners are registered as few as possible: sign-ups are limited to ten an hour per address.
// `alone` joins a second account instead, one in no other organisation, that the check signs in as.
export function membershipChanges({
  email,
  member,
  ownerOf,
  sql,
  alone,
  terms = async () => ({}),
}) {
  let owning = null;
  let away = false;
  const newOwner = (fresh = false) =>
    (owning = ownerOf({ fresh }).catch((error) => {
      owning = null;
      throw error;
    }));
  // Each owner may make five organisations an hour, so a refused one hands over to a new owner.
  const create = async (name) => {
    const body = { name, countryCode: 'GB', timezone: 'Europe/London', ...(await terms()) };
    const owner = await (owning ?? newOwner());
    try {
      return { owner, ...(await owner('/api/orgs', { body })) };
    } catch (error) {
      if (error.status !== 429) throw error;
      const next = await newOwner(true);
      return { owner: next, ...(await next('/api/orgs', { body })) };
    }
  };
  const joined = new Map();
  const find = (name) => {
    const org = joined.get(name);
    if (!org)
      throw new Error(`${name} was not joined in this batch: /membership?change=join first`);
    return org;
  };
  const membershipIn = async ({ id, owner, as }) => {
    const { members } = await owner(`/api/orgs/${id}/members`, { method: 'GET' });
    const mine = members.find((m) => m.user.email === as)?.id;
    if (!UUID.test(mine ?? '')) throw new Error(`${as} holds no membership in ${id}`);
    return mine;
  };
  // Or a name joined again would show twice in the switcher.
  const enrol = async (name, as, session) => {
    if (joined.has(name)) await changes.delete(name);
    const {
      owner,
      organisation: { id },
    } = await create(name);
    // A seeded member reads no events, so it would have no Events or Calendar to move to.
    await inviteAndAccept({
      inviter: owner,
      org: id,
      seededAs: 'administrator',
      email: as,
      session,
    });
    joined.set(name, { id, owner, as });
    return { id };
  };
  let lone = null;
  const changes = {
    join: (name) => enrol(name, email, member),
    alone: async (name) => {
      if (!alone) throw new Error('this batch has no second account to join alone');
      lone ??= alone().catch((error) => {
        lone = null;
        throw new Error(`no account in no organisation: ${error.message}`);
      });
      const { email: as, password, session } = await lone;
      away = true;
      return { ...(await enrol(name, as, session)), email: as, password };
    },
    pause: async (name) => {
      const org = find(name);
      await sql(domainPause(await membershipIn(org), org.as));
    },
    suspend: async (name) => {
      const org = find(name);
      await org.owner(`/api/orgs/${org.id}/members/${await membershipIn(org)}/suspend`, {});
    },
    remove: async (name) => {
      const org = find(name);
      await org.owner(`/api/orgs/${org.id}/members/${await membershipIn(org)}`, {
        method: 'DELETE',
      });
    },
    delete: async (name) => {
      const { id, owner } = find(name);
      await owner(`/api/orgs/${id}`, { method: 'DELETE', body: { name } });
      joined.delete(name);
    },
  };
  // Access paused has no way out, so a batch deletes what it joined before each check and after.
  // Away says the second account may still be signed in on the phone.
  const clear = async () => {
    for (const name of [...joined.keys()]) await changes.delete(name);
    const wasAway = away;
    away = false;
    return { membership: 'clear', ...(wasAway && { away: true }) };
  };
  return async (change, name) => {
    if (!MEMBERSHIP_CHANGES.includes(change)) {
      throw new Error(`no membership change ${change}: ${MEMBERSHIP_CHANGES.join(', ')}`);
    }
    if (change === 'clear') return clear();
    if (!name) throw new Error(`${change} in which organisation? /membership?change=…&org=…`);
    return { membership: change, org: name, ...(await changes[change](name)) };
  };
}

// The API has no route to pause through a domain; this is what DomainSuspender writes.
export function domainPause(membershipId, email) {
  if (!UUID.test(membershipId)) throw new Error(`not a membership id: ${membershipId}`);
  const domain = email.split('@')[1];
  if (!/^[a-z0-9.-]+$/i.test(domain ?? '')) throw new Error(`no domain in ${email}`);
  return `UPDATE memberships SET status = 'suspended', suspension = 'domain_closed', domain = '${domain.toLowerCase()}', suspended_at = now(), removes_at = now() + interval '30 days' WHERE id = '${membershipId}'`;
}

async function reloadApp() {
  const Socket = globalThis.WebSocket ?? (await import('ws')).WebSocket;
  return new Promise((done, failed) => {
    const socket = new Socket(`ws://127.0.0.1:${CONFIG.ports.METRO_PORT}/message`);
    socket.onopen = () => {
      socket.send(JSON.stringify({ version: 2, method: 'reload' }));
      socket.close();
      done();
    };
    socket.onerror = () => failed(new Error(`no bundler on ${CONFIG.ports.METRO_PORT} to reload`));
  });
}

// The epoch second of the app's last start in `adb logcat -v epoch`, 0 before its first.
export function lastBundleRun(logcat) {
  const runs = [...logcat.matchAll(/^\s*(\d+\.\d+)\s.*ReactNativeJS: Running "main"/gm)];
  return runs.length ? Number(runs[runs.length - 1][1]) : 0;
}

// A link sent while Expo Go still tears the old bundle down loses the new one, and the
// experience stays on Expo Go's spinner (sc-18797), so on Android a reload is over once the
// app runs again. Under the helper's ten seconds; a slower start is reset.yaml's to wait out.
export async function reloadUntilRun({
  reload,
  lastRun,
  wait = pause,
  now = Date.now,
  within = 8000,
  poll = 250,
}) {
  const before = lastRun();
  const deadline = now() + within;
  await reload();
  for (let left = deadline - now(); left > poll; left = deadline - now()) {
    await wait(poll);
    if (lastRun() > before) return true;
  }
  return false;
}

function reloadOnEmulator() {
  const tools = androidTools();
  return reloadUntilRun({
    reload: reloadApp,
    lastRun: () =>
      lastBundleRun(adbOut(tools, ['logcat', '-d', '-v', 'epoch', '-s', 'ReactNativeJS:I']) ?? ''),
  });
}

// Maestro's PORTRAIT is rotation 0, which a landscape-native tablet draws landscape (sc-23471).
export function portraitRotation(wmSize) {
  const size = physicalSize(wmSize);
  if (!size) throw new Error(`no display size in wm size: ${wmSize}`);
  return size.width > size.height ? 1 : 0;
}

// Maestro's LANDSCAPE_LEFT can leave a portrait-native tablet portrait (sc-50565).
export function landscapeRotation(wmSize) {
  return 1 - portraitRotation(wmSize);
}

function turnEmulator(rotationFor) {
  const tools = androidTools();
  const rotation = rotationFor(adbOut(tools, ['shell', 'wm', 'size']));
  for (const [setting, value] of [
    ['accelerometer_rotation', '0'],
    ['user_rotation', String(rotation)],
  ]) {
    if (adbOut(tools, ['shell', 'settings', 'put', 'system', setting, value]) === null)
      throw new Error(`adb could not set ${setting} to ${value}`);
  }
  return rotation;
}

const portraitOnEmulator = () => turnEmulator(portraitRotation);
const landscapeOnEmulator = () => turnEmulator(landscapeRotation);

function pressEnterOnEmulator() {
  if (adbOut(androidTools(), ['shell', 'input', 'keyevent', 'KEYCODE_ENTER']) === null)
    throw new Error('adb could not press Enter');
}

// Dpad Down moves focus to the next field when the caret is already at the end (sc-41359).
function pressEndOnEmulator() {
  if (adbOut(androidTools(), ['shell', 'input', 'keyevent', 'KEYCODE_MOVE_END']) === null)
    throw new Error('adb could not press End');
}

export function keyboardShown(dump) {
  const shown = /\bmInputShown=(true|false)\b/.exec(dump ?? '');
  if (!shown) throw new Error('dumpsys input_method names no mInputShown');
  return shown[1] === 'true';
}

// Back closes a shown keyboard and keeps the screen; with none shown it goes back a screen (sc-186075).
export function hideKeysOnEmulator({ adb = (args) => adbOut(androidTools(), args) } = {}) {
  const dump = adb(['shell', 'dumpsys', 'input_method']);
  if (dump === null) throw new Error('adb could not read the keyboard state');
  if (!keyboardShown(dump)) return false;
  if (adb(['shell', 'input', 'keyevent', 'KEYCODE_BACK']) === null)
    throw new Error('adb could not press Back');
  return true;
}

// Maestro's setClipboard only fills its own memory and pasteText types the text again, over the
// same adb link that doubled it (sc-83909). So the address goes onto the device's clipboard here
// and the paste key goes to the focused field.
const KEYCODE_PASTE = '279';
// API 36 images have no `cmd clipboard`; the address is typed by one adb call per attempt.
// It says so on stderr with exit 0, which a device-side 2>&1 does not always fold into stdout
// (sc-180596), so the host reads both streams instead.
const NO_CLIPBOARD_COMMAND = 'No shell command implementation.';
export const pastable = (text) => /^[\w.+@-]{1,120}$/.test(text ?? '');
export function pasteOnEmulator(text, { adb = (args) => adbSaid(androidTools(), args) } = {}) {
  if (!pastable(text)) throw new Error(`paste what? /paste?text=<an address> gave ${text}`);
  const said = adb(['shell', 'cmd', 'clipboard', 'set-text', `'${text}'`]);
  if (said !== null && said.includes(NO_CLIPBOARD_COMMAND)) {
    adb(['shell', 'input', 'text', `'${text}'`]);
    return true;
  }
  if (said === null || said.trim() !== '')
    throw new Error(`the emulator would not take the clipboard: ${said ?? 'adb failed'}`);
  adb(['shell', 'input', 'keyevent', KEYCODE_PASTE]);
  return true;
}

export function expoGoRunning(launchctlList) {
  return new RegExp(
    `^\\d+\\s+\\S+\\s+UIKitApplication:${EXPO_GO.replaceAll('.', '\\.')}\\[`,
    'm',
  ).test(launchctlList);
}

const IOS_DRIVER = 'dev.mobile.maestro-driver-iosUITests.xctrunner';
const ANDROID_DRIVERS = ['dev.mobile.maestro', 'dev.mobile.maestro.test'];

export function driverPids(launchctlList) {
  const entry = new RegExp(
    `^(\\d+)\\s+\\S+\\s+UIKitApplication:${IOS_DRIVER.replaceAll('.', '\\.')}\\[`,
    'gm',
  );
  return [...launchctlList.matchAll(entry)].map(([, pid]) => Number(pid));
}

// Maestro's xcodebuild outlives the Maestro the watchdog stopped, and holds the simulator's runner.
export function driverBuilds(ps, device) {
  return ps.split('\n').flatMap((line) => {
    const [, pid, command] = line.match(/^\s*(\d+)\s+(.*)$/) ?? [];
    const ours = /\bxcodebuild\b/.test(command) && /maestro-driver/.test(command);
    return ours && command.includes(device) ? [Number(pid)] : [];
  });
}

export const DRIVER_GONE_MS = 30_000;

// A frozen driver outlives the Maestro the watchdog stopped, and the next run waits on it.
// The next Maestro starts only once the old runner and its xcodebuild are gone.
// A batch killed or timed out leaves its driver holding the simulator, and the next one's never
// becomes ready, so a batch starts by stopping whatever an earlier one left.
export function leftDriverSay(device, { runners, builds }) {
  if (!runners.length && !builds.length) return null;
  return `Stopping the Maestro driver an earlier run left on ${device}`;
}

async function stopDriver(device, onAndroid, { leftOver = false } = {}) {
  if (onAndroid) {
    const stopped = ANDROID_DRIVERS.map(
      (id) => adbOut(androidTools(), ['shell', 'am', 'force-stop', id]) !== null,
    );
    if (!stopped.every(Boolean)) console.error(`\nCould not stop Maestro's driver on ${device}`);
    return;
  }
  const left = () => ({
    runners: driverPids(capture('xcrun', ['simctl', 'spawn', device, 'launchctl', 'list']) ?? ''),
    builds: driverBuilds(capture('ps', ['-Ao', 'pid=,command=']) ?? '', device),
  });
  const { runners, builds } = left();
  if (leftOver) {
    const say = leftDriverSay(device, { runners, builds });
    if (!say) return;
    console.log(say);
  } else if (!runners.length) console.error(`\nNo Maestro driver found on ${device} to stop`);
  for (const pid of builds) run('kill', ['-KILL', String(pid)], { optional: true });
  for (const pid of runners) {
    if (!run('kill', ['-KILL', String(pid)], { optional: true }))
      console.error(`\nCould not stop Maestro's driver (pid ${pid}) on ${device}`);
  }
  for (const deadline = Date.now() + DRIVER_GONE_MS; Date.now() < deadline;) {
    const still = left();
    if (!still.runners.length && !still.builds.length) return;
    await pause(1000);
  }
  console.error(
    `\nMaestro's old driver on ${device} is still there after ${DRIVER_GONE_MS / 1000} s`,
  );
}

function appRunning(device, onAndroid) {
  if (onAndroid) return Boolean(adbOut(androidTools(), ['shell', 'pidof', EXPO_GO_ANDROID]));
  return expoGoRunning(capture('xcrun', ['simctl', 'spawn', device, 'launchctl', 'list']) ?? '');
}

export const API_STATES = ['up', 'paused', 'stopped', 'offline'];

// `offline` is what a device with no network sees: the API and the Mercure hub both gone. With only
// the API stopped, the hub still carries the service heartbeat and Floor keeps saying Connected.
const UP = ['up', '-d', '--wait', '--no-recreate', 'api', 'mercure'];

export const DB_STATES = ['up', 'down'];

const DB_MOVES = {
  down: ['stop', 'postgres'],
  up: ['up', '-d', '--wait', '--no-recreate', 'postgres'],
};

export function apiMoves(from, to) {
  if (from === to) return [];
  if (to === 'up') return { paused: [['unpause', 'api']], stopped: [UP], offline: [UP] }[from];
  if (to === 'offline') {
    if (from === 'up') return [['stop', 'api', 'mercure']];
    if (from === 'paused')
      return [
        ['kill', 'api'],
        ['stop', 'mercure'],
      ];
    return [['stop', 'mercure']];
  }
  // `stop` thaws a paused container for its SIGTERM, and Caddy answers the held request.
  if (from === 'paused') return [['kill', 'api']];
  if (from !== 'up') return [...apiMoves(from, 'up'), ...apiMoves('up', to)];
  return [[to === 'paused' ? 'pause' : 'stop', 'api']];
}

// A batch killed while offline leaves the api exited and mercure stopped: both are read.
export const apiStateOf = (apiState, mercureState = 'running') => {
  const api = { running: 'up', paused: 'paused' }[apiState.trim()] ?? 'stopped';
  return api === 'stopped' && mercureState.trim() !== 'running' ? 'offline' : api;
};

export const API_BACK_MS = 10 * 60_000;

const NOT_BACK = {
  api: 'api did not answer /api/health',
  mercure: 'mercure did not report healthy',
};

// `healthy` says true, or what is not back: false means the api, and a list names each service.
const notBack = (answer) => (answer === true ? [] : Array.isArray(answer) ? answer : ['api']);

export const loadLine = (load, count) => `load ${load.toFixed(1)} on ${count} CPUs`;

function hostLoad() {
  return loadLine(loadavg()[0], cpus().length);
}

export function loadWarning(load = loadavg()[0], count = cpus().length) {
  if (!(load > 0) || !(count > 0) || load <= count) return null;
  return `Host ${loadLine(load, count)}: a timeout in this batch may be the host, not the product.`;
}

// A check holds Event View's reads by pausing the API once the list has loaded. Each move waits
// for the one before it. The state is read from Docker on the first move and after a failed one,
// since a killed batch or a half-done move leaves the container in a state nobody recorded.
// Stopped to paused passes through up, and anything the app asks then is answered, so that move
// runs inside `unreached`, which keeps the device from the API. A move that ends up returns once
// `healthy` says the API answers: `unpause` has no `--wait`, though the api has a healthcheck,
// and that check still reads unhealthy for a probe interval after a long pause.
export function apiControl({
  run,
  read,
  healthy = async () => true,
  load = hostLoad,
  unreached = (moves) => moves(),
  workers = () => [],
  dbMoves = DB_MOVES,
}) {
  let state;
  let dbHeld = false;
  let moving = Promise.resolve();
  const queued = (step) => {
    const next = moving.then(step);
    moving = next.catch(() => {});
    return next;
  };
  const compose = async (args) => {
    if (!(await run(args))) throw new Error(`docker compose ${args.join(' ')} failed`);
  };
  // A worker that lost the database exits and then polls for it every 15 s: restarting it ends
  // that wait. Only after a hold, or a check asking `up` again would restart them each time.
  const database = async (to) => {
    const restored = to === 'up' && dbHeld;
    // Held before the stop runs: one that half works still has to be undone.
    if (to === 'down') dbHeld = true;
    await compose(dbMoves[to]);
    const services = restored ? workers() : [];
    if (services.length) {
      await compose(['restart', ...services]);
      await compose(['up', '-d', '--wait', '--no-recreate', ...services]);
    }
    dbHeld = to === 'down';
  };
  const move = (to) =>
    queued(async () => {
      const deadline = Date.now() + API_BACK_MS;
      const restore = to === 'up' && dbHeld;
      if (restore) await database('up');
      state ??= apiStateOf(...(await read()));
      const moves = apiMoves(state, to);
      const through = moves.length > 1 ? unreached : (only) => only();
      await through(async () => {
        for (const args of moves) {
          // Under load `up --wait` gives up early: the readiness wait below decides.
          if (!(await run(args, Math.max(0, deadline - Date.now()))) && args[0] !== 'up') {
            state = undefined;
            throw new Error(`docker compose ${args.join(' ')} failed`);
          }
          state =
            args[0] === 'pause'
              ? 'paused'
              : args[0] === 'stop' && args.includes('mercure')
                ? 'offline'
                : ['stop', 'kill'].includes(args[0])
                  ? 'stopped'
                  : 'up';
        }
      });
      if ((moves.length || restore) && state === 'up') {
        const missing = notBack(await healthy(Math.max(0, deadline - Date.now())));
        if (missing.length) {
          state = undefined;
          const line = `${missing.map((service) => NOT_BACK[service]).join(' and ')} within ${API_BACK_MS / 60_000} min (${load()})`;
          console.error(`\n${line}`);
          throw new Error(line);
        }
      }
    });
  return { move, db: (to) => queued(() => database(to)), state: () => state };
}

// On Android the app reaches the API through adb reverse, so taking that one port away refuses
// the app at once without the network change that airplane mode would announce.
export async function withoutReverse(port, adb, moves) {
  adb(['reverse', '--remove', `tcp:${port}`]);
  try {
    return await moves();
  } finally {
    adb(['reverse', `tcp:${port}`, `tcp:${port}`]);
  }
}

export async function answers(url, { ms = 60_000, every = 500, get = fetch } = {}) {
  for (const deadline = Date.now() + ms; ; await pause(every)) {
    const ok = await get(url, { signal: AbortSignal.timeout(every * 4) }).then(
      (r) => r.ok,
      () => false,
    );
    if (ok) return true;
    if (Date.now() >= deadline) return false;
  }
}

async function mercureHealthy(root, ms) {
  for (const deadline = Date.now() + ms; ; await pause(2000)) {
    const health = capture('docker', ['compose', 'ps', 'mercure', '--format', '{{.Health}}'], {
      cwd: root,
    });
    if (health?.trim() === 'healthy') return true;
    if (Date.now() >= deadline) return false;
  }
}

export async function bothBack(checks) {
  const names = Object.keys(checks);
  const back = await Promise.all(names.map((name) => checks[name]()));
  return names.filter((_, index) => !back[index]);
}

const composeApi = (root, onAndroid) =>
  apiControl({
    // `up --wait` waits on a healthcheck for minutes: it gets what is left of the move's 10.
    run: (args, leftMs) =>
      runAsync(
        'docker',
        [
          'compose',
          ...(args[0] === 'up' && leftMs !== undefined
            ? [...args, '--wait-timeout', String(Math.max(1, Math.ceil(leftMs / 1000)))]
            : args),
        ],
        { cwd: root },
      ),
    healthy: (ms) =>
      bothBack({
        api: () => answers(`${CONFIG.urls.api}/api/health`, { ms }),
        mercure: () => mercureHealthy(root, ms),
      }),
    workers: () => servicesAfterMigrations(composeServices(root)),
    dbMoves: stackDbMoves(root),
    read: () =>
      ['api', 'mercure'].map(
        (service) =>
          capture('docker', ['compose', 'ps', '-a', service, '--format', '{{.State}}'], {
            cwd: root,
          }) ?? '',
      ),
    ...(onAndroid && {
      unreached: (moves) =>
        withoutReverse(CONFIG.ports.API_PORT, (args) => adbOut(androidTools(), args), moves),
    }),
  });

const within = (ms, promise) =>
  Promise.race([promise.then(() => true), pause(ms).then(() => false)]);

// A picture of the device at the instant a check asks, where takeScreenshot would wait for the
// screen to settle: Refreshing… while the API is held passes before Maestro takes one.
function screenshotDevice(device, onAndroid, file) {
  if (!onAndroid) return run('xcrun', ['simctl', 'io', device, 'screenshot', file]);
  const tools = androidTools();
  const onDevice = `/sdcard/qa-shot-${process.pid}.png`;
  run(tools.adb, ['-s', device, 'shell', 'screencap', '-p', onDevice], { env: tools.env });
  run(tools.adb, ['-s', device, 'pull', onDevice, file], { env: tools.env });
  run(tools.adb, ['-s', device, 'shell', 'rm', onDevice], { env: tools.env, optional: true });
}

/** Runs one statement in the QA postgres; returns the error text, or null when it ran. */
function runServiceSql(statement) {
  const result = spawnSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'postgres',
      'psql',
      '-U',
      'soirely',
      '-d',
      'soirely',
      '-v',
      'ON_ERROR_STOP=1',
      '-c',
      statement,
    ],
    { encoding: 'utf8', cwd: qaWorktree() },
  );
  return result.status === 0 ? null : result.stderr?.trim() || `exited ${result.status}`;
}

// A flow run alone holds the API and changes the account's language as a batch's checks do, and
// leaves both as it found them (sc-34119).
export async function aloneHelper({
  apiState,
  vars,
  device,
  onAndroid,
  session = apiSession,
  port = CONFIG.helperPort,
}) {
  const { EMAIL: email, PASSWORD: password, TOTP_SECRET: secret } = vars;
  const signedIn = email && password ? session(email, password, secret) : null;
  const locale = signedIn ? localeSetter({ apiState, signedIn }) : null;
  const server = await startHelper({
    email,
    secret,
    setLocale: locale?.set,
    apiState,
    heard: { at: 0 },
    device,
    onAndroid,
    port,
  });
  return {
    server,
    close: async () => {
      server.close();
      await releaseApi(apiState);
      await locale?.restore();
    },
  };
}

// Changes a signed-in account's language with the API up, and puts back the one it had before
// the first change. The app follows the account's language when it next opens.
export function localeSetter({ apiState, signedIn }) {
  let before = null;
  const put = async (locale) => {
    await apiState.move('up');
    await signedIn('/api/auth/locale', { method: 'PUT', body: { locale } });
  };
  return {
    set: async (locale) => {
      if (!before) {
        await apiState.move('up');
        before = (await signedIn('/api/auth/me', { method: 'GET' })).locale ?? 'en';
      }
      await put(locale);
    },
    restore: async () => {
      if (before)
        await put(before).catch((error) =>
          console.error(`\nThe account is left in another language: ${error.message}`),
        );
    },
  };
}

export async function releaseApi(apiState) {
  await apiState
    .move('up')
    .catch((error) => console.error(`\nThe API is still held: ${error.message}`));
}

// What a helper step is handed by the run that started it. A flow run alone has no check list,
// so a step that needs one answers with its name rather than failing inside the harness.
const HELPER_NEEDS = {
  '/two-factor-off': ['apiState', 'turnTwoFactorOff'],
  '/language': ['apiState', 'setLocale'],
  '/api': ['apiState'],
  '/db': ['apiState'],
  '/service': ['apiState'],
  '/schedule': ['apiState', 'readSchedule'],
  '/started': ['apiState', 'begun'],
  '/shot': ['begun', 'out'],
  '/passed': ['passed'],
};

// Under ten seconds an answer: batch/helper.js asks again while this says wait. A check that
// failed while it held the API leaves it held, its last move perhaps still running, so whatever
// uses the API next queues an 'up' behind it.
export function startHelper({
  email,
  secret,
  setLocale,
  apiState,
  passed,
  begun,
  heard,
  device,
  onAndroid,
  changeMembership,
  colleague,
  readSchedule,
  turnTwoFactorOff,
  waitMs = 8000,
  attachMs = KEYBOARD_ATTACH_MS,
  runSql = runServiceSql,
  open = openOnEmulator,
  reload = reloadOnEmulator,
  portrait = portraitOnEmulator,
  landscape = landscapeOnEmulator,
  paste = pasteOnEmulator,
  pressEnter = pressEnterOnEmulator,
  pressEnd = pressEndOnEmulator,
  hideKeys = hideKeysOnEmulator,
  keyboard = connectHardwareKeyboard,
  typeKeys = typeHardwareKeys,
  shoot = (file) => screenshotDevice(device, onAndroid, file),
  out,
  port = CONFIG.helperPort,
}) {
  // The key the last /totp was asked for: a check turns its two-factor off again from onFlowComplete.
  const setupKey = { held: null, disabling: null };
  // One move per state, however many asks it takes to see it end; the ask after reads its outcome.
  const moves = new Map();
  const apiAsk = async (to) => {
    if (!moves.has(to)) {
      // A finished move nobody asked after must not answer for a later one.
      moves.clear();
      const entry = { error: null };
      entry.done = holdClocks(heard, apiState.move(to)).then(
        () => {},
        (error) => {
          entry.error = error;
        },
      );
      moves.set(to, entry);
    }
    const entry = moves.get(to);
    if (!(await within(waitMs, entry.done))) return false;
    moves.delete(to);
    if (entry.error) throw entry.error;
    return true;
  };
  const server = createServer(async (request, response) => {
    heard.at = Date.now();
    const url = new URL(request.url ?? '/', 'http://helper');
    const reply = (status, body) => {
      response.writeHead(status, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(body));
    };
    try {
      const given = { apiState, setLocale, turnTwoFactorOff, readSchedule, begun, out, passed };
      const missing = (HELPER_NEEDS[url.pathname] ?? []).filter((name) => !given[name]);
      if (missing.length)
        throw new Error(
          `${url.pathname} is not served by this run: it has no ${missing.join(', ')}`,
        );
      if (url.pathname === '/code') {
        if (!secret) throw new Error('this batch was given no TOTP_SECRET');
        if (codeStep(Date.now(), usedSteps().used[email]).waitMs > 8000) {
          await pause(8000);
          return reply(200, { wait: true });
        }
        return reply(200, { code: await nextCode(email, secret) });
      }
      if (url.pathname === '/totp') {
        const key = url.searchParams.get('secret');
        if (!key) throw new Error('whose code? /totp?secret=<the key the setup step shows>');
        setupKey.held = key;
        return reply(200, { code: totp(key, codeStep(Date.now(), undefined).step) });
      }
      if (url.pathname === '/two-factor-off') {
        if (!setupKey.held) return reply(200, { twoFactor: 'off' });
        // The disable takes 30 to 60 s, longer than one answer: the first ask starts it, later asks
        // wait on the same one, so nothing else starts while it is still turning two-factor off.
        setupKey.disabling ??= (async () => {
          await holdClocks(heard, apiState.move('up'));
          await turnTwoFactorOff(setupKey.held);
        })();
        const disabling = setupKey.disabling;
        const settled = await within(
          waitMs,
          disabling.catch(() => undefined),
        );
        if (!settled) return reply(200, { wait: true });
        setupKey.held = null;
        setupKey.disabling = null;
        await disabling;
        return reply(200, { twoFactor: 'off' });
      }
      if (url.pathname === '/reload') {
        if (!onAndroid) {
          await reloadApp();
          return reply(200, { reloaded: true });
        }
        const reloaded = await reload();
        if (!reloaded) console.error('\nThe app did not run again within 8s of a reload');
        return reply(200, { reloaded });
      }
      if (url.pathname === '/portrait') {
        return reply(200, { rotation: onAndroid ? portrait() : null });
      }
      if (url.pathname === '/paste') {
        if (!onAndroid) throw new Error('/paste is for an Android emulator; iOS types');
        return reply(200, { pasted: paste(url.searchParams.get('text')) });
      }
      if (url.pathname === '/enter') {
        if (!onAndroid) throw new Error('/enter is for an Android emulator');
        pressEnter();
        return reply(200, {});
      }
      if (url.pathname === '/end') {
        if (!onAndroid) throw new Error('/end is for an Android emulator');
        pressEnd();
        return reply(200, {});
      }
      if (url.pathname === '/hide-keys') {
        if (!onAndroid) throw new Error('/hide-keys is for an Android emulator');
        return reply(200, { hidden: hideKeys() });
      }
      if (url.pathname === '/landscape') {
        return reply(200, { rotation: onAndroid ? landscape() : null });
      }
      if (url.pathname === '/keys') {
        const started = Date.now();
        const to = url.searchParams.get('to');
        if (!['off', 'on'].includes(to)) throw new Error(`keys how? /keys?to=off|on gave ${to}`);
        if (onAndroid) return reply(200, { keys: null });
        const input = url.searchParams.get('text');
        if (input !== null && to !== 'off') throw new Error('hardware text requires /keys?to=off');
        const chords = input === null ? null : hardwareTextChords(input);
        if (!keyboard(device, to === 'off'))
          throw new Error(`the on-screen keys did not switch ${to} on ${device}`);
        if (to === 'off') await pause(attachMs);
        if (chords) typeKeys(device, chords);
        console.log(
          `${new Date().toISOString()} /keys?to=${to} answered for ${device} in ${Date.now() - started} ms`,
        );
        return reply(200, { keys: to });
      }
      if (url.pathname === '/shot') {
        const name = url.searchParams.get('name') ?? '';
        if (!/^[\w-]+$/.test(name))
          throw new Error(`shot what? /shot?name=<letters, digits, -> gave ${name}`);
        const check = begun.at(-1);
        if (!check) throw new Error('a shot is taken inside a check, and none has started');
        const file = join(out, `${check}-${name}.png`);
        await shoot(file);
        return reply(200, { shot: `${check}-${name}.png` });
      }
      if (url.pathname === '/running') {
        return reply(200, { running: appRunning(device, onAndroid) });
      }
      if (url.pathname === '/language') {
        const locale = url.searchParams.get('to');
        if (!(await apiAsk('up'))) return reply(200, { wait: true, api: true });
        await setLocale(locale);
        return reply(200, { language: locale });
      }
      if (url.pathname === '/api') {
        const to = url.searchParams.get('to');
        if (!API_STATES.includes(to))
          throw new Error(`no API state ${to}: ${API_STATES.join(', ')}`);
        if (!(await apiAsk(to))) return reply(200, { wait: true, api: true });
        return reply(200, { api: to });
      }
      if (url.pathname === '/db') {
        const to = url.searchParams.get('to');
        if (!DB_STATES.includes(to))
          throw new Error(`no database state ${to}: ${DB_STATES.join(', ')}`);
        if (!(await within(8000, apiState.db(to)))) return reply(200, { wait: true });
        return reply(200, { db: to });
      }
      if (url.pathname === '/membership') {
        if (!changeMembership && url.searchParams.get('change') === 'clear')
          return reply(200, { membership: 'clear' });
        if (!changeMembership) throw new Error('this batch makes no membership change');
        if (!(await apiAsk('up'))) return reply(200, { wait: true, api: true });
        return reply(
          200,
          await changeMembership(url.searchParams.get('change'), url.searchParams.get('org')),
        );
      }
      if (url.pathname === '/colleague') {
        if (!colleague) throw new Error('this batch puts no colleague on a plan');
        const to = url.searchParams.get('to');
        if (to !== 'here' && to !== 'gone')
          throw new Error(`no colleague change ${to}: here, gone`);
        if (!(await apiAsk('up'))) return reply(200, { wait: true, api: true });
        return reply(
          200,
          to === 'here'
            ? await colleague.here(url.searchParams.get('event') ?? '')
            : await colleague.gone(),
        );
      }
      if (url.pathname === '/service') {
        const statement = serviceStatement({
          change: url.searchParams.get('change'),
          event: url.searchParams.get('event') ?? '',
          course: url.searchParams.get('course') ?? '',
          table: url.searchParams.get('table') ?? '',
          guest: url.searchParams.get('guest') ?? '',
        });
        if (!SERVICE_CHANGES_HELD.includes(url.searchParams.get('change')) && !(await apiAsk('up')))
          return reply(200, { wait: true, api: true });
        const failure = runSql(statement);
        if (failure)
          throw new Error(`service ${url.searchParams.get('change')} failed: ${failure}`);
        return reply(200, { service: url.searchParams.get('change') });
      }
      if (url.pathname === '/schedule') {
        const event = url.searchParams.get('event') ?? '';
        if (!UUID.test(event))
          throw new Error(`whose schedule? /schedule?event=<id> gave ${event}`);
        const want = Number(url.searchParams.get('done') ?? '0');
        const place = url.searchParams.get('place');
        if (!(await apiAsk('up'))) return reply(200, { wait: true, api: true });
        for (const deadline = Date.now() + 8000; ; await pause(1000)) {
          const { items: all } = await readSchedule(event);
          const items = place === null ? all : all.filter((item) => item.place === place);
          const started = items.filter((item) => item.startedAt !== null).length;
          const done = items.filter((item) => item.endedAt !== null).length;
          if (done >= want) return reply(200, { started, done });
          if (Date.now() >= deadline) return reply(200, { wait: true });
        }
      }
      if (url.pathname === '/started') {
        if (!(await apiAsk('up'))) return reply(200, { wait: true, api: true });
        begun.push(url.searchParams.get('check'));
        return reply(200, {});
      }
      if (url.pathname === '/open') {
        const path = url.searchParams.get('path') ?? '';
        if (path && !path.startsWith('/'))
          throw new Error(`open what? /open?path=/--/… gave ${path}`);
        await open(`${CONFIG.urls.metro}${path}`);
        return reply(200, { opened: path });
      }
      if (url.pathname === '/passed') {
        passed.add(url.searchParams.get('check'));
        return reply(200, {});
      }
      return reply(404, { error: `nothing at ${url.pathname}` });
    } catch (error) {
      return reply(500, { error: error instanceof Error ? error.message : String(error) });
    }
  });
  return new Promise((ready, failed) => {
    server.once('error', failed);
    server.listen(port, '127.0.0.1', () => ready(server));
  });
}

// A dead driver either ends Maestro at once or hangs it. For the hang a run gets a budget, and a
// batch whose flows stop calling the harness for STALL_MS is stopped sooner.
export const runBudgetMs = (runs) => (3 + 4 * runs) * 60_000;

// A run's budget starts once the driver has had its time to come up.
export const maestroBudgetMs = (runs, driverMs) => runBudgetMs(runs) + driverMs;
export const STALL_MS = 5 * 60_000;

// The run budget and the stall stop stand still while the harness waits on the API.
export async function holdClocks(heard, work) {
  if ((heard.holds = (heard.holds ?? 0) + 1) === 1) heard.holdSince = Date.now();
  try {
    return await work;
  } finally {
    if (--heard.holds === 0) {
      heard.heldMs = (heard.heldMs ?? 0) + Date.now() - heard.holdSince;
      heard.holdSince = null;
      heard.at = Date.now();
    }
  }
}

export const heldFor = (heard, now = Date.now()) =>
  (heard.heldMs ?? 0) + (heard.holdSince ? now - heard.holdSince : 0);

export function runAsync(command, args, { cwd, env, timeoutMs, stall, signal }) {
  return new Promise((done) => {
    const child = spawn(command, args, { cwd, stdio: 'inherit', env: { ...process.env, ...env } });
    const stop = (why) => {
      console.error(`\n${command} ${why}: stopped.`);
      child.kill('SIGKILL');
    };
    const began = Date.now();
    const heldAtStart = stall ? heldFor(stall.heard) : 0;
    const timer =
      timeoutMs &&
      setInterval(
        () => {
          const held = stall ? heldFor(stall.heard) - heldAtStart : 0;
          if (Date.now() - began - held < timeoutMs) return;
          stop(`still running after ${timeoutMs / 60_000} minutes`);
        },
        Math.min(timeoutMs, 1_000),
      );
    const watchdog =
      stall &&
      setInterval(
        () => {
          if (stall.heard.holds > 0) return;
          if (Date.now() - stall.heard.at < stall.ms) return;
          stall.stalled = true;
          stop(`has not reached the harness for ${Math.round(stall.ms / 1000)} s`);
        },
        Math.min(stall.ms, 10_000),
      );
    const abort = () => stop(`lost its device (${signal.reason})`);
    signal?.addEventListener('abort', abort, { once: true });
    const finish = (ok) => {
      signal?.removeEventListener('abort', abort);
      clearInterval(timer);
      clearInterval(watchdog);
      done(ok);
    };
    child.on('exit', (code) => finish(code === 0));
    child.on('error', () => finish(false));
  });
}

function catalogues(root) {
  const dir = join(root, 'apps/mobile/src/i18n/locales');
  return Object.fromEntries(
    readdirSync(dir)
      .filter((name) => name.endsWith('.json'))
      .map((name) => [basename(name, '.json'), JSON.parse(readFileSync(join(dir, name), 'utf8'))]),
  );
}

export async function clearDriver(onAndroid, device, { stop = stopDriver } = {}) {
  if (!onAndroid) await stop(device, false, { leftOver: true });
}

export async function clearForBatch(
  onAndroid,
  device,
  { stop = stopDriver, reset = resetForBatch } = {},
) {
  await clearDriver(onAndroid, device, { stop });
  await reset(onAndroid, device);
}

// A batch that reuses a name keeps the last run beside it, so a name typed twice costs no
// re-shoot (sc-72307).
export function freshBatchDir(root, name) {
  const out = join(root, '.qa', name);
  const previous = `${out}.previous`;
  if (existsSync(out)) {
    rmSync(previous, { recursive: true, force: true });
    renameSync(out, previous);
  }
  mkdirSync(out, { recursive: true });
  return out;
}

async function batch(args) {
  const root = qaWorktree();
  const onAndroid = args.includes('--android');
  const { name, checks, languages, vars, cold } = parseBatch(args);
  const { EMAIL: email, PASSWORD: password, TOTP_SECRET: secret, ...rest } = vars;
  if (!email || !password) throw new Error('whose batch? EMAIL=… PASSWORD=…, from `account`');
  const source = join(root, 'apps/mobile/.maestro');
  const missing = checks.filter((check) => !existsSync(join(source, 'checks', `${check}.yaml`)));
  if (missing.length) throw new Error(`no ${missing.join(', ')} in apps/mobile/.maestro/checks`);
  const bundler = { port: CONFIG.ports.METRO_PORT, command: bundlerCommand(onAndroid) };
  await assertBundler(bundler);
  const device = maestroDevice(args);
  if (!onAndroid && !passwordAutoFillIsOff(device)) {
    throw new Error(
      'this simulator still offers to save a password — run `ios` first, which turns it off',
    );
  }

  const busy = loadWarning();
  if (busy) console.log(busy);
  await clearForBatch(onAndroid, device);
  if (onAndroid) warnUnauthorized(androidTools());

  const out = freshBatchDir(root, name);
  const flows = join(root, '.qa/.batch', name);
  composeBatch(source, flows, {
    checks,
    languages,
    cold,
    catalogues: catalogues(root),
    email,
    onAndroid,
    keyTo: vars.KEYTO,
  });

  const apiState = composeApi(root, onAndroid);
  // A batch killed while a check held the database left it stopped.
  await apiState.db('up');
  await apiState.move('up');
  const named = languages[0] !== 'any';
  const signedIn = named ? apiSession(email, password, secret) : null;
  const passed = new Set();
  const begun = [];
  const heard = { at: Date.now() };
  const crashed = [];
  const unstarted = new Map();
  const watchdog = { stopped: false };
  let resumed = {};
  const locale = named ? localeSetter({ apiState, signedIn }) : null;
  const setLocale = locale?.set;
  const member = apiSession(email, password, secret);
  const changeMembership = membershipChanges({
    terms: termsAccepted,
    email,
    member,
    ownerOf: (asked) => organisationOwner(root, asked),
    alone: () => accountAlone(root),
    sql: async (statement) => {
      const psql = stackPsql(root);
      const answer = capture('docker', [...psql, '-v', 'ON_ERROR_STOP=1', '-c', statement], {
        cwd: root,
      });
      if (answer !== 'UPDATE 1') throw new Error(`the database changed no membership: ${answer}`);
    },
  });
  let colleagueAccount = null;
  const colleague = colleagueOnPlan({
    member,
    colleague: () =>
      (colleagueAccount ??= accountColleague(root).catch((error) => {
        colleagueAccount = null;
        throw error;
      })),
    hub: CONFIG.urls.mercure,
    open: openHubLine,
    every: (ms, tick) => {
      const id = setInterval(tick, ms);
      return () => clearInterval(id);
    },
  });
  // The setup a check just finished holds a key of its own, and a sign-in and a disable each
  // spend a step of it, so each waits for the step after the last.
  const turnTwoFactorOff = async (key) => {
    let last = Math.floor(Date.now() / STEP_MS);
    const nextStep = async () => {
      const { step, waitMs } = codeStep(Date.now(), last);
      await pause(waitMs);
      last = step;
      return totp(key, step);
    };
    const answer = await api('/api/auth/login', { body: { email, password } });
    if (typeof answer.twoFactorChallenge !== 'string') return;
    const { accessToken: token } = await api('/api/auth/two-factor/verify', {
      body: { challenge: answer.twoFactorChallenge, code: await nextStep() },
    });
    await api('/api/auth/two-factor/disable', { body: { code: await nextStep() }, token });
  };
  const helper = await startHelper({
    email,
    secret,
    setLocale,
    turnTwoFactorOff,
    apiState,
    passed,
    begun,
    heard,
    device,
    onAndroid,
    changeMembership,
    colleague,
    readSchedule: (event) => member(`/api/events/${event}/schedule`, { method: 'GET' }),
    out,
  });
  // The secret stays with the helper: no flow is handed it.
  const env = {
    ...flowUrls(CONFIG.urls),
    HELPER_URL: `http://127.0.0.1:${CONFIG.helperPort}`,
    EMAIL: email,
    PASSWORD: password,
    ORG_NAME: ACCOUNT_ORGANISATION,
    ...rest,
  };
  const test = async (flow, held) => {
    await apiState.move('up');
    // A batch killed inside withoutReverse, or an emulator that went offline, left ports unreversed.
    if (onAndroid) await reversePorts(androidTools());
    const since = Date.now();
    const driverMs = driverStartupMs(onAndroid, remoteHost(), process.env);
    let failed = true;
    const stopKeeping = keepEmulatorReachable(onAndroid ? androidTools() : null, onAndroid);
    try {
      const after = await runHeld(held, {
        begun,
        passed,
        crashed,
        unstarted,
        heard,
        watchdog,
        device,
        onAndroid,
        driverMs,
        run: (stall) =>
          runAsync(
            maestroBin() ?? 'maestro',
            [
              ...maestroTarget(device, onAndroid, CONFIG.driverPort),
              'test',
              '--debug-output',
              out,
              ...Object.entries(env).flatMap(([key, value]) => ['-e', `${key}=${value}`]),
              flow,
            ],
            {
              cwd: root,
              env: maestroEnv(onAndroid),
              timeoutMs: maestroBudgetMs(held.length, driverMs),
              stall,
            },
          ),
      });
      failed = held.some((run) => !passed.has(runId(run)));
      return after;
    } finally {
      stopKeeping();
      trimMaestroLogs(out, { since, failed });
    }
  };

  const started = Date.now();
  try {
    if (cold) {
      resumed = await coldBatch(batchRuns(checks, languages), async (run) => {
        if (named) await setLocale(run.language);
        await test(join(flows, `_cold.${runId(run)}.yaml`), [run]);
      });
    } else {
      if (named) await setLocale(languages[0]);
      const first = await test(join(flows, '_batch.yaml'), batchRuns(checks, languages));
      // After a driver crash the checks it never reached run in a fresh Maestro.
      resumed = await resumeBatch(first.rest, async (rest, attempt) => {
        const flow = join(flows, `_rest.${attempt}.yaml`);
        const written = batchFlow({ runs: rest });
        writeFileSync(flow, onAndroid ? forAndroid(written) : written);
        if (named) await setLocale(rest[0].language);
        return test(flow, rest);
      });
    }
  } finally {
    helper.close();
    await releaseApi(apiState);
    await colleague
      .gone()
      .catch((error) => console.error(`\nA colleague is left on a plan: ${error.message}`));
    await changeMembership('clear').catch((error) =>
      console.error(`\nAn organisation this batch joined is left: ${error.message}`),
    );
    await locale?.restore();
  }
  const seconds = Math.round((Date.now() - started) / 1000);

  spawnSync('sh', ['-c', `find "${out}" -mindepth 2 -name '*.png' -exec cp {} "${out}/" \\;`]);
  const runs = batchRuns(checks, languages);
  const ids = runs.map(runId);
  const failed = ids.filter((id) => !passed.has(id));
  console.log(
    `\nBatch ${name}${cold ? ', each check alone and cold' : ''}: ` +
      `${ids.length - failed.length} passed, ${failed.length} failed, in ${Math.floor(seconds / 60)}m${seconds % 60}s`,
  );
  const gone = resumed.bundlerGone ? bundler : null;
  for (const line of batchSummary(ids, { passed, begun, crashed, unstarted, bundlerGone: gone }))
    console.log(`  ${line}`);
  finishBatch(flows, out, { passed: !failed.length });
  if (failed.length) {
    const failures = runs.filter((run) => !passed.has(runId(run)));
    console.log('Re-run each alone, cold:');
    for (const hint of rerunHints(name, failures, { args, email, secret, rest }))
      console.log(`  ${hint}`);
    process.exitCode = 1;
  }
}

// A batch that passed no longer needs the copy of the checks it composed. One that failed keeps
// it, stamped with when it ended, for the daily sweep to clear a day later.
export function finishBatch(flows, out, { passed, say = console.log }) {
  say(`Evidence in ${out}`);
  if (passed) rmSync(flows, { recursive: true, force: true });
  else writeFileSync(join(flows, '_ended'), String(Date.now()));
}

export async function runHeld(
  held,
  {
    begun,
    passed,
    crashed,
    unstarted,
    heard,
    watchdog = { stopped: false },
    device,
    onAndroid,
    driverMs = 0,
    run,
    stop = stopDriver,
  },
) {
  const from = begun.length;
  const afterStall = watchdog.stopped;
  heard.at = Date.now() + driverMs;
  const stall = { ms: STALL_MS, heard };
  await run(stall);
  if (stall.stalled) {
    watchdog.stopped = true;
    await stop(device, onAndroid);
  }
  const after = afterRun(held, { begun, from, passed, stalled: stall.stalled, afterStall });
  if (after.crashed) crashed.push(after.crashed);
  if (begun.length === from) {
    for (const run of held) unstarted.set(runId(run), stall.stalled ? 'stalled' : 'ended');
  }
  return after;
}

export const MAX_RESUMES = 3;

export async function coldBatch(runs, test, { bundler = () => bundlerAnswers() } = {}) {
  for (const run of runs) {
    if (!(await bundler())) return { bundlerGone: true };
    await test(run);
  }
  return { bundlerGone: false };
}

export async function resumeBatch(rest, resume, { bundler = () => bundlerAnswers() } = {}) {
  for (let attempt = 1; rest.length && attempt <= MAX_RESUMES; attempt++) {
    if (!(await bundler())) return { bundlerGone: true };
    ({ rest } = await resume(rest, attempt));
  }
  return { bundlerGone: false };
}

// Checks are optional, so a run that ends before the last check it held, or that the watchdog
// stopped, lost its driver. It blames the last check it began if that one did not pass, and
// resumes past it. A run the watchdog stopped before its first check resumes it all, and so does
// any run of a batch the watchdog has stopped before, since its driver may still be going down.
export function afterRun(held, { begun, from, passed, stalled = false, afterStall = false }) {
  const current = begun.slice(from).at(-1);
  const rest = held.filter((run) => !begun.includes(runId(run)));
  if (!current) return { crashed: null, rest: stalled || afterStall ? rest : [] };
  const lost = rest.length > 0 || stalled;
  return { crashed: lost && !passed.has(current) ? current : null, rest };
}

const UNSTARTED = {
  stalled: "not run: Maestro's driver stopped answering before the first check, while signing in",
  ended: 'not run: Maestro ended before the first check, while signing in (its output says why)',
};

export function batchSummary(
  ids,
  { passed, begun, crashed, unstarted = new Map(), bundlerGone = null },
) {
  const lines = ids.map((id) => {
    if (passed.has(id)) return `✓ ${id}`;
    if (crashed.includes(id)) return `✗ ${id}: Maestro's driver stopped answering (a driver crash)`;
    if (!begun.includes(id)) return `✗ ${id}: ${UNSTARTED[unstarted.get(id)] ?? 'not run'}`;
    return `✗ ${id}`;
  });
  if (bundlerGone === null) return lines;
  return [...lines, `Stopped: ${noBundler(bundlerGone)}`];
}

export function rerunHints(name, failures, { args, email, secret, rest = {} }) {
  const device = ['--ipad', '--se', '--android'].filter((flag) => args.includes(flag));
  const once = failures.filter(
    (run, index) =>
      failures.findIndex(
        (other) => other.check === run.check && other.language === run.language,
      ) === index,
  );
  return once.map(({ check, language }) =>
    [
      'node .qa/bin/qa-env.mjs batch',
      `${name}-${checkId(check, language).replace('.', '-')}`,
      check,
      ...(language === 'any' ? [] : ['--lang', language]),
      '--cold',
      ...device,
      `EMAIL=${email}`,
      'PASSWORD=…',
      ...(secret ? ['TOTP_SECRET=…'] : []),
      ...Object.entries(rest).map(([key, value]) =>
        /^[\w@%+=:,./-]*$/.test(value)
          ? `${key}=${value}`
          : `'${key}=${value.replaceAll("'", "'\\''")}'`,
      ),
    ].join(' '),
  );
}

// --ready finishes Complete your profile and founds one organisation; --two-factor also turns it on.
// --no-organisation founds one too, since the profile is only completed by founding, then deletes it.
// --second-owner makes a second account an Owner of that organisation, and implies --ready.
// --role <seeded role> does the same with that role (administrator, member, …) instead.
const SEEDED_ROLES = ['owner', 'administrator', 'member'];

export function accountKind(args) {
  const asked = (flag) => args.includes(flag);
  const at = args.indexOf('--role');
  const role = at === -1 ? null : args[at + 1];
  if (at !== -1 && (!role || role.startsWith('--'))) {
    throw new Error('--role needs a role: --role member');
  }
  if (role && !SEEDED_ROLES.includes(role)) {
    throw new Error(`--role ${role} is not a role: ${SEEDED_ROLES.join(', ')}`);
  }
  if (role && asked('--second-owner')) {
    throw new Error('--role cannot go with --second-owner: --role owner is the same');
  }
  const clash = ['--ready', '--two-factor', '--second-owner'].filter(asked);
  if (role) clash.push('--role');
  if (asked('--no-organisation') && clash.length > 0) {
    throw new Error(`--no-organisation cannot go with ${clash.join(' or ')}: pick one`);
  }
  const passed = args.filter(
    (a, i) =>
      !['--ready', '--two-factor', '--no-organisation', '--second-owner', '--role'].includes(a) &&
      !(at !== -1 && i === at + 1),
  );
  const secondRole = role ?? (asked('--second-owner') ? 'owner' : null);
  const secondOwner = secondRole === 'owner';
  if (asked('--no-organisation'))
    return { kind: 'no-organisation', passed, secondOwner, secondRole };
  if (asked('--two-factor')) return { kind: 'two-factor', passed, secondOwner, secondRole };
  return {
    kind: asked('--ready') || secondRole ? 'ready' : 'plain',
    passed,
    secondOwner,
    secondRole,
  };
}

export async function inviteAndAccept({ inviter, org, seededAs, email, session, proof }) {
  const { roles } = await inviter(`/api/orgs/${org}/roles`, { method: 'GET' });
  const roleId = roles.find((r) => r.seededAs === seededAs)?.id;
  if (!roleId) {
    throw new Error(
      `no role seeded as ${seededAs}: ${roles
        .map((r) => r.seededAs)
        .filter(Boolean)
        .join(', ')}`,
    );
  }
  const body = proof === undefined ? { email, roleId } : { email, roleId, proof };
  const { invitation } = await inviter(`/api/orgs/${org}/members/invite`, { body });
  await session(`/api/invitations/${invitation.id}/accept`, {});
}

// Before two-factor goes on, so the password alone is the proof an Owner invitation asks for.
export async function secondOwner({ owner, password, second, role = 'owner' }) {
  const { organisations } = await owner('/api/orgs', { method: 'GET' });
  const { id } = organisations.find((o) => o.name === ACCOUNT_ORGANISATION) ?? {};
  if (!id) throw new Error(`the account owns no ${ACCOUNT_ORGANISATION} to add an owner to`);
  const { proof } = role === 'owner' ? await owner('/api/auth/proof', { body: { password } }) : {};
  const made = await second();
  await inviteAndAccept({
    inviter: owner,
    org: id,
    seededAs: role,
    email: made.email,
    session: made.session,
    proof,
  });
  return { email: made.email, password: made.password, role };
}

async function account(args) {
  const root = qaWorktree();
  const env = { SOIRELY_API_URL: CONFIG.urls.api, MAILPIT_URL: CONFIG.urls.mailpit };
  const { kind, passed, secondRole } = accountKind(args);
  if (kind === 'plain') {
    run('node', ['scripts/qa-account.mjs', ...args], { cwd: root, env });
    return;
  }
  const {
    email,
    password,
    accessToken: token,
    sessionId,
  } = await founder(root, ACCOUNT_ORGANISATION, passed);
  const second = secondRole
    ? await secondOwner({
        role: secondRole,
        owner: (path, options) => api(path, { ...options, token }),
        password,
        second: async () => {
          const made = await founder(root, 'QA Second Account');
          // Memberships open oldest first: its own organisation would be the one it signs in to.
          await leaveNoOrganisation(made.accessToken);
          return { ...made, session: (path, o) => api(path, { ...o, token: made.accessToken }) };
        },
      })
    : null;
  let secret = null;
  if (kind === 'two-factor') {
    ({ secret } = await api('/api/auth/two-factor/enrol', { token }));
    const code = await nextCode(email, secret);
    await api('/api/auth/two-factor/activate', { token, body: { code } });
  }
  const organisation = kind !== 'no-organisation';
  if (!organisation) await leaveNoOrganisation(token);
  const made = { email, password, secret, accessToken: token, sessionId, organisation, second };
  console.log(args.includes('--json') ? readyJson(made) : readyReport(made));
}

async function leaveNoOrganisation(token) {
  // The founded organisation held the profile's zone; the account keeps it once that is gone.
  await api('/api/auth/timezone', { method: 'PUT', token, body: { timezone: 'Europe/London' } });
  const { organisations } = await api('/api/orgs', { method: 'GET', token });
  for (const { id, name } of organisations) {
    await api(`/api/orgs/${id}`, { method: 'DELETE', token, body: { name } });
  }
}

// Kept across batches too: a run of batches that each registered an owner met the sign-up limit.
export async function keptOwner({ fresh, kept, signIn, register, keep }) {
  if (!fresh && kept) {
    try {
      if ((await signIn(kept)) !== false) return kept;
    } catch (error) {
      if (error.status !== 401) throw error;
    }
  }
  const made = await register();
  keep(made);
  return made;
}

function keptAccount(root, name, { fresh = false, signIn: usable, register }) {
  const file = join(root, '.qa', name);
  return keptOwner({
    fresh,
    kept: existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null,
    signIn: usable,
    register,
    keep: (account) => {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(
        file,
        JSON.stringify({ email: account.email, password: account.password }, null, 2),
      );
    },
  });
}

async function organisationOwner(root, { fresh }) {
  const { email, password } = await keptAccount(root, 'qa-owner.json', {
    fresh,
    signIn: (owner) => signIn(owner.email, owner.password, null),
    register: () => founder(root, 'QA Owner'),
  });
  return apiSession(email, password, null);
}

async function accountColleague(root) {
  const { email, password } = await keptAccount(root, 'qa-colleague.json', {
    signIn: (account) => signIn(account.email, account.password, null),
    register: () => founder(root, 'QA Colleague'),
  });
  return { email, session: apiSession(email, password, null) };
}

// One a failed batch left in an organisation is alone no longer, so another is registered.
async function accountAlone(root) {
  const { email, password } = await keptAccount(root, 'qa-alone.json', {
    signIn: async (account) => {
      const { accessToken: token } = await signIn(account.email, account.password, null);
      const { organisations, paused } = await api('/api/orgs', { method: 'GET', token });
      return organisations.length === 0 && paused.length === 0;
    },
    register: async () => {
      const made = await founder(root, ACCOUNT_ORGANISATION);
      await leaveNoOrganisation(made.accessToken);
      return made;
    },
  });
  return { email, password, session: apiSession(email, password, null) };
}

export function madeAccount({ status, signal, error, stdout, stderr }) {
  if (status === 0) return JSON.parse(stdout);
  const why =
    (stderr ?? '').trim() ||
    error?.message ||
    (signal ? `killed by ${signal}` : `exited ${status}`);
  throw new Error(`scripts/qa-account.mjs registered no account: ${why}`);
}

export async function completeProfile(
  registered,
  organisationName,
  { terms = termsAccepted, request = api } = {},
) {
  return request('/api/auth/complete-profile', {
    method: 'PATCH',
    token: registered.accessToken,
    body: {
      name: registered.name,
      organisationName,
      countryCode: 'GB',
      timezone: 'Europe/London',
      ...(await terms()),
    },
  });
}

async function founder(root, organisationName, args = []) {
  const registered = madeAccount(
    spawnSync('node', ['scripts/qa-account.mjs', '--json', ...args], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, SOIRELY_API_URL: CONFIG.urls.api, MAILPIT_URL: CONFIG.urls.mailpit },
    }),
  );
  await completeProfile(registered, organisationName);
  return registered;
}

// The session it signed in with is printed, so a flow can end it from outside the phone.
export function readyReport({
  email,
  password,
  secret,
  accessToken,
  sessionId,
  organisation = true,
  second = null,
}) {
  const kind = second?.role ?? 'owner';
  const lines = [
    `  email        ${email}`,
    `  password     ${password}`,
    ...(secret ? [`  TOTP_SECRET  ${secret}`] : []),
    `  accessToken  ${accessToken}`,
    `  sessionId    ${sessionId}`,
    ...(second ? [`  ${`2nd ${kind}`.padEnd(12)} ${second.email} / ${second.password}`] : []),
  ];
  return (
    `\n▸ registered, profile complete, ${organisation ? 'owning QA Organisation' : 'in no organisation'}` +
    `${second ? ` with a second ${kind}` : ''}${secret ? ', two-factor on' : ''}` +
    `\n\n${lines.join('\n')}\n\nbatch <name> <check>… EMAIL=${email} PASSWORD=${password}` +
    `${secret ? ` TOTP_SECRET=${secret}` : ''}\n`
  );
}

// The same fields as the text form, for a script to read: secret and second are null when absent.
export function readyJson({
  email,
  password,
  secret = null,
  accessToken,
  sessionId,
  organisation = true,
  second = null,
}) {
  return JSON.stringify(
    {
      email,
      password,
      secret,
      accessToken,
      sessionId,
      organisation,
      second: second ? { email: second.email, password: second.password, role: second.role } : null,
    },
    null,
    2,
  );
}

function chrome() {
  run('open', [
    '-na',
    'Google Chrome',
    '--args',
    `--remote-debugging-port=${CONFIG.chromePort}`,
    `--user-data-dir=${join(homedir(), `.cache/${CONFIG.project}-chrome`)}`,
    '--no-first-run',
    '--no-default-browser-check',
    CONFIG.urls.web,
  ]);
}

async function push(args) {
  const answer = await fetch(`${CONFIG.urls.smocker}/history`);
  if (!answer.ok) throw new Error(`Smocker answered ${answer.status} at ${CONFIG.urls.smocker}`);
  const pushes = expoPushes(await answer.json());
  if (pushes.length === 0)
    throw new Error('the product has sent no push since Smocker last started');
  if (args.includes('--list')) {
    pushes.forEach((message, index) =>
      console.log(`${index + 1}  ${message.title ?? ''} — ${message.body ?? ''}`),
    );
    return;
  }
  const pick = pushPick(args);
  const message = pushes[pick - 1];
  if (!message) throw new Error(`only ${pushes.length} pushes sent; \`push --list\` names them`);

  const root = qaWorktree();
  const id = iosBundle(readFileSync(join(root, 'apps/mobile/app.config.ts'), 'utf8'));
  const { open } = simulatorFor(args);
  const device = simulatorDevice(CONFIG.simulators[open].name);
  if (!device) throw new Error(`no ${CONFIG.simulators[open].name} simulator — run setup`);
  if (device.state !== 'Booted') {
    throw new Error(
      `the ${open} simulator is shut: \`xcrun simctl boot ${device.udid}\` boots it, then push again`,
    );
  }
  const { udid } = device;
  if (!capture('xcrun', ['simctl', 'get_app_container', udid, id])) {
    throw new Error(`${id} is not on the ${open}: \`release\` installs it`);
  }
  const dir = mkdtempSync(join(tmpdir(), 'qa-push-'));
  try {
    const file = join(dir, 'payload.json');
    writeFileSync(file, JSON.stringify(apnsPayload(message)));
    run('xcrun', ['simctl', 'push', udid, id, file]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(
    `Pushed #${pick} to ${id} on the ${open}: ${message.title ?? ''} — ${message.body ?? ''}`,
  );
}

// A fresh QA stack sells its contract plans self-serve, so a tester reaches checkout without
// publishing a catalogue by hand (sc-117564). The product's own catalogue is left as it is.
export function selfServePlans(terms) {
  const contract = Object.keys(terms).filter((plan) => terms[plan].sales === 'contract');
  if (contract.length === 0) return null;
  return Object.fromEntries(
    Object.entries(terms).map(([plan, plan_]) => [
      plan,
      contract.includes(plan) ? { ...plan_, sales: 'self_serve' } : plan_,
    ]),
  );
}

// The plans version the API applies now, as Catalogue::latest picks it.
export const CURRENT_PLANS_SQL = `SELECT terms FROM catalogue_versions WHERE part = 'plans'
  ORDER BY (effective_from <= now()) DESC, CASE WHEN effective_from <= now() THEN effective_from END DESC,
  effective_from ASC, published_at DESC LIMIT 1`;

function stackSql(root, statement) {
  const psql = stackPsql(root);
  const answer = spawnSync('docker', [...psql, '-v', 'ON_ERROR_STOP=1', '-At', '-c', statement], {
    cwd: root,
    encoding: 'utf8',
  });
  if (answer.status !== 0) throw new Error(`psql: ${answer.stderr.trim()}`);
  return answer.stdout.trim();
}

function publishPlans(root, console_, terms, name, note) {
  const file = join(root, 'services/api/var', `${name}.json`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(terms));
  try {
    run(
      'docker',
      [
        ...console_,
        'app:catalogue:publish',
        'plans',
        name,
        `var/${name}.json`,
        '--agent=qa-env',
        `--note=${note}`,
      ],
      { cwd: root },
    );
  } finally {
    rmSync(file, { force: true });
  }
}

function stamp() {
  return new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
}

function sellPlansSelfServe(root, console_) {
  step('Contract plans, sold self-serve on this stack');
  const current = stackSql(root, CURRENT_PLANS_SQL);
  const terms = current ? selfServePlans(JSON.parse(current)) : null;
  if (!terms) {
    console.log('  every plan is already self-serve');
    return;
  }
  publishPlans(
    root,
    console_,
    terms,
    `qa-self-serve-${stamp()}`,
    'QA stack: contract plans sold self-serve, so checkout reaches the Paddle mock (sc-117564)',
  );
}

export const PLAN_SALES = ['contract', 'self_serve'];

export function parsePlans(args) {
  if (args.length === 0) throw new Error(`plans <plan>=<${PLAN_SALES.join('|')}> …`);
  return Object.fromEntries(
    args.map((arg) => {
      const [plan, sales] = arg.split('=');
      if (!plan || !PLAN_SALES.includes(sales)) {
        throw new Error(`"${arg}" is not <plan>=<${PLAN_SALES.join('|')}>`);
      }
      return [plan, sales];
    }),
  );
}

export function plansSoldAs(terms, sales) {
  const unknown = Object.keys(sales).filter((plan) => !(plan in terms));
  if (unknown.length > 0) {
    throw new Error(
      `no plan ${unknown.join(', ')}; the plans are ${Object.keys(terms).join(', ')}`,
    );
  }
  if (Object.entries(sales).every(([plan, sold]) => terms[plan].sales === sold)) return null;
  return Object.fromEntries(
    Object.entries(terms).map(([plan, plan_]) => [
      plan,
      plan in sales ? { ...plan_, sales: sales[plan] } : plan_,
    ]),
  );
}

async function plans(args) {
  const sales = parsePlans(args);
  const root = qaWorktree();
  const current = stackSql(root, CURRENT_PLANS_SQL);
  if (!current) throw new Error('this stack has no plans published; run setup first');
  const terms = plansSoldAs(JSON.parse(current), sales);
  const asked = Object.entries(sales)
    .map(([plan, sold]) => `${plan} ${sold}`)
    .join(', ');
  if (!terms) {
    console.log(`already sold so: ${asked}`);
    return;
  }
  publishPlans(
    root,
    ['compose', 'exec', '-T', 'api', 'php', 'bin/console'],
    terms,
    `qa-plans-${stamp()}`,
    `QA stack: ${asked} (sc-136043)`,
  );
  console.log(`published: ${asked}. setup sells contract plans self-serve again.`);
}

export const PADDLE_EVENTS = [
  'subscription.created',
  'subscription.updated',
  'subscription.canceled',
  'transaction.completed',
];

export function parsePaddle(args) {
  const [event, ...rest] = args;
  if (!PADDLE_EVENTS.includes(event)) {
    throw new Error(
      `paddle <event> ORG=<name or id> [PLAN=enterprise] [INTERVAL=month|year] [DECLINED=true|false] [AMOUNT=…] [CURRENCY=…]; the event is one of ${PADDLE_EVENTS.join(', ')}`,
    );
  }
  const values = Object.fromEntries(
    rest.map((arg) => {
      const at = arg.indexOf('=');
      if (at < 1) throw new Error(`${arg} is not NAME=value`);
      return [arg.slice(0, at), arg.slice(at + 1)];
    }),
  );
  if (!values.ORG) throw new Error('ORG=<organisation name or id> is needed');
  const interval = values.INTERVAL ?? 'month';
  if (!['month', 'year'].includes(interval)) throw new Error('INTERVAL is month or year');
  if (values.AMOUNT !== undefined && !/^\d+$/.test(values.AMOUNT)) {
    throw new Error('AMOUNT is a whole number of minor units, such as 4900');
  }
  return {
    event,
    organisation: values.ORG,
    plan: values.PLAN ?? 'enterprise',
    interval,
    declined: values.DECLINED === undefined ? null : values.DECLINED === 'true',
    amount: values.AMOUNT ?? null,
    currency: values.CURRENCY ?? null,
  };
}

// One subscription per organisation, so each event moves the same one. A declined one is
// refused by the mock when it is charged now, as a switch to yearly charges it.
export function paddleSubscriptionId(organisationId, declined = false) {
  return `sub_qa${declined ? '_declined' : ''}_${organisationId.replaceAll('-', '')}`;
}

export function paddleSignature(secret, body, timestamp) {
  const h1 = createHmac('sha256', secret).update(`${timestamp}:${body}`).digest('hex');
  return `ts=${timestamp};h1=${h1}`;
}

// In Paddle's own event shape (developer.paddle.com/webhooks), as much of it as the API reads.
export function paddleEvent(
  { event, organisationId, plan, interval, declined, amount, currency },
  now = new Date(),
  eventId = `evt_qa_${randomBytes(12).toString('hex')}`,
) {
  const subscriptionId = paddleSubscriptionId(organisationId, declined);
  const ends = new Date(now);
  if (interval === 'year') ends.setUTCFullYear(ends.getUTCFullYear() + 1);
  else ends.setUTCMonth(ends.getUTCMonth() + 1);
  const customData = { organisation_id: organisationId, plan };
  const canceled = event === 'subscription.canceled';
  const data = event.startsWith('subscription.')
    ? {
        id: subscriptionId,
        status: canceled ? 'canceled' : 'active',
        customer_id: 'ctm_01development00000000000',
        currency_code: currency,
        custom_data: customData,
        billing_cycle: { interval, frequency: 1 },
        current_billing_period: canceled
          ? null
          : { starts_at: paddleTime(now), ends_at: paddleTime(ends) },
        scheduled_change: null,
        canceled_at: canceled ? paddleTime(now) : null,
      }
    : {
        id: `txn_qa_${randomBytes(8).toString('hex')}`,
        status: 'completed',
        origin: 'subscription_recurring',
        subscription_id: subscriptionId,
        customer_id: 'ctm_01development00000000000',
        currency_code: currency,
        custom_data: customData,
        invoice_number: `QA-${now.getTime()}`,
        billed_at: paddleTime(now),
        updated_at: paddleTime(now),
        billing_period: { starts_at: paddleTime(now), ends_at: paddleTime(ends) },
        items: [
          {
            price: {
              description: `${plan} ${interval}`,
              billing_cycle: { interval, frequency: 1 },
            },
          },
        ],
        details: {
          totals: { subtotal: amount, tax: '0', total: amount, grand_total: amount },
        },
        payments: [
          {
            status: 'captured',
            amount,
            captured_at: paddleTime(now),
            method_details: {
              type: 'card',
              card: {
                type: 'visa',
                last4: '4242',
                expiry_month: 12,
                expiry_year: now.getUTCFullYear() + 3,
              },
            },
          },
        ],
      };
  return paddleEnvelope(event, data, now, eventId);
}

const paddleTime = (date) => date.toISOString().replace(/\.\d{3}Z$/, 'Z');

function paddleEnvelope(
  eventType,
  data,
  now,
  eventId = `evt_qa_${randomBytes(12).toString('hex')}`,
) {
  return { event_id: eventId, event_type: eventType, occurred_at: paddleTime(now), data };
}

function organisationIdOf(root, asked) {
  if (UUID.test(asked.toLowerCase())) return asked.toLowerCase();
  const quoted = `'${asked.replaceAll("'", "''")}'`;
  const ids = stackSql(root, `SELECT id FROM organisations WHERE name = ${quoted}`)
    .split('\n')
    .filter(Boolean);
  if (ids.length !== 1) {
    throw new Error(`${ids.length} organisations are named ${asked}; pass its id instead`);
  }
  return ids[0];
}

// The price the catalogue asks for the plan, in the organisation's billing currency.
function paddleAmount(root, organisationId, { plan, interval, amount, currency }) {
  const billed =
    currency ??
    (stackSql(
      root,
      `SELECT ba.currency FROM subscriptions s JOIN billing_accounts ba ON ba.id = s.billing_account_id
       WHERE s.organisation_id = '${organisationId}' LIMIT 1`,
    ) ||
      null);
  if (!billed) throw new Error('the organisation has no billing account yet: pass CURRENCY=…');
  const terms = JSON.parse(stackSql(root, CURRENT_PLANS_SQL) || '{}');
  if (!Object.hasOwn(terms, plan)) {
    throw new Error(
      `the catalogue has no ${plan} plan: PLAN is one of ${Object.keys(terms).join(', ')}`,
    );
  }
  if (amount) return { amount, currency: billed };
  const price = terms[plan]?.prices?.[billed]?.[interval];
  if (price === undefined) {
    throw new Error(`the catalogue has no ${plan} ${interval} price in ${billed}: pass AMOUNT=…`);
  }
  return { amount: String(price), currency: billed };
}

// An event without DECLINED follows the organisation's current subscription, so a cancel after a
// declined charge reaches the same subscription instead of a new one the API does not know.
export function declinedFrom(externalRef, organisationId) {
  return externalRef === paddleSubscriptionId(organisationId, true);
}

async function paddle(args) {
  const parsed = parsePaddle(args);
  const root = qaWorktree();
  const organisationId = organisationIdOf(root, parsed.organisation);
  const asked = {
    ...parsed,
    declined:
      parsed.declined ??
      declinedFrom(
        stackSql(
          root,
          `SELECT external_ref FROM subscriptions WHERE organisation_id = '${organisationId}' LIMIT 1`,
        ),
        organisationId,
      ),
  };
  const priced = paddleAmount(root, organisationId, asked);
  const secret = capture(
    'docker',
    ['compose', 'exec', '-T', 'api', 'printenv', 'PADDLE_WEBHOOK_SECRET'],
    {
      cwd: root,
    },
  );
  if (!secret) throw new Error('the api container has no PADDLE_WEBHOOK_SECRET');
  const payload = paddleEvent({ ...asked, ...priced, organisationId });
  const body = JSON.stringify(payload);
  const response = await fetch(`${CONFIG.urls.api}/api/webhooks/paddle`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Paddle-Signature': paddleSignature(secret, body, Math.floor(Date.now() / 1000)),
    },
    body,
  });
  if (!response.ok) throw new Error(`/api/webhooks/paddle answered ${response.status}`);
  console.log(
    `${payload.event_type} ${payload.event_id} taken: ${asked.plan} ${asked.interval}, ${priced.amount} ${priced.currency}, subscription ${paddleSubscriptionId(organisationId, asked.declined)}`,
  );
}

// The stub of Paddle.js a QA stack's web loads instead of Paddle's CDN (sc-135113). Paying in it
// posts the signed transaction.completed to the API, as Paddle would, so the credits arrive the
// way they do for real. No Paddle token is involved: the client token is a made-up one.
export const PADDLE_STUB_TOKEN = 'test_qa_stub';

export function paddleStubPort(ports) {
  return ports.AGENT_GATEWAY_PORT + 2;
}

export function paddleStubScript(origin) {
  return `(() => {
  let callback = () => {};
  window.Paddle = {
    Environment: { set() {} },
    Initialize(options) { callback = options.eventCallback ?? callback; },
    Checkout: {
      async open({ transactionId }) {
        const event = (name) => callback({ name });
        const answer = await fetch(${JSON.stringify(origin)} + '/complete', {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          body: transactionId,
        });
        if (answer.ok) event('checkout.completed');
        else console.error('QA Paddle stub:', await answer.text());
        event('checkout.closed');
      },
    },
  };
})();
`;
}

export function packTransactionEvent(transactionId, organisationId, credits, now = new Date()) {
  return paddleEnvelope(
    'transaction.completed',
    {
      id: transactionId,
      status: 'completed',
      custom_data: { organisation_id: organisationId, credits },
    },
    now,
  );
}

async function paddleStub() {
  if (!CONFIG.simulated) {
    throw new Error(
      'paddle-stub is not for the lan stack: the web is served over https and the stub is http on this machine, which a phone or another laptop cannot reach. Use a numbered QA stack.',
    );
  }
  const root = qaWorktree();
  const port = paddleStubPort(CONFIG.ports);
  const origin = `http://127.0.0.1:${port}`;
  const secret = capture(
    'docker',
    ['compose', 'exec', '-T', 'api', 'printenv', 'PADDLE_WEBHOOK_SECRET'],
    { cwd: root },
  );
  if (!secret) throw new Error('the api container has no PADDLE_WEBHOOK_SECRET');
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, GET',
  };
  const server = createServer(async (request, response) => {
    const send = (status, type, text) => {
      response.writeHead(status, { ...cors, 'Content-Type': type });
      response.end(text);
    };
    try {
      const path = new URL(request.url, origin).pathname;
      if (request.method === 'OPTIONS') return send(204, 'text/plain', '');
      if (request.method === 'GET' && path === '/paddle.js') {
        return send(200, 'text/javascript', paddleStubScript(origin));
      }
      if (request.method === 'POST' && path === '/complete') {
        let body = '';
        for await (const chunk of request) body += chunk;
        const id = body.trim();
        if (!/^[\w-]{1,64}$/.test(id)) return send(400, 'text/plain', 'not a transaction id');
        const rows = stackSql(
          root,
          `SELECT organisation_id || ' ' || credits FROM credit_pack_purchases WHERE transaction_ref = '${id}'`,
        );
        if (!rows) return send(404, 'text/plain', `no credit pack purchase ${id} on this stack`);
        const [organisationId, credits] = rows.split(' ');
        const payload = JSON.stringify(packTransactionEvent(id, organisationId, Number(credits)));
        const taken = await fetch(`${CONFIG.urls.api}/api/webhooks/paddle`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Paddle-Signature': paddleSignature(secret, payload, Math.floor(Date.now() / 1000)),
          },
          body: payload,
        });
        console.log(`${id}: ${credits} credits, the API answered ${taken.status}`);
        return taken.ok
          ? send(200, 'text/plain', 'paid')
          : send(502, 'text/plain', `API ${taken.status}`);
      }
      return send(404, 'text/plain', 'not found');
    } catch (error) {
      return send(500, 'text/plain', error instanceof Error ? error.message : String(error));
    }
  });
  await new Promise((done, fail) => server.once('error', fail).listen(port, '127.0.0.1', done));
  step('The web, on the stub');
  run('docker', ['compose', 'up', '-d', 'web'], {
    cwd: root,
    env: { PADDLE_CLIENT_TOKEN: PADDLE_STUB_TOKEN, PADDLE_SCRIPT_URL: `${origin}/paddle.js` },
  });
  console.log(
    `\nAdd credits on ${CONFIG.urls.web} now pays in the stub (${origin}). Ctrl-C ends it; \`docker compose up -d web\` puts the web back without it.`,
  );
  await new Promise(() => {});
}

export const GOOGLE_ACCOUNT_VARIABLES = [
  'GOOGLE_TEST_ACCOUNT_EMAIL',
  'GOOGLE_TEST_ACCOUNT_PASSWORD',
];
export const GOOGLE_RUNBOOK = 'docs/ops/google-sign-in-credentials.md';
export const MASK = '********';

export function envValue(text, name) {
  const line = text.split('\n').find((l) => l.startsWith(`${name}=`));
  if (line === undefined) return '';
  return line
    .slice(name.length + 1)
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2');
}

// Names the variable that is missing and never a value.
export function googleAccount(envText) {
  const account = Object.fromEntries(
    GOOGLE_ACCOUNT_VARIABLES.map((n) => [n, envValue(envText, n)]),
  );
  const missing = GOOGLE_ACCOUNT_VARIABLES.filter((n) => account[n] === '');
  if (missing.length) {
    throw new Error(
      `${missing.join(' and ')} ${missing.length > 1 ? 'are' : 'is'} missing or empty in the stack's root .env. Nothing was typed. See ${GOOGLE_RUNBOOK}.`,
    );
  }
  return {
    email: account.GOOGLE_TEST_ACCOUNT_EMAIL,
    password: account.GOOGLE_TEST_ACCOUNT_PASSWORD,
  };
}

// The forms a run may write a value in: as is, and percent-encoded or JSON-escaped.
export function forms(secret) {
  return [...new Set([secret, encodeURIComponent(secret), JSON.stringify(secret).slice(1, -1)])];
}

export function maskText(text, secret) {
  return forms(secret).reduce((out, form) => out.split(form).join(MASK), text);
}

// A stream is masked in pieces, so the tail that could be the start of the value waits for the next piece.
export function maskingStream(secret, write) {
  const keep = Math.max(...forms(secret).map((f) => f.length)) - 1;
  let held = '';
  return {
    push(chunk) {
      const text = maskText(held + chunk, secret);
      const cut = Math.max(0, text.length - keep);
      write(text.slice(0, cut));
      held = text.slice(cut);
    },
    end() {
      write(maskText(held, secret));
      held = '';
    },
  };
}

function files(dir) {
  try {
    if (statSync(dir).isFile()) return [dir];
    return readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => join(e.parentPath, e.name));
  } catch {
    return [];
  }
}

function holds(path, secret) {
  const bytes = readFileSync(path);
  return forms(secret).some((form) => bytes.includes(Buffer.from(form)));
}

// The files under the places that hold the value. It prints none of it.
export function filesHolding(places, secret) {
  return places.flatMap(files).filter((path) => {
    try {
      return holds(path, secret);
    } catch {
      return false;
    }
  });
}

// Rewrites text a run left behind. A binary file (a screenshot) is left to filesHolding to report.
export function scrub(places, secret) {
  const scrubbed = [];
  for (const path of filesHolding(places, secret)) {
    const text = readFileSync(path, 'utf8');
    if (text.includes('\u0000')) continue;
    writeFileSync(path, maskText(text, secret));
    scrubbed.push(path);
  }
  return scrubbed;
}

export function newerRuns(dir, since) {
  try {
    return readdirSync(dir)
      .map((name) => join(dir, name))
      .filter((path) => statSync(path).mtimeMs >= since);
  } catch {
    return [];
  }
}

// The Google testing account's password reaches Maestro in its environment, never as a flow
// argument, and every place a run writes is masked once it ends (sc-141595).
async function googleSignIn(args) {
  const root = qaWorktree();
  if (!args.includes('--android'))
    throw new Error('google-sign-in runs on the emulator: add --android');
  const { email, password } = googleAccount(readIf(join(root, '.env')) ?? '');
  const device = maestroDevice(args);
  const out = join(root, '.qa', 'google-sign-in');
  spawnSync('rm', ['-rf', out]);
  mkdirSync(out, { recursive: true });
  const flows = join(root, '.qa/.maestro-android');
  aloneFlows(join(root, 'apps/mobile/.maestro'), flows, {
    catalogues: catalogues(root),
    onAndroid: true,
  });
  const started = Date.now();
  const tools = androidTools();
  const code = await new Promise((done) => {
    const child = spawn(
      maestroBin() ?? 'maestro',
      [
        ...maestroTarget(device, true, CONFIG.driverPort),
        'test',
        '--debug-output',
        out,
        join(flows, 'google-sign-in.yaml'),
      ],
      {
        cwd: root,
        env: {
          ...process.env,
          ...tools.env,
          MAESTRO_GOOGLE_EMAIL: email,
          MAESTRO_GOOGLE_PASSWORD: password,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    const streams = [
      [child.stdout, process.stdout],
      [child.stderr, process.stderr],
    ].map(([from, to]) => {
      const mask = maskingStream(password, (text) => to.write(text));
      from.setEncoding('utf8');
      from.on('data', (chunk) => mask.push(chunk));
      from.on('end', () => mask.end());
      return mask;
    });
    child.on('exit', (status) => done(status));
    child.on('error', () => done(1));
    void streams;
  });
  const places = [out, ...newerRuns(join(homedir(), '.maestro/tests'), started - 1000)];
  scrub(places, password);
  const left = filesHolding(places, password);
  if (left.length) {
    process.stderr.write(`\nThe password is still in: ${left.join(', ')}. Delete them.\n`);
    process.exitCode = 1;
  }
  console.log(`\nEvidence in ${out}. Runbook: ${GOOGLE_RUNBOOK}`);
  if (code !== 0) process.exitCode = 1;
}

// Lists the files that hold the password, without printing it (sc-141595).
function googleLeaks() {
  const root = qaWorktree();
  const { password } = googleAccount(readIf(join(root, '.env')) ?? '');
  const tracked = spawnSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })
    .stdout.split('\0')
    .filter(Boolean)
    .map((path) => join(root, path));
  const found = [
    ...filesHolding([join(root, '.qa'), join(homedir(), '.maestro')], password),
    ...tracked.filter((path) => filesHolding([path], password).length),
  ];
  console.log(found.length ? found.join('\n') : 'no file holds the password');
  if (found.length) process.exitCode = 1;
}

// The crontab's jobs, on this stack, for a story that needs a timed job to run (sc-145329).
function scheduler([state = 'status']) {
  const root = qaWorktree();
  const scheduler = ['--profile', 'scheduler'];
  if (state === 'on') {
    run('docker', ['compose', ...scheduler, 'up', '-d', 'scheduler'], { cwd: root });
  } else if (state === 'off') {
    run('docker', SCHEDULER_OFF, { cwd: root });
  } else if (state === 'status') {
    run('docker', ['compose', ...scheduler, 'ps', '-a', 'scheduler'], { cwd: root });
  } else {
    throw new Error(`scheduler ${state}: one of on, off, status`);
  }
}

// Which requests the proxy touches: every call to the API, whatever its method.
export function proxyArgs(urls, root) {
  const port = new URL(urls.proxy).port;
  return [
    join(root, 'scripts/qa-slow-proxy.mjs'),
    '--target',
    urls.api,
    '--method',
    '*',
    '--path',
    '^/api/',
    '--delay',
    '0',
    '--port',
    port,
  ];
}

const psArgs = (pid) =>
  spawnSync('ps', ['-o', 'args=', '-p', String(pid)], { encoding: 'utf8' }).stdout;

// The pid file outlives the process: a pid is the proxy's only while its command line says so.
export function isProxy(pid, args = psArgs) {
  return Number.isInteger(pid) && pid > 0 && String(args(pid)).includes('qa-slow-proxy.mjs');
}

function proxyPid(root, args = psArgs) {
  const file = join(root, '.qa/proxy.pid');
  if (!existsSync(file)) return null;
  const pid = Number(readFileSync(file, 'utf8'));
  return isProxy(pid, args) ? pid : null;
}

// What the bundler and the reversed ports are told while this stack's proxy is running.
export function proxyEnv(root, urls = CONFIG.urls, args = psArgs, env = process.env) {
  if (env.QA_API_URL) return { QA_API_URL: env.QA_API_URL };
  return urls.proxy && proxyPid(root, args) !== null ? { QA_API_URL: urls.proxy } : {};
}

async function proxy([action = 'status']) {
  const root = qaWorktree();
  const pidFile = join(root, '.qa/proxy.pid');
  const url = CONFIG.urls.proxy;
  if (!url) {
    throw new Error(`the ${CONFIG.project} stack has no proxy: its port would pass 65535`);
  }
  const answers = async () => {
    try {
      return (await fetch(`${url}/__qa/mode/off`, { signal: AbortSignal.timeout(2000) })).ok;
    } catch {
      return false;
    }
  };
  const stopRunning = () => {
    const pid = proxyPid(root);
    if (pid !== null) process.kill(-pid, 'SIGTERM');
    rmSync(pidFile, { force: true });
  };
  if (action === 'status') {
    const up = proxyPid(root) !== null && (await answers());
    console.log(up ? `proxy up at ${url}, reaching ${CONFIG.urls.api}` : 'proxy not running');
    return;
  }
  if (action === 'stop') {
    stopRunning();
    console.log(
      'proxy stopped\nA bundler started while it ran still points the app at it: restart it with qa-env serve.',
    );
    return;
  }
  if (action !== 'start') throw new Error(`proxy ${action}: one of start, stop, status`);
  stopRunning();
  mkdirSync(join(root, '.qa'), { recursive: true });
  const log = openSync(join(root, '.qa/proxy.log'), 'a');
  const child = spawn(process.execPath, proxyArgs(CONFIG.urls, root), {
    cwd: root,
    detached: true,
    stdio: ['ignore', log, log],
    env: withoutRunMark(process.env),
  });
  writeFileSync(pidFile, String(child.pid));
  child.unref();
  for (let i = 0; i < 20 && !(await answers()); i++) await pause(250);
  if (!(await answers())) throw new Error(`the proxy did not answer at ${url}: see .qa/proxy.log`);
  console.log(
    `proxy up at ${url} → ${CONFIG.urls.api}\nRestart the bundler with qa-env serve: it points the app at the proxy while the proxy runs.\nFlows switch it with ${'${PROXY_URL}'}/__qa/mode/<off|delay:<ms>|drop|status:<code>>\nTo stop it: qa-env proxy stop`,
  );
}

const COMMANDS = {
  proxy,
  scheduler,
  setup,
  'browser-host': browserHost,
  checkout,
  status,
  serve,
  ios,
  keys,
  press,
  android,
  release,
  'release-build': releaseBuildInUnit,
  push,
  link,
  'sandbox-return': sandboxReturn,
  talkback,
  maestro,
  'google-sign-in': googleSignIn,
  'google-leaks': googleLeaks,
  batch,
  hierarchy,
  account,
  code,
  'whatsapp-delivered': whatsappDelivered,
  'mail-delivered': mailDelivered,
  'mail-reply': mailReply,
  chrome,
  paddle,
  'paddle-stub': paddleStub,
  plans,
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const flag = argv.indexOf('--tester');
  if (flag !== -1) {
    const asked = argv[flag + 1] === LAN ? LAN : Number(argv[flag + 1]);
    if (OWN_TESTER !== null && asked !== LAN && asked !== OWN_TESTER) {
      console.error(`this harness belongs to tester ${CONFIG.tester}, not ${argv[flag + 1]}`);
      process.exit(2);
    }
    CONFIG = qaConfig(asked);
    argv.splice(flag, 2);
  }
  const borrow = argv.indexOf('--borrow');
  if (borrow !== -1) {
    BORROW = argv[borrow + 1];
    argv.splice(borrow, 2);
  }
  CONFIG = configFor(CONFIG.tester, null, readFileSync, startupOptions(argv[0]));
  // Node reads extra CAs only at start, so the lan harness reaches its https API as a child.
  const ca = join(lanCaDir(), 'ca.crt');
  if (!CONFIG.simulated && existsSync(ca) && process.env.NODE_EXTRA_CA_CERTS !== ca) {
    const child = spawnSync(process.execPath, process.argv.slice(1), {
      stdio: 'inherit',
      env: { ...process.env, NODE_EXTRA_CA_CERTS: ca },
    });
    process.exit(child.status ?? 1);
  }
  const [name, ...args] = argv;
  const command = COMMANDS[name ?? 'status'];
  if (!command) {
    console.error(`unknown command ${name}. One of: ${Object.keys(COMMANDS).join(', ')}`);
    process.exit(2);
  }
  try {
    await command(args);
  } catch (error) {
    process.stderr.write(`\n✗ ${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  }
}
