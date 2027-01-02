import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createVerify, X509Certificate } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { inflateSync } from 'node:zlib';

import { describe, expect, it, vi } from 'vitest';

import {
  servicesAfterMigrations,
  deliveredReport,
  mailEvent,
  mailReceived,
  reportableEmailsSql,
  snsPost,
  talkbackConsoleRotation,
  talkbackSaid,
  talkbackPlan,
  sendConsoleSteps,
  talkbackSteps,
  TALKBACK_HOLD_MS,
  allowCleartext,
  apnsPayload,
  expoPushes,
  pushPick,
  aloneFlows,
  answers,
  emulatorJournalArgs,
  emulatorUnitGone,
  waitForBoot,
  bootTries,
  maestroDriverEnv,
  maestroTooOld,
  maestroVersion,
  MAESTRO_MINIMUM,
  REMOTE_DRIVER_STARTUP_MS,
  maestroBudgetMs,
  IOS_DRIVER_STARTUP_MS,
  driverStartupMs,
  apiControl,
  withoutReverse,
  apiMoves,
  apiStateOf,
  startServices,
  batchCheck,
  hideKeysOnEmulator,
  bareScreenshots,
  refuseBareScreenshots,
  englishMatchers,
  refuseEnglishMatchers,
  batchFlow,
  batchRuns,
  afterRun,
  assertBundler,
  bundlerAnswers,
  bundlerCommand,
  coldBatch,
  batchSummary,
  physicalSize,
  portraitRotation,
  landscapeRotation,
  pasteOnEmulator,
  capture,
  ANDROID_START,
  startParts,
  iosExpoGoStops,
  batchReset,
  androidToolsReset,
  expoGoMenuScroll,
  toolsSwitch,
  expoGoPrefs,
  TOOLS_BUTTON,
  MENU_ONBOARDED,
  SCREEN_READER_OFF,
  TEXT_SIZE_RESET,
  STYLUS_HANDWRITING_OFF,
  driverBuilds,
  driverPids,
  leftDriverSay,
  clearForBatch,
  clearDriver,
  bundlerArgs,
  bundlerGroups,
  stopGroups,
  replaceBundler,
  bundlerEnv,
  serveSpawnOptions,
  bundlerSpawnOptions,
  withoutRunMark,
  commitTarget,
  checkId,
  codeStep,
  databaseCommands,
  databaseStepName,
  stepFailure,
  dependencySteps,
  composeBatch,
  localise,
  parseBatch,
  parseCode,
  parseVars,
  checkOrientation,
  readyReport,
  readyJson,
  accountKind,
  inviteAndAccept,
  secondOwner,
  REBUILD,
  rebuildCommands,
  SCHEDULER_OFF,
  rerunHints,
  runId,
  runAsync,
  runBudgetMs,
  API_BACK_MS,
  bothBack,
  holdClocks,
  loadWarning,
  startHelper,
  aloneHelper,
  membershipChanges,
  completeProfile,
  colleagueOnPlan,
  COLLEAGUE_BEAT_MS,
  keptOwner,
  madeAccount,
  domainPause,
  serviceStatement,
  STEP_MS,
  totp,
  androidFlows,
  androidPackage,
  androidSdk,
  branchForStory,
  CACHE_CLEARER,
  clearApiCache,
  freshBatchDir,
  servicesMountingApi,
  withApiStopped,
  execOutput,
  staleInContainer,
  defaultNetwork,
  COMPOSE_PROJECT,
  emulatorAbi,
  emulatorFor,
  emulatorNamed,
  avdHolder,
  heldAvdMessage,
  api30Image,
  api35Image,
  API35_EMULATOR,
  API30_EMULATOR,
  emulatorGpu,
  emulatorHostOf,
  lenderTester,
  assertLenderIdle,
  agentsFile,
  testerRole,
  testerOffset,
  remoteEmulatorCommand,
  remoteEmulatorScript,
  adbAnnouncement,
  shouldAnnounce,
  keepAnnounced,
  droppedSerialNotice,
  lostSessionReason,
  silentEmulatorReason,
  reannounceEmulator,
  pickPlayImage,
  missingRemoteTools,
  SSH_OPTIONS,
  REACH_TIMEOUT_MS,
  missingAvdTools,
  expoGoApk,
  expoGoFits,
  expoGoIosClient,
  expoGoRunning,
  expoSdkMajor,
  flowUrls,
  proxyArgs,
  isProxy,
  proxyEnv,
  forAndroid,
  openIntent,
  linkIntent,
  sandboxForm,
  sandboxRedirect,
  sandboxTab,
  MAX_RESUMES,
  renewingSession,
  resumeBatch,
  runHeld,
  finishBatch,
  KEPT_LOG_BYTES,
  trimMaestroLogs,
  maestroTarget,
  missingCmdlineTools,
  setupAgain,
  unauthorizedWarning,
  setUpLocalEmulators,
  withAvdRam,
  parseTarget,
  hardwareKeyboardOff,
  KEYBOARD_SETTLE_MS,
  connectHardwareKeyboard,
  hardwareKeyboardCalls,
  hardwareKeyboardCommand,
  keysRequest,
  pressRequest,
  PRESS_USAGE,
  pressShotName,
  PRESS_SETTLE_SECONDS,
  pressUnchangedNote,
  KEYS_USAGE,
  usesDeviceHub,
  onScreenKeysSteps,
  expoGoLinkApproval,
  expoGoLinkApproved,
  passwordAutoFillFiles,
  passwordAutoFillOff,
  playImage,
  QA_OVERRIDES,
  QA_PORTS,
  LAN,
  LAN_PROXY_COMPOSE,
  PROXIED,
  certCovers,
  ensureLanCertificate,
  lanCaDir,
  lanPushValues,
  savedLanPush,
  realPushKeys,
  firebaseFile,
  REAL_PUSH_FILE,
  lanProxy,
  lanAddress,
  qaConfig,
  browserHostOf,
  defaultBrowserHost,
  savedBrowserHost,
  configFor,
  composeProjectOverride,
  startupOptions,
  BROWSER_HOST_FILE,
  qrPng,
  APP_SERVICES,
  launchVideo,
  recordingSize,
  mp4Duration,
  launchTime,
  launchRecorded,
  launchStarted,
  retakeReason,
  surfaceOrientation,
  iosBundle,
  clearIosRelease,
  uninstallHeld,
  UNINSTALL_BOOTS,
  iosReleases,
  recordIosRelease,
  releaseApk,
  releaseApp,
  releaseDecision,
  releaseBuildUnit,
  releaseUnitArgs,
  releasePlatform,
  releaseLink,
  bootCommands,
  shutCommands,
  simulatorArch,
  staleBuilds,
  staleLogs,
  iosBuildEnv,
  iosReleaseBuildArgs,
  xcodeWorkspace,
  keptSecretSource,
  renderQaEnv,
  reversedPorts,
  unreversed,
  restoreReverses,
  reversePorts,
  simulatorFor,
  TESTERS,
  testerOf,
  experienceResumed,
  lastBundleRun,
  reloadUntilRun,
  openUntilShown,
  bundlerRefuses,
  linkedBundlerRefuses,
  experienceShown,
  emulatorUnitStopper,
  waitForEmulatorStop,
  clearEmulatorUnit,
  ownServices,
  provisionSql,
  lockSql,
  emptySql,
  MOVING,
  MOVED,
  SHARED_OIDC_PORTS,
  sharedOverlay,
  withComposeFile,
  sharedDbMoves,
  sharedOverrides,
  stackConfig,
  stackDatabase,
  STACK_DATABASE_PASSWORD,
  withStackPassword,
} from './qa-env.mjs';

// Node may run a timer a millisecond before Date.now() says it is due.
const TIMER_EARLY_MS = 1;

// A port left at its development default is two stacks fighting over it, and a
// missing project name is the QA reset dropping the developer's database.
// Google's testing web client lists each stack's return on localhost, which it takes and 127.0.0.1 it may not (sc-135116).
const GOOGLE_LISTS_LOCALHOST = 'OAUTH_GOOGLE_RETURN_URI';

describe('the QA .env', () => {
  const example = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
  const rendered = renderQaEnv(example);
  const values = Object.fromEntries(
    rendered
      .split('\n')
      .map((line) => /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line))
      .filter((match) => match !== null)
      .map(([, key, value]) => [key, value]),
  );

  it('names its own compose project', () => {
    expect(values.COMPOSE_PROJECT_NAME).toBe(COMPOSE_PROJECT);
  });

  it('sets the QA deployment kind in the generated environment', () => {
    expect(values.DEPLOY_KIND).toBe('qa');
  });

  it('asks the address stand-in, never Google (sc-141233)', () => {
    expect(values.ADDRESS_ENDPOINT).toBe('http://smocker:8080/google');
  });

  it('moves every port the example publishes', () => {
    const examplePorts = [...example.matchAll(/^([A-Z_]+_PORT)=/gm)].map(([, key]) => key);

    expect(examplePorts.length).toBeGreaterThan(5);
    for (const key of examplePorts) {
      expect(QA_PORTS, `${key} has no QA port`).toHaveProperty(key);
      expect(values[key]).toBe(String(QA_PORTS[key]));
    }
  });

  it('points nothing a browser reaches at a development port', () => {
    const developmentPorts = [...example.matchAll(/^[A-Z_]+_PORT=(\d+)/gm)].map(([, p]) => p);

    for (const [key, list] of Object.entries(values)) {
      if (key === GOOGLE_LISTS_LOCALHOST) continue;
      for (const value of list.split(/[ ,]/)) {
        if (
          !/^https?:\/\//.test(value) ||
          /^https?:\/\/(postgres|redis|mercure|storage|mailpit|smocker|oidc)\b/.test(value)
        )
          continue;
        for (const port of developmentPorts) {
          expect(value, key).not.toMatch(new RegExp(`:${port}\\b`));
        }
        expect(value, key).not.toContain('localhost');
      }
    }
  });

  it('keeps everything the example declares, once', () => {
    for (const [, key] of example.matchAll(/^([A-Z][A-Z0-9_]*)=/gm)) {
      expect(rendered.match(new RegExp(`^${key}=`, 'gm')), key).toHaveLength(1);
    }
  });

  it('appends an override the example does not declare', () => {
    expect(renderQaEnv('API_PORT=8080\n', { API_PORT: 1, NEW_THING: 'x' })).toMatch(
      /^API_PORT=1$[\s\S]*^NEW_THING=x$/m,
    );
  });

  it('carries the Google secret and test account from the previous .env across a rewrite', () => {
    const previous =
      'API_PORT=1\nOAUTH_GOOGLE_WEB_CLIENT_SECRET=s\nGOOGLE_TEST_ACCOUNT_EMAIL=a@b\nGOOGLE_TEST_ACCOUNT_PASSWORD=p=q\n';
    const out = renderQaEnv('API_PORT=8080\n', { API_PORT: 2 }, 'p', undefined, previous);
    expect(out).toMatch(/^OAUTH_GOOGLE_WEB_CLIENT_SECRET=s$/m);
    expect(out).toMatch(/^GOOGLE_TEST_ACCOUNT_EMAIL=a@b$/m);
    expect(out).toMatch(/^GOOGLE_TEST_ACCOUNT_PASSWORD=p=q$/m);
    expect(renderQaEnv('API_PORT=8080\n', { API_PORT: 2 })).not.toMatch(/GOOGLE/);
  });

  it('takes a missing key from the owner testing file, the stack own .env first', () => {
    const root = mkdtempSync(join(tmpdir(), 'kept-'));
    const home = mkdtempSync(join(tmpdir(), 'home-'));
    mkdirSync(join(home, '.config/soirely'), { recursive: true });
    writeFileSync(join(root, '.env'), 'GOOGLE_TEST_ACCOUNT_EMAIL=own\n');
    writeFileSync(
      join(home, '.config/soirely/google-testing.env'),
      'GOOGLE_TEST_ACCOUNT_EMAIL=file\nOAUTH_GOOGLE_WEB_CLIENT_SECRET=s\n',
    );
    const out = renderQaEnv('A=1\n', {}, 'p', undefined, keptSecretSource(root, home));
    expect(out).toMatch(/^GOOGLE_TEST_ACCOUNT_EMAIL=own$/m);
    expect(out).toMatch(/^OAUTH_GOOGLE_WEB_CLIENT_SECRET=s$/m);
  });

  it('carries every override, the database password filled in', () => {
    const password = values[STACK_DATABASE_PASSWORD];
    expect(password).toMatch(/^[0-9a-f]{48}$/);
    for (const [key, value] of Object.entries(QA_OVERRIDES)) {
      expect(values[key], key).toBe(
        String(value).replace(/\{\{STACK_DATABASE_PASSWORD\}\}/, password),
      );
    }
  });
});

// compose.yaml reads the .env, and its defaults name the development stack. An override it
// never reads leaves the default in force, which is how the sign-in sandbox once stayed on
// the developer's port for every QA stack.
describe('the QA .env against compose.yaml', () => {
  const compose = readFileSync(new URL('../compose.yaml', import.meta.url), 'utf8');
  const readByTheHarness = [
    'COMPOSE_PROJECT_NAME',
    'COMPOSE_PROFILES',
    'SHARED_NETWORK',
    STACK_DATABASE_PASSWORD,
    'MAILPIT_URL',
    'METRO_PORT',
    'AGENT_GATEWAY_PORT',
  ];

  it('sets only what compose reads', () => {
    for (const key of Object.keys(QA_OVERRIDES)) {
      if (readByTheHarness.includes(key)) continue;
      expect(compose, `compose.yaml never reads ${key}`).toMatch(new RegExp(`\\$\\{${key}[:}]`));
    }
  });

  it('leaves the scheduler off on every QA stack, and reachable only through its profile', () => {
    for (const tester of [...TESTERS, LAN]) {
      expect(qaConfig(tester, '192.168.1.40').overrides.COMPOSE_PROFILES).toBeUndefined();
    }
    const scheduler = /\n {2}scheduler:\n([\s\S]*?)\n\n/.exec(compose)?.[1] ?? '';
    expect(scheduler).toContain('profiles: [scheduler]');
    expect(scheduler).toContain('supercronic -json /app/config/crontab');
  });

  it('backs off the waiting workers: a doubling sleep from 15 s, capped at 120 s', () => {
    const root = fileURLToPath(new URL('..', import.meta.url));
    const config = spawnSync(
      'docker',
      ['compose', '--profile', 'scheduler', 'config', '--format', 'json'],
      {
        cwd: root,
        encoding: 'utf8',
      },
    );
    expect(config.status, config.stderr).toBe(0);
    const services = JSON.parse(config.stdout).services;
    const waiting = servicesAfterMigrations(services);
    expect(waiting).toContain('scheduler');
    expect(waiting.length).toBeGreaterThan(2);
    for (const name of waiting) {
      const script = services[name].command.join(' ');
      expect(script, name).toContain('wait=15;');
      expect(script, name).toContain('sleep $$wait');
      expect(script, name).toContain('[ $$wait -ge 120 ] || wait=$$((wait * 2))');
      expect(script, name).not.toContain('sleep 15');
    }
  });

  it("prints the crontab's job lines before the scheduler hands over to supercronic", () => {
    const scheduler = /\n {2}scheduler:\n([\s\S]*?)\n\n/.exec(compose)?.[1] ?? '';
    const print = scheduler.indexOf("grep -E '^[[:space:]]*[^#[:space:]]' /app/config/crontab;");
    expect(print).toBeGreaterThan(-1);
    expect(print).toBeLessThan(scheduler.indexOf('exec supercronic'));
    expect(
      scheduler.replaceAll('${SCHEDULER_DELAY_SECONDS:-0}', '').replaceAll('$$', ''),
    ).not.toContain('$');
  });

  it("starts no two stacks' jobs in the same second, and a stack with no delay reads the file itself", () => {
    const delays = [...TESTERS, LAN].map((tester) =>
      Number(qaConfig(tester, '192.168.1.40').overrides.SCHEDULER_DELAY_SECONDS),
    );
    expect(new Set(delays).size).toBe(delays.length);
    expect(Math.min(...delays)).toBe(0);
    expect(Math.max(...delays)).toBeLessThan(60);
    const scheduler = /\n {2}scheduler:\n([\s\S]*?)\n\n/.exec(compose)?.[1] ?? '';
    expect(scheduler).toContain(
      '[ ${SCHEDULER_DELAY_SECONDS:-0} = 0 ] && exec supercronic -json /app/config/crontab;',
    );
    expect(scheduler).toContain(
      "sed 's# php /app/bin/console # sleep ${SCHEDULER_DELAY_SECONDS:-0} \\&\\& php /app/bin/console #'",
    );
  });

  it('delays every job line of the crontab', () => {
    const crontab = readFileSync(
      new URL('../services/api/config/crontab', import.meta.url),
      'utf8',
    );
    const jobs = crontab.split('\n').filter((line) => /^\s*[^#\s]/.test(line));
    expect(jobs.length).toBeGreaterThan(0);
    expect(jobs.filter((line) => !line.includes(' php /app/bin/console '))).toEqual([]);
  });

  it('overrides every default that reaches the development stack', () => {
    const defaults = [...compose.matchAll(/\$\{([A-Z][A-Z0-9_]*):-([^}]*)/g)];
    const local = defaults.filter(([, , value]) => value.includes('localhost'));

    expect(local.length).toBeGreaterThan(5);
    for (const [, key] of local) {
      expect(QA_OVERRIDES, `${key} keeps its development default`).toHaveProperty(key);
    }
  });

  it('sends every sign-in to its own sandbox', () => {
    for (const tester of TESTERS) {
      const { ports, overrides, app } = qaConfig(tester);
      const sandbox = `http://127.0.0.1:${ports.OIDC_PORT}/`;
      const signIn = [
        overrides.SOIRELY_GOOGLE_AUTHORIZE_URL,
        overrides.SOIRELY_APPLE_AUTHORIZE_URL,
        app.EXPO_PUBLIC_GOOGLE_AUTHORIZE_URL,
        app.EXPO_PUBLIC_GOOGLE_TOKEN_URL,
        app.EXPO_PUBLIC_APPLE_AUTHORIZE_URL,
        app.EXPO_PUBLIC_APPLE_TOKEN_URL,
      ];

      for (const url of signIn) expect(url).toMatch(new RegExp(`^${sandbox}`));
      expect(overrides.OAUTH_GOOGLE_ISSUERS.split(',')).toContain(`${sandbox}google`);
      expect(overrides.OAUTH_APPLE_ISSUERS.split(',')).toContain(`${sandbox}apple`);
      expect(overrides.SSO_SANDBOX_ORIGINS).toBe(`http://oidc:8080=${sandbox.slice(0, -1)}`);
      expect(app.EXPO_PUBLIC_API_URL).toBe(`http://127.0.0.1:${ports.API_PORT}`);
      expect(app.EXPO_PUBLIC_WEB_URL).toBe(`http://127.0.0.1:${ports.WEB_PORT}`);
      expect(app.EXPO_PUBLIC_MERCURE_URL).toBe(
        `http://127.0.0.1:${ports.MERCURE_PORT}/.well-known/mercure`,
      );
    }
  });

  it('signs in whoever the tester types, so two owners are two accounts', () => {
    for (const tester of TESTERS) {
      const name = qaConfig(tester).overrides.OIDC_CONFIG;
      const sandbox = JSON.parse(
        readFileSync(new URL(`../infra/oidc/${name}`, import.meta.url), 'utf8'),
      );

      expect(sandbox.interactiveLogin).toBe(true);
      expect(sandbox.loginPagePath).toBe('/config/login.html');
    }
    expect(compose).toContain('JSON_CONFIG_PATH: /config/${OIDC_CONFIG:-oidc.json}');
  });

  it('gives each typed name the verified email a first provider sign-in needs', () => {
    const page = readFileSync(new URL('../infra/oidc/login.html', import.meta.url), 'utf8');
    const script = page.match(/<script>([\s\S]*?)<\/script>/)[1];
    const signIn = (typed) => {
      const form = { username: { value: typed }, claims: { value: '' } };
      let submit;
      runInNewContext(script, {
        document: {
          querySelector: () => ({ addEventListener: (_, handler) => (submit = handler) }),
        },
      });
      submit({ target: form });
      return JSON.parse(form.claims.value);
    };

    expect(signIn('owner-a')).toEqual({ email: 'owner-a@example.com', email_verified: true });
    expect(signIn(' owner b ')).toEqual({ email: 'owner-b@example.com', email_verified: true });
    expect(signIn('guest@example.org')).toEqual({
      email: 'guest@example.org',
      email_verified: true,
    });
  });
});

describe('the stack a person tests on', () => {
  it('serves every address on the network address, on ports no other stack holds', () => {
    const { project, urls, app, ports } = qaConfig(LAN, '192.168.1.40');

    expect(project).toBe('soirely-qa-lan');
    expect(urls.web).toBe(`https://192.168.1.40:${ports.WEB_PORT}`);
    expect(urls.metro).toBe(`exp://192.168.1.40:${ports.METRO_PORT}`);
    expect(app.EXPO_PUBLIC_API_URL).toBe(`https://192.168.1.40:${ports.API_PORT}`);
    expect(app.EXPO_PUBLIC_WEB_URL).toBe(`https://192.168.1.40:${ports.WEB_PORT}`);
    expect(app.REACT_NATIVE_PACKAGER_HOSTNAME).toBe('192.168.1.40');
    const taken = new Set(TESTERS.flatMap((tester) => Object.values(qaConfig(tester).ports)));
    for (const port of Object.values(ports)) {
      expect(taken.has(port)).toBe(false);
      expect(port).toBeLessThan(65536);
    }
  });

  it('builds every proxied address over https, and leaves the bundler on http', () => {
    const { urls, app, overrides, ports } = qaConfig(LAN, '192.168.1.40');
    const host = 'https://192.168.1.40';

    expect(urls.api).toBe(`${host}:${ports.API_PORT}`);
    expect(urls.mercure).toBe(`${host}:${ports.MERCURE_PORT}/.well-known/mercure`);
    expect(urls.mailpit).toBe(`${host}:${ports.MAILPIT_UI_PORT}`);
    expect(urls.smocker).toBe(`http://192.168.1.40:${ports.SMOCKER_UI_PORT}`);
    expect(overrides.STORAGE_PUBLIC_ENDPOINT).toBe(`${host}:${ports.STORAGE_PORT}`);
    expect(overrides.SOIRELY_GOOGLE_AUTHORIZE_URL).toBe(
      `${host}:${ports.OIDC_PORT}/google/authorize`,
    );
    expect(overrides.CORS_EXPO_WEB_ORIGIN).toBe(`http://192.168.1.40:${ports.METRO_PORT}`);
    for (const [key, value] of Object.entries(app)) {
      if (key.endsWith('_URL')) expect(value, key).toMatch(/^https:\/\//);
    }
    expect(overrides.COMPOSE_FILE).toBe(`compose.yaml:${LAN_PROXY_COMPOSE}`);
  });

  it('leaves the agent stacks on plain http at 127.0.0.1, with no proxy', () => {
    for (const tester of TESTERS) {
      const { urls, overrides, app } = qaConfig(tester);
      expect(urls.api).toMatch(/^http:\/\/127\.0\.0\.1:/);
      expect(app.EXPO_PUBLIC_API_URL).toMatch(/^http:\/\/127\.0\.0\.1:/);
      expect(overrides.COMPOSE_FILE).toBeUndefined();
    }
  });

  it('moves what a browser reaches to the browser host, and leaves the app on 127.0.0.1', () => {
    for (const tester of TESTERS) {
      const host = defaultBrowserHost(tester);
      const { ports, urls, browser, overrides, app } = qaConfig(tester, undefined, {
        browserHost: host,
      });
      const named = (port) => `http://${host}:${ports[port]}`;
      const address = (port) => `http://127.0.0.1:${ports[port]}`;

      expect(urls.web).toBe(named('WEB_PORT'));
      expect(overrides.CORS_WEB_ORIGIN).toBe(named('WEB_PORT'));
      expect(overrides.SOIRELY_API_URL).toBe(named('API_PORT'));
      expect(browser.api).toBe(named('API_PORT'));
      expect(overrides.SOIRELY_MERCURE_URL).toBe(`${named('MERCURE_PORT')}/.well-known/mercure`);
      expect(overrides.MERCURE_PUBLIC_URL).toBe(`${named('MERCURE_PORT')}/.well-known/mercure`);
      expect(overrides.MERCURE_CORS_ORIGINS.split(' ')).toEqual([
        named('WEB_PORT'),
        address('METRO_PORT'),
      ]);
      expect(overrides.SOIRELY_GOOGLE_AUTHORIZE_URL).toBe(`${named('OIDC_PORT')}/google/authorize`);
      expect(overrides.SOIRELY_APPLE_AUTHORIZE_URL).toBe(`${named('OIDC_PORT')}/apple/authorize`);
      for (const provider of ['google', 'apple']) {
        const issuers = overrides[`OAUTH_${provider.toUpperCase()}_ISSUERS`].split(',');
        expect(issuers).toContain(`${named('OIDC_PORT')}/${provider}`);
        expect(issuers).toContain(`${address('OIDC_PORT')}/${provider}`);
        expect(issuers).toContain(`http://oidc:8080/${provider}`);
      }
      // Android's account chooser signs in with the real Google on every QA stack (sc-554).
      expect(overrides.OAUTH_GOOGLE_ISSUERS.split(',')).toEqual(
        expect.arrayContaining(['https://accounts.google.com', 'accounts.google.com']),
      );

      expect(urls.api).toBe(address('API_PORT'));
      expect(overrides.STORAGE_PUBLIC_ENDPOINT).toBe(address('STORAGE_PORT'));
      expect(overrides.OAUTH_APPLE_RETURN_URI).toMatch(new RegExp(`^${address('API_PORT')}/`));
      expect(overrides.OAUTH_GOOGLE_RETURN_URI).toBe(
        `http://localhost:${ports.API_PORT}/api/auth/oauth/google/return`,
      );
      expect(overrides.DEFAULT_URI).toBe(address('API_PORT'));
      expect(overrides.CORS_EXPO_WEB_ORIGIN).toBe(address('METRO_PORT'));
      for (const value of Object.values(app)) expect(value).not.toContain(host);
      expect(app).toEqual(qaConfig(tester).app);
    }
  });

  it('changes nothing for a stack with no browser host', () => {
    for (const tester of TESTERS) {
      const { [GOOGLE_LISTS_LOCALHOST]: _google, ...overrides } = qaConfig(tester).overrides;
      const { browser } = qaConfig(tester);
      expect(Object.values(overrides).join(' ')).not.toContain('localhost');
      expect(browser.api).toBe(qaConfig(tester).urls.api);
      expect(overrides.OAUTH_GOOGLE_ISSUERS).toBe(
        `http://127.0.0.1:${qaConfig(tester).ports.OIDC_PORT}/google,http://oidc:8080/google,https://accounts.google.com,accounts.google.com`,
      );
    }
  });

  it('takes localhost or a name under it as the browser host, and nothing else', () => {
    expect(defaultBrowserHost(3)).toBe('qa3.localhost');
    expect(browserHostOf(' QA2.localhost\n')).toBe('qa2.localhost');
    expect(browserHostOf('localhost')).toBe('localhost');
    for (const bad of ['127.0.0.1', 'qa2.example.com', 'localhost.evil', 'qa2..localhost', '']) {
      expect(() => browserHostOf(bad), bad).toThrow(/not localhost/);
    }
    expect(() => qaConfig(LAN, '192.168.1.40', { browserHost: 'qa.localhost' })).toThrow(
      /no browser host/,
    );
  });

  it('reads the browser host a tester turned on from the worktree, and none when unset', () => {
    const files = { [`/qa2/${BROWSER_HOST_FILE}`]: 'qa2.localhost\n' };
    const read = (path) => {
      if (path in files) return files[path];
      throw Object.assign(new Error('missing'), { code: 'ENOENT' });
    };
    expect(savedBrowserHost('/qa2', read)).toBe('qa2.localhost');
    expect(savedBrowserHost('/qa3', read)).toBeNull();
    files[`/qa4/${BROWSER_HOST_FILE}`] = 'qa4.example.com';
    expect(() => savedBrowserHost('/qa4', read)).toThrow(/not localhost/);
  });

  it('keeps a saved browser host for a simulated stack, and the lan stack ignores it', () => {
    const read = (path) => {
      if (path.endsWith(BROWSER_HOST_FILE)) return 'qa2.localhost\n';
      throw Object.assign(new Error('missing'), { code: 'ENOENT' });
    };
    const missing = () => {
      throw Object.assign(new Error('missing'), { code: 'ENOENT' });
    };
    const saved = configFor(2, '/qa2', read);
    expect(saved.browserHost).toBe('qa2.localhost');
    expect(saved.urls.web).toContain('qa2.localhost');
    expect(configFor(2, '/qa2', missing).browserHost).toBeNull();
    expect(configFor(LAN, '/lan', read).browserHost).toBeNull();
  });

  it('serves the API, Mercure and the sandbox over plain http on a port of their own, and nothing else', () => {
    const { ports, android } = qaConfig(LAN, '192.168.1.40');
    const { caddyfile, compose } = lanProxy(ports, '192.168.1.40', '/ca', 'AB:CD');

    for (const key of ['API_PORT', 'MERCURE_PORT', 'OIDC_PORT']) {
      const plain = ports[key] + 1000;
      expect(caddyfile).toContain(`http://:${plain} {\n\treverse_proxy ${PROXIED[key]}`);
      expect(compose).toContain(`- '${plain}:${plain}'`);
    }
    for (const key of ['WEB_PORT', 'MAILPIT_UI_PORT', 'STORAGE_PORT']) {
      expect(caddyfile).not.toContain(`http://:${ports[key] + 1000} `);
      expect(compose).not.toContain(`'${ports[key] + 1000}:`);
    }
    expect(caddyfile.match(/^http:\/\/:\d+ /gm)).toHaveLength(4);
    expect(android.ports.API_PORT).toBe(ports.API_PORT + 1000);
  });

  it('gives the testing web id to a native build on every tester stack and never to Expo Go or lan', () => {
    for (const tester of TESTERS) {
      const { app, nativeApp } = qaConfig(tester);
      expect(app).not.toHaveProperty('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID');
      expect(nativeApp.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID).toMatch(/\.apps\.googleusercontent\.com$/);
    }
    const lan = qaConfig(LAN, '192.168.1.40');
    expect(lan.app).not.toHaveProperty('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID');
    expect(lan.nativeApp).toEqual({});
  });

  it('gives the Android line http addresses on the LAN address for every app URL', () => {
    const { android, urls } = qaConfig(LAN, '192.168.1.40');

    expect(android.urls.metro).toBe(`exp://192.168.1.40:${android.ports.METRO_PORT}`);
    expect(android.ports.METRO_PORT).not.toBe(
      Number(new URL(urls.metro.replace('exp', 'http')).port),
    );
    for (const [key, value] of Object.entries(android.app)) {
      if (!key.startsWith('EXPO_PUBLIC_')) continue;
      expect(value).toMatch(/^http:\/\/192\.168\.1\.40:\d+/);
    }
    expect(Object.keys(android.app).filter((k) => k.startsWith('EXPO_PUBLIC_'))).toHaveLength(6);
    expect(android.app).not.toHaveProperty('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID');
  });

  it('accepts a token the sandbox signed at the Android line address', () => {
    const { android, overrides } = qaConfig(LAN, '192.168.1.40');

    expect(overrides.OAUTH_GOOGLE_ISSUERS.split(',')).toContain(`${android.urls.oidc}/google`);
    expect(overrides.OAUTH_APPLE_ISSUERS.split(',')).toContain(`${android.urls.oidc}/apple`);
  });

  it('has no Android route on the agent stacks', () => {
    expect(qaConfig(2).android).toBeNull();
  });

  it('puts the proxy on every proxied port and takes those ports off the services', () => {
    const { ports } = qaConfig(LAN, '192.168.1.40');
    const { caddyfile, compose } = lanProxy(ports, '192.168.1.40', '/ca', 'AB:CD');

    for (const [key, upstream] of Object.entries(PROXIED)) {
      expect(caddyfile).toContain(`https://:${ports[key]} {`);
      expect(caddyfile).toContain(`reverse_proxy ${upstream}`);
      expect(compose).toContain(`- '${ports[key]}:${ports[key]}'`);
    }
    for (const name of ['api', 'web', 'mercure', 'oidc', 'storage']) {
      expect(compose).toContain(`  ${name}:\n    ports: !reset []`);
    }
    expect(compose).toContain(
      `mailpit:\n    ports: !override\n      - '${ports.MAILPIT_SMTP_PORT}:1025'`,
    );
    expect(compose).toContain('- ./.qa/lan/Caddyfile:/etc/caddy/Caddyfile:ro');
    expect(compose).toContain('- /ca/server.key:/certs/server.key:ro');
    expect(compose).not.toContain('ca.key');
    expect(compose).toContain("soirely.certificate: 'AB:CD'");
  });

  it('recreates a running proxy when its Caddyfile changes, and only then', () => {
    const { ports } = qaConfig(LAN, '192.168.1.40');
    const label = (address, fingerprint) =>
      lanProxy(ports, address, '/ca', fingerprint).compose.match(
        /^ {6}soirely\.caddyfile: '([0-9a-f]{64})'$/m,
      )?.[1];

    const before = label('192.168.1.40', 'AB:CD');
    expect(before).toBeDefined();
    expect(label('192.168.1.40', 'EF:01')).toBe(before);
    expect(label('192.168.1.41', 'AB:CD')).not.toBe(before);
  });

  it('holds a stalled download through the proxy as long as the API image does', () => {
    const { ports } = qaConfig(LAN, '192.168.1.40');
    const { caddyfile } = lanProxy(ports, '192.168.1.40', '/ca');
    const api = readFileSync(
      new URL('../services/api/docker/caddy/options.caddyfile', import.meta.url),
      'utf8',
    );
    const writeIdle = /^\s*write_idle (\S+)$/m;

    const globalOptions = caddyfile.slice(0, caddyfile.indexOf('\n}\n'));
    expect(globalOptions.match(writeIdle)?.[1]).toBe(api.match(writeIdle)[1]);
  });

  it('issues a certificate for the LAN address from a CA of its own, and re-issues it when the address moves', () => {
    const dir = mkdtempSync(join(tmpdir(), 'qa-lan-ca-'));
    try {
      const first = ensureLanCertificate(dir, '192.168.1.40');
      expect(first).toMatchObject({ made: true, issued: true });
      const ca = readFileSync(join(dir, 'ca.crt'), 'utf8');
      const server = new X509Certificate(readFileSync(join(dir, 'server.crt')));
      expect(server.subjectAltName).toBe('IP Address:192.168.1.40');
      expect(server.checkIssued(new X509Certificate(ca))).toBe(true);
      expect(new X509Certificate(ca).ca).toBe(true);
      expect(statSync(join(dir, 'ca.key')).mode & 0o077).toBe(0);
      expect(statSync(join(dir, 'server.key')).mode & 0o077).toBe(0);

      expect(ensureLanCertificate(dir, '192.168.1.40')).toMatchObject({
        made: false,
        issued: false,
      });

      expect(ensureLanCertificate(dir, '10.0.0.9')).toMatchObject({ made: false, issued: true });
      const moved = new X509Certificate(readFileSync(join(dir, 'server.crt')));
      expect(moved.subjectAltName).toBe('IP Address:10.0.0.9');
      expect(readFileSync(join(dir, 'ca.crt'), 'utf8')).toBe(ca);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('counts a certificate near its expiry as not covering the address', () => {
    const dir = mkdtempSync(join(tmpdir(), 'qa-lan-ca-'));
    try {
      ensureLanCertificate(dir, '192.168.1.40');
      const server = readFileSync(join(dir, 'server.crt'), 'utf8');
      const ca = readFileSync(join(dir, 'ca.crt'), 'utf8');
      const expiry = Date.parse(new X509Certificate(server).validTo);
      expect(certCovers(server, ca, '192.168.1.40', expiry - 60 * 24 * 3600 * 1000)).toBe(true);
      expect(certCovers(server, ca, '192.168.1.40', expiry - 24 * 3600 * 1000)).toBe(false);
      expect(certCovers(null, ca, '192.168.1.40')).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps the CA in the home directory unless SOIRELY_QA_LAN_CA names another', () => {
    expect(lanCaDir({}, '/home/me')).toBe('/home/me/.soirely/qa-lan-ca');
    expect(lanCaDir({ SOIRELY_QA_LAN_CA: '/elsewhere' }, '/home/me')).toBe('/elsewhere');
  });

  it('makes no simulators or emulators: the person brings the phone', () => {
    expect(qaConfig(LAN, '192.168.1.40').simulated).toBe(false);
    expect(TESTERS.every((tester) => qaConfig(tester).simulated)).toBe(true);
  });

  it('takes QA_LAN_ADDRESS, else the private IPv4 address a phone reaches', () => {
    const interfaces = {
      lo: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }],
      docker0: [{ family: 'IPv4', internal: false, address: '172.17.0.1' }],
      'br-0a1b2c': [{ family: 'IPv4', internal: false, address: '172.18.0.1' }],
      wlan0: [
        { family: 'IPv6', internal: false, address: 'fe80::1' },
        { family: 'IPv4', internal: false, address: '192.168.1.40' },
      ],
    };

    expect(lanAddress({ QA_LAN_ADDRESS: '10.0.0.9' }, interfaces)).toBe('10.0.0.9');
    expect(lanAddress({}, interfaces)).toBe('192.168.1.40');
    expect(() => lanAddress({}, { lo: interfaces.lo })).toThrow(/QA_LAN_ADDRESS/);
  });

  it('draws the Expo Go QR code as a PNG a person can scan', () => {
    const modules = Uint8Array.from([1, 0, 0, 1]);
    const png = qrPng(modules, 2, 1);
    const side = (2 + 2 * 1) * 2;

    expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([side, side]);
    const idat = png.indexOf('IDAT', 0, 'latin1');
    const rows = inflateSync(png.subarray(idat + 4, idat + png.readUInt32BE(idat - 4) + 4));
    const pixel = (x, y) => rows[y * (side + 1) + 1 + x];
    expect([pixel(0, 0), pixel(2, 2), pixel(4, 2), pixel(4, 4), pixel(2, 4)]).toEqual([
      255, 0, 255, 0, 255,
    ]);
  });

  it('is the tester of its own worktree', () => {
    expect(testerOf('/home/me/soirely-qa-lan')).toBe(LAN);
    expect(testerOf('/home/me/soirely-qa2')).toBe(2);
  });
});

describe('the bundler command', () => {
  it("clears Metro's cache only when --clear asks", () => {
    expect(bundlerArgs(18081, ['--tablet'])).toEqual(['expo', 'start', '--go', '--port', '18081']);
    expect(bundlerArgs(18081, ['--clear'])).toEqual([
      'expo',
      'start',
      '--go',
      '--port',
      '18081',
      '--clear',
    ]);
  });
});

describe('ios --stop', () => {
  it("stops only the group listening on this tester's own port", () => {
    const asked = [];
    const look = (command, args) => {
      asked.push([command, ...args].join(' '));
      if (command === 'lsof') return '4101\n4102';
      return { 4101: ' 4100', 4102: '4100' }[args.at(-1)];
    };
    expect(bundlerGroups(38081, look)).toEqual([4100]);
    expect(asked[0]).toBe('lsof -nP -t -iTCP:38081 -sTCP:LISTEN');
  });

  it('stops nothing when no bundler listens', () => {
    expect(bundlerGroups(38081, () => null)).toEqual([]);
  });

  it('signals each group and ignores one already gone', () => {
    const sent = [];
    stopGroups([4100, 4200], (pid, signal) => {
      sent.push([pid, signal]);
      if (pid === -4100) throw Object.assign(new Error('gone'), { code: 'ESRCH' });
    });
    expect(sent).toEqual([
      [-4100, 'SIGTERM'],
      [-4200, 'SIGTERM'],
    ]);
  });

  describe('replaceBundler', () => {
    const quiet = () => vi.spyOn(console, 'log').mockImplementation(() => {});

    it('stops nothing when the port has no listener', async () => {
      const kill = vi.fn();
      expect(await replaceBundler(38081, { look: () => null, kill, wait: async () => {} })).toBe(
        false,
      );
      expect(kill).not.toHaveBeenCalled();
    });

    it('signals the held groups and waits until the port is free', async () => {
      quiet();
      let held = true;
      const kill = vi.fn();
      const wait = vi.fn(async () => {
        held = false;
      });
      const look = () => (held ? '4100\n' : null);
      await replaceBundler(38081, { look, kill, wait });
      expect(wait).toHaveBeenCalledTimes(1);
      expect(kill.mock.calls.every(([, signal]) => signal === 'SIGTERM')).toBe(true);
      expect(kill).toHaveBeenCalled();
    });

    it('throws when the port is still held after SIGKILL', async () => {
      quiet();
      const kill = vi.fn();
      const look = () => '4100\n';
      await expect(
        replaceBundler(38081, { look, kill, wait: async () => {}, tries: 2 }),
      ).rejects.toThrow(/would not stop/);
      expect(kill.mock.calls.map(([, signal]) => signal)).toContain('SIGKILL');
    });
  });
});

describe('Expo Go on android --clear', () => {
  const at = (name) => ANDROID_START.findIndex((part) => part.name === name);
  const stopped = ANDROID_START[at('Expo Go stopped')];

  it('is force-stopped, and only on --clear', () => {
    expect(stopped.when).toBe('--clear');
    expect(stopped.adb).toEqual([['shell', 'am', 'force-stop', 'host.exp.exponent']]);
  });

  it('is stopped before the bundler starts', () => {
    expect(at('Expo Go stopped')).toBeGreaterThanOrEqual(0);
    expect(at('Expo Go stopped')).toBeLessThan(at('bundler started'));
  });

  it('runs on android --clear, and a plain start runs every other part as before', () => {
    const names = (args) => startParts(args).map((part) => part.name);
    expect(names(['--clear'])).toContain('Expo Go stopped');
    expect(names([])).not.toContain('Expo Go stopped');
    expect(names([])).toEqual(
      ANDROID_START.filter((part) => part.name !== 'Expo Go stopped').map((part) => part.name),
    );
  });
});

describe('Expo Go on ios --clear', () => {
  it('is terminated on every opened simulator, and only on --clear', () => {
    expect(iosExpoGoStops(['--clear'], ['A', 'B'])).toEqual([
      ['simctl', 'terminate', 'A', 'host.exp.Exponent'],
      ['simctl', 'terminate', 'B', 'host.exp.Exponent'],
    ]);
    expect(iosExpoGoStops([], ['A', 'B'])).toEqual([]);
  });
});

describe('the bundler environment', () => {
  it('starts Metro without a file watcher, for the QA app', () => {
    const env = bundlerEnv({ PATH: '/bin', CI: '' }, { EXPO_PUBLIC_API_URL: 'http://api' });

    expect(env).toEqual({
      PATH: '/bin',
      EXPO_PUBLIC_API_URL: 'http://api',
      EXPO_PUBLIC_ENVIRONMENT: 'qa',
      CI: '1',
    });
  });

  it('points the app at QA_API_URL when it is set, for a proxy in front of the API', () => {
    const env = bundlerEnv({ QA_API_URL: 'http://proxy' }, { EXPO_PUBLIC_API_URL: 'http://api' });

    expect(env.EXPO_PUBLIC_API_URL).toBe('http://proxy');
  });
});

describe('what checkout was asked for', () => {
  it.each([
    ['36', { kind: 'pr', number: 36 }],
    ['#36', { kind: 'pr', number: 36 }],
    ['sc-55', { kind: 'story', id: 'sc-55' }],
    ['SC-55', { kind: 'story', id: 'sc-55' }],
    ['feature/sc-55/sign-in', { kind: 'branch', name: 'feature/sc-55/sign-in' }],
    ['origin/main', { kind: 'branch', name: 'main' }],
    ['e58c423', { kind: 'commit', sha: 'e58c423' }],
    ['E58C4234ABCDEF', { kind: 'commit', sha: 'e58c4234abcdef' }],
    ['1234567', { kind: 'pr', number: 1234567 }],
    ['deadbee/fix', { kind: 'branch', name: 'deadbee/fix' }],
    [undefined, { kind: 'branch', name: 'main' }],
  ])('%s', (arg, expected) => {
    expect(parseTarget(arg)).toEqual(expected);
  });
});

describe('a commit checkout asks for', () => {
  it('stops on a hash the fetched remote does not have, naming it', () => {
    expect(() =>
      commitTarget('deadbee', { verify: () => null, remoteBranchesWith: () => '' }),
    ).toThrow(/deadbee/);
  });

  it('stops on a hash only the local object store still holds, as after a force-push', () => {
    const verify = () => 'e58c4234abcdef';
    expect(() => commitTarget('e58c423', { verify, remoteBranchesWith: () => '' })).toThrow(
      /no branch on origin holds e58c423/,
    );
  });

  it('checks out a hash it has, and names it by that hash', () => {
    const asked = [];
    const verify = (rev) => (asked.push(rev), 'e58c4234abcdef');
    const remoteBranchesWith = () => '  origin/feature/sc-1/x\n';
    expect(commitTarget('e58c423', { verify, remoteBranchesWith })).toEqual({
      ref: 'e58c423',
      label: 'e58c423',
    });
    expect(asked).toEqual(['e58c423^{commit}']);
  });
});

describe('the simulator ios opens', () => {
  it.each([
    [[], { open: 'phone', shut: ['ipad', 'se'] }],
    [['--phone'], { open: 'phone', shut: ['ipad', 'se'] }],
    [['--ipad'], { open: 'ipad', shut: ['phone', 'se'] }],
    [['--se'], { open: 'se', shut: ['phone', 'ipad'] }],
  ])('%j opens one and shuts the others', (args, expected) => {
    expect(simulatorFor(args)).toEqual(expected);
  });

  it.each(TESTERS)("opens tester %i's own iPhone SE, with nothing renamed", (tester) => {
    const { simulators } = qaConfig(tester);
    const label = tester === 1 ? 'Soirely QA' : `Soirely QA${tester}`;
    expect(simulators[simulatorFor(['--se']).open].name).toBe(`${label} iPhone SE`);
    expect(simulators.phone.name).toBe(`${label} iPhone`);
  });
});

describe('the device a maestro run drives', () => {
  it.each(TESTERS)("is tester %i's own iPhone, through their own driver port", (tester) => {
    const port = qaConfig(tester).driverPort;
    expect(maestroTarget('UDID', false, port)).toEqual([
      '--device',
      'UDID',
      '--driver-host-port',
      String(22087 + (tester >= 4 ? tester + 1 : tester)),
    ]);
  });

  it('is only the emulator on android, which has no shared driver', () => {
    expect(maestroTarget('emulator-5564', true, 22088)).toEqual(['--device', 'emulator-5564']);
  });
});

describe('the emulator android opens', () => {
  it.each([
    [[], { open: 'phone', shut: 'tablet' }],
    [['--phone'], { open: 'phone', shut: 'tablet' }],
    [['--tablet'], { open: 'tablet', shut: 'phone' }],
    [['--api30'], { open: 'api30', shut: 'phone' }],
    [['--api35'], { open: 'api35', shut: 'phone' }],
  ])('%j opens one and shuts the other', (args, expected) => {
    expect(emulatorFor(args)).toEqual(expected);
  });

  it("opens the machine's API 30 phone for --api30, and the tester's own otherwise", () => {
    const emulators = qaConfig(3).emulators;
    expect(emulatorNamed('api30', emulators)).toBe('Soirely_QA_Phone_API30');
    expect(emulatorNamed('tablet', emulators)).toBe('Soirely_QA3_Tablet');
  });

  it('makes the API 30 phone on a Google APIs Android 11 image for the host', () => {
    expect(api30Image('arm64')).toBe('system-images;android-30;google_apis;arm64-v8a');
    expect(api30Image('x64')).toBe('system-images;android-30;google_apis;x86_64');
  });

  it("opens the machine's API 35 phone for --api35 on a Google APIs Android 15 image", () => {
    expect(emulatorNamed('api35', qaConfig(6).emulators)).toBe('Soirely_QA_Phone_API35');
    expect(api35Image('x64')).toBe('system-images;android-35;google_apis;x86_64');
    expect(API35_EMULATOR.name).not.toBe(API30_EMULATOR.name);
  });

  it('names the tester whose console already runs the AVD', () => {
    const devices = 'List of devices attached\nemulator-5574\tdevice\nemulator-5576\tdevice\n';
    const names = {
      'emulator-5574': 'Soirely_QA_Phone_API30\nOK',
      'emulator-5576': 'Soirely_QA3_Phone\nOK',
    };
    const holder = avdHolder(devices, (s) => names[s], 'Soirely_QA_Phone_API30', 'emulator-5576');
    expect(holder).toEqual({ serial: 'emulator-5574', tester: 2 });
    expect(heldAvdMessage('Soirely_QA_Phone_API30', holder)).toContain(
      "emulator-5574, tester 2's console",
    );
  });

  it('finds no holder when only our own console runs the AVD', () => {
    const devices = 'List of devices attached\nemulator-5576\tdevice\n';
    expect(
      avdHolder(devices, () => 'Soirely_QA_Phone_API30', 'Soirely_QA_Phone_API30', 'emulator-5576'),
    ).toBeNull();
    expect(avdHolder(null, () => null, 'Soirely_QA_Phone_API30', 'emulator-5576')).toBeNull();
  });

  it("names the API 30 phone apart from every tester's own", () => {
    for (const tester of TESTERS) {
      const names = Object.values(qaConfig(tester).emulators).map((d) => d.name);
      expect(names).not.toContain(API30_EMULATOR.name);
    }
  });
});

describe('the screen reader on an emulator android opens', () => {
  const at = (name) => ANDROID_START.findIndex((part) => part.name === name);
  const off = ANDROID_START.findIndex((part) => part.adb === SCREEN_READER_OFF);

  it('is switched off, services and the master switch both', () => {
    expect(SCREEN_READER_OFF).toEqual([
      ['shell', 'settings', 'delete', 'secure', 'enabled_accessibility_services'],
      ['shell', 'settings', 'put', 'secure', 'accessibility_enabled', '0'],
    ]);
  });

  it('goes off before Expo Go is launched or its menu tapped', () => {
    expect(off).toBeGreaterThanOrEqual(0);
    expect(off).toBeLessThan(at('Expo Go launched'));
    expect(off).toBeLessThan(at('Expo Go menu dismissed'));
  });

  it('says so, so a tester turns it on again', () => {
    expect(ANDROID_START[off].say).toMatch(/TalkBack is off/);
  });
});

describe('the text size on an emulator android opens', () => {
  const at = (name) => ANDROID_START.findIndex((part) => part.name === name);

  it('goes back to default before Expo Go is launched, and says so', () => {
    const reset = ANDROID_START[at('text size reset')];
    expect(reset.adb).toBe(TEXT_SIZE_RESET);
    expect(TEXT_SIZE_RESET).toEqual([
      ['shell', 'settings', 'put', 'system', 'font_scale', '1.0'],
      ['shell', 'wm', 'density', 'reset'],
    ]);
    expect(at('text size reset')).toBeLessThan(at('Expo Go launched'));
    expect(reset.say).toMatch(/Text size is back to default/);
  });
});

describe('stylus handwriting on an emulator android opens', () => {
  const at = (name) => ANDROID_START.findIndex((part) => part.name === name);

  it('is switched off before Expo Go is launched', () => {
    expect(ANDROID_START[at('stylus handwriting off')].adb).toBe(STYLUS_HANDWRITING_OFF);
    expect(STYLUS_HANDWRITING_OFF).toEqual([
      ['shell', 'settings', 'put', 'secure', 'stylus_handwriting_enabled', '0'],
    ]);
    expect(at('stylus handwriting off')).toBeLessThan(at('Expo Go launched'));
  });
});

describe('what a batch resets before it signs in', () => {
  const prefs =
    '/sims/UDID/data/Containers/Data/Application/X/Library/Preferences/host.exp.Exponent';

  it('turns TalkBack off on an emulator, with the same commands android uses', () => {
    expect(batchReset(true, 'emulator-5554').adb).toBe(SCREEN_READER_OFF);
  });

  const write = (key, value) => [
    'simctl',
    'spawn',
    'UDID',
    'defaults',
    'write',
    prefs,
    key,
    '-bool',
    value,
  ];
  const commands = (reset) => (reset.writes ?? []).map(({ command }) => command);

  it("turns Expo Go's Tools button off and marks its intro seen in its own container, Expo Go closed first", () => {
    const reset = batchReset(false, 'UDID', { prefs, toolsButton: null, onboarded: null });
    expect(reset.terminate).toEqual(['simctl', 'terminate', 'UDID', 'host.exp.Exponent']);
    expect(commands(reset)).toEqual([write(TOOLS_BUTTON, 'NO'), write(MENU_ONBOARDED, 'YES')]);
    expect(reset.writes.map(({ say }) => say)).toEqual([
      "  Expo Go's Tools button turned off for the batch.",
      "  Expo Go's dev-menu intro marked seen for the batch.",
    ]);
  });

  it('has a line for each write that fails, pointing the tester to Expo Go', () => {
    const reset = batchReset(false, 'UDID', { prefs, toolsButton: null, onboarded: null });
    expect(reset.writes.map(({ failed }) => failed)).toEqual([
      "  Could not turn Expo Go's Tools button off: turn it off in Expo Go's menu.",
      "  Could not mark Expo Go's dev-menu intro seen: tap through it in Expo Go.",
    ]);
  });

  it('turns the Tools button off when it was left on, and only that', () => {
    expect(
      commands(batchReset(false, 'UDID', { prefs, toolsButton: '1', onboarded: '1' })),
    ).toEqual([write(TOOLS_BUTTON, 'NO')]);
  });

  it('marks the intro seen after a reboot left it unseen, and only that', () => {
    expect(
      commands(batchReset(false, 'UDID', { prefs, toolsButton: '0', onboarded: '0' })),
    ).toEqual([write(MENU_ONBOARDED, 'YES')]);
  });

  it('leaves Expo Go alone when both are already set, and says so', () => {
    expect(batchReset(false, 'UDID', { prefs, toolsButton: '0', onboarded: '1' })).toEqual({
      say: "  Expo Go's Tools button is off and its dev-menu intro is seen.",
    });
  });

  it('touches nothing on a simulator without Expo Go', () => {
    expect(batchReset(false, 'UDID', { prefs: null }).writes).toBeUndefined();
  });

  it("reads Expo Go's preferences from its data container", () => {
    expect(expoGoPrefs('/c')).toBe('/c/Library/Preferences/host.exp.Exponent');
    expect(expoGoPrefs(null)).toBeNull();
  });
});

describe("Expo Go's Tools button on Android", () => {
  // From Expo Go 58's menu on an API 35 Play image: label, track, thumb.
  const menu = (thumb) =>
    [
      '<hierarchy>',
      '<node index="1" text="Fast Refresh" class="android.widget.TextView" bounds="[179,1220][382,1265]" />',
      '<node index="0" text="" class="android.view.View" content-desc="Toggle Dev Menu" bounds="[105,1385][158,1438]" />',
      '<node index="1" text="Tools button" class="android.widget.TextView" bounds="[179,1389][380,1434]" />',
      '<node index="2" text="" class="android.view.View" bounds="[838,1348][975,1474]">',
      `<node index="0" text="" class="android.view.View" bounds="${thumb}" />`,
      '</hierarchy>',
    ].join('\n');
  const on = toolsSwitch(menu('[870,1348][996,1474]'));
  const off = toolsSwitch(menu('[817,1348][943,1474]'));

  it("reads the switch's state from where its thumb sits", () => {
    expect(on.on).toBe(true);
    expect(off.on).toBe(false);
  });

  it("taps the switch's thumb", () => {
    expect(on.tap).toEqual(['shell', 'input', 'tap', '933', '1411']);
  });

  it('finds no switch when the menu is not on screen', () => {
    expect(toolsSwitch('<hierarchy><node text="Sign in with email" /></hierarchy>')).toBeNull();
    expect(toolsSwitch(null)).toBeNull();
  });

  it('turns the Tools button off when it was left on, and says so', () => {
    expect(androidToolsReset(on, off)).toEqual({
      tap: on.tap,
      say: "  Expo Go's Tools button turned off for the batch.",
    });
  });

  it('leaves the Tools button alone when it is already off, and says so', () => {
    expect(androidToolsReset(off, off)).toEqual({ say: "  Expo Go's Tools button is off." });
  });

  it("points the tester to Expo Go's menu when the switch cannot be read or stays on", () => {
    const failed = "  Could not turn Expo Go's Tools button off: turn it off in Expo Go's menu.";
    expect(androidToolsReset(null, null).say).toBe(failed);
    expect(androidToolsReset(on, on).say).toBe(failed);
    expect(androidToolsReset(on, null).say).toBe(failed);
  });

  it("scrolls Expo Go's menu up the middle of the screen as it is drawn", () => {
    expect(expoGoMenuScroll('Physical size: 1080x2400\n')).toEqual([
      'shell',
      'input',
      'swipe',
      '540',
      '1800',
      '540',
      '600',
      '400',
    ]);
    expect(expoGoMenuScroll('Physical size: 2560x1600\n', 0)).toEqual([
      'shell',
      'input',
      'swipe',
      '1280',
      '1200',
      '1280',
      '400',
      '400',
    ]);
    expect(expoGoMenuScroll('Physical size: 2560x1600\n', 1)).toEqual([
      'shell',
      'input',
      'swipe',
      '800',
      '1920',
      '800',
      '640',
      '400',
    ]);
    expect(expoGoMenuScroll('error: no devices')).toBeNull();
  });
});

describe('the GPU mode an emulator starts with', () => {
  it.each([
    ['linux', {}, 'swangle_indirect'],
    ['darwin', {}, 'host'],
    ['linux', { SOIRELY_QA_EMULATOR_GPU: 'host' }, 'host'],
    ['darwin', { SOIRELY_QA_EMULATOR_GPU: 'swiftshader_indirect' }, 'swiftshader_indirect'],
  ])('on %s with %j is %s', (platform, env, expected) => {
    expect(emulatorGpu(platform, env)).toBe(expected);
  });
});

// A port left out is the app on an emulator failing to reach the stack, with the same URL
// that works on a simulator.
describe('the ports an emulator is given', () => {
  it('cover everything the app reaches', () => {
    for (const tester of TESTERS) {
      const { ports, urls, overrides, app } = qaConfig(tester);
      const reached = [
        ...Object.values(app),
        urls.metro,
        overrides.MERCURE_PUBLIC_URL,
        overrides.STORAGE_PUBLIC_ENDPOINT,
      ].map((url) => Number(new URL(url.replace(/^exp:/, 'http:')).port));

      for (const port of reached) expect(reversedPorts(ports)).toContain(port);
    }
  });

  it('take in the port of a proxy QA_API_URL names on this machine', () => {
    expect(reversedPorts(QA_PORTS, { QA_API_URL: 'http://127.0.0.1:18999' })).toContain(18999);
    expect(reversedPorts(QA_PORTS, { QA_API_URL: 'http://192.168.1.40:18999' })).not.toContain(
      18999,
    );
  });

  it('leave the databases on the host', () => {
    const ports = reversedPorts(QA_PORTS);
    expect(ports).not.toContain(QA_PORTS.POSTGRES_PORT);
    expect(ports).not.toContain(QA_PORTS.REDIS_PORT);
  });
});

describe('the reversed ports read back', () => {
  it('names the ports adb does not list', () => {
    const list = 'emulator-5574 tcp:18081 tcp:18081\nemulator-5574 tcp:18000 tcp:18000';
    expect(unreversed(list, [18081, 18000, 19000])).toEqual([19000]);
  });

  it('reads the older (reverse) form', () => {
    expect(unreversed('(reverse) tcp:18081 tcp:18081', [18081])).toEqual([]);
  });

  it('counts every port missing when adb answers nothing', () => {
    expect(unreversed(null, [18081, 18000])).toEqual([18081, 18000]);
  });
});

describe('the reverses a batch puts back', () => {
  const emulator = (held) => {
    const added = [];
    const adb = (args) => {
      if (args[1] === '--list')
        return held.map((p) => `emulator-5578 tcp:${p} tcp:${p}`).join('\n');
      added.push(Number(args[1].slice(4)));
      held.push(Number(args[1].slice(4)));
      return '';
    };
    return { adb, added };
  };

  it('adds back only the ports a reconnect lost', async () => {
    const { adb, added } = emulator([13180]);
    expect(await restoreReverses(adb, [13180, 13181, 13189])).toEqual([]);
    expect(added).toEqual([13181, 13189]);
  });

  it('adds nothing when every port is held', async () => {
    const { adb, added } = emulator([13180, 13181]);
    expect(await restoreReverses(adb, [13180, 13181])).toEqual([]);
    expect(added).toEqual([]);
  });

  it('names the ports adb still drops after ten tries', async () => {
    const tries = [];
    const adb = (args) => (args[1] === '--list' ? '' : tries.push(args[1]));
    const missing = await restoreReverses(adb, [13181], { wait: async () => {} });
    expect(missing).toEqual([13181]);
    expect(tries).toHaveLength(10);
  });

  it('announces the remote emulator again before restoring them', async () => {
    const calls = [];
    const held = [13181];
    const see = (_tools, options) => calls.push(['see', options]);
    const adb = (args) => {
      calls.push(args);
      if (args[1] === '--list')
        return held.map((p) => `emulator-5578 tcp:${p} tcp:${p}`).join('\n');
      held.push(Number(args[1].slice(4)));
      return '';
    };
    await reversePorts({}, { see, adb, ports: [13180, 13181], wait: async () => {} });
    expect(calls[0]).toEqual(['see', { again: true }]);
    expect(calls.slice(1)).toContainEqual(['reverse', 'tcp:13180', 'tcp:13180']);
  });

  it('restores the reverses after every re-announce', async () => {
    const order = [];
    await reannounceEmulator(
      { adb: 'adb', env: {} },
      {
        announce: () => order.push('announce'),
        restore: async (_adb, ports) => order.push(['restore', ports.length > 0]),
      },
    );
    expect(order).toEqual(['announce', ['restore', true]]);
  });
});

describe('the Android SDK', () => {
  it('is ANDROID_HOME, then ANDROID_SDK_ROOT', () => {
    expect(androidSdk({ ANDROID_HOME: '/a', ANDROID_SDK_ROOT: '/b' }, 'linux', '/h')).toBe('/a');
    expect(androidSdk({ ANDROID_SDK_ROOT: '/b' }, 'linux', '/h')).toBe('/b');
  });

  it('is where Android Studio puts it, without either', () => {
    expect(androidSdk({}, 'linux', '/h')).toBe('/h/Android/Sdk');
    expect(androidSdk({}, 'darwin', '/h')).toBe('/h/Library/Android/sdk');
  });
});

describe('a release build', () => {
  it("is for the emulator's architecture", () => {
    expect(emulatorAbi('x64')).toBe('x86_64');
    expect(emulatorAbi('arm64')).toBe('arm64-v8a');
  });

  it('is kept under the commit it was built from', () => {
    expect(releaseApk('/qa', 'c8646738ce1413ea1e718dce85ff4973f0f9b22c')).toBe(
      '/qa/.qa/release/soirely-c8646738ce14.apk',
    );
  });

  it('leaves only the APK of the commit just built', () => {
    const apk = releaseApk('/qa', 'c8646738ce1413ea1e718dce85ff4973f0f9b22c');
    expect(
      staleBuilds(
        [
          'soirely-c8646738ce14.apk',
          'soirely-0123456789ab.apk',
          'installed',
          'launch-0123456789ab.mp4',
        ],
        apk,
      ),
    ).toEqual(['soirely-0123456789ab.apk']);
  });

  it('records the tablet at half its size, where the encoder records 0.05 s at full size', () => {
    expect(recordingSize('Physical size: 1600x2560\n')).toBe('800x1280');
    expect(recordingSize('Physical size: 2560x1600\nOverride size: 1280x800\n')).toBe('1280x800');
  });

  it('records a landscape-native tablet drawn in portrait in portrait, not letterboxed', () => {
    expect(recordingSize('Physical size: 2560x1600\n', 1)).toBe('800x1280');
    expect(recordingSize('Physical size: 2560x1600\n', 3)).toBe('800x1280');
    expect(recordingSize('Physical size: 2560x1600\n', 2)).toBe('1280x800');
  });

  it('reads the display rotation from dumpsys input, 0 when it is not there', () => {
    expect(surfaceOrientation('    Viewport INTERNAL\n      SurfaceOrientation: 1\n')).toBe(1);
    expect(
      surfaceOrientation(
        '  Viewport INTERNAL: displayId=0, uniqueId=local:1, orientation=3, logicalFrame=[0, 0, 1600, 2560]\n',
      ),
    ).toBe(3);
    const apiThirtySeven = [
      '      Viewport INTERNAL: displayId=-1, uniqueId=, port=<none>, orientation=0, deviceSize=[0, 0], isActive=[0]',
      '      Viewport INTERNAL: displayId=0, uniqueId=local:1, port=0, orientation=1, deviceSize=[2560, 1600], isActive=[1]',
    ].join('\n');
    expect(surfaceOrientation(apiThirtySeven)).toBe(1);
    expect(surfaceOrientation('error: no devices')).toBe(0);
    expect(surfaceOrientation(null)).toBe(0);
  });

  it('reads the physical size, and nothing from an answer without one', () => {
    expect(physicalSize('Physical size: 2560x1600\nOverride size: 1280x800\n')).toEqual({
      width: 2560,
      height: 1600,
    });
    expect(physicalSize('error: no devices')).toBeNull();
  });

  it('records the phone at its own size', () => {
    expect(recordingSize('Physical size: 1080x2400\n')).toBeNull();
    expect(recordingSize(null)).toBeNull();
  });

  it("reads a recording's length from its movie header, in both header versions", () => {
    const mvhd = (version, scale, length) => {
      const box = Buffer.alloc(version === 1 ? 40 : 28);
      box.write('mvhd', 4);
      box[8] = version;
      if (version === 1) {
        box.writeUInt32BE(scale, 28);
        box.writeBigUInt64BE(BigInt(length), 32);
      } else {
        box.writeUInt32BE(scale, 20);
        box.writeUInt32BE(length, 24);
      }
      box.writeUInt32BE(box.length, 0);
      return Buffer.concat([mp4Header(8 + box.length, 'moov'), box]);
    };
    expect(mp4Duration(mvhd(0, 1000, 700))).toBe(0.7);
    expect(mp4Duration(mvhd(1, 90000, 1593000))).toBe(17.7);
    expect(mp4Duration(mvhd(0, 0, 700))).toBeNull();
    expect(mp4Duration(mvhd(0, 1000, 700).subarray(0, 30))).toBeNull();
    expect(mp4Duration(Buffer.from('no header here'))).toBeNull();
  });

  it('reads the movie header inside moov, not four matching bytes in the frames before it', () => {
    const mvhd = Buffer.alloc(28);
    mvhd.writeUInt32BE(28, 0);
    mvhd.write('mvhd', 4);
    mvhd.writeUInt32BE(1000, 20);
    mvhd.writeUInt32BE(4967, 24);
    const frames = Buffer.concat([Buffer.from('xxxxmvhd'), Buffer.alloc(40, 0xff)]);
    const file = Buffer.concat([
      mp4Header(16, 'ftyp'),
      Buffer.from('isom\0\0\0\0'),
      mp4Header(8 + frames.length, 'mdat'),
      frames,
      mp4Header(8 + mvhd.length, 'moov'),
      mvhd,
    ]);
    expect(mp4Duration(file)).toBe(4.967);
    expect(mp4Duration(file.subarray(0, file.length - 10))).toBeNull();
  });

  it('takes a recording that ends before the app drew its first screen as cut short, not a still screen', () => {
    expect(launchTime('Status: ok\nActivity: id/.MainActivity\nTotalTime: 2310\nComplete\n')).toBe(
      2310,
    );
    expect(launchTime('Error: Activity not started')).toBeNull();
    expect(
      launchTime(
        'Status: timeout\nLaunchState: UNKNOWN (-1)\nActivity: id/.MainActivity\nWaitTime: 11978\nComplete\n',
      ),
    ).toBeNull();
    expect(launchRecorded(0.7, 1000, 2310)).toBe(false);
    expect(launchRecorded(4.96, 1000, 2310)).toBe(true);
    expect(launchRecorded(null, 1000, 2310)).toBe(false);
  });

  it('takes a timed-out launch as started only while the app is running', () => {
    const timedOut =
      'Status: timeout\nLaunchState: UNKNOWN (-1)\nActivity: id/.MainActivity\nWaitTime: 11978\nComplete\n';
    expect(launchStarted(timedOut, '4242\n')).toBe(true);
    expect(launchStarted(timedOut, '')).toBe(false);
    expect(launchStarted(timedOut, null)).toBe(false);
    expect(launchStarted('Error: Activity not started', '4242')).toBe(false);
    expect(launchStarted('Status: ok\nTotalTime: 2310\nComplete\n', null)).toBe(true);
  });

  it('records again every take that did not show the first screen, and only those', () => {
    expect(retakeReason('not recorded')).toMatch(/no video/);
    expect(retakeReason('cut short')).toMatch(/recording ended/);
    expect(retakeReason('timed out')).toMatch(/timed out/);
    expect(retakeReason('recorded')).toBeNull();
  });

  it('names the launch video by platform and device, so every launch of a commit is kept', () => {
    const sha = 'c8646738ce1413ea1e718dce85ff4973f0f9b22c';
    expect(launchVideo('/qa', sha, 'ios', 'phone')).toBe(
      '/qa/.qa/release/launch-c8646738ce14.ios.phone.mp4',
    );
    expect(launchVideo('/qa', sha, 'ios', 'ipad')).not.toBe(
      launchVideo('/qa', sha, 'ios', 'phone'),
    );
    expect(launchVideo('/qa', sha, 'android', 'phone')).not.toBe(
      launchVideo('/qa', sha, 'ios', 'phone'),
    );
    expect(launchVideo('/qa', sha, 'android', 'tablet')).not.toBe(
      launchVideo('/qa', sha, 'android', 'phone'),
    );
  });

  it('keeps the app beside the APK, and replaces only an older app', () => {
    const app = releaseApp('/qa', 'c8646738ce1413ea1e718dce85ff4973f0f9b22c');
    expect(app).toBe('/qa/.qa/release/soirely-c8646738ce14.app');
    expect(
      staleBuilds(
        ['soirely-c8646738ce14.app', 'soirely-0123456789ab.app', 'soirely-0123456789ab.apk'],
        app,
      ),
    ).toEqual(['soirely-0123456789ab.app']);
  });

  it('is for the simulator on a Mac, unless --android asks for the emulator', () => {
    expect(releasePlatform([], 'darwin')).toBe('ios');
    expect(releasePlatform(['--ipad', '--offline'], 'darwin')).toBe('ios');
    expect(releasePlatform(['--android'], 'darwin')).toBe('android');
    expect(releasePlatform(['--ipad'], 'linux')).toBe('android');
  });

  it('opens the first launch with --link, a URL, on iOS only', () => {
    expect(releaseLink(['--ipad'], 'ios')).toBeNull();
    expect(releaseLink(['--ipad', '--link', 'soirely://sign-in'], 'ios')).toBe('soirely://sign-in');
    expect(releaseLink(['--link', 'https://example.test/e/1', '--offline'], 'ios')).toBe(
      'https://example.test/e/1',
    );
    expect(() => releaseLink(['--link', 'sign-in'], 'ios')).toThrow(/--link needs a URL/);
    expect(() => releaseLink(['--link'], 'ios')).toThrow(/--link needs a URL/);
    expect(() => releaseLink(['--link', '--ipad'], 'ios')).toThrow(/--link needs a URL/);
    expect(() => releaseLink(['--android', '--link', 'soirely://sign-in'])).toThrow(
      /--link is iOS only/,
    );
    expect(() => releaseLink(['--link', 'soirely://sign-in'], 'android')).toThrow(/iOS only/);
  });

  it('leaves every simulator it opens or shuts at the default text size', () => {
    const reset = ['simctl', 'ui', 'UDID', 'content_size', 'large'];
    expect(bootCommands('UDID')).toEqual([['simctl', 'bootstatus', 'UDID', '-b'], reset]);
    expect(shutCommands('UDID')).toEqual([reset, ['simctl', 'shutdown', 'UDID']]);
  });

  it("builds for the Mac's own simulator architecture", () => {
    expect(simulatorArch('arm64')).toBe('arm64');
    expect(simulatorArch('x64')).toBe('x86_64');
  });

  it('turns password AutoFill off in every profile file the simulator reads', () => {
    const files = passwordAutoFillFiles('/sims/ABC');
    expect(files).toEqual([
      '/sims/ABC/data/Library/UserConfigurationProfiles/UserSettings.plist',
      '/sims/ABC/data/Library/UserConfigurationProfiles/EffectiveUserSettings.plist',
      '/sims/ABC/data/Library/UserConfigurationProfiles/PublicInfo/PublicEffectiveUserSettings.plist',
    ]);
    expect(passwordAutoFillOff(files[0])).toEqual([
      ['-insert', 'restrictedBool', '-dictionary', files[0]],
      ['-insert', 'restrictedBool.allowPasswordAutoFill', '-dictionary', files[0]],
      ['-replace', 'restrictedBool.allowPasswordAutoFill.value', '-bool', 'NO', files[0]],
    ]);
  });

  it('approves exp:// links for Expo Go inside the booted simulator, and reads it back', () => {
    const key = 'com.apple.CoreSimulator.CoreSimulatorBridge-->exp';
    const domain = 'com.apple.launchservices.schemeapproval';
    expect(expoGoLinkApproval('ABC')).toEqual([
      'simctl',
      'spawn',
      'ABC',
      'defaults',
      'write',
      domain,
      key,
      '-string',
      'host.exp.Exponent',
    ]);
    expect(expoGoLinkApproved('ABC')).toEqual([
      'simctl',
      'spawn',
      'ABC',
      'defaults',
      'read',
      domain,
      key,
    ]);
  });

  it('turns the hardware keyboard off globally and for each QA simulator', () => {
    expect(hardwareKeyboardOff('/p.plist', ['A-1', 'B-2'])).toEqual([
      ['-replace', 'ConnectHardwareKeyboard', '-bool', 'NO', '/p.plist'],
      ['-insert', 'DevicePreferences', '-dictionary', '/p.plist'],
      ['-insert', 'DevicePreferences.A-1', '-dictionary', '/p.plist'],
      ['-replace', 'DevicePreferences.A-1.ConnectHardwareKeyboard', '-bool', 'NO', '/p.plist'],
      ['-insert', 'DevicePreferences.B-2', '-dictionary', '/p.plist'],
      ['-replace', 'DevicePreferences.B-2.ConnectHardwareKeyboard', '-bool', 'NO', '/p.plist'],
    ]);
  });

  it('switches the keyboard of one simulator by its UDID, writing no Mac-wide setting', () => {
    const [command, args] = hardwareKeyboardCommand('A-1', 'on', '/Xcode/Developer');
    expect(command).toBe('osascript');
    expect(args.slice(-3)).toEqual(['A-1', 'on', '/Xcode/Developer']);
    expect(hardwareKeyboardCalls('A-1', false, '/d')).toEqual([
      hardwareKeyboardCommand('A-1', 'off', '/d'),
    ]);
    expect(args.join(' ')).not.toMatch(/defaults|com\.apple\.(dt\.Devices|iphonesimulator)/);
  });

  it('disconnects and connects in separate calls, so keys off holds after iOS brought the keys back', () => {
    expect(hardwareKeyboardCalls('A-1', true, '/d')).toEqual([
      hardwareKeyboardCommand('A-1', 'off', '/d'),
      hardwareKeyboardCommand('A-1', 'on', '/d'),
    ]);
    expect(KEYBOARD_SETTLE_MS).toBeGreaterThanOrEqual(2000);
  });

  it('waits the settle time between the disconnect and the connect, and not before a lone disconnect', () => {
    const events = [];
    const run = (command, args) => (events.push(args.at(-2)), 'ok');
    const sleep = (ms) => events.push(`sleep ${ms}`);
    expect(connectHardwareKeyboard('A-1', true, { run, sleep, developer: '/d' })).toBe(true);
    expect(events).toEqual(['off', `sleep ${KEYBOARD_SETTLE_MS}`, 'on']);

    events.length = 0;
    expect(connectHardwareKeyboard('A-1', false, { run, sleep, developer: '/d' })).toBe(true);
    expect(events).toEqual(['off']);
  });

  it.each([
    ['Xcode 27.2\nBuild version 27B52', true],
    ['Xcode 26.4\nBuild version 17E192', false],
    [null, false],
  ])('takes %j for DeviceHub: %s', (version, expected) => {
    expect(usesDeviceHub(version)).toBe(expected);
  });
});

describe('on-screen keys after setup and ios', () => {
  const own = [
    { key: 'phone', name: 'Soirely QA iPhone', udid: 'PHONE-1', state: 'Booted' },
    { key: 'ipad', name: 'Soirely QA iPad', udid: 'IPAD-1', state: 'Shutdown' },
    { key: 'se', name: 'Soirely QA iPhone SE', udid: 'SE-1', state: 'Booted' },
  ];

  it('on Xcode 27 switches each booted simulator itself, writing no Mac-wide setting', () => {
    const steps = onScreenKeysSteps('Xcode 27.2\nBuild version 27B52', own, '/d');
    expect(steps.map((step) => step.device.udid)).toEqual(['PHONE-1', 'SE-1']);
    expect(steps.map((step) => step.command)).toEqual([
      hardwareKeyboardCommand('PHONE-1', 'off', '/d'),
      hardwareKeyboardCommand('SE-1', 'off', '/d'),
    ]);
    expect(steps.some((step) => 'simulatorPreferences' in step)).toBe(false);
    expect(JSON.stringify(steps)).not.toMatch(/defaults|com\.apple\.iphonesimulator/);
  });

  it("before Xcode 27 writes Simulator.app's preferences for every own simulator", () => {
    expect(onScreenKeysSteps('Xcode 26.4\nBuild version 17E192', own, '/d')).toEqual([
      { simulatorPreferences: ['PHONE-1', 'IPAD-1', 'SE-1'] },
    ]);
  });
});

describe('keys off and keys on', () => {
  const own = [
    { key: 'phone', name: 'Soirely QA iPhone', udid: 'PHONE-1', state: 'Booted' },
    { key: 'ipad', name: 'Soirely QA iPad', udid: 'IPAD-1', state: 'Shutdown' },
    { key: 'se', name: 'Soirely QA iPhone SE', udid: 'SE-1', state: 'Booted' },
  ];

  it.each([
    [['off', '--se'], 'SE-1', true],
    [['on', '--se'], 'SE-1', false],
    [['off'], 'PHONE-1', true],
    [['on', 'se-1'], 'SE-1', false],
    [['off', 'PHONE-1'], 'PHONE-1', true],
  ])('%j switches %s', (args, udid, connected) => {
    const asked = keysRequest(args, own);
    expect(asked.device.udid).toBe(udid);
    expect(asked.connected).toBe(connected);
  });

  it.each([
    [['off', 'NOT-MINE']],
    [['on', '--android']],
    [['off', '--phone']],
    [['off', '--se', 'SE-1']],
  ])("refuses %j with this tester's simulators listed", (args) => {
    const { refused, device } = keysRequest(args, own);
    expect(device).toBeUndefined();
    expect(refused).toContain("not one of this tester's iOS simulators");
    for (const { udid } of own) expect(refused).toContain(udid);
  });

  it('refuses a simulator that is not booted, naming its ios flag', () => {
    expect(keysRequest(['off', '--ipad'], own).refused).toBe(
      'Soirely QA iPad is not booted. Run qa-env ios --ipad first.',
    );
  });

  it.each([[[]], [['toggle']], [['--se']]])('prints its usage for %j', (args) => {
    expect(keysRequest(args, own)).toEqual({ refused: KEYS_USAGE });
  });
});

describe('press', () => {
  const own = [
    { key: 'phone', name: 'Soirely QA iPhone', udid: 'PHONE-1', state: 'Booted' },
    { key: 'ipad', name: 'Soirely QA iPad', udid: 'IPAD-1', state: 'Shutdown' },
    { key: 'se', name: 'Soirely QA iPhone SE', udid: 'SE-1', state: 'Booted' },
  ];

  it('sends to the iPhone unless another is named', () => {
    expect(pressRequest(['Tab', 'shift+tab'], own)).toEqual({
      device: own[0],
      chords: ['tab', 'shift+tab'],
    });
    expect(pressRequest(['--se', 'down'], own).device.udid).toBe('SE-1');
    expect(pressRequest(['se-1', 'space'], own).device.udid).toBe('SE-1');
  });

  it.each([[[]], [['--se']], [['tab+shift']], [['hyper+tab']], [['f5']]])('refuses %j', (args) => {
    expect(pressRequest(args, own).refused).toBeDefined();
  });

  it('prints usage for no chord', () => {
    expect(pressRequest([], own)).toEqual({ refused: PRESS_USAGE });
  });

  it('refuses a simulator that is not booted', () => {
    expect(pressRequest(['--ipad', 'tab'], own).refused).toBe(
      'Soirely QA iPad is not booted. Run qa-env ios --ipad first.',
    );
  });

  it('numbers a picture after its chord', () => {
    expect(pressShotName(0, 'shift+tab')).toBe('01-shift-tab.png');
  });
});

describe('an iOS release', () => {
  it('keeps a release recorded on one simulator when the other is cleared', () => {
    const root = mkdtempSync(join(tmpdir(), 'qa-'));
    const recorded = join(root, '.qa/release/ios-release-on');
    mkdirSync(join(root, '.qa/release'), { recursive: true });
    recordIosRelease(root, 'phone');
    recordIosRelease(root, 'ipad');
    recordIosRelease(root, 'phone');
    expect(iosReleases(root)).toEqual(['phone', 'ipad']);
    clearIosRelease(root, 'ipad');
    expect(iosReleases(root)).toEqual(['phone']);
    clearIosRelease(root, 'phone');
    expect(existsSync(recorded)).toBe(false);
    writeFileSync(recorded, 'phone');
    expect(iosReleases(root)).toEqual(['phone']);
    rmSync(root, { recursive: true });
  });

  it('clears an iOS release only once a boot finds it gone', () => {
    const calls = [];
    const device = (present, up = () => true) => ({
      boot: () => calls.push('boot') && up(),
      installed: () => present.shift(),
      uninstall: () => calls.push('uninstall'),
      shut: () => calls.push('shut'),
    });
    expect(uninstallHeld(device([true, true, false]))).toBe(true);
    expect(calls).toEqual(['boot', 'uninstall', 'shut', 'boot', 'uninstall', 'shut', 'boot']);
    calls.length = 0;
    expect(uninstallHeld(device(Array(UNINSTALL_BOOTS).fill(true)))).toBe(false);
    expect(calls.filter((call) => call === 'boot')).toHaveLength(UNINSTALL_BOOTS);
  });

  it('keeps an iOS release recorded when the device does not boot', () => {
    const device = {
      boot: () => false,
      installed: () => false,
      uninstall: () => {},
      shut: () => {},
    };
    expect(uninstallHeld(device)).toBe(false);
  });

  it('installs the bundle the app config names', () => {
    const config = readFileSync(new URL('../apps/mobile/app.config.ts', import.meta.url), 'utf8');
    expect(iosBundle(config)).toBe('com.soirely.app');
    expect(() => iosBundle('ios: { supportsTablet: true }')).toThrow(/bundleIdentifier/);
  });

  it('builds the one workspace prebuild made', () => {
    expect(xcodeWorkspace(['Podfile', 'Soirely.xcodeproj', 'Soirely.xcworkspace'])).toBe(
      'Soirely.xcworkspace',
    );
    expect(() => xcodeWorkspace(['Soirely.xcodeproj'])).toThrow(/found 0/);
  });

  it('builds iOS in a UTF-8 locale whatever the calling shell has, so pod install does not fail', () => {
    const env = iosBuildEnv({ EXPO_PUBLIC_API_URL: 'http://x', LC_ALL: 'C' });
    expect(env.LANG).toBe('en_US.UTF-8');
    expect(env.LC_ALL).toBe('en_US.UTF-8');
    expect(env.EXPO_PUBLIC_API_URL).toBe('http://x');
    expect(env.EXPO_PUBLIC_ENVIRONMENT).toBe('qa');
  });

  it('signs the release build ad hoc, so the Keychain keeps a session across a cold start', () => {
    const args = iosReleaseBuildArgs('Soirely.xcworkspace', 'Soirely', '/tmp/build', 'arm64');
    expect(args).toContain('CODE_SIGN_IDENTITY=-');
    expect(args).toContain('ARCHS=arm64');
    expect(args).not.toContain('CODE_SIGNING_ALLOWED=NO');
    expect(args.at(-1)).toBe('build');
  });

  it('takes offline as every service the app reaches, stopped', () => {
    const compose = readFileSync(new URL('../compose.yaml', import.meta.url), 'utf8');
    for (const service of APP_SERVICES) {
      expect(compose).toMatch(new RegExp(`^  ${service}:$`, 'm'));
    }
  });

  it('launches offline only once the emulator has no default network', () => {
    expect(defaultNetwork('Active default network: none\n')).toBeNull();
    expect(defaultNetwork('NetworkProviders:\nActive default network: 100\n')).toBe('100');
    expect(() => defaultNetwork("Can't find service: connectivity")).toThrow(/no default network/);
  });

  it("is the app config's Android package", () => {
    const config = readFileSync(join(import.meta.dirname, '../apps/mobile/app.config.ts'), 'utf8');
    expect(androidPackage(config)).toBe('com.soirely.app');
    expect(() => androidPackage('ios: {}')).toThrow(/no android.package/);
  });

  it('may reach a stack over http', () => {
    const manifest = '<manifest>\n  <application android:name=".MainApplication">\n</manifest>';
    expect(allowCleartext(manifest)).toContain(
      '<application android:usesCleartextTraffic="true" android:name=".MainApplication">',
    );
  });

  it('leaves a manifest that already allows http alone', () => {
    const manifest = '<application android:usesCleartextTraffic="true" android:name=".X">';
    expect(allowCleartext(manifest)).toBe(manifest);
  });

  it('is an error when the manifest refuses http', () => {
    const manifest = '<application android:usesCleartextTraffic="false" android:name=".X">';
    expect(() => allowCleartext(manifest)).toThrow(/usesCleartextTraffic="false"/);
  });

  it('is an error when prebuild wrote no application', () => {
    expect(() => allowCleartext('<manifest/>')).toThrow(/no <application>/);
  });
});

describe('the image an emulator is made on', () => {
  const sdkWith = (...paths) => {
    const sdk = mkdtempSync(join(tmpdir(), 'sdk-'));
    for (const path of paths) mkdirSync(join(sdk, 'system-images', path), { recursive: true });
    return sdk;
  };

  it('is the newest Play image installed for this machine', () => {
    const sdk = sdkWith(
      'android-35/google_apis_playstore/arm64-v8a',
      'android-37.0/google_apis_playstore_ps16k/arm64-v8a',
      'android-37.0/google_apis/arm64-v8a',
      'android-38/google_apis_playstore/x86_64',
    );
    expect(playImage(sdk, 'arm64')).toBe(
      'system-images;android-37.0;google_apis_playstore_ps16k;arm64-v8a',
    );
  });

  it('passes over a file beside the images, as Finder leaves', () => {
    const sdk = sdkWith('android-37.0/google_apis_playstore_ps16k/arm64-v8a');
    writeFileSync(join(sdk, 'system-images', '.DS_Store'), '');
    expect(playImage(sdk, 'arm64')).toBe(
      'system-images;android-37.0;google_apis_playstore_ps16k;arm64-v8a',
    );
  });

  it('follows an image directory that is a link', () => {
    const elsewhere = sdkWith('android-37.0/google_apis_playstore_ps16k/arm64-v8a');
    const sdk = sdkWith();
    mkdirSync(join(sdk, 'system-images'));
    symlinkSync(
      join(elsewhere, 'system-images', 'android-37.0'),
      join(sdk, 'system-images', 'android-37.0'),
    );
    expect(playImage(sdk, 'arm64')).toBe(
      'system-images;android-37.0;google_apis_playstore_ps16k;arm64-v8a',
    );
  });

  it('passes over a link whose image has gone, as on an unmounted disk', () => {
    const elsewhere = sdkWith('android-36/google_apis_playstore/arm64-v8a');
    const sdk = sdkWith('android-37.0/google_apis_playstore_ps16k/arm64-v8a');
    symlinkSync(
      join(elsewhere, 'system-images', 'android-36'),
      join(sdk, 'system-images', 'android-36'),
    );
    rmSync(elsewhere, { recursive: true });
    expect(playImage(sdk, 'arm64')).toBe(
      'system-images;android-37.0;google_apis_playstore_ps16k;arm64-v8a',
    );
  });

  it('is a released version, never a preview', () => {
    const sdk = sdkWith(
      'android-37.0/google_apis_playstore_ps16k/arm64-v8a',
      'android-CANARY/google_apis_playstore/arm64-v8a',
    );
    expect(playImage(sdk, 'arm64')).toBe(
      'system-images;android-37.0;google_apis_playstore_ps16k;arm64-v8a',
    );
  });

  it('is never a Google APIs image, which has no TalkBack', () => {
    expect(playImage(sdkWith('android-37/google_apis/x86_64'), 'x64')).toBe(
      'system-images;android-35;google_apis_playstore;x86_64',
    );
  });
});

describe('Expo Go for Android', () => {
  const versions = {
    sdkVersions: {
      '56.0.0': {
        androidClientUrl: 'https://x/Expo-Go-56.0.4.apk',
        androidClientVersion: '56.0.4',
      },
      '57.0.0': {
        androidClientUrl: 'https://x/Expo-Go-57.0.9.apk',
        androidClientVersion: '57.0.9',
      },
    },
  };

  it('is the one for the SDK the app depends on', () => {
    expect(expoSdkMajor('~57.0.0')).toBe('57');
    expect(expoGoApk(versions, '~57.0.0')).toEqual({
      url: 'https://x/Expo-Go-57.0.9.apk',
      version: '57.0.9',
    });
  });

  it('is found under data as well', () => {
    expect(expoGoApk({ data: versions }, '^56.0.1').version).toBe('56.0.4');
  });

  it('is an error for an SDK Expo has no client for', () => {
    expect(() => expoGoApk(versions, '~58.0.0')).toThrow(/SDK 58/);
  });
});

describe('Expo Go for iOS', () => {
  const versions = {
    sdkVersions: {
      '58.0.0': {
        iosClientUrl: 'https://x/Expo-Go-58.0.2.tar.gz',
        iosClientVersion: '58.0.2',
      },
    },
  };

  it("is kept only when its major is the app's SDK", () => {
    expect(expoGoFits('58.0.2', '~58.0.0')).toBe(true);
    expect(expoGoFits('57.0.9', '~58.0.0')).toBe(false);
    expect(expoGoFits('5.8.0', '~58.0.0')).toBe(false);
  });

  it('is replaced when none is installed or its version is unreadable', () => {
    expect(expoGoFits(null, '~58.0.0')).toBe(false);
    expect(expoGoFits('', '~58.0.0')).toBe(false);
  });

  it("is the simulator client for the app's SDK", () => {
    expect(expoGoIosClient(versions, '~58.0.0')).toEqual({
      url: 'https://x/Expo-Go-58.0.2.tar.gz',
      version: '58.0.2',
    });
    expect(() => expoGoIosClient(versions, '~57.0.0')).toThrow(/iOS for SDK 57/);
  });
});

describe("a flow's URLs", () => {
  it('name the API and the web client, for a second session in a runScript', () => {
    const { urls, ports } = qaConfig(1);
    expect(flowUrls(urls)).toEqual({
      PROXY_URL: `http://127.0.0.1:${ports.API_PORT + 5411}`,
      METRO_URL: `exp://127.0.0.1:${ports.METRO_PORT}`,
      MAILPIT_URL: `http://127.0.0.1:${ports.MAILPIT_UI_PORT}`,
      SMOCKER_URL: `http://127.0.0.1:${ports.SMOCKER_UI_PORT}`,
      API_URL: `http://127.0.0.1:${ports.API_PORT}`,
      WEB_URL: `http://127.0.0.1:${ports.WEB_PORT}`,
    });
  });
});

describe('a flow on Android', () => {
  const flow = [
    'appId: host.exp.Exponent',
    '---',
    '- launchApp:',
    '    appId: host.exp.Exponent',
    "- assertVisible: 'host.exp.Exponents'",
  ].join('\n');

  it("names Android's package wherever it named iOS's", () => {
    expect(forAndroid(flow)).not.toContain('host.exp.Exponent\n');
    expect(forAndroid(flow).match(/host\.exp\.exponent$/gm)).toHaveLength(2);
  });

  it('is left alone otherwise', () => {
    expect(forAndroid(flow)).toContain("'host.exp.Exponents'");
    expect(forAndroid(forAndroid(flow))).toBe(forAndroid(flow));
  });

  it('has the harness open its links, variables and all, and stop where it cannot', () => {
    const links = [
      '- openLink: ${METRO_URL}',
      '- openLink: ${METRO_URL}/--/',
      '    - openLink: ${METRO_URL}/--/join/${output.link}',
    ].join('\n');
    const step = (indent, path) =>
      `${indent}- evalScript: \${(function (r) { if (!r.ok) ` +
      `throw new Error('the harness could not open ' + ${path} + ', ' + r.body); ` +
      `return r.body; })(http.get(HELPER_URL + '/open?path=' + encodeURIComponent(${path})))}`;
    expect(forAndroid(links).split('\n')).toEqual([
      step('', "''"),
      step('', "'/--/'"),
      step('    ', "'/--/join/' + (output.link)"),
    ]);
    expect(forAndroid(forAndroid(links))).toBe(forAndroid(links));
  });

  it("opens a link in Expo Go's package, not whichever app takes exp://", () => {
    expect(openIntent("exp://127.0.0.1:28081/--/it's")).toEqual([
      'shell',
      'am',
      'start',
      '-a',
      'android.intent.action.VIEW',
      '-d',
      "'exp://127.0.0.1:28081/--/it'\\''s'",
      'host.exp.exponent',
    ]);
  });

  it('tells an open experience from Expo Go on its Home or launcher', () => {
    const resumed = (activity) =>
      `  ResumedActivity: ActivityRecord{2af8410 u0 ${activity} t2150}\n` +
      `  topResumedActivity=ActivityRecord{874cd8c u0 ${activity} t2150}\n`;
    expect(experienceResumed(resumed('host.exp.exponent/.experience.ExperienceActivity'))).toBe(
      true,
    );
    expect(
      experienceResumed(
        '    mResumedActivity: ActivityRecord{874cd8c u0 host.exp.exponent/.experience.ExperienceActivity t2150}\n',
      ),
    ).toBe(true);
    expect(experienceResumed(resumed('host.exp.exponent/.experience.HomeActivity'))).toBe(false);
    expect(experienceResumed(resumed('host.exp.exponent/.LauncherActivity'))).toBe(false);
    expect(
      experienceResumed(
        '  * Hist  #0: ActivityRecord{874cd8c u0 host.exp.exponent/.experience.ExperienceActivity t2150}\n' +
          resumed('host.exp.exponent/.experience.HomeActivity'),
      ),
    ).toBe(false);
    expect(experienceResumed('')).toBe(false);
  });

  it('reads when the app last started from logcat', () => {
    const run = (at) =>
      `${at}  4743  4743 I ReactNativeJS: Running "main" with {"rootTag":1,"initialProps":{}}\n`;
    expect(lastBundleRun('')).toBe(0);
    expect(lastBundleRun('--------- beginning of main\n')).toBe(0);
    expect(
      lastBundleRun(
        run('1793215144.427') +
          '1793215150.001  4743  4743 I ReactNativeJS: Running application\n' +
          run('1793215204.427'),
      ),
    ).toBe(1793215204.427);
  });

  it('answers a reload once the app has run again, or when its time is up', async () => {
    const reloading = (ranAfterPolls) => {
      let at = 0;
      let polls = 0;
      let reloaded = false;
      return {
        options: {
          reload: async () => {
            reloaded = true;
          },
          lastRun: () => (reloaded && polls >= ranAfterPolls ? 200 : 100),
          wait: async (ms) => {
            polls++;
            at += ms;
          },
          now: () => at,
        },
        at: () => at,
      };
    };

    const quick = reloading(2);
    expect(await reloadUntilRun(quick.options)).toBe(true);
    expect(quick.at()).toBe(500);

    const already = reloading(0);
    expect(await reloadUntilRun(already.options)).toBe(true);
    expect(already.at()).toBe(250);

    const never = reloading(Infinity);
    expect(await reloadUntilRun(never.options)).toBe(false);
    expect(never.at()).toBeLessThanOrEqual(8000);
  });

  const clocked = ({ shownAfter = Infinity, sendCost = 0, checkCost = 0 } = {}) => {
    let at = 0;
    const sent = [];
    const checked = [];
    return {
      sent,
      checked,
      options: {
        send: () => {
          sent.push(at);
          at += sendCost;
        },
        shown: () => {
          checked.push(at);
          at += checkCost;
          return checked.length > shownAfter;
        },
        wait: async (ms) => {
          at += ms;
        },
        now: () => at,
      },
      at: () => at,
    };
  };

  it('sends a link Expo Go dropped again, and an opened one only once', async () => {
    const opened = clocked({ shownAfter: 0 });
    expect(await openUntilShown(opened.options)).toBe(1);
    expect(opened.sent).toEqual([0]);

    const dropped = clocked({ shownAfter: 7 });
    expect(await openUntilShown(dropped.options)).toBe(2);
    expect(dropped.sent).toEqual([0, 2500]);
  });

  it('fails, naming the link, when Expo Go never shows it', async () => {
    const never = clocked();
    await expect(openUntilShown({ ...never.options, link: 'exp://x/--/events/7' })).rejects.toThrow(
      'Expo Go never showed exp://x/--/events/7, sent 3 times within 8 s',
    );
    expect(never.sent).toEqual([0, 2500, 5000]);
    expect(never.at()).toBe(7500);
  });

  const RESUMED =
    '  topResumedActivity=ActivityRecord{1 u0 host.exp.exponent/.experience.ExperienceActivity t5}\n';
  const link = 'exp://127.0.0.1:13681/--/sign-in';

  it('asks the bundler a link names, by its port', async () => {
    const asked = [];
    const refuses = async (port) => {
      asked.push(port);
      return true;
    };
    expect(await linkedBundlerRefuses(link, refuses)).toBe(true);
    expect(asked).toEqual(['13681']);
  });

  it('counts a refused connection as down and a late answer as up', async () => {
    const refused = async () => Promise.reject(new TypeError('fetch failed'));
    const late = async () =>
      Promise.reject(new DOMException('The operation was aborted due to timeout', 'TimeoutError'));
    expect(await bundlerRefuses(13681, refused)).toBe(true);
    expect(await bundlerRefuses(13681, late)).toBe(false);
    expect(await bundlerRefuses(13681, async () => ({}))).toBe(false);
  });

  it('is not shown by an error page: a resumed Expo Go with the bundler down', async () => {
    const shown = experienceShown({
      url: link,
      activities: () => RESUMED,
      refuses: async () => true,
    });
    expect(await shown()).toBe(false);
    const down = clocked();
    await expect(openUntilShown({ ...down.options, link, shown })).rejects.toThrow(
      `Expo Go never showed ${link}`,
    );
  });

  it('is shown once resumed with the bundler up, busy or not', async () => {
    const shown = experienceShown({
      url: link,
      activities: () => RESUMED,
      refuses: async () => false,
    });
    expect(await shown()).toBe(true);
    const home = experienceShown({
      url: link,
      activities: () => 'launcher',
      refuses: async () => false,
    });
    expect(await home()).toBe(false);
  });

  it('caps the bundler request at the time left before the deadline', async () => {
    const seen = [];
    const shown = experienceShown({
      url: link,
      activities: () => RESUMED,
      refuses: async (port, get, within) => {
        seen.push(within);
        return false;
      },
    });
    await shown(1200);
    await shown(9000);
    expect(seen).toEqual([1200, 3000]);
  });

  it('hands each check the time left before the deadline', async () => {
    const run = clocked({ sendCost: 300, checkCost: 700 });
    const given = [];
    const shown = (left) => {
      given.push([run.at(), left]);
      return run.options.shown();
    };
    await expect(openUntilShown({ ...run.options, shown })).rejects.toThrow(/never showed/);
    expect(given.length).toBeGreaterThan(1);
    for (const [at, left] of given) expect(left).toBe(8000 - at);
  });

  it('answers by its deadline when each adb call is slow', async () => {
    const slow = clocked({ sendCost: 300, checkCost: 700 });
    await expect(openUntilShown(slow.options)).rejects.toThrow(/never showed/);
    expect([...slow.sent, ...slow.checked].every((at) => at < 8000)).toBe(true);
    expect(slow.at()).toBeLessThan(9000);
  });

  it('stops at the first send am start refuses', async () => {
    await expect(
      openUntilShown({
        send: () => {
          throw new Error('could not open exp://x: Error: Activity not started');
        },
        shown: () => false,
        wait: async () => {},
      }),
    ).rejects.toThrow(/could not open/);
  });

  it('brings the flows it runs, rewritten, where its paths expect them', () => {
    const source = mkdtempSync(join(tmpdir(), 'maestro-'));
    mkdirSync(join(source, 'shared'));
    writeFileSync(join(source, 'verify.yaml'), `${flow}\n- runFlow: shared/open-mail.yaml\n`);
    writeFileSync(join(source, 'shared/open-mail.yaml'), 'appId: host.exp.Exponent\n---\n');
    writeFileSync(join(source, 'shared/read.js'), 'output.code = "host.exp.Exponent"\n');
    const target = join(source, '..', `${source.split('/').pop()}-android`);

    androidFlows(source, target);

    expect(readFileSync(join(target, 'verify.yaml'), 'utf8')).toContain('shared/open-mail.yaml');
    expect(readFileSync(join(target, 'shared/open-mail.yaml'), 'utf8')).toBe(
      'appId: host.exp.exponent\n---\n',
    );
    expect(readFileSync(join(target, 'shared/read.js'), 'utf8')).toContain('host.exp.Exponent');
    expect(readFileSync(join(source, 'shared/open-mail.yaml'), 'utf8')).toContain('Exponent');
  });
});

describe('the branch for a story', () => {
  const remote = [
    '  origin/HEAD -> origin/main',
    '  origin/main',
    '  origin/feature/sc-55/sign-in',
    '  origin/fix/sc-550/other',
    '  origin/feature/sc-56/devices',
    '  origin/fix/sc-56/failed-qa',
  ];

  it('is the one naming it as a segment, not as a prefix of a longer id', () => {
    expect(branchForStory('sc-55', remote)).toBe('feature/sc-55/sign-in');
  });

  it('is a question when two branches name it', () => {
    expect(() => branchForStory('sc-56', remote)).toThrow(/several/);
  });

  it('is an error when none does', () => {
    expect(() => branchForStory('sc-99', remote)).toThrow(/no remote branch/);
  });
});

// Eight testers run at once. A port two stacks share is one tester's stack failing to
// start, and a shared project name is one tester's reset dropping another's database.
describe('the QA testers', () => {
  const configs = TESTERS.map((tester) => qaConfig(tester));

  it('are tester 1 exactly as before', () => {
    expect(configs[0].project).toBe('soirely-qa');
    expect(configs[0].ports.API_PORT).toBe(18080);
    expect(configs[0].simulators.phone.name).toBe('Soirely QA iPhone');
  });

  it('each have their own project, simulators, emulators, Chrome and Maestro driver', () => {
    for (const key of ['project', 'chromePort', 'emulatorPort', 'driverPort']) {
      expect(new Set(configs.map((c) => c[key])).size, key).toBe(TESTERS.length);
    }
    const names = configs.flatMap((c) =>
      [...Object.values(c.simulators), ...Object.values(c.emulators)].map((d) => d.name),
    );
    expect(new Set(names).size).toBe(names.length);
    expect(configs.map((c) => c.driverPort)).not.toContain(22087);
  });

  it('name emulators an AVD can carry, on a console adb finds', () => {
    expect(configs[1].emulators.phone.name).toBe('Soirely_QA2_Phone');
    for (const { emulators, emulatorPort } of configs) {
      for (const { name } of Object.values(emulators)) expect(name).toMatch(/^[A-Za-z0-9._-]+$/);
      expect(emulatorPort % 2).toBe(0);
      expect(emulatorPort).toBeGreaterThan(5554);
      expect(emulatorPort).toBeLessThanOrEqual(5584);
    }
  });

  it('share no port with each other or with development', () => {
    const example = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
    const development = [...example.matchAll(/^[A-Z_]+_PORT=(\d+)/gm)].map(([, p]) => Number(p));
    const own = (c) => Object.entries(c.ports).filter(([key]) => key !== 'OIDC_PORT');
    const all = [
      ...development,
      ...Object.values(SHARED_OIDC_PORTS),
      ...configs.flatMap((c) => own(c).map(([, port]) => port)),
    ];
    const lan = qaConfig(LAN, '192.168.1.40');
    for (const key of ['chromePort', 'driverPort', 'helperPort']) {
      expect(
        configs.map((c) => c[key]),
        key,
      ).not.toContain(lan[key]);
    }
    expect(new Set(all).size).toBe(all.length);
    expect(Math.max(...all)).toBeLessThan(65536);
  });

  it('render a .env naming their own project', () => {
    const rendered = renderQaEnv(
      'COMPOSE_PROJECT_NAME=soirely\n',
      configs[2].overrides,
      configs[2].project,
    );
    expect(rendered).toMatch(/^COMPOSE_PROJECT_NAME=soirely-qa3$/m);
  });

  it('are known by their worktree', () => {
    expect(testerOf('/Users/x/Projects/soirely-qa')).toBe(1);
    expect(testerOf('/Users/x/Projects/soirely-qa3')).toBe(3);
    expect(testerOf('/Users/x/Projects/soirely')).toBeNull();
  });

  it('refuse another tester when run from a QA worktree', () => {
    const scripts = join(
      mkdtempSync(join(realpathSync(tmpdir()), 'qa-own-')),
      'soirely-qa3',
      'scripts',
    );
    mkdirSync(scripts, { recursive: true });
    copyFileSync(
      fileURLToPath(new URL('./qa-env.mjs', import.meta.url)),
      join(scripts, 'qa-env.mjs'),
    );
    const result = spawnSync(
      process.execPath,
      [join(scripts, 'qa-env.mjs'), '--tester', '1', 'status'],
      {
        encoding: 'utf8',
      },
    );
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('belongs to tester 3, not 1');
  });

  it('let a QA worktree reach the lan stack', () => {
    const scripts = join(
      mkdtempSync(join(realpathSync(tmpdir()), 'qa-lan-')),
      'soirely-qa3',
      'scripts',
    );
    mkdirSync(scripts, { recursive: true });
    copyFileSync(
      fileURLToPath(new URL('./qa-env.mjs', import.meta.url)),
      join(scripts, 'qa-env.mjs'),
    );
    const result = spawnSync(
      process.execPath,
      [join(scripts, 'qa-env.mjs'), '--tester', 'lan', 'no-such-command'],
      { encoding: 'utf8' },
    );
    expect(result.stderr).not.toContain('belongs to tester');
    expect(result.stderr).toContain('unknown command no-such-command');
  });

  it('stop at eight', () => {
    expect(() => qaConfig(9)).toThrow(/no QA tester 9/);
  });

  it('keep testers 1 to 3 and the lan stack where they were when tester 4 came', () => {
    expect(
      [1, 2, 3].map((t) => {
        const c = qaConfig(t);
        return [c.ports.API_PORT, c.emulatorPort, c.chromePort, c.driverPort, c.helperPort];
      }),
    ).toEqual([
      [18080, 5572, 9222, 22088, 22191],
      [28080, 5574, 9223, 22089, 22192],
      [38080, 5576, 9224, 22090, 22193],
    ]);
    const lan = qaConfig(LAN, '192.168.1.40');
    expect([lan.ports.API_PORT, lan.chromePort, lan.driverPort, lan.helperPort]).toEqual([
      63080, 9225, 22091, 22194,
    ]);
    expect(qaConfig(3).emulators.phone.name).toBe('Soirely_QA3_Phone');
  });

  it('give tester 4 the 5100 block, console 5578 and slots clear of the lan stack', () => {
    const c = qaConfig(4);
    expect(testerOffset(4)).toBe(5100);
    expect([c.project, c.ports.API_PORT, c.ports.MERCURE_PORT, c.emulatorPort]).toEqual([
      'soirely-qa4',
      13180,
      8100,
      5578,
    ]);
    expect([c.chromePort, c.driverPort, c.helperPort]).toEqual([9226, 22092, 22195]);
    expect(c.emulators.tablet).toMatchObject({ name: 'Soirely_QA4_Tablet', ramMb: 4096 });
    expect(testerOf('/Users/x/Projects/soirely-qa4')).toBe(4);
  });

  it('give tester 5 the 5200 block, console 5580 and the slot after tester 4', () => {
    const c = qaConfig(5);
    expect(testerOffset(5)).toBe(5200);
    expect([c.project, c.ports.API_PORT, c.ports.MERCURE_PORT, c.emulatorPort]).toEqual([
      'soirely-qa5',
      13280,
      8200,
      5580,
    ]);
    expect([c.chromePort, c.driverPort, c.helperPort]).toEqual([9227, 22093, 22196]);
    expect(c.emulators).toMatchObject({
      phone: { name: 'Soirely_QA5_Phone', ramMb: 4096 },
      tablet: { name: 'Soirely_QA5_Tablet', ramMb: 4096 },
    });
    expect(testerOf('/Users/x/Projects/soirely-qa5')).toBe(5);
    expect(testerRole(5)).toBe('qa5');
  });

  it('give testers 6 to 8 the next blocks, and tester 8 a console below tester 1', () => {
    expect(
      [6, 7, 8].map((t) => {
        const c = qaConfig(t);
        return [c.project, c.ports.API_PORT, c.emulatorPort, c.chromePort, c.driverPort];
      }),
    ).toEqual([
      ['soirely-qa6', 13480, 5582, 9228, 22094],
      ['soirely-qa7', 13580, 5584, 9229, 22095],
      ['soirely-qa8', 13680, 5556, 9230, 22096],
    ]);
    expect(qaConfig(8).simulators.phone.name).toBe('Soirely QA8 iPhone');
    expect(testerOf('/Users/x/Projects/soirely-qa8')).toBe(8);
    expect(testerRole(8)).toBe('qa8');
  });
});

describe('borrowing a lender host', () => {
  const host = { name: 'laptop', ssh: 'me@laptop' };
  const answer = (stdout, status = 0) => vi.fn(() => ({ stdout, status }));

  it("asks about the lender's emulator port, not the borrower's", () => {
    const ask = answer('0\n');
    assertLenderIdle(host, 'qa4', ask, 5);
    expect(ask).toHaveBeenCalledWith(host, remoteEmulatorScript(qaConfig(4).emulatorPort));
    expect(remoteEmulatorScript(qaConfig(4).emulatorPort)).not.toBe(
      remoteEmulatorScript(qaConfig(5).emulatorPort),
    );
  });

  it('refuses while the lender has emulators running, and names android --stop', () => {
    expect(() => assertLenderIdle(host, 'qa4', answer('2\n'), 5)).toThrow(
      /qa4 has 2.*android --stop/s,
    );
  });

  it('refuses when the host cannot be asked', () => {
    expect(() => assertLenderIdle(host, 'qa4', answer('', 255), 5)).toThrow(/could not be asked/);
    expect(() => assertLenderIdle(host, 'qa4', answer('oops', 0), 5)).toThrow(/could not be asked/);
  });

  it('asks nothing when borrowing from yourself', () => {
    const ask = answer('9');
    assertLenderIdle(host, 'qa4', ask, 4);
    expect(ask).not.toHaveBeenCalled();
  });
});

describe('an emulator on another computer', () => {
  it("is unset unless the tester's role names one, so the emulator starts here", () => {
    expect(emulatorHostOf(null, 4)).toBeNull();
    expect(emulatorHostOf({ roles: { qa2: {} } }, 2)).toBeNull();
    expect(emulatorHostOf({ roles: { qa4: { emulatorHost: 'me@laptop' } } }, 2)).toBeNull();
    expect(emulatorHostOf({ roles: { qa: { emulatorHost: 'me@laptop' } } }, 1)?.ssh).toBe(
      'me@laptop',
    );
  });

  it('reads a destination or an object, with the GPU and SDK a Windows host has', () => {
    expect(emulatorHostOf({ roles: { qa4: { emulatorHost: 'me@192.168.1.9' } } }, 4)).toEqual({
      ssh: 'me@192.168.1.9',
      name: '192.168.1.9',
      sdk: '%LOCALAPPDATA%\\Android\\Sdk',
      gpu: 'host',
    });
    const host = { ssh: 'me@laptop', name: 'my-laptop', gpu: 'swiftshader_indirect' };
    expect(emulatorHostOf({ roles: { qa4: { emulatorHost: host } } }, 4)).toMatchObject(host);
    expect(() => emulatorHostOf({ roles: { qa4: { emulatorHost: { name: 'x' } } } }, 4)).toThrow(
      /emulatorHost of qa4/,
    );
  });

  it("borrows another role's host without the borrower's own entry, and refuses a host-less lender", () => {
    const agents = { roles: { qa4: { emulatorHost: 'me@laptop' }, qa5: { emulatorHost: 'x@y' } } };
    expect(emulatorHostOf(agents, 6, 'qa4')?.ssh).toBe('me@laptop');
    expect(emulatorHostOf(agents, 5, 'qa4')?.ssh).toBe('me@laptop');
    expect(() => emulatorHostOf(agents, 6, 'qa7')).toThrow(/qa7 has no emulatorHost/);
  });

  it('names the lender as a tester number, and only a tester role', () => {
    expect(lenderTester('qa')).toBe(1);
    expect(lenderTester('qa4')).toBe(4);
    expect(() => lenderTester('dev')).toThrow(/tester role/);
    expect(() => lenderTester(undefined)).toThrow(/tester role/);
  });

  it('is found in the soirely config folder', () => {
    expect(agentsFile({}, '/home/me')).toBe('/home/me/.config/soirely/agents.json');
    expect(agentsFile({ SOIRELY_CONFIG: '/etc/s' }, '/home/me')).toBe('/etc/s/agents.json');
    expect(testerRole(1)).toBe('qa');
    expect(testerRole(4)).toBe('qa4');
  });

  it('runs in one ssh session that carries its console and adb ports back', () => {
    const host = { ssh: 'me@laptop', sdk: 'C:\\Sdk' };
    const command = remoteEmulatorCommand(host, 5578, ['-avd', 'A', '-port', '5578']);
    expect(command[0]).toBe('ssh');
    expect(command).toContain('BatchMode=yes');
    expect(command).toContain('ExitOnForwardFailure=yes');
    expect(command.join(' ')).toContain('-L 5578:127.0.0.1:5578 -L 5579:127.0.0.1:5579');
    expect(command.at(-2)).toBe('me@laptop');
    expect(command.at(-1)).toBe('C:\\Sdk\\emulator\\emulator.exe -avd A -port 5578');
    expect(SSH_OPTIONS).toContain('ConnectTimeout=30');
    expect(REACH_TIMEOUT_MS).toBeGreaterThan(30000);
    expect(REACH_TIMEOUT_MS).toBeLessThan(60000);
  });

  it('names the Command-line Tools and a JDK when a host without Android Studio cannot make an AVD', () => {
    const host = { ssh: 'hp@192.168.1.228', name: 'princess-shalew', sdk: 'C:\\Sdk' };
    const both = missingAvdTools(host, { tools: false, jdk: false }, ['Soirely_QA5_Tablet']);
    expect(both).toContain('Soirely_QA5_Tablet: not made on princess-shalew (hp@192.168.1.228)');
    expect(both).toContain('lacks the Android SDK Command-line Tools and a JDK (17 or later)');
    expect(both).toContain('C:\\Sdk\\cmdline-tools\\latest\\bin\\avdmanager.bat');
    const jdk = missingAvdTools(host, { tools: true, jdk: false }, ['A']);
    expect(jdk).toContain('which lacks a JDK (17 or later)');
    expect(jdk).not.toContain('avdmanager.bat');
  });

  it('is announced to adb as the server protocol frames it', () => {
    expect(adbAnnouncement(5578)).toBe('0012host:emulator:5579');
  });

  it('is announced again only when remote, missing from adb and its unit still runs', () => {
    const asked = [];
    const ask = (name, value) => () => (asked.push(name), value);
    expect(
      shouldAnnounce({ remote: true, online: ask('online', false), unit: ask('unit', 'active') }),
    ).toBe(true);
    expect(shouldAnnounce({ remote: true, online: () => true, unit: () => 'active' })).toBe(false);
    expect(shouldAnnounce({ remote: true, online: () => false, unit: () => 'inactive' })).toBe(
      false,
    );
    asked.length = 0;
    expect(
      shouldAnnounce({ remote: false, online: ask('online', false), unit: ask('unit', 'active') }),
    ).toBe(false);
    expect(asked).toEqual([]);
  });

  it('is announced again, with its reverses, whenever adb drops it, and only when remote', async () => {
    const timers = {
      fn: null,
      setInterval(fn) {
        this.fn = fn;
        return 7;
      },
      clearInterval(id) {
        this.cleared = id;
      },
    };
    let up = true;
    let announced = 0;
    const stop = keepAnnounced({
      remote: true,
      online: () => up,
      announce: () => announced++,
      timers,
    });
    timers.fn();
    expect(announced).toBe(0);
    up = false;
    timers.fn();
    expect(announced).toBe(1);
    stop();
    expect(timers.cleared).toBe(7);

    const order = [];
    let gone = true;
    const slow = keepAnnounced({
      remote: true,
      online: () => !gone,
      announce: async () => {
        order.push('announce');
        await Promise.resolve();
        order.push('reverses');
        gone = false;
      },
      timers,
    });
    timers.fn();
    timers.fn();
    await Promise.resolve();
    await Promise.resolve();
    expect(order).toEqual(['announce', 'reverses']);
    slow();
    const local = { setInterval: () => expect.unreachable() };
    keepAnnounced({ remote: false, online: () => false, announce: () => {}, timers: local })();
  });

  it('is not announced again once its ssh session has ended, and the run is told why', () => {
    const timers = {
      setInterval(fn) {
        this.fn = fn;
        return 9;
      },
      clearInterval(id) {
        this.cleared = id;
      },
    };
    let announced = 0;
    const told = [];
    keepAnnounced({
      remote: true,
      online: () => false,
      announce: () => announced++,
      session: () => false,
      lost: (cause) => told.push(cause),
      timers,
    });
    timers.fn();
    expect(announced).toBe(0);
    expect(told).toEqual(['session']);
    expect(timers.cleared).toBe(9);
    expect(lostSessionReason('tolu-win', 5578)).toBe(
      'the emulator on tolu-win is gone: its ssh session, which forwards adb on ports 5578 and 5579, ended',
    );
  });

  it('says once per drop that the serial left adb and is being announced again', async () => {
    const timers = { setInterval: (fn) => ((timers.fn = fn), 13), clearInterval() {} };
    let up = false;
    let said = 0;
    keepAnnounced({
      remote: true,
      online: () => up,
      announce: () => {},
      dropped: () => said++,
      timers,
    });
    await timers.fn();
    await timers.fn();
    expect(said).toBe(1);
    up = true;
    await timers.fn();
    up = false;
    await timers.fn();
    expect(said).toBe(2);
    expect(droppedSerialNotice('tolu-win', 'emulator-5578')).toBe(
      'emulator-5578 on tolu-win dropped off adb: announcing it again and restoring its reverses',
    );
  });

  it('stops the run once a serial stays gone while its ssh session is up', async () => {
    const timers = {
      setInterval(fn) {
        this.fn = fn;
        return 11;
      },
      clearInterval(id) {
        this.cleared = id;
      },
    };
    let up = false;
    let announced = 0;
    let clock = 0;
    const told = [];
    keepAnnounced({
      remote: true,
      online: () => up,
      announce: async () => {
        announced++;
        clock += 10_000;
      },
      lost: (cause) => told.push(cause),
      patience: 20,
      now: () => clock,
      timers,
    });
    await timers.fn();
    up = true;
    await timers.fn();
    up = false;
    await timers.fn();
    await timers.fn();
    await timers.fn();
    expect(told).toEqual([]);
    await timers.fn();
    expect(announced).toBe(4);
    expect(told).toEqual(['silent']);
    expect(timers.cleared).toBe(11);
    expect(silentEmulatorReason('tolu-win', 20)).toBe(
      'the emulator on tolu-win stopped answering adb for 20 s while its ssh session stayed up: its own network dropped adb',
    );
  });

  it('is found and stopped by its console port alone', () => {
    expect(remoteEmulatorScript(5578)).toContain("-like '*-port 5578*'");
    expect(remoteEmulatorScript(5578)).not.toContain('Stop-Process');
    expect(remoteEmulatorScript(5578, true)).toContain('Stop-Process');
    expect(remoteEmulatorScript(5578, true)).toMatch(
      /^powershell -NoProfile -Command ".*\.Count"$/,
    );
  });

  it('picks the newest Play image the host has, from its own paths', () => {
    expect(
      pickPlayImage(
        [
          'android-34\\google_apis_playstore\\x86_64',
          'android-36\\google_apis\\x86_64',
          'android-35\\google_apis_playstore\\x86_64',
          'android-35\\google_apis_playstore_ps16k\\x86_64',
          'android-37\\google_apis_playstore\\arm64-v8a',
        ],
        'x86_64',
      ),
    ).toBe('system-images;android-35;google_apis_playstore;x86_64');
  });

  it('says what to install on the host when its tools are missing', () => {
    const host = { name: 'laptop', ssh: 'me@laptop', sdk: '%LOCALAPPDATA%\\Android\\Sdk' };
    const said = missingRemoteTools(host, 'Android SDK Command-line Tools');
    expect(said).toContain('laptop (me@laptop) has no Android SDK Command-line Tools');
    expect(said).toContain('Android SDK Command-line Tools (latest)');
    expect(said).toContain('Google Play');
  });

  it('names the tester when it says to run setup again', () => {
    const host = { name: 'laptop', ssh: 'me@laptop', sdk: 'C:\\Sdk' };
    expect(missingRemoteTools(host, 'Android Emulator', 4)).toContain(
      '`node scripts/qa-env.mjs setup --tester 4` again',
    );
    expect(setupAgain(1)).toBe('`node scripts/qa-env.mjs setup` again');
  });
});

describe('an unauthorized device on the shared adb server', () => {
  it('names it, since maestro then calls our own emulator not connected', () => {
    const devices =
      'List of devices attached\nemulator-5578\tdevice\nemulator-5580\tunauthorized\n';
    const said = unauthorizedWarning(devices, 'emulator-5578');
    expect(said).toContain('emulator-5580 as unauthorized');
    expect(said).toContain('emulator-5578 as not connected');
    expect(said).toContain('step 2');
  });

  it('says nothing when every device is authorized', () => {
    expect(
      unauthorizedWarning('List of devices attached\nemulator-5578\tdevice\n', 'emulator-5578'),
    ).toBeNull();
  });
});

describe('handing a provider redirect to Expo Go', () => {
  it('reaches the running experience with the whole link, query and all', () => {
    const intent = linkIntent('soirely://oauth/google?code=a&state=b');
    expect(intent).toContain('host.exp.exponent/host.exp.exponent.experience.ExperienceActivity');
    expect(intent.slice(intent.indexOf('-f'), intent.indexOf('-f') + 2)).toEqual([
      '-f',
      '0x20000000',
    ]);
    expect(intent.at(-1)).toBe("'soirely://oauth/google?code=a&state=b'");
  });

  it("survives a quote in the link on the device's shell", () => {
    expect(linkIntent("soirely://oauth/x?s=it's").at(-1)).toBe("'soirely://oauth/x?s=it'\\''s'");
  });

  it('refuses anything but the app scheme', () => {
    expect(() => linkIntent(undefined)).toThrow(/which link/);
    expect(() => linkIntent('https://soirely.com/oauth')).toThrow(/which link/);
  });
});

describe('the API cache a checkout leaves behind', () => {
  const withCache = () => {
    const root = mkdtempSync(join(tmpdir(), 'qa-cache-'));
    mkdirSync(join(root, 'services/api/var/cache/dev'), { recursive: true });
    writeFileSync(join(root, 'services/api/var/cache/dev/App_KernelDevDebugContainer.php'), '');
    return root;
  };
  const calls = () => {
    const seen = [];
    return { seen, exec: (command, args) => seen.push([command, ...args]) };
  };

  it('is emptied through a container that mounts only the cache', () => {
    const root = withCache();
    const { seen, exec } = calls();

    clearApiCache(root, exec);

    expect(seen).toHaveLength(1);
    const [command, ...args] = seen[0];
    expect(command).toBe('docker');
    expect(args.slice(0, 5)).toEqual([
      'run',
      '--rm',
      '--volume',
      `${join(root, 'services/api/var/cache')}:/cache`,
      CACHE_CLEARER,
    ]);
    expect(args.slice(5).join(' ')).toBe('find /cache -mindepth 1 -maxdepth 1 -exec rm -rf {} +');
  });

  it('deletes nothing from the host itself', () => {
    const root = withCache();

    clearApiCache(root, calls().exec);

    expect(readdirSync(join(root, 'services/api/var/cache'))).toEqual(['dev']);
  });

  it('runs nothing when there is no cache', () => {
    const { seen, exec } = calls();

    clearApiCache(mkdtempSync(join(tmpdir(), 'qa-cache-')), exec);

    expect(seen).toEqual([]);
  });

  it('stops first every service that mounts services/api, and only those', () => {
    const root = '/work/soirely-qa5';
    const api = { type: 'bind', source: '/work/soirely-qa5/services/api', target: '/app' };
    const services = {
      api: { volumes: [api] },
      'notification-worker': { volumes: [api] },
      web: { volumes: [{ type: 'bind', source: '/work/soirely-qa5/apps/web', target: '/app' }] },
      postgres: { volumes: [{ type: 'volume', source: 'postgres-data', target: '/data' }] },
      mailpit: {},
    };

    expect(servicesMountingApi(services, root)).toEqual(['api', 'notification-worker']);
  });

  it('starts the stopped services again when the checkout fails', () => {
    const started = [];
    const failing = () => {
      throw new Error('checkout failed');
    };

    expect(() =>
      withApiStopped(failing, {
        stop: () => ['api', 'notification-worker'],
        start: (names) => started.push(...names),
      }),
    ).toThrow('checkout failed');
    expect(started).toEqual(['api', 'notification-worker']);
  });

  it('leaves them stopped when the checkout succeeds', () => {
    const started = [];

    withApiStopped(() => 'ok', { stop: () => ['api'], start: (names) => started.push(...names) });

    expect(started).toEqual([]);
  });

  it('pins the image it clears with', () => {
    expect(CACHE_CLEARER).toMatch(/^busybox:\d+\.\d+$/);
  });
});

describe('a two-factor code', () => {
  // RFC 6238, appendix B: the SHA-1 secret is "12345678901234567890", and six digits are the last six.
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

  it.each([
    [59, '287082'],
    [1111111109, '081804'],
    [1234567890, '005924'],
    [20000000000, '353130'],
  ])('at %i seconds is %s', (seconds, code) => {
    expect(totp(secret, Math.floor(seconds / 30))).toBe(code);
  });

  it('refuses a secret that is not base32', () => {
    expect(() => totp('not-base32!', 1)).toThrow('base32');
  });
});

describe('the step a code is made in', () => {
  it('is now, for an account given none yet', () => {
    expect(codeStep(10 * STEP_MS + 5000, undefined)).toEqual({ step: 10, waitMs: 0 });
  });

  it('is the next one, when this one was given, and waits for it', () => {
    expect(codeStep(10 * STEP_MS + 5000, 10)).toEqual({ step: 11, waitMs: STEP_MS - 5000 });
  });

  it('is now, when the last was long ago', () => {
    expect(codeStep(10 * STEP_MS, 3)).toEqual({ step: 10, waitMs: 0 });
  });
});

describe('an account line', () => {
  it('keeps an = inside a value and leaves lowercase words alone', () => {
    expect(parseVars(['tour', 'PASSWORD=a=b', 'email=x', '--cold'])).toEqual({ PASSWORD: 'a=b' });
  });

  it('reads the same for batch and code', () => {
    const line = ['EMAIL=a@b.test', 'TOTP_SECRET=GEZDGNBV'];
    expect(parseBatch(['tour', 'home', ...line]).vars).toEqual(parseVars(line));
  });
});

describe('an ORIENT', () => {
  it('refuses a bare LANDSCAPE, which Maestro knows only when it turns the device', () => {
    expect(() => parseBatch(['tour', 'home', 'ORIENT=LANDSCAPE'])).toThrow(/LANDSCAPE_LEFT/);
  });

  it('refuses a KEYTO that is neither off nor on', () => {
    expect(() => parseBatch(['tour', 'home', 'KEYTO=OFF'])).toThrow(
      'KEYTO=OFF is neither off nor on',
    );
    for (const keyTo of ['off', 'on'])
      expect(parseBatch(['tour', 'home', `KEYTO=${keyTo}`]).vars.KEYTO).toBe(keyTo);
  });

  it("takes Maestro's own four, a lowercase label and none at all", () => {
    for (const orient of [
      'PORTRAIT',
      'LANDSCAPE_LEFT',
      'LANDSCAPE_RIGHT',
      'UPSIDE_DOWN',
      'landscape',
    ])
      expect(() => checkOrientation({ ORIENT: orient })).not.toThrow();
    expect(() => checkOrientation({})).not.toThrow();
  });
});

describe('the code command', () => {
  it('reads whose code from the account line', () => {
    expect(parseCode(['EMAIL=a@b.test', 'TOTP_SECRET=GEZDGNBV'])).toEqual({
      email: 'a@b.test',
      secret: 'GEZDGNBV',
    });
  });

  it('refuses without a secret', () => {
    expect(() => parseCode(['EMAIL=a@b.test'])).toThrow('TOTP_SECRET');
  });

  it('refuses a secret that is not base32 before waiting for a step', () => {
    expect(() => parseCode(['EMAIL=a@b.test', 'TOTP_SECRET=nope!'])).toThrow('base32');
  });
});

describe('a flow in a language', () => {
  const catalogues = {
    en: { settings: { title: 'Settings', signedInAs: 'Signed in as {{email}}' } },
    es: { settings: { title: 'Configuración', signedInAs: 'Sesión iniciada como {{email}}' } },
    fr: { settings: { title: "L'accueil", signedInAs: 'Connecté en tant que {{email}}' } },
  };

  it('takes the batch language', () => {
    expect(localise("visible: '{{t:settings.title}}'", catalogues, 'es')).toBe(
      "visible: 'Configuración'",
    );
  });

  it('takes any language, for a session left in any of them', () => {
    expect(localise("'{{t:any:settings.title}}'", catalogues, 'en')).toBe(
      "'(?:Settings|Configuración|L''accueil)'",
    );
  });

  it('puts the address in, escaped, only where asked', () => {
    const values = { email: 'qa-1@soirely.test' };
    expect(localise('{{t:settings.signedInAs|email}}', catalogues, 'en', values)).toBe(
      'Signed in as qa-1@\\u200B?soirely\\.test',
    );
    expect(localise('{{t:settings.signedInAs}}', catalogues, 'en', values)).toBe('Signed in as .*');
  });

  it('matches the address as the app draws it, broken after its @ or not', () => {
    const pattern = localise('{{t:settings.signedInAs|email}}', catalogues, 'en', {
      email: 'qa-1@soirely.test',
    });
    expect(new RegExp(`^${pattern}$`).test('Signed in as qa-1@\u200Bsoirely.test')).toBe(true);
    expect(new RegExp(`^${pattern}$`).test('Signed in as qa-1@soirely.test')).toBe(true);
  });

  it('names a key no catalogue holds', () => {
    expect(() => localise('{{t:settings.nope}}', catalogues, 'en')).toThrow(
      'no settings.nope in the en',
    );
  });
});

describe('bareScreenshots', () => {
  const flow = (...steps) => steps.map((step) => `- ${step}`).join('\n');

  it('refuses a screenshot after waitForAnimationToEnd alone', () => {
    expect(
      bareScreenshots(flow('tapOn: Save', 'waitForAnimationToEnd', 'takeScreenshot: a')),
    ).toEqual([3]);
  });

  it('refuses a screenshot straight after a tap, and one that opens the flow', () => {
    expect(bareScreenshots(flow('tapOn: Keep editing', 'takeScreenshot: kept'))).toEqual([2]);
    expect(bareScreenshots(flow('takeScreenshot: first'))).toEqual([1]);
  });

  it('does not pass a refused check by deleting its wait', () => {
    expect(bareScreenshots(flow('tapOn: Save', 'takeScreenshot: a'))).toEqual([2]);
  });

  it('passes one an assert or extendedWaitUntil came before', () => {
    expect(
      bareScreenshots(flow('assertVisible: Saved', 'waitForAnimationToEnd', 'takeScreenshot: a')),
    ).toEqual([]);
    expect(bareScreenshots(flow('assertVisible: Saved', 'takeScreenshot: a'))).toEqual([]);
    expect(
      bareScreenshots(flow('extendedWaitUntil:', 'waitForAnimationToEnd', 'takeScreenshot: a')),
    ).toEqual([]);
  });

  it('judges a second screenshot beside the first by the same step', () => {
    expect(
      bareScreenshots(
        flow('assertVisible: x', 'waitForAnimationToEnd', 'takeScreenshot: a', 'takeScreenshot: b'),
      ),
    ).toEqual([]);
    expect(bareScreenshots(flow('tapOn: x', 'takeScreenshot: a', 'takeScreenshot: b'))).toEqual([
      2, 3,
    ]);
  });
});

describe('the screenshot baseline', () => {
  const source = join(import.meta.dirname, '..', 'apps/mobile/.maestro');
  const names = readFileSync(join(source, 'screenshot-baseline.txt'), 'utf8')
    .split('\n')
    .filter(Boolean);

  it('names only checks that exist and still break the rule', () => {
    const stale = names.filter((name) => {
      const file = join(source, 'checks', `${name}.yaml`);
      return !existsSync(file) || bareScreenshots(readFileSync(file, 'utf8')).length === 0;
    });
    expect(stale).toEqual([]);
  });
});

describe('englishMatchers', () => {
  const catalogues = {
    en: { a: { save: 'Save', sendingIn: 'Sending in {{count, number}}…', name: 'Soirely' } },
    es: { a: { save: 'Guardar', sendingIn: 'Envío en {{count, number}}…', name: 'Soirely' } },
  };
  const flow = (...steps) => ['appId: x', '---', ...steps].join('\n');

  it('finds a matcher that reads an English string and not its translation', () => {
    expect(
      englishMatchers(flow('- tapOn: Save', "- assertVisible: '.*Sending in 1….*'"), catalogues),
    ).toEqual([
      { line: 3, key: 'a.save' },
      { line: 4, key: 'a.sendingIn' },
    ]);
    expect(
      englishMatchers(
        flow('- extendedWaitUntil:', '    visible:', "      text: 'Save'"),
        catalogues,
      ),
    ).toEqual([{ line: 5, key: 'a.save' }]);
  });

  it('finds English text in inline maps', () => {
    expect(
      englishMatchers(
        flow(
          "- assertVisible: { text: 'Save' }",
          "- extendedWaitUntil: { visible: { text: 'Save' }, timeout: 40000 }",
          "- assertVisible: 'Save'",
        ),
        catalogues,
      ),
    ).toEqual([
      { line: 3, key: 'a.save' },
      { line: 4, key: 'a.save' },
      { line: 5, key: 'a.save' },
    ]);
  });

  it('passes inline maps with {{t:}} text or an id', () => {
    expect(
      englishMatchers(
        flow(
          "- assertVisible: { text: '{{t:a.save}}' }",
          "- extendedWaitUntil: { visible: { text: '{{t:a.save}}' }, timeout: 40000 }",
          '- assertVisible: { id: frame.back }',
          "- assertVisible: '{{t:a.save}}'",
        ),
        catalogues,
      ),
    ).toEqual([]);
  });

  it('passes {{t:}} text, ids, values, every-language patterns and words no language changes', () => {
    expect(
      englishMatchers(
        flow(
          "- tapOn: '{{t:a.save}}'",
          '- tapOn:',
          '    id: messages.send',
          '- inputText: Save',
          "- assertVisible: '(?:Sending in 1|Envío en 1)…'",
          '- assertVisible: Soirely',
          '- assertVisible: ${TAG}',
          "- assertVisible: '.*'",
        ),
        catalogues,
      ),
    ).toEqual([]);
  });
});

describe('the English baseline', () => {
  const root = join(import.meta.dirname, '..');
  const source = join(root, 'apps/mobile/.maestro');
  const locales = join(root, 'apps/mobile/src/i18n/locales');
  const catalogues = Object.fromEntries(
    ['en', 'es', 'fr', 'pt'].map((code) => [
      code,
      JSON.parse(readFileSync(join(locales, `${code}.json`), 'utf8')),
    ]),
  );
  const names = readFileSync(join(source, 'english-baseline.txt'), 'utf8')
    .split('\n')
    .filter(Boolean);

  it('names only checks that exist and still break the rule', () => {
    const stale = names.filter((name) => {
      const file = join(source, 'checks', `${name}.yaml`);
      return (
        !existsSync(file) || englishMatchers(readFileSync(file, 'utf8'), catalogues).length === 0
      );
    });
    expect(stale).toEqual([]);
  }, 30_000);

  it('refuses a new check written in English, naming the key', () => {
    expect(() =>
      refuseEnglishMatchers(
        source,
        'fresh',
        "appId: x\n---\n- tapOn: 'Write a follow-up'\n",
        catalogues,
      ),
    ).toThrow(
      'fresh: text in English, which a batch in another language never shows: line 3 ({{t:eventMessages.writeFollowUp}})',
    );
  });

  it('refuses a new check that names English text in an inline map', () => {
    expect(() =>
      refuseEnglishMatchers(
        source,
        'fresh',
        "appId: x\n---\n- assertVisible: { text: 'Write a follow-up' }\n",
        catalogues,
      ),
    ).toThrow(
      'fresh: text in English, which a batch in another language never shows: line 3 ({{t:eventMessages.writeFollowUp}})',
    );
  });
});

describe('refuseBareScreenshots', () => {
  const bare = '- tapOn: Save\n- takeScreenshot: a\n';
  const withSource = (baseline, run) => {
    const source = mkdtempSync(join(tmpdir(), 'qa-bare-'));
    try {
      if (baseline !== null) writeFileSync(join(source, 'screenshot-baseline.txt'), baseline);
      run(source);
    } finally {
      rmSync(source, { recursive: true, force: true });
    }
  };

  it('refuses a bare check by its name', () => {
    withSource(null, (source) => {
      expect(() => refuseBareScreenshots(source, 'fresh', bare)).toThrow('fresh: takeScreenshot');
    });
  });

  it('passes a baselined name and a check that asserts', () => {
    withSource('old\nolder\n', (source) => {
      expect(() => refuseBareScreenshots(source, 'older', bare)).not.toThrow();
      expect(() =>
        refuseBareScreenshots(source, 'fresh', '- assertVisible: x\n- takeScreenshot: a\n'),
      ).not.toThrow();
    });
  });

  it('refuses a bare subflow by its own name when a batch composes it', () => {
    const root = join(import.meta.dirname, '..');
    const source = mkdtempSync(join(tmpdir(), 'qa-bare-'));
    const target = mkdtempSync(join(tmpdir(), 'qa-bare-out-'));
    try {
      mkdirSync(join(source, 'checks'), { recursive: true });
      writeFileSync(join(source, 'checks', 'outer.yaml'), 'appId: x\n---\n- runFlow: inner.yaml\n');
      writeFileSync(join(source, 'checks', 'inner.yaml'), `appId: x\n---\n${bare}`);
      const compose = () =>
        composeBatch(source, join(target, 'out'), {
          checks: ['outer'],
          languages: ['en'],
          cold: false,
          catalogues: {
            en: JSON.parse(
              readFileSync(join(root, 'apps/mobile/src/i18n/locales/en.json'), 'utf8'),
            ),
          },
          email: 'qa@soirely.test',
          onAndroid: false,
        });
      expect(compose).toThrow('inner: takeScreenshot');
      writeFileSync(join(source, 'screenshot-baseline.txt'), 'inner\n');
      expect(compose).not.toThrow();
    } finally {
      rmSync(source, { recursive: true, force: true });
      rmSync(target, { recursive: true, force: true });
    }
  });
});

describe('a check in a batch', () => {
  const flow = [
    'appId: host.exp.Exponent',
    '---',
    '- openLink: ${METRO_URL}/--/settings',
    '- takeScreenshot: settings',
    "- takeScreenshot: 'settings-open'",
    '',
  ].join('\n');

  it('reports it started, starts from a reload, names its screenshots, and reports it passed', () => {
    expect(batchCheck(flow, 'settings', 'es', { reset: true })).toBe(
      [
        'appId: host.exp.Exponent',
        '---',
        '- runScript:',
        '    file: ../batch/helper.js',
        '    env:',
        "      ASK: '/started?check=settings.es'",
        '- runFlow: ../batch/reset.yaml',
        '- openLink: ${METRO_URL}/--/settings',
        '- takeScreenshot: settings.es-settings',
        '- takeScreenshot: settings.es-settings-open',
        '- runScript:',
        '    file: ../batch/helper.js',
        '    env:',
        "      ASK: '/passed?check=settings.es'",
        '',
      ].join('\n'),
    );
  });

  it('starts without a reload when it runs alone, cold', () => {
    expect(batchCheck(flow, 'settings', 'any', { reset: false })).not.toContain('reset.yaml');
  });

  it('carries no language in its name when the batch names none', () => {
    expect(checkId('settings', 'any')).toBe('settings');
    expect(checkId('settings', 'es')).toBe('settings.es');
  });
});

describe('the API a check holds', () => {
  it('pauses, stops and brings back only the api service', () => {
    expect(apiMoves('up', 'paused')).toEqual([['pause', 'api']]);
    expect(apiMoves('up', 'stopped')).toEqual([['stop', 'api']]);
    expect(apiMoves('paused', 'up')).toEqual([['unpause', 'api']]);
    expect(apiMoves('stopped', 'up')).toEqual([
      ['up', '-d', '--wait', '--no-recreate', 'api', 'mercure'],
    ]);
  });

  it('kills a paused API, since stop thaws it and Caddy answers the held request on SIGTERM', () => {
    expect(apiMoves('paused', 'stopped')).toEqual([['kill', 'api']]);
  });

  it('goes through up from stopped to paused, since only a running container pauses', () => {
    expect(apiMoves('stopped', 'paused')).toEqual([
      ['up', '-d', '--wait', '--no-recreate', 'api', 'mercure'],
      ['pause', 'api'],
    ]);
  });

  it('goes offline by stopping the hub with the API, so the service heartbeat stops too', () => {
    expect(apiMoves('up', 'offline')).toEqual([['stop', 'api', 'mercure']]);
    expect(apiMoves('paused', 'offline')).toEqual([
      ['kill', 'api'],
      ['stop', 'mercure'],
    ]);
    expect(apiMoves('stopped', 'offline')).toEqual([['stop', 'mercure']]);
    expect(apiMoves('offline', 'up')).toEqual([
      ['up', '-d', '--wait', '--no-recreate', 'api', 'mercure'],
    ]);
  });

  it('does nothing when the API is already there', () => {
    for (const state of ['up', 'paused', 'stopped', 'offline'])
      expect(apiMoves(state, state)).toEqual([]);
  });

  it("reads the container's state from Docker", () => {
    expect(apiStateOf('running\n')).toBe('up');
    expect(apiStateOf('paused')).toBe('paused');
    expect(apiStateOf('exited')).toBe('stopped');
    expect(apiStateOf('')).toBe('stopped');
    expect(apiStateOf('exited', 'exited')).toBe('offline');
    expect(apiStateOf('running', 'exited')).toBe('up');
  });
});

function dockerDouble(container, { failing = [], healthy, mercure = 'running', workers } = {}) {
  const ran = [];
  const control = apiControl({
    read: async () => [container, mercure],
    ...(healthy && { healthy }),
    ...(workers && { workers: () => workers }),
    run: async (args) => {
      ran.push(args.join(' '));
      return !failing.includes(args[0]);
    },
    unreached: async (moves) => {
      ran.push('unreached');
      try {
        return await moves();
      } finally {
        ran.push('reached');
      }
    },
  });
  return { control, ran };
}

describe('the API a batch holds', () => {
  it('starts from what Docker says, not from up', async () => {
    const { control, ran } = dockerDouble('paused');
    await control.move('up');
    expect(ran).toEqual(['unpause api']);
    expect(control.state()).toBe('up');
  });

  it('reads a batch killed while offline as offline, and brings both back', async () => {
    const { control, ran } = dockerDouble('exited', { mercure: 'exited' });
    await control.move('stopped');
    expect(ran).toEqual([
      'unreached',
      'up -d --wait --no-recreate api mercure',
      'stop api',
      'reached',
    ]);
  });

  it('tracks the state across queued moves', async () => {
    const { control, ran } = dockerDouble('running');
    await Promise.all([control.move('paused'), control.move('stopped'), control.move('up')]);
    expect(ran).toEqual(['pause api', 'kill api', 'up -d --wait --no-recreate api mercure']);
    expect(control.state()).toBe('up');
  });

  it('brings the API up from each state', async () => {
    for (const [container, moves] of [
      ['running', []],
      ['paused', ['unpause api']],
      ['exited', ['up -d --wait --no-recreate api mercure']],
    ]) {
      const { control, ran } = dockerDouble(container);
      await control.move('up');
      expect(ran).toEqual(moves);
      expect(control.state()).toBe('up');
    }
  });

  it('keeps the device from the API while a move passes through up', async () => {
    const { control, ran } = dockerDouble('exited');
    await control.move('paused');
    expect(ran).toEqual([
      'unreached',
      'up -d --wait --no-recreate api mercure',
      'pause api',
      'reached',
    ]);
    expect(control.state()).toBe('paused');
  });

  it('lets the device reach the API on a move of one step', async () => {
    const { control, ran } = dockerDouble('running');
    await control.move('stopped');
    await control.move('up');
    await control.move('paused');
    expect(ran).toEqual(['stop api', 'up -d --wait --no-recreate api mercure', 'pause api']);
  });

  it('gives the device the API back when a move through up fails', async () => {
    const { control, ran } = dockerDouble('exited', { failing: ['pause'] });
    await expect(control.move('paused')).rejects.toThrow('docker compose pause api failed');
    expect(ran).toEqual([
      'unreached',
      'up -d --wait --no-recreate api mercure',
      'pause api',
      'reached',
    ]);
  });

  it('reads Docker again after a move that failed, and the next move still runs', async () => {
    const { control, ran } = dockerDouble('running', { failing: ['stop'] });
    await expect(control.move('stopped')).rejects.toThrow('docker compose stop api failed');
    expect(control.state()).toBeUndefined();
    await control.move('paused');
    expect(ran).toEqual(['stop api', 'pause api']);
    expect(control.state()).toBe('paused');
  });
});

describe('the API brought back up', () => {
  it('returns only once the API answers, from paused as from stopped', async () => {
    for (const container of ['paused', 'exited']) {
      const asked = [];
      const { control, ran } = dockerDouble(container, {
        healthy: async () => {
          asked.push(ran.length);
          return true;
        },
      });
      await control.move('up');
      expect(asked).toEqual([1]);
      expect(control.state()).toBe('up');
    }
  });

  it('fails the move, and reads Docker again, when the API never answers', async () => {
    const { control } = dockerDouble('paused', { healthy: async () => false });
    await expect(control.move('up')).rejects.toThrow(
      'api did not answer /api/health within 10 min',
    );
    expect(control.state()).toBeUndefined();
  });

  const loaded = () => 'load 41.3 on 16 CPUs';
  const notBackFrom = async (missing) => {
    const ran = [];
    const control = apiControl({
      read: async () => ['paused', 'running'],
      run: async (args) => (ran.push(args.join(' ')), true),
      healthy: async () => missing,
      load: loaded,
    });
    return control.move('up').catch((error) => error.message);
  };

  it('names the service that is not back, and the host load', async () => {
    expect(await notBackFrom(['api'])).toBe(
      'api did not answer /api/health within 10 min (load 41.3 on 16 CPUs)',
    );
    expect(await notBackFrom(['mercure'])).toBe(
      'mercure did not report healthy within 10 min (load 41.3 on 16 CPUs)',
    );
    expect(await notBackFrom(['api', 'mercure'])).toBe(
      'api did not answer /api/health and mercure did not report healthy within 10 min (load 41.3 on 16 CPUs)',
    );
    expect(await notBackFrom([])).toBeUndefined();
  });

  it('takes one deadline: a slow up leaves the health wait what is left of the 10 min', async () => {
    vi.useFakeTimers();
    try {
      const waits = [];
      const control = apiControl({
        read: async () => ['stopped', 'exited'],
        run: async (args, left) => {
          waits.push([args[0], left]);
          await new Promise((resolve) => setTimeout(resolve, 4 * 60_000));
          return true;
        },
        healthy: async (ms) => (waits.push(['healthy', ms]), true),
      });
      const moving = control.move('up');
      await vi.advanceTimersByTimeAsync(4 * 60_000);
      await moving;
      expect(waits).toEqual([
        ['up', API_BACK_MS],
        ['healthy', API_BACK_MS - 4 * 60_000],
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('prints the line before it throws, so no run ends on a bare timeout', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await notBackFrom(['api']);
    expect(error).toHaveBeenCalledWith(
      '\napi did not answer /api/health within 10 min (load 41.3 on 16 CPUs)',
    );
    error.mockRestore();
  });

  it('waits ten minutes for the API: back at 9 passes, not back at 10 fails', async () => {
    vi.useFakeTimers();
    try {
      for (const [backAt, expected] of [
        [9 * 60_000, true],
        [11 * 60_000, false],
      ]) {
        const begun = Date.now();
        const get = async () => ({ ok: Date.now() - begun >= backAt });
        const waiting = answers('http://api/health', { ms: API_BACK_MS, get });
        await vi.advanceTimersByTimeAsync(API_BACK_MS + 1_000);
        expect(await waiting).toBe(expected);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('waits for both services at once and lists the ones not back', async () => {
    expect(await bothBack({ api: async () => true, mercure: async () => true })).toEqual([]);
    expect(await bothBack({ api: async () => true, mercure: async () => false })).toEqual([
      'mercure',
    ]);
    expect(await bothBack({ api: async () => false, mercure: async () => false })).toEqual([
      'api',
      'mercure',
    ]);
  });

  it('asks nothing when the API was already up, or is being held', async () => {
    let asked = 0;
    const healthy = async () => (asked++, true);
    const { control } = dockerDouble('running', { healthy });
    await control.move('up');
    await control.move('paused');
    await control.move('stopped');
    expect(asked).toBe(0);
  });

  it('restarts the workers once the database it held is back, and waits for them', async () => {
    const { control, ran } = dockerDouble('running', { workers: ['worker', 'heartbeat'] });
    await control.db('up');
    await control.db('down');
    await control.db('up');
    await control.db('up');
    expect(ran).toEqual([
      'up -d --wait --no-recreate postgres',
      'stop postgres',
      'up -d --wait --no-recreate postgres',
      'restart worker heartbeat',
      'up -d --wait --no-recreate worker heartbeat',
      'up -d --wait --no-recreate postgres',
    ]);
  });

  it('keeps the database held when a worker will not restart, so the next move retries', async () => {
    const failing = ['restart'];
    const { control, ran } = dockerDouble('running', { failing, workers: ['worker'] });
    await control.db('down');
    await expect(control.move('up')).rejects.toThrow('docker compose restart worker failed');
    failing.pop();
    ran.length = 0;
    await control.move('up');
    expect(ran).toEqual([
      'up -d --wait --no-recreate postgres',
      'restart worker',
      'up -d --wait --no-recreate worker',
    ]);
  });

  it('polls the health endpoint until it answers, and gives up at the deadline', async () => {
    const replies = [false, false, true];
    const get = async () => ({ ok: replies.shift() });
    expect(await answers('http://api/health', { every: 1, get })).toBe(true);
    expect(replies).toEqual([]);
    const refused = async () => {
      throw new Error('ECONNREFUSED');
    };
    expect(await answers('http://api/health', { ms: 5, every: 1, get: refused })).toBe(false);
  });

  it('gives up on a health request that hangs, so the deadline still holds', async () => {
    const hangs = (_url, { signal }) =>
      new Promise((_resolve, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason)),
      );
    const started = Date.now();
    expect(await answers('http://api/health', { ms: 20, every: 5, get: hangs })).toBe(false);
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});

describe('the app services started', () => {
  const started = (ps) => {
    const ran = [];
    startServices(['api', 'web'], {
      capture: () => ps,
      run: (args) => ran.push(args.join(' ')),
    });
    return ran;
  };

  it('leaves a service an older run container answers for, and does not start its dependants', () => {
    const ran = [];
    startServices(['api', 'mercure', 'web'], {
      capture: () => '',
      run: (args) => ran.push(args.join(' ')),
      served: (name) => name === 'mercure',
    });
    expect(ran).toEqual(['up -d --wait --no-recreate --no-deps api web']);
  });

  it('names the dependencies outside the list, so --no-deps drops only the standing service', () => {
    const ran = [];
    startServices(['api', 'mercure'], {
      capture: () => '',
      run: (args) => ran.push(args.join(' ')),
      served: (name) => name === 'mercure',
      needs: ['postgres', 'redis'],
    });
    expect(ran).toEqual(['up -d --wait --no-recreate --no-deps postgres redis api']);
  });

  it('does not run up with no names when every service is standing', () => {
    const ran = [];
    startServices(['mercure'], {
      capture: () => '',
      run: (args) => ran.push(args.join(' ')),
      served: () => true,
    });
    expect(ran).toEqual([]);
  });

  it('unpauses what a killed batch left paused before up, which refuses a paused container', () => {
    expect(started('api\nmercure\n')).toEqual([
      'unpause api mercure',
      'up -d --wait --no-recreate api web',
    ]);
  });

  it('waits out the unhealthy status a pause left before up, which gives up on it at once', () => {
    const ran = [];
    let probes = 0;
    startServices(['api', 'web'], {
      capture: (args) => {
        if (args.includes('paused')) return 'api\n';
        probes += 1;
        return probes < 3 ? 'api unhealthy\n' : 'api healthy\n';
      },
      run: (args) => ran.push(args.join(' ')),
      sleep: () => ran.push('sleep'),
    });
    expect(ran).toEqual(['unpause api', 'sleep', 'sleep', 'up -d --wait --no-recreate api web']);
  });

  it('still runs up, which names what stays unhealthy, once the time runs out', () => {
    const ran = [];
    let clock = 0;
    startServices(['api'], {
      capture: (args) => (args.includes('paused') ? 'api\n' : 'api unhealthy\n'),
      run: (args) => ran.push(args.join(' ')),
      sleep: (ms) => {
        clock += ms + 500;
        ran.push('sleep');
      },
      now: () => clock,
      ms: 3000,
    });
    expect(ran).toEqual(['unpause api', 'sleep', 'sleep', 'up -d --wait --no-recreate api']);
  });

  it('goes straight to up when nothing is paused', () => {
    expect(started('')).toEqual(['up -d --wait --no-recreate api web']);
    expect(started(null)).toEqual(['up -d --wait --no-recreate api web']);
  });
});

describe('a check that holds the API', () => {
  const dir = join(dirname(fileURLToPath(import.meta.url)), '../apps/mobile/.maestro/checks');
  const checks = readdirSync(dir)
    .filter((name) => name.endsWith('.yaml'))
    .map((name) => [name, readFileSync(join(dir, name), 'utf8')]);
  const baselineOf = (file) =>
    readFileSync(join(dir, '..', file), 'utf8')
      .split('\n')
      .filter(Boolean);
  const apiHoldBaseline = baselineOf('api-hold-baseline.txt');
  const literalPortBaseline = baselineOf('literal-port-baseline.txt');
  const LITERAL_PORT = /127\.0\.0\.1:\d+/;

  const holds = (flow) => /ASK: '?\/(api\?to=(paused|stopped|offline)|db\?to=down)/.test(flow);
  const subflows = (flow) =>
    [...flow.matchAll(/^\s*(?:-\s*runFlow:|file:)\s*(\S+\/\S+\.yaml)\s*$/gm)]
      .map(([, path]) => join(dir, path))
      .filter((path) => path.startsWith(`${dir}/`) && existsSync(path));

  it('brings it back up in onFlowComplete, so a failed wait leaves the next check a live API', () => {
    const holding = checks.filter(
      ([, flow]) => holds(flow) || subflows(flow).some((path) => holds(readFileSync(path, 'utf8'))),
    );
    expect(holding.map(([name]) => name)).toContain('sc11786-members-states.yaml');
    const unguarded = holding
      .filter(([name]) => !apiHoldBaseline.includes(name.replace(/\.yaml$/, '')))
      .filter(([, flow]) => {
        const header = flow.slice(0, flow.indexOf('\n---\n'));
        return !/onFlowComplete:[\s\S]*ASK: \/api\?to=up/.test(header);
      })
      .map(([name]) => name);
    expect(unguarded).toEqual([]);
  });

  it('reaches the harness through batch/helper.js, never a literal port', () => {
    const literal = checks
      .filter(([name]) => !literalPortBaseline.includes(name.replace(/\.yaml$/, '')))
      .filter(([, flow]) => LITERAL_PORT.test(flow))
      .map(([n]) => n);
    expect(literal).toEqual([]);
  });

  it('names in its baselines only checks that exist and still break the rule', () => {
    const flowOf = (name) => checks.find(([file]) => file === `${name}.yaml`)?.[1];
    const heldFlow = (flow) =>
      holds(flow) || subflows(flow).some((path) => holds(readFileSync(path, 'utf8')));
    const unguarded = (flow) =>
      !/onFlowComplete:[\s\S]*ASK: \/api\?to=up/.test(flow.slice(0, flow.indexOf('\n---\n')));
    const staleHold = apiHoldBaseline.filter((name) => {
      const flow = flowOf(name);
      return flow === undefined || !(heldFlow(flow) && unguarded(flow));
    });
    const stalePort = literalPortBaseline.filter((name) => {
      const flow = flowOf(name);
      return flow === undefined || !LITERAL_PORT.test(flow);
    });
    expect(staleHold).toEqual([]);
    expect(stalePort).toEqual([]);
  });
});

describe('portraitRotation', () => {
  it('turns a landscape-native display a quarter, and leaves a phone at 0', () => {
    expect(portraitRotation('Physical size: 2560x1600\n')).toBe(1);
    expect(portraitRotation('Physical size: 1080x2400\nOverride size: 2400x1080\n')).toBe(0);
  });

  it('refuses an answer with no size in it', () => {
    expect(() => portraitRotation('error: no devices')).toThrow('no display size in wm size');
    expect(() => portraitRotation(null)).toThrow('no display size in wm size');
  });
});

describe('landscapeRotation', () => {
  it('turns a portrait-native display a quarter, and leaves a landscape-native one at 0', () => {
    expect(landscapeRotation('Physical size: 1600x2560\n')).toBe(1);
    expect(landscapeRotation('Physical size: 2560x1600\n')).toBe(0);
  });
});

describe('colleagueOnPlan', () => {
  const event = '0b0e6f43-6c8a-4a43-9d8f-3a2f1c1e7a10';
  const org = '7f1d2c3b-4a5e-4f60-8a71-92b3c4d5e6f7';
  const double = ({ already = false } = {}) => {
    const asked = [];
    let members = already ? [{ id: 'm-colleague', user: { email: 'col@qa.test' } }] : [];
    const member = async (path, { method = 'POST', body } = {}) => {
      asked.push(`member ${method} ${path}`);
      if (path === `/api/events/${event}`) return { event: { organisationId: org } };
      if (path === `/api/orgs/${org}/members` && method === 'GET') return { members };
      if (path.endsWith('/roles'))
        return {
          roles: [
            { id: 'r-viewer', seededAs: 'viewer' },
            { id: 'r-admin', seededAs: 'administrator' },
          ],
        };
      if (path.endsWith('/members/invite')) {
        expect(body).toEqual({ email: 'col@qa.test', roleId: 'r-admin' });
        return { invitation: { id: 'inv-1' } };
      }
      if (method === 'DELETE') members = [];
      return {};
    };
    const session = async (path) => {
      asked.push(`colleague ${path}`);
      if (path === '/api/invitations/inv-1/accept')
        members = [{ id: 'm-colleague', user: { email: 'col@qa.test' } }];
      if (path === '/api/auth/me') return { id: 'u-colleague' };
      return path.endsWith('/subscriptions') ? { token: 'hub-token' } : {};
    };
    const lines = [];
    const beats = [];
    const colleague = colleagueOnPlan({
      member,
      colleague: async () => ({ email: 'col@qa.test', session }),
      hub: 'http://hub.test/.well-known/mercure',
      open: (url, token) => {
        const line = { url, token, open: true };
        lines.push(line);
        return () => (line.open = false);
      },
      every: (ms, tick) => {
        const beat = { ms, tick, running: true };
        beats.push(beat);
        return () => (beat.running = false);
      },
    });
    return { colleague, asked, lines, beats };
  };

  it('makes the colleague a member, opens their line on the plan and beats until gone', async () => {
    const { colleague, asked, lines, beats } = double();
    expect(await colleague.here(event)).toEqual({
      colleague: 'col@qa.test',
      userId: 'u-colleague',
    });
    expect(asked).toContain(`member POST /api/orgs/${org}/members/invite`);
    expect(asked).toContain('colleague /api/invitations/inv-1/accept');
    expect(lines).toEqual([
      {
        url: `http://hub.test/.well-known/mercure?topic=${encodeURIComponent(`events/${event}/seating`)}`,
        token: 'hub-token',
        open: true,
      },
    ]);
    expect(asked.filter((line) => line.endsWith('/seating-plan/here'))).toHaveLength(1);
    expect(beats.map(({ ms, running }) => [ms, running])).toEqual([[COLLEAGUE_BEAT_MS, true]]);

    expect(await colleague.gone()).toEqual({ colleague: 'gone' });
    expect(lines[0].open).toBe(false);
    expect(beats[0].running).toBe(false);
    expect(asked).toContain(`member DELETE /api/orgs/${org}/members/m-colleague`);
  });

  it('invites no one already a member, and gone with nobody here does nothing', async () => {
    const { colleague, asked } = double({ already: true });
    expect(await colleague.gone()).toEqual({ colleague: 'gone' });
    expect(asked).toEqual([]);
    await colleague.here(event);
    expect(asked.some((line) => line.includes('/members/invite'))).toBe(false);
  });

  it('refuses an event that is not an id', async () => {
    const { colleague } = double();
    await expect(colleague.here('../auth')).rejects.toThrow(
      'on whose plan? /colleague?event=<id> gave ../auth',
    );
  });
});

describe('the helper of a flow run alone', () => {
  const aloneFor = async (vars = {}) => {
    const { control, ran } = dockerDouble('running');
    const asked = [];
    const session =
      (email) =>
      async (path, { method, body }) => {
        asked.push(`${email} ${method} ${path}${body ? ` ${body.locale}` : ''}`);
        return { locale: 'en' };
      };
    const helper = await aloneHelper({ apiState: control, vars, session, port: 0 });
    const ask = async (path) => {
      const response = await fetch(`http://127.0.0.1:${helper.server.address().port}${path}`);
      return response.json();
    };
    return { helper, ask, control, ran, asked };
  };

  it('holds the API for its flow, and brings it back when the flow ends', async () => {
    const { helper, ask, control, ran } = await aloneFor();
    expect(await ask('/api?to=stopped')).toEqual({ api: 'stopped' });
    expect(control.state()).toBe('stopped');
    await helper.close();
    expect(ran).toEqual(['stop api', 'up -d --wait --no-recreate api mercure']);
    expect(control.state()).toBe('up');
  });

  it('changes the language of the account it was given, and puts it back after', async () => {
    const { helper, ask, asked } = await aloneFor({ EMAIL: 'a@soirely.test', PASSWORD: 'pw' });
    expect(await ask('/language?to=es')).toEqual({ language: 'es' });
    await helper.close();
    expect(asked).toEqual([
      'a@soirely.test GET /api/auth/me',
      'a@soirely.test PUT /api/auth/locale es',
      'a@soirely.test PUT /api/auth/locale en',
    ]);
  });

  it('leaves the language alone when its flow never changed it', async () => {
    const { helper, asked } = await aloneFor({ EMAIL: 'a@soirely.test', PASSWORD: 'pw' });
    await helper.close();
    expect(asked).toEqual([]);
  });

  it('names a step it cannot serve rather than failing inside the harness', async () => {
    const { helper, ask } = await aloneFor();
    try {
      expect(await ask('/language?to=es')).toEqual({
        error: '/language is not served by this run: it has no setLocale',
      });
      expect(await ask('/started?check=one')).toEqual({
        error: '/started is not served by this run: it has no begun',
      });
      expect(await ask('/passed?check=one')).toEqual({
        error: '/passed is not served by this run: it has no passed',
      });
    } finally {
      await helper.close();
    }
  });
});

describe('the batch helper', () => {
  const helperFor = async (container, open, options = {}) => {
    const { control, ran } = dockerDouble(container);
    const languages = [];
    const begun = [];
    const server = await startHelper({
      setLocale: async (locale) => {
        languages.push(locale);
        ran.push(`locale ${locale}`);
      },
      apiState: control,
      passed: new Set(),
      begun,
      heard: { at: 0 },
      open: open ?? ((url) => ran.push(`open ${url}`)),
      ...options,
      port: 0,
    });
    const ask = async (path) => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`);
      return response.json();
    };
    return { server, ask, control, ran, languages, begun };
  };

  it('takes the database down for a check, and brings it back when the next check starts', async () => {
    const { server, ask, ran } = await helperFor('running');
    try {
      expect(await ask('/db?to=down')).toEqual({ db: 'down' });
      expect(ran).toEqual(['stop postgres']);
      expect(await ask('/started?check=settings')).toEqual({});
      expect(await ask('/started?check=members')).toEqual({});
      expect(ran).toEqual(['stop postgres', 'up -d --wait --no-recreate postgres']);
    } finally {
      server.close();
    }
  });

  it('brings the database back when a check asks, and refuses a state it has not got', async () => {
    const { server, ask, ran } = await helperFor('running');
    try {
      await ask('/db?to=down');
      expect(await ask('/db?to=up')).toEqual({ db: 'up' });
      expect(await ask('/db?to=paused')).toEqual({ error: 'no database state paused: up, down' });
      expect(await ask('/api?to=up')).toEqual({ api: 'up' });
      expect(ran).toEqual(['stop postgres', 'up -d --wait --no-recreate postgres']);
    } finally {
      server.close();
    }
  });

  it('holds the API for a check, and brings it back when the next check starts', async () => {
    const { server, ask, control, ran, begun } = await helperFor('running');
    try {
      expect(await ask('/api?to=paused')).toEqual({ api: 'paused' });
      expect(await ask('/started?check=settings')).toEqual({});
      expect(ran).toEqual(['pause api', 'unpause api']);
      expect(control.state()).toBe('up');
      expect(begun).toEqual(['settings']);
    } finally {
      server.close();
    }
  });

  it('brings a held API back before it switches the language', async () => {
    const { server, ask, ran } = await helperFor('running');
    try {
      expect(await ask('/api?to=paused')).toEqual({ api: 'paused' });
      expect(await ask('/language?to=es')).toEqual({ language: 'es' });
      expect(ran).toEqual(['pause api', 'unpause api', 'locale es']);
    } finally {
      server.close();
    }
  });

  it('pictures the device under the running check and language, and only by a plain name', async () => {
    const shots = [];
    const shoot = async (file) => shots.push(file);
    const { server, ask } = await helperFor('running', undefined, { shoot, out: '/out' });
    try {
      expect(await ask('/shot?name=held-1')).toEqual({
        error: 'a shot is taken inside a check, and none has started',
      });
      await ask('/started?check=sc27096-ipad-side-refreshing.en');
      expect(await ask('/shot?name=held-1')).toEqual({
        shot: 'sc27096-ipad-side-refreshing.en-held-1.png',
      });
      expect(await ask('/shot?name=..%2Fheld')).toEqual({
        error: 'shot what? /shot?name=<letters, digits, -> gave ../held',
      });
      expect(shots).toEqual(['/out/sc27096-ipad-side-refreshing.en-held-1.png']);
    } finally {
      server.close();
    }
  });

  it('answers a service change that failed with a 500 and the statement error', async () => {
    const event = '11111111-1111-4111-8111-111111111111';
    const ran = [];
    const failing = await helperFor('running', undefined, {
      runSql: (statement) => (ran.push(statement), 'ERROR: relation does not exist'),
    });
    try {
      const response = await fetch(
        `http://127.0.0.1:${failing.server.address().port}/service?change=reset&event=${event}`,
      );
      expect(response.status).toBe(500);
      expect((await response.json()).error).toContain('ERROR: relation does not exist');
      expect(ran).toHaveLength(1);
    } finally {
      failing.server.close();
    }
    const working = await helperFor('running', undefined, { runSql: () => null });
    try {
      expect(await working.ask(`/service?change=reset&event=${event}`)).toEqual({
        service: 'reset',
      });
    } finally {
      working.server.close();
    }
  });

  it('runs a held service change without bringing the API up (sc-126043)', async () => {
    const guest = '22222222-2222-4222-8222-222222222222';
    const event = '11111111-1111-4111-8111-111111111111';
    const statements = [];
    const { server, ask, ran } = await helperFor('stopped', undefined, {
      runSql: (statement) => (statements.push(statement), null),
    });
    try {
      expect(await ask(`/service?change=toserve&event=${event}&guest=${guest}`)).toEqual({
        service: 'toserve',
      });
      expect(statements).toHaveLength(1);
      expect(ran).toEqual([]);
    } finally {
      server.close();
    }
  });

  it('answers the code of a key the setup step showed, and refuses to guess whose', async () => {
    const key = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    const { server, ask } = await helperFor('running');
    try {
      const { code } = await ask(`/totp?secret=${key}`);
      const step = Math.floor(Date.now() / STEP_MS);
      expect([totp(key, step), totp(key, step - 1), totp(key, step + 1)]).toContain(code);
      expect(await ask('/totp')).toEqual({
        error: 'whose code? /totp?secret=<the key the setup step shows>',
      });
    } finally {
      server.close();
    }
  });

  it('turns off the two-factor of the key it last gave a code for, and has nothing to do before one', async () => {
    const turned = [];
    const { server, ask } = await helperFor('running', undefined, {
      turnTwoFactorOff: async (key) => turned.push(key),
    });
    try {
      expect(await ask('/two-factor-off')).toEqual({ twoFactor: 'off' });
      expect(turned).toEqual([]);
      await ask('/totp?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
      expect(await ask('/two-factor-off')).toEqual({ twoFactor: 'off' });
      expect(turned).toEqual(['GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ']);
      expect(await ask('/two-factor-off')).toEqual({ twoFactor: 'off' });
      expect(turned).toHaveLength(1);
    } finally {
      server.close();
    }
  });

  it('asks again while the API comes back, as one move, and says the wait is the API', async () => {
    let release;
    let moves = 0;
    const { server, ask, control } = await helperFor('paused', undefined, {
      waitMs: 30,
      heard: { at: 0 },
    });
    const move = control.move.bind(control);
    control.move = (to) => {
      moves += 1;
      return new Promise((resolve) => {
        release = () => resolve(move(to));
      });
    };
    try {
      expect(await ask('/api?to=up')).toEqual({ wait: true, api: true });
      expect(await ask('/membership?change=clear')).toEqual({ membership: 'clear' });
      expect(await ask('/api?to=up')).toEqual({ wait: true, api: true });
      expect(moves).toBe(1);
      release();
      expect(await ask('/api?to=up')).toEqual({ api: 'up' });
    } finally {
      server.close();
    }
  });

  it('does not let a finished move nobody read answer for a later one', async () => {
    const { server, ask, control } = await helperFor('paused', undefined, { waitMs: 30 });
    const asked = [];
    control.move = async (to) => {
      asked.push(to);
      if (to === 'up' && asked.length === 1) {
        await new Promise((resolve) => setTimeout(resolve, 120));
        throw new Error('earlier run');
      }
    };
    try {
      // The first up outlasts the ask, so nobody reads how it ended.
      await ask('/api?to=up');
      expect(await ask('/api?to=paused')).toEqual({ api: 'paused' });
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(await ask('/api?to=up')).toEqual({ api: 'up' });
      expect(asked).toEqual(['up', 'paused', 'up']);
    } finally {
      server.close();
    }
  });

  it('answers with the line, as an error, when the move says the API is not back', async () => {
    const { server, ask, control } = await helperFor('paused', undefined, { waitMs: 30 });
    control.move = async () => {
      throw new Error('api did not answer /api/health within 10 min (load 41.3 on 16 CPUs)');
    };
    try {
      expect(await ask('/api?to=up')).toEqual({
        error: 'api did not answer /api/health within 10 min (load 41.3 on 16 CPUs)',
      });
    } finally {
      server.close();
    }
  });

  it('holds a slow disable: asks wait on the one disable until it settles', async () => {
    let release;
    let started = 0;
    const { server, ask } = await helperFor('running', undefined, {
      waitMs: 30,
      turnTwoFactorOff: () => {
        started += 1;
        return new Promise((resolve) => {
          release = resolve;
        });
      },
    });
    try {
      await ask('/totp?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
      expect(await ask('/two-factor-off')).toEqual({ wait: true });
      expect(await ask('/two-factor-off')).toEqual({ wait: true });
      expect(started).toBe(1);
      release();
      expect(await ask('/two-factor-off')).toEqual({ twoFactor: 'off' });
      expect(started).toBe(1);
    } finally {
      server.close();
    }
  });

  it('answers what the API holds of one track once the asked presses have reached it', async () => {
    const event = '0f8e2c1a-5b3d-4e6f-9a7b-1c2d3e4f5a6b';
    const reads = [
      {
        items: [
          { place: 'Salle', startedAt: '2026-11-17T20:00:00+00:00', endedAt: null },
          {
            place: 'Jardin',
            startedAt: '2026-11-17T18:00:00+00:00',
            endedAt: '2026-11-17T19:00:00+00:00',
          },
        ],
      },
      {
        items: [
          {
            place: 'Salle',
            startedAt: '2026-11-17T20:00:00+00:00',
            endedAt: '2026-11-17T20:01:00+00:00',
          },
          { place: 'Salle', startedAt: null, endedAt: null },
          {
            place: 'Jardin',
            startedAt: '2026-11-17T18:00:00+00:00',
            endedAt: '2026-11-17T19:00:00+00:00',
          },
        ],
      },
    ];
    const asked = [];
    const readSchedule = async (id) => {
      asked.push(id);
      return reads[Math.min(asked.length - 1, reads.length - 1)];
    };
    const { server, ask } = await helperFor('running', undefined, { readSchedule });
    try {
      expect(await ask(`/schedule?event=${event}&place=Salle&done=1`)).toEqual({
        started: 1,
        done: 1,
      });
      expect(asked).toEqual([event, event]);
      expect(await ask('/schedule?event=..%2Fauth')).toEqual({
        error: 'whose schedule? /schedule?event=<id> gave ../auth',
      });
    } finally {
      server.close();
    }
  });

  it('puts a colleague on a plan and takes them off, with the API up', async () => {
    const said = [];
    const colleague = {
      here: async (event) => said.push(`here ${event}`) && { colleague: 'col@qa.test' },
      gone: async () => said.push('gone') && { colleague: 'gone' },
    };
    const { server, ask } = await helperFor('running', undefined, { colleague });
    try {
      expect(await ask('/colleague?event=e-1&to=here')).toEqual({ colleague: 'col@qa.test' });
      expect(await ask('/colleague?to=gone')).toEqual({ colleague: 'gone' });
      expect(await ask('/colleague?to=away')).toEqual({
        error: 'no colleague change away: here, gone',
      });
      expect(said).toEqual(['here e-1', 'gone']);
    } finally {
      server.close();
    }
  });

  it('turns an Android device to portrait, and leaves iOS to Maestro', async () => {
    const turned = [];
    const portrait = () => turned.push('portrait') && 1;
    const android = await helperFor('running', undefined, { onAndroid: true, portrait });
    const ios = await helperFor('running', undefined, { onAndroid: false, portrait });
    try {
      expect(await android.ask('/portrait')).toEqual({ rotation: 1 });
      expect(await ios.ask('/portrait')).toEqual({ rotation: null });
      expect(turned).toEqual(['portrait']);
    } finally {
      android.server.close();
      ios.server.close();
    }
  });

  it('sends Enter once on Android and refuses it on iOS', async () => {
    const pressEnter = vi.fn();
    const android = await helperFor('running', undefined, { onAndroid: true, pressEnter });
    const ios = await helperFor('running', undefined, { onAndroid: false, pressEnter });
    try {
      expect(await android.ask('/enter')).toEqual({});
      expect(await ios.ask('/enter')).toEqual({ error: '/enter is for an Android emulator' });
      expect(pressEnter).toHaveBeenCalledTimes(1);
      pressEnter.mockImplementation(() => {
        throw new Error('adb could not press Enter');
      });
      expect(await android.ask('/enter')).toEqual({ error: 'adb could not press Enter' });
    } finally {
      android.server.close();
      ios.server.close();
    }
  });

  it('moves the caret to the end once on Android and refuses it on iOS', async () => {
    const pressEnd = vi.fn();
    const android = await helperFor('running', undefined, { onAndroid: true, pressEnd });
    const ios = await helperFor('running', undefined, { onAndroid: false, pressEnd });
    try {
      expect(await android.ask('/end')).toEqual({});
      expect(await ios.ask('/end')).toEqual({ error: '/end is for an Android emulator' });
      expect(pressEnd).toHaveBeenCalledTimes(1);
      pressEnd.mockImplementation(() => {
        throw new Error('adb could not press End');
      });
      expect(await android.ask('/end')).toEqual({ error: 'adb could not press End' });
    } finally {
      android.server.close();
      ios.server.close();
    }
  });

  it('routes /hide-keys on Android and refuses it on iOS', async () => {
    const hideKeys = vi.fn(() => true);
    const android = await helperFor('running', undefined, { onAndroid: true, hideKeys });
    const ios = await helperFor('running', undefined, { onAndroid: false, hideKeys });
    try {
      expect(await android.ask('/hide-keys')).toEqual({ hidden: true });
      expect(await ios.ask('/hide-keys')).toEqual({
        error: '/hide-keys is for an Android emulator',
      });
      expect(hideKeys).toHaveBeenCalledTimes(1);
    } finally {
      android.server.close();
      ios.server.close();
    }
  });

  it('presses Back only when the dump says the keyboard is shown', () => {
    const calls = [];
    const on = (dump) => (args) => {
      calls.push(args.join(' '));
      return args.includes('dumpsys') ? dump : '';
    };
    expect(hideKeysOnEmulator({ adb: on('  mInputShown=false\n') })).toBe(false);
    expect(calls.some((call) => call.includes('KEYCODE_BACK'))).toBe(false);
    expect(hideKeysOnEmulator({ adb: on('  mInputShown=true\n') })).toBe(true);
    expect(calls.at(-1)).toContain('KEYCODE_BACK');
    expect(() => hideKeysOnEmulator({ adb: () => null })).toThrow('read the keyboard state');
    expect(() => hideKeysOnEmulator({ adb: on('  mServedView=null\n') })).toThrow(
      'names no mInputShown',
    );
  });

  it('asks for the keyboard to be hidden before each check only when told to', () => {
    const flow = 'appId: x\n---\n- tapOn: a\n';
    const asked = (options) => batchCheck(flow, 'c', 'any', options);
    expect(asked({ reset: true, hideKeys: true })).toMatch(
      /reset\.yaml\n- runScript:[^]*\/hide-keys[^]*- tapOn: a/,
    );
    expect(asked({ reset: true })).not.toContain('/hide-keys');
  });

  it('answers keys off only once iOS has had time to take the keyboard, and keys on at once', async () => {
    const ios = await helperFor('running', undefined, {
      onAndroid: false,
      device: 'SE',
      keyboard: () => true,
      attachMs: 300,
    });
    try {
      let started = Date.now();
      expect(await ios.ask('/keys?to=off')).toEqual({ keys: 'off' });
      expect(Date.now() - started).toBeGreaterThanOrEqual(300 - TIMER_EARLY_MS);
      started = Date.now();
      expect(await ios.ask('/keys?to=on')).toEqual({ keys: 'on' });
      expect(Date.now() - started).toBeLessThan(300);
    } finally {
      ios.server.close();
    }
  });

  it('types with hardware keys on the selected iPhone after the keyboard attaches', async () => {
    const events = [];
    const keyboard = (udid, connected) => events.push([udid, connected]) > 0;
    const typeKeys = (udid, chords) => events.push([udid, ...chords, Date.now()]);
    const options = { device: 'SE', keyboard, typeKeys, attachMs: 20 };
    const ios = await helperFor('running', undefined, { ...options, onAndroid: false });
    const android = await helperFor('running', undefined, { ...options, onAndroid: true });
    try {
      const query = 'text=Go%20a.';
      expect(await android.ask(`/keys?to=off&${query}`)).toEqual({ keys: null });
      expect(await ios.ask(`/keys?to=on&${query}`)).toEqual({
        error: 'hardware text requires /keys?to=off',
      });
      expect(await ios.ask('/keys?to=off&text=Go%0A')).toEqual({
        error: 'hardware text takes 1–32 ASCII letters, spaces and periods',
      });
      expect(events).toEqual([]);
      const started = Date.now();
      expect(await ios.ask(`/keys?to=off&${query}`)).toEqual({ keys: 'off' });
      expect(events).toEqual([
        ['SE', true],
        ['SE', 'shift+g', 'o', 'space', 'a', 'period', expect.any(Number)],
      ]);
      expect(events[1].at(-1) - started).toBeGreaterThanOrEqual(20 - TIMER_EARLY_MS);
    } finally {
      ios.server.close();
      android.server.close();
    }
  });

  it("puts an iPhone's on-screen keys away or back, and leaves Android alone", async () => {
    const switched = [];
    const keyboard = (udid, connected) => switched.push(`${udid} ${connected}`) > 0;
    const ios = await helperFor('running', undefined, {
      onAndroid: false,
      device: 'SE',
      keyboard,
      attachMs: 0,
    });
    const android = await helperFor('running', undefined, { onAndroid: true, keyboard });
    const stuck = await helperFor('running', undefined, {
      onAndroid: false,
      device: 'SE',
      keyboard: () => false,
    });
    try {
      expect(await ios.ask('/keys?to=off')).toEqual({ keys: 'off' });
      expect(await ios.ask('/keys?to=on')).toEqual({ keys: 'on' });
      expect(await ios.ask('/keys?to=away')).toEqual({
        error: 'keys how? /keys?to=off|on gave away',
      });
      expect(await android.ask('/keys?to=off')).toEqual({ keys: null });
      expect(await stuck.ask('/keys?to=off')).toEqual({
        error: 'the on-screen keys did not switch off on SE',
      });
      expect(switched).toEqual(['SE true', 'SE false']);
    } finally {
      ios.server.close();
      android.server.close();
      stuck.server.close();
    }
  });

  it('turns an Android device to landscape, and leaves iOS to Maestro', async () => {
    const turned = [];
    const landscape = () => turned.push('landscape') && 1;
    const android = await helperFor('running', undefined, { onAndroid: true, landscape });
    const ios = await helperFor('running', undefined, { onAndroid: false, landscape });
    try {
      expect(await android.ask('/landscape')).toEqual({ rotation: 1 });
      expect(await ios.ask('/landscape')).toEqual({ rotation: null });
      expect(turned).toEqual(['landscape']);
    } finally {
      android.server.close();
      ios.server.close();
    }
  });

  it('opens the bundler or a path under it, and refuses anything else', async () => {
    const { server, ask, ran } = await helperFor('running');
    try {
      expect(await ask('/open?path=%2F--%2Fevents%2F7')).toEqual({ opened: '/--/events/7' });
      expect(await ask('/open?path=')).toEqual({ opened: '' });
      expect(await ask('/open?path=https%3A%2F%2Fexample.com')).toEqual({
        error: 'open what? /open?path=/--/… gave https://example.com',
      });
      expect(ran).toEqual([
        expect.stringMatching(/^open exp:\/\/.+\/--\/events\/7$/),
        expect.stringMatching(/^open exp:\/\/[^/]+$/),
      ]);
    } finally {
      server.close();
    }
  });

  it('fails to open when am start refuses a later send', async () => {
    const refused = async (url) => {
      await new Promise((done) => setTimeout(done, 1));
      throw new Error(`could not open ${url}: Error: Activity not started`);
    };
    const { server, ask } = await helperFor('running', refused);
    try {
      expect(await ask('/open?path=%2F--%2Fevents%2F7')).toEqual({
        error: expect.stringMatching(/^could not open exp:\/\/.+\/--\/events\/7: Error/),
      });
    } finally {
      server.close();
    }
  });

  it('on Android, answers a reload once the app has run again', async () => {
    const { server, ask, ran } = await helperFor('running', undefined, {
      onAndroid: true,
      reload: async () => {
        ran.push('reload until run');
        return true;
      },
    });
    try {
      expect(await ask('/reload')).toEqual({ reloaded: true });
      expect(ran).toEqual(['reload until run']);
    } finally {
      server.close();
    }
  });

  it('on Android, says so when the app did not run again after a reload', async () => {
    const { server, ask } = await helperFor('running', undefined, {
      onAndroid: true,
      reload: async () => false,
    });
    try {
      expect(await ask('/reload')).toEqual({ reloaded: false });
    } finally {
      server.close();
    }
  });

  it('refuses a state it does not know', async () => {
    const { server, ask, ran } = await helperFor('running');
    try {
      expect(await ask('/api?to=gone')).toEqual({
        error: 'no API state gone: up, paused, stopped, offline',
      });
      expect(ran).toEqual([]);
    } finally {
      server.close();
    }
  });

  it("switches the account's language", async () => {
    const { server, ask, languages } = await helperFor('running');
    try {
      expect(await ask('/language?to=es')).toEqual({ language: 'es' });
      expect(languages).toEqual(['es']);
    } finally {
      server.close();
    }
  });
  it('hands a membership change to the batch, once the API is up', async () => {
    const asked = [];
    const { server, ask } = await helperFor('running', undefined, {
      changeMembership: async (change, org) => {
        asked.push([change, org]);
        return { membership: change, org };
      },
    });
    try {
      expect(await ask('/membership?change=suspend&org=Alpha%20Hall')).toEqual({
        membership: 'suspend',
        org: 'Alpha Hall',
      });
      expect(asked).toEqual([['suspend', 'Alpha Hall']]);
    } finally {
      server.close();
    }
  });

  it('refuses a membership change in a batch that makes none', async () => {
    const { server, ask } = await helperFor('running');
    try {
      expect(await ask('/membership?change=pause&org=Alpha')).toEqual({
        error: 'this batch makes no membership change',
      });
    } finally {
      server.close();
    }
  });

  it('clears nothing for a flow run alone, so reset.yaml still runs outside a batch', async () => {
    const { server, ask } = await helperFor('running');
    try {
      expect(await ask('/membership?change=clear')).toEqual({ membership: 'clear' });
    } finally {
      server.close();
    }
  });
});

describe('a batch flow', () => {
  it('keeps the loaded bundle, signs in once, and runs every check in every language', () => {
    const flow = batchFlow({ checks: ['home', 'settings'], languages: ['en', 'es'], cold: false });
    expect(flow.match(/launchApp/g)).toHaveLength(1);
    expect(flow).toContain('stopApp: false');
    expect(flow.match(/session\.yaml/g)).toHaveLength(1);
    expect(flow.match(/optional: true/g)).toHaveLength(4);
    expect(flow.indexOf('_checks/settings.en.yaml')).toBeLessThan(flow.indexOf('/language?to=es'));
    expect(flow.indexOf('/language?to=es')).toBeLessThan(flow.indexOf('_checks/home.es.yaml'));
  });

  it('reloads first, so nothing the last run left open hides Home', () => {
    const flow = batchFlow({ checks: ['home'], languages: ['en'], cold: false });
    expect(flow.indexOf("ASK: '/reload'")).toBeGreaterThan(flow.indexOf('launchApp'));
    expect(flow.indexOf("ASK: '/reload'")).toBeLessThan(flow.indexOf('session.yaml'));
  });

  it('picks up after a crash in the language it stopped in', () => {
    const rest = batchRuns(['home', 'settings'], ['en', 'es']).slice(1);
    const flow = batchFlow({ runs: rest });
    expect(flow).not.toContain('_checks/home.en.yaml');
    expect(flow.match(/\/language\?to=/g)).toHaveLength(1);
    expect(flow.indexOf('_checks/settings.en.yaml')).toBeLessThan(flow.indexOf('/language?to=es'));
  });

  it('runs a check named twice twice, each under its own id', () => {
    const runs = batchRuns(['home', 'settings', 'home'], ['en']);
    expect(runs.map(runId)).toEqual(['home.en', 'settings.en', 'home.en.run2']);
    const flow = batchFlow({ runs });
    expect(flow).toContain('_checks/home.en.yaml');
    expect(flow).toContain('_checks/home.en.run2.yaml');
  });

  it('reports a failed first run of a check that passed the second time', () => {
    const ids = batchRuns(['home', 'home'], ['any']).map(runId);
    expect(batchSummary(ids, { passed: new Set(['home.run2']), begun: ids, crashed: [] })).toEqual([
      '✗ home',
      '✓ home.run2',
    ]);
  });

  it('relaunches and signs out first when it is one check, cold', () => {
    const flow = batchFlow({ checks: ['home'], languages: ['any'], cold: true });
    expect(flow).toContain('stopApp: true');
    expect(flow.indexOf('sign-out.yaml')).toBeLessThan(flow.indexOf('session.yaml'));
  });

  it('puts a tablet left on its side upright before a cold sign-out', () => {
    const flow = batchFlow({ checks: ['home'], languages: ['any'], cold: true });
    expect(flow).toMatch(/setOrientation: PORTRAIT[\s\S]*ASK: '\/portrait'[\s\S]*sign-out\.yaml/);
  });

  it('turns nothing on a warm batch, whose reset turns it', () => {
    expect(batchFlow({ checks: ['home'], languages: ['en'], cold: false })).not.toContain(
      '/portrait',
    );
  });
});

describe('the batch command', () => {
  it('reads its name, checks, account and languages', () => {
    expect(
      parseBatch([
        'tour',
        'home',
        'settings',
        'EMAIL=a@b.test',
        'PASSWORD=x=y',
        '--lang',
        'en,es',
        '--ipad',
      ]),
    ).toEqual({
      name: 'tour',
      checks: ['home', 'settings'],
      languages: ['en', 'es'],
      vars: { EMAIL: 'a@b.test', PASSWORD: 'x=y' },
      cold: false,
    });
  });

  it("runs in the account's own language when none is named", () => {
    expect(parseBatch(['tour', 'home', '--cold']).languages).toEqual(['any']);
  });

  it('asks for a check', () => {
    expect(() => parseBatch(['tour', 'EMAIL=a@b.test'])).toThrow('which batch?');
  });

  it('re-runs every failed check on the same device in its own language', () => {
    const failures = [
      { check: 'settings', language: 'es' },
      { check: 'home', language: 'en' },
    ];
    expect(
      rerunHints('tour', failures, {
        args: ['--ipad', '--lang', 'en,es'],
        email: 'a@b.test',
        secret: 'S',
      }),
    ).toEqual([
      'node .qa/bin/qa-env.mjs batch tour-settings-es settings --lang es --cold --ipad EMAIL=a@b.test PASSWORD=… TOTP_SECRET=…',
      'node .qa/bin/qa-env.mjs batch tour-home-en home --lang en --cold --ipad EMAIL=a@b.test PASSWORD=… TOTP_SECRET=…',
    ]);
  });

  it('re-runs a failed check on the iPhone SE it ran on', () => {
    expect(
      rerunHints('tour', [{ check: 'home', language: 'any' }], {
        args: ['--se'],
        email: 'a@b.test',
        secret: null,
      }),
    ).toEqual([
      'node .qa/bin/qa-env.mjs batch tour-home home --cold --se EMAIL=a@b.test PASSWORD=…',
    ]);
  });

  it('re-runs a check that failed twice once', () => {
    const failures = batchRuns(['home', 'home'], ['any']);
    expect(rerunHints('tour', failures, { args: [], email: 'a@b.test', secret: null })).toEqual([
      'node .qa/bin/qa-env.mjs batch tour-home home --cold EMAIL=a@b.test PASSWORD=…',
    ]);
  });

  it("re-runs in the account's own language when the batch named none", () => {
    expect(
      rerunHints('tour', [{ check: 'home', language: 'any' }], {
        args: ['--android'],
        email: 'a@b.test',
        secret: null,
      }),
    ).toEqual([
      'node .qa/bin/qa-env.mjs batch tour-home home --cold --android EMAIL=a@b.test PASSWORD=…',
    ]);
  });

  it("keeps the batch's other variables, quoted for the shell", () => {
    expect(
      rerunHints('tour', [{ check: 'home', language: 'any' }], {
        args: [],
        email: 'a@b.test',
        secret: null,
        rest: { ORG_NAME: "Ana's Events", ROLE: 'admin' },
      }),
    ).toEqual([
      "node .qa/bin/qa-env.mjs batch tour-home home --cold EMAIL=a@b.test PASSWORD=… 'ORG_NAME=Ana'\\''s Events' ROLE=admin",
    ]);
  });
});

describe('Expo Go after a reload', () => {
  it('is running while launchd holds a process for it', () => {
    expect(
      expoGoRunning(
        '38266\t0\tUIKitApplication:dev.mobile.maestro-driver-iosUITests.xctrunner[2a09][rb-legacy]\n' +
          '36687\t0\tUIKitApplication:host.exp.Exponent[7164][rb-legacy]',
      ),
    ).toBe(true);
  });

  it('is closed when its entry has no process, or there is none', () => {
    expect(expoGoRunning('-\t-9\tUIKitApplication:host.exp.Exponent[7164][rb-legacy]')).toBe(false);
    expect(expoGoRunning('36010\t0\tUIKitApplication:com.apple.Spotlight[7454][rb-legacy]')).toBe(
      false,
    );
  });
});

describe('a batch with no bundler', () => {
  it('stops before any Maestro run, naming the port and how to start it', async () => {
    const asked = [];
    await expect(
      assertBundler({ port: 18081, command: bundlerCommand(false) }, async (port) => {
        asked.push(port);
        return false;
      }),
    ).rejects.toThrow('no bundler on 18081: start it with `node .qa/bin/qa-env.mjs ios`');
    expect(asked).toEqual([18081]);
  });

  it('names android as the way to start it for an Android batch', async () => {
    await expect(
      assertBundler({ port: 18081, command: bundlerCommand(true) }, async () => false),
    ).rejects.toThrow('no bundler on 18081: start it with `node .qa/bin/qa-env.mjs android`');
  });

  it('goes on when the bundler answers', async () => {
    await expect(
      assertBundler({ port: 18081, command: 'ios' }, async () => true),
    ).resolves.toBeUndefined();
  });
});

describe('whether the bundler answers', () => {
  const replying = (body) => async () => ({ text: body });

  it('is yes when Metro says it is running', async () => {
    expect(
      await bundlerAnswers(
        18081,
        replying(async () => 'packager-status:running'),
      ),
    ).toBe(true);
  });

  it('is no, not a crash, when Metro sends its headers and the body times out', async () => {
    const late = replying(async () => {
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    });
    expect(await bundlerAnswers(18081, late)).toBe(false);
  });

  it('is no when nothing listens', async () => {
    expect(
      await bundlerAnswers(18081, async () => Promise.reject(new TypeError('fetch failed'))),
    ).toBe(false);
  });
});

describe('the list a batch ends with', () => {
  it('names the bundler once when it went away and the batch stopped resuming', () => {
    expect(
      batchSummary(['home', 'settings', 'roles'], {
        passed: new Set(['home']),
        begun: ['home', 'settings'],
        crashed: ['settings'],
        bundlerGone: { port: 18081, command: 'ios' },
      }),
    ).toEqual([
      '✓ home',
      "✗ settings: Maestro's driver stopped answering (a driver crash)",
      '✗ roles: not run',
      'Stopped: no bundler on 18081: start it with `node .qa/bin/qa-env.mjs ios`',
    ]);
  });

  it('names the check the driver died in, and those it never reached', () => {
    expect(
      batchSummary(['home', 'settings', 'roles', 'members'], {
        passed: new Set(['home', 'members']),
        begun: ['home', 'settings', 'members'],
        crashed: ['settings'],
      }),
    ).toEqual([
      '✓ home',
      "✗ settings: Maestro's driver stopped answering (a driver crash)",
      '✗ roles: not run',
      '✓ members',
    ]);
  });

  it('says why no check ran when the driver was lost while signing in', () => {
    expect(
      batchSummary(['home', 'settings'], {
        passed: new Set(),
        begun: [],
        crashed: [],
        unstarted: new Map([
          ['home', 'stalled'],
          ['settings', 'ended'],
        ]),
      }),
    ).toEqual([
      "✗ home: not run: Maestro's driver stopped answering before the first check, while signing in",
      '✗ settings: not run: Maestro ended before the first check, while signing in (its output says why)',
    ]);
  });
});

describe('the driver a frozen run leaves on the simulator', () => {
  it('is found by its pid, and no other app is', () => {
    expect(
      driverPids(
        '38266\t0\tUIKitApplication:dev.mobile.maestro-driver-iosUITests.xctrunner[2a09][rb-legacy]\n' +
          '36010\t0\tUIKitApplication:host.exp.Exponent[7454][rb-legacy]\n' +
          '-\t-9\tUIKitApplication:dev.mobile.maestro-driver-iosUITests.xctrunner[1b02][rb-legacy]',
      ),
    ).toEqual([38266]);
  });

  it("finds Maestro's xcodebuild for that simulator, and no other build", () => {
    expect(
      driverBuilds(
        '  4120 /usr/bin/xcodebuild test-without-building -xctestrun /tmp/maestro-driver-ios-config.xctestrun -destination id=SIM-1\n' +
          '  4121 /usr/bin/xcodebuild test-without-building -xctestrun /tmp/maestro-driver-ios-config.xctestrun -destination id=SIM-2\n' +
          '  4122 /usr/bin/xcodebuild -workspace Soirely.xcworkspace -destination id=SIM-1\n' +
          '  4123 /bin/zsh',
        'SIM-1',
      ),
    ).toEqual([4120]);
  });

  const clearing = () => {
    const calls = [];
    return {
      calls,
      options: {
        stop: (device, onAndroid, opts) => calls.push(['stop', device, onAndroid, opts]),
        reset: (onAndroid, device) => calls.push(['reset', onAndroid, device]),
      },
    };
  };

  it('is stopped on the iPhone before a batch resets the app', async () => {
    const { calls, options } = clearing();
    await clearForBatch(false, 'SIM-1', options);
    expect(calls).toEqual([
      ['stop', 'SIM-1', false, { leftOver: true }],
      ['reset', false, 'SIM-1'],
    ]);
  });

  it('is left alone on Android, where the batch only resets the app', async () => {
    const { calls, options } = clearing();
    await clearForBatch(true, 'emulator-5554', options);
    expect(calls).toEqual([['reset', true, 'emulator-5554']]);
  });

  it('is named when one is left, and nothing is said when none is', () => {
    expect(leftDriverSay('SIM-1', { runners: [], builds: [] })).toBeNull();
    expect(leftDriverSay('SIM-1', { runners: [], builds: [4120] })).toBe(
      'Stopping the Maestro driver an earlier run left on SIM-1',
    );
    expect(leftDriverSay('SIM-1', { runners: [38266], builds: [] })).toBe(
      'Stopping the Maestro driver an earlier run left on SIM-1',
    );
  });
});

describe('one Maestro run of a batch', () => {
  const held = ['home', 'settings'].map((check) => ({ check, language: 'any' }));
  const runOf = ({ checks, stalls }) => {
    const begun = [];
    const stops = [];
    const unstarted = new Map();
    const options = {
      begun,
      passed: new Set(),
      crashed: [],
      unstarted,
      heard: { at: 0 },
      device: 'SIM-1',
      onAndroid: false,
      run: async (stall) => {
        begun.push(...checks);
        stall.stalled = stalls;
      },
      stop: (device, onAndroid) => stops.push({ device, onAndroid, begun: begun.length }),
    };
    return { options, stops, unstarted };
  };

  it('starts the stall clock once the driver has had its time to come up', async () => {
    const { options } = runOf({ checks: ['home'], stalls: false });
    const before = Date.now();
    await runHeld(held, { ...options, driverMs: IOS_DRIVER_STARTUP_MS });
    expect(options.heard.at).toBeGreaterThanOrEqual(before + IOS_DRIVER_STARTUP_MS);

    const android = runOf({ checks: ['home'], stalls: false });
    await runHeld(held, { ...android.options, onAndroid: true });
    expect(android.options.heard.at).toBeLessThan(Date.now() + 1_000);
  });

  it('stops the driver of a run the watchdog stopped, once and on its device, before resuming', async () => {
    const { options, stops } = runOf({ checks: ['home'], stalls: true });
    expect(await runHeld(held, options)).toEqual({ crashed: 'home', rest: held.slice(1) });
    expect(stops).toEqual([{ device: 'SIM-1', onAndroid: false, begun: 1 }]);
  });

  it('leaves the driver of a run that ended on its own', async () => {
    const { options, stops } = runOf({ checks: ['home'], stalls: false });
    await runHeld(held, options);
    expect(stops).toEqual([]);
  });

  it('starts nothing more until the stopped driver is gone', async () => {
    const { options } = runOf({ checks: ['home'], stalls: true });
    let gone = false;
    options.stop = async () => {
      await new Promise((wait) => setTimeout(wait, 10));
      gone = true;
    };
    await runHeld(held, options);
    expect(gone).toBe(true);
  });

  it('resumes again after a stall when the resume ends before its first check', async () => {
    const watchdog = { stopped: false };
    const stalled = runOf({ checks: ['home'], stalls: true });
    await runHeld(held, { ...stalled.options, watchdog });

    const ended = runOf({ checks: [], stalls: false });
    const rest = held.slice(1);
    expect(await runHeld(rest, { ...ended.options, watchdog })).toEqual({ crashed: null, rest });
    expect([...ended.unstarted.values()]).toEqual(['ended']);
  });

  it('says whether a run lost before its first check stalled or ended', async () => {
    const stalled = runOf({ checks: [], stalls: true });
    expect(await runHeld(held, stalled.options)).toEqual({ crashed: null, rest: held });
    expect([...stalled.unstarted.values()]).toEqual(['stalled', 'stalled']);

    const ended = runOf({ checks: [], stalls: false });
    expect(await runHeld(held, ended.options)).toEqual({ crashed: null, rest: [] });
    expect([...ended.unstarted.values()]).toEqual(['ended', 'ended']);
  });
});

describe('what a Maestro run that lost its driver leaves to resume', () => {
  const runs = ['home', 'settings', 'roles', 'members'].map((check) => ({
    check,
    language: 'any',
  }));

  it('blames the check the driver died in and resumes past it', () => {
    expect(
      afterRun(runs, { begun: ['home', 'settings'], from: 0, passed: new Set(['home']) }),
    ).toEqual({ crashed: 'settings', rest: runs.slice(2) });
  });

  it('resumes past a check that passed before the driver died, blaming nobody', () => {
    expect(
      afterRun(runs, {
        begun: ['home', 'settings'],
        from: 0,
        passed: new Set(['home', 'settings']),
      }),
    ).toEqual({ crashed: null, rest: runs.slice(2) });
  });

  it('stops when a resumed run reaches no new check, blaming nobody', () => {
    expect(
      afterRun(runs.slice(2), { begun: ['home', 'settings'], from: 2, passed: new Set(['home']) }),
    ).toEqual({ crashed: null, rest: [] });
  });

  it('resumes nothing after a run that reached its last check, even one that failed', () => {
    expect(
      afterRun(runs, {
        begun: ['home', 'settings', 'roles', 'members'],
        from: 0,
        passed: new Set(['home']),
      }),
    ).toEqual({ crashed: null, rest: [] });
  });

  it('lists a cold check that failed on its own as a plain failure, not a crash', () => {
    expect(
      afterRun([runs[1]], { begun: ['home', 'settings'], from: 1, passed: new Set(['home']) }),
    ).toEqual({ crashed: null, rest: [] });
  });

  it('blames the last check of a run the watchdog stopped, resuming nothing', () => {
    expect(
      afterRun(runs, {
        begun: ['home', 'settings', 'roles', 'members'],
        from: 0,
        passed: new Set(['home']),
        stalled: true,
      }),
    ).toEqual({ crashed: 'members', rest: [] });
  });

  it('resumes every check of a run the watchdog stopped before its first', () => {
    expect(afterRun(runs, { begun: [], from: 0, passed: new Set(), stalled: true })).toEqual({
      crashed: null,
      rest: runs,
    });
  });

  it('resumes every check of a run that ended before its first, once the watchdog has stopped one', () => {
    expect(afterRun(runs, { begun: [], from: 0, passed: new Set(), afterStall: true })).toEqual({
      crashed: null,
      rest: runs,
    });
  });

  it('stops resuming after the cap when every resume crashes on the same check', async () => {
    let resumes = 0;
    await resumeBatch(
      runs,
      async (rest) => {
        resumes++;
        return { rest: resumes > 20 ? [] : rest };
      },
      { bundler: async () => true },
    );
    expect(resumes).toBe(MAX_RESUMES);
  });

  it('stops resuming once a resume leaves nothing to run', async () => {
    let resumes = 0;
    await resumeBatch(
      runs,
      async () => {
        resumes++;
        return { rest: [] };
      },
      { bundler: async () => true },
    );
    expect(resumes).toBe(1);
  });

  it('makes no further resume once the bundler has gone, and says so', async () => {
    let resumes = 0;
    const answers = [true, false];
    const resumed = await resumeBatch(
      runs,
      async (rest) => {
        resumes++;
        return { rest };
      },
      { bundler: async () => answers.shift() },
    );
    expect(resumes).toBe(1);
    expect(resumed).toEqual({ bundlerGone: true });
  });

  it('starts no resume when the bundler is gone after the first run', async () => {
    let resumes = 0;
    const resumed = await resumeBatch(
      runs,
      async (rest) => {
        resumes++;
        return { rest };
      },
      { bundler: async () => false },
    );
    expect(resumes).toBe(0);
    expect(resumed).toEqual({ bundlerGone: true });
  });
});

describe('a cold batch whose bundler goes away', () => {
  it('runs no further check once the bundler has gone, and says so', async () => {
    const ran = [];
    const answers = [true, false];
    const cold = await coldBatch(['home', 'settings', 'roles'], async (run) => ran.push(run), {
      bundler: async () => answers.shift(),
    });
    expect(ran).toEqual(['home']);
    expect(cold).toEqual({ bundlerGone: true });
  });

  it('runs every check while the bundler answers', async () => {
    const ran = [];
    const cold = await coldBatch(['home', 'settings'], async (run) => ran.push(run), {
      bundler: async () => true,
    });
    expect(ran).toEqual(['home', 'settings']);
    expect(cold).toEqual({ bundlerGone: false });
  });
});

describe('the time a Maestro run is given', () => {
  it('grows with its checks, and stops a hung single check within minutes', () => {
    expect(runBudgetMs(1)).toBe(7 * 60_000);
    expect(runBudgetMs(10)).toBe(43 * 60_000);
  });

  it('stops a run that never exits once its budget is spent', async () => {
    const started = Date.now();
    const ok = await runAsync(process.execPath, ['-e', 'setInterval(() => {}, 1e3)'], {
      timeoutMs: 300,
    });
    expect(ok).toBe(false);
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it('stops a run that has stopped reaching the harness, long before its budget', async () => {
    const stall = { ms: 300, heard: { at: Date.now() } };
    const ok = await runAsync(process.execPath, ['-e', 'setInterval(() => {}, 1e3)'], {
      timeoutMs: 60_000,
      stall,
    });
    expect(ok).toBe(false);
    expect(stall.stalled).toBe(true);
  });

  it('leaves a run alone while it keeps reaching the harness', async () => {
    const stall = { ms: 300, heard: { at: Date.now() } };
    const beat = setInterval(() => (stall.heard.at = Date.now()), 50);
    const ok = await runAsync(process.execPath, ['-e', 'setTimeout(() => {}, 1_000)'], { stall });
    clearInterval(beat);
    expect(ok).toBe(true);
    expect(stall.stalled).toBeUndefined();
  });

  it('stops a run at once when its device is lost', async () => {
    const lost = new AbortController();
    const started = Date.now();
    setTimeout(() => lost.abort('the emulator on host is gone'), 100);
    const ok = await runAsync(process.execPath, ['-e', 'setInterval(() => {}, 1e3)'], {
      timeoutMs: 60_000,
      signal: lost.signal,
    });
    expect(ok).toBe(false);
    expect(Date.now() - started).toBeLessThan(5_000);
  });
});

describe('the clocks a wait on the API stops', () => {
  it('does not end a run on its budget while the harness waits on the API', async () => {
    const heard = { at: Date.now() };
    const stall = { ms: 60_000, heard };
    const hold = holdClocks(heard, new Promise((resolve) => setTimeout(resolve, 1_500)));
    const ok = await runAsync(process.execPath, ['-e', 'setTimeout(() => {}, 2_500)'], {
      timeoutMs: 1_200,
      stall,
    });
    await hold;
    expect(ok).toBe(true);
  });

  it('does not stall-stop a run while the harness waits on the API, and does after', async () => {
    const heard = { at: Date.now() - 10_000 };
    const stall = { ms: 300, heard };
    const hold = holdClocks(heard, new Promise((resolve) => setTimeout(resolve, 800)));
    const ok = await runAsync(process.execPath, ['-e', 'setInterval(() => {}, 1e3)'], {
      timeoutMs: 60_000,
      stall,
    });
    await hold;
    expect(ok).toBe(false);
    expect(stall.stalled).toBe(true);
  });
});

describe('the host load warning', () => {
  it('speaks above the CPU count, and not at it', () => {
    expect(loadWarning(17, 16)).toBe(
      'Host load 17.0 on 16 CPUs: a timeout in this batch may be the host, not the product.',
    );
    expect(loadWarning(38.2, 16)).toBe(
      'Host load 38.2 on 16 CPUs: a timeout in this batch may be the host, not the product.',
    );
    expect(loadWarning(16, 16)).toBeNull();
    expect(loadWarning(3, 16)).toBeNull();
  });

  it('says nothing on a host that reports no load average', () => {
    expect(loadWarning(0, 16)).toBeNull();
    expect(loadWarning(Number.NaN, 16)).toBeNull();
  });
});

describe('a flow run alone', () => {
  const catalogues = {
    en: { home: { signedInTo: 'Signed in to {{name}}' }, settings: { signedInAs: 'As {{email}}' } },
    es: {
      home: { signedInTo: 'Conectado a {{name}}' },
      settings: { signedInAs: 'Como {{email}}' },
    },
  };
  const reset =
    "- assertVisible: '{{t:any:home.signedInTo}}'\n- assertVisible: '{{t:settings.signedInAs|email}}'\n";

  const source = () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'qa-alone-')), 'source');
    mkdirSync(join(dir, 'batch'), { recursive: true });
    mkdirSync(join(dir, 'checks'));
    writeFileSync(join(dir, 'batch/reset.yaml'), reset);
    writeFileSync(
      join(dir, 'checks/alone.yaml'),
      'appId: host.exp.exponent\n---\n- runFlow: ../batch/reset.yaml\n',
    );
    return dir;
  };

  it("fills its subflow's lines in any language, and leaves the source as it was", () => {
    const dir = source();
    try {
      for (const onAndroid of [false, true]) {
        const target = join(dir, onAndroid ? '../out-android' : '../out');
        aloneFlows(dir, target, { catalogues, email: 'qa@soirely.test', onAndroid });
        expect(readFileSync(join(target, 'batch/reset.yaml'), 'utf8')).toBe(
          "- assertVisible: '(?:Signed in to .*|Conectado a .*)'\n" +
            "- assertVisible: '(?:As qa@\\u200B?soirely\\.test|Como qa@\\u200B?soirely\\.test)'\n",
        );
      }
      expect(readFileSync(join(dir, 'batch/reset.yaml'), 'utf8')).toBe(reset);
    } finally {
      rmSync(dirname(dir), { recursive: true, force: true });
    }
  });

  it('matches any address when none is given', () => {
    const dir = source();
    try {
      aloneFlows(dir, join(dir, '../out'), { catalogues, onAndroid: false });
      expect(readFileSync(join(dir, '../out/batch/reset.yaml'), 'utf8')).toContain(
        "'(?:As .*|Como .*)'",
      );
    } finally {
      rmSync(dirname(dir), { recursive: true, force: true });
    }
  });

  it('stops on a key one catalogue lacks', () => {
    const dir = source();
    try {
      const { signedInTo, ...rest } = catalogues.es.home;
      expect(signedInTo).toBeDefined();
      expect(() =>
        aloneFlows(dir, join(dir, '../out'), {
          catalogues: { ...catalogues, es: { ...catalogues.es, home: rest } },
          onAndroid: false,
        }),
      ).toThrow('no home.signedInTo in the es catalogue');
    } finally {
      rmSync(dirname(dir), { recursive: true, force: true });
    }
  });
});

describe('the flows a batch runs', () => {
  it('reaches a file from every path a composed check names, on iOS and Android', () => {
    const root = join(import.meta.dirname, '..');
    const source = join(root, 'apps/mobile/.maestro');
    const checks = readdirSync(join(source, 'checks'))
      .filter((file) => file.endsWith('.yaml'))
      .map((file) => file.slice(0, -'.yaml'.length));
    const named =
      /^[ \t]*(?:-[ \t]*runFlow|-[ \t]*runScript|file):[ \t]*(['"]?)([^'"\s]+)\1[ \t]*$/gm;
    for (const onAndroid of [false, true]) {
      const target = mkdtempSync(join(tmpdir(), 'qa-batch-'));
      try {
        composeBatch(source, target, {
          checks,
          languages: ['en'],
          cold: false,
          catalogues: {
            en: JSON.parse(
              readFileSync(join(root, 'apps/mobile/src/i18n/locales/en.json'), 'utf8'),
            ),
          },
          email: 'qa@soirely.test',
          onAndroid,
        });
        const unreached = [];
        const seen = new Set();
        const follow = (file) => {
          if (seen.has(file)) return;
          seen.add(file);
          for (const [, , path] of readFileSync(file, 'utf8').matchAll(named)) {
            if (path.includes('${')) continue;
            const reached = join(dirname(file), path);
            if (!existsSync(reached)) unreached.push(`${file.slice(target.length + 1)} → ${path}`);
            else if (/\.ya?ml$/.test(path)) follow(reached);
          }
        };
        for (const file of readdirSync(join(target, '_checks')).filter((name) =>
          name.endsWith('.yaml'),
        ))
          follow(join(target, '_checks', file));
        expect(unreached).toEqual([]);
      } finally {
        rmSync(target, { recursive: true, force: true });
      }
    }
  }, 30_000);

  it("composes the repository's checks in all four languages", () => {
    const root = join(import.meta.dirname, '..');
    const dir = join(root, 'apps/mobile/src/i18n/locales');
    const catalogues = Object.fromEntries(
      ['en', 'es', 'fr', 'pt'].map((code) => [
        code,
        JSON.parse(readFileSync(join(dir, `${code}.json`), 'utf8')),
      ]),
    );
    const source = join(root, 'apps/mobile/.maestro');
    const checks = readdirSync(join(source, 'checks'))
      .filter((file) => file.endsWith('.yaml'))
      .map((file) => file.slice(0, -'.yaml'.length));
    const target = mkdtempSync(join(tmpdir(), 'qa-batch-'));
    try {
      composeBatch(source, target, {
        checks,
        languages: ['en', 'es', 'fr', 'pt'],
        cold: false,
        catalogues,
        email: 'qa@soirely.test',
        onAndroid: false,
      });
      expect(readFileSync(join(target, '_checks/settings.es.yaml'), 'utf8')).toContain(
        localise("'{{t:settings.title}}'", catalogues, 'es'),
      );
      expect(readFileSync(join(target, '_checks/security.es.yaml'), 'utf8')).toContain(
        localise("'{{t:security.title}}'", catalogues, 'es'),
      );
      expect(readFileSync(join(target, '_checks/sign-in-rules.fr.yaml'), 'utf8')).toContain(
        localise("'{{t:settings.signInRules}}'", catalogues, 'fr'),
      );
      expect(readFileSync(join(target, '_checks/sc23267-start-cold.fr.yaml'), 'utf8')).toContain(
        'file: sc23267-start-cold.fr.sc23267-start-cold-once.flow.yaml',
      );
      expect(
        existsSync(join(target, '_checks/sc23267-start-cold.fr.sc23267-start-cold-once.flow.yaml')),
      ).toBe(true);
      const joined = 'sc28178/sc28178-gone-moves-on.es.sc28178.joined.flow.yaml';
      expect(readFileSync(join(target, '_checks/sc28178-gone-moves-on.es.yaml'), 'utf8')).toContain(
        `file: ${joined}`,
      );
      const sub = readFileSync(join(target, '_checks', joined), 'utf8');
      expect(sub).toContain(localise("'{{t:switcher.switched}}'", catalogues, 'es'));
      expect(sub).not.toContain('{{t:');
      const session = readFileSync(join(target, 'batch/session.yaml'), 'utf8');
      expect(session).not.toContain('{{t:');
      expect(session).toMatch(/when:\s+visible:\s+id: 'settings\\\.\.\*'\s+commands:/);
      for (const code of ['en', 'es', 'fr', 'pt']) {
        for (const [, condition] of session.matchAll(/when:\s+visible: '(.*)'/g)) {
          expect(catalogues[code].settings.title).not.toMatch(
            new RegExp(`^(?:${condition.replaceAll("''", "'")})$`),
          );
        }
      }
      const signedIn = new RegExp(
        `^(?:${[...session.matchAll(/notVisible: '(.*)'/g)].at(-1)[1].replaceAll("''", "'")})$`,
      );
      for (const code of ['en', 'es', 'fr', 'pt']) {
        for (const line of [
          catalogues[code].settings.signedInAs,
          catalogues[code].noOrganisation.signedInAs,
        ]) {
          expect(line.replace('{{email}}', 'qa@soirely.test')).toMatch(signedIn);
          expect(line.replace('{{email}}', 'other@soirely.test')).not.toMatch(signedIn);
        }
      }
      const signOut = readFileSync(join(target, 'batch/sign-out.yaml'), 'utf8');
      const someoneSignedIn = new RegExp(
        `^(?:${signOut.match(/when:\s+visible: '(.*)'\s+commands:/)[1].replaceAll("''", "'")})$`,
      );
      const homeSettled = new RegExp(
        `^(?:${signOut.match(/extendedWaitUntil:\s+visible: '(.*)'/)[1].replaceAll("''", "'")})$`,
      );
      for (const code of ['en', 'es', 'fr', 'pt']) {
        for (const line of [
          catalogues[code].settings.signedInAs,
          catalogues[code].noOrganisation.signedInAs,
        ]) {
          expect(line.replace('{{email}}', 'other@soirely.test')).toMatch(homeSettled);
          expect(line.replace('{{email}}', 'other@soirely.test')).toMatch(someoneSignedIn);
        }
        expect(catalogues[code].steps.organisationTitle).toMatch(homeSettled);
      }
      const onDetails = new RegExp(
        `^(?:${signOut.match(/when:\s+visible: '(.*)'\s+file: \.\.\/sign-out-from-complete-profile\.yaml/)[1].replaceAll("''", "'")})$`,
      );
      for (const code of ['en', 'es', 'fr', 'pt']) {
        expect(catalogues[code].steps.organisationTitle).toMatch(onDetails);
        expect(catalogues[code].steps.organisationTitle).not.toMatch(someoneSignedIn);
        expect(catalogues[code].steps.invitedTitle).toMatch(homeSettled);
        expect(catalogues[code].steps.invitedTitle).toMatch(onDetails);
        expect(catalogues[code].steps.invitedTitle).not.toMatch(someoneSignedIn);
      }
      const signInForm = readFileSync(join(target, 'batch/sign-in-form.yaml'), 'utf8');
      expect(signInForm).toContain('- runFlow: sign-in-typed.yaml');
      expect(readFileSync(join(target, 'batch/sign-in-typed.yaml'), 'utf8')).toMatch(
        /platform: Android\s+commands:\s+- retry:[\s\S]*?evalScript: \${output\.paste = http\.get\(HELPER_URL \+ '\/paste\?text=' \+ encodeURIComponent\(EMAIL\)\)}\s+- assertTrue:\s+condition: \${output\.paste\.ok}\s+label: [^\n]*\s+- copyTextFrom:\s+id: 'signIn\.email'\s+- assertTrue: \$\{maestro\.copiedText == EMAIL\}/,
      );
      expect(readFileSync(join(target, 'batch/sign-in-typed.yaml'), 'utf8')).toMatch(
        /tapOn:\s+id: 'signIn\.password\.reveal'\s+- retry:[\s\S]*?inputText: \$\{PASSWORD\}\s+- copyTextFrom:\s+id: 'signIn\.password'\s+- assertTrue: \$\{maestro\.copiedText == PASSWORD\}/,
      );
      const typed = readFileSync(join(source, 'batch/sign-in-typed.yaml'), 'utf8');
      const toEnd =
        /- evalScript: \$\{output\.end = http\.get\(HELPER_URL \+ '\/end'\)\}\s+- assertTrue:\s+condition: \$\{output\.end\.ok\}\s+label: [^\n]*\s+- eraseText: 120/
          .source;
      expect(typed).toMatch(
        new RegExp(
          `id: 'signIn\\.email'\\s+(?:#[^\\n]*\\s+)*${toEnd}\\s+- evalScript: \\$\\{output\\.paste`,
        ),
      );
      expect(typed).toMatch(
        new RegExp(`id: 'signIn\\.password'\\s+${toEnd}\\s+- inputText: \\$\\{PASSWORD\\}`),
      );
      expect(typed).not.toMatch(/pressKey: Remote Dpad/);
      expect(typed.match(/- eraseText: 120/g)).toHaveLength(4);
      expect(typed).toMatch(
        /when:\s+visible:\s+id: 'signIn\.password\.reveal'\s+text: '\{\{t:any:steps\.showPassword\}\}'\s+commands:\s+- tapOn:\s+id: 'signIn\.password\.reveal'\s+- retry:/,
      );
      expect(typed).toMatch(
        /\$\{maestro\.copiedText == PASSWORD\}\s+[^\n]*\n\s+- runFlow:\s+when:\s+visible:\s+id: 'signIn\.password\.reveal'\s+text: '\{\{t:any:steps\.hidePassword\}\}'\s+commands:\s+- tapOn:\s+id: 'signIn\.password\.reveal'/,
      );
      expect(typed.match(/tapOn:\s+id: 'signIn\.password\.reveal'/g)).toHaveLength(2);
      const landed = new RegExp(
        `^(?:${signInForm.match(/extendedWaitUntil:\s+visible: '(.*)'\s+timeout: 30000\s+optional: true/)[1].replaceAll("''", "'")})$`,
      );
      const namesAccount = new RegExp(
        `^(?:${signInForm.match(/scrollUntilVisible:\s+element:\s+text: '(.*)'/)[1].replaceAll("''", "'")})$`,
      );
      for (const code of ['en', 'es', 'fr', 'pt']) {
        const invitation = catalogues[code].steps.invitationFor;
        expect(catalogues[code].steps.invitedTitle).toMatch(landed);
        expect(invitation.replace('{{email}}', 'qa@\u200Bsoirely.test')).toMatch(namesAccount);
        expect(invitation.replace('{{email}}', 'other@soirely.test')).not.toMatch(namesAccount);
        expect(catalogues[code].accessPaused.badge).toMatch(landed);
        expect(catalogues[code].accessPaused.badge).toMatch(namesAccount);
      }
      const detailsAt = signOut.indexOf('file: ../sign-out-from-complete-profile.yaml');
      expect(detailsAt).toBeGreaterThan(-1);
      expect(detailsAt).toBeLessThan(signOut.indexOf('openLink: ${METRO_URL}/--/settings'));
      expect(existsSync(join(target, 'sign-out-from-complete-profile.yaml'))).toBe(true);
      expect(readFileSync(join(target, 'batch/reopen.yaml'), 'utf8')).not.toContain('{{t:');
      const sheet = "'This is the developer menu.*'";
      const decision = readFileSync(join(target, 'developer-menu-sheet.yaml'), 'utf8');
      expect(decision.match(/when:\s+(?:not)?[vV]isible: .*/g)).toEqual([
        `when:\n      notVisible: ${sheet}`,
      ]);
      expect(decision).toMatch(
        /true: \$\{output\.developerMenuSheet\}\s+commands:\s+- tapOn: 'Continue'/,
      );
      expect(decision).not.toMatch(/copyTextFrom|SCREENS|point:/);
      expect(decision).toMatch(/- tapOn: 'Continue'[\s\S]*file: developer-menu-close\.yaml\n/);
      const close = readFileSync(join(target, 'developer-menu-close.yaml'), 'utf8');
      expect(close).toMatch(/visible: 'Go home'\s+commands:\s+- tapOn: 'Close'/);
      expect(close).toMatch(/notVisible: 'Go home'/);
      expect(close).not.toContain('point:');
      const menu = readFileSync(join(target, 'expo-go-menu.yaml'), 'utf8');
      expect(menu).toContain('file: developer-menu-close.yaml');
      expect(menu).not.toMatch(/point:|tapOn/);
      expect(readFileSync(join(target, 'batch/developer-menu.yaml'), 'utf8')).toContain(
        "visible: '${SETTLED}|This is the developer menu.*'",
      );
      for (const flow of ['batch/developer-menu.yaml', 'expo-go-menu.yaml']) {
        const text = readFileSync(join(target, flow), 'utf8');
        expect(text).toMatch(/file: (\.\.\/)?developer-menu-sheet\.yaml\n/);
        expect(text).not.toContain(sheet);
      }
      expect(readFileSync(join(target, 'batch/developer-menu.yaml'), 'utf8')).not.toMatch(
        /when:\s+(not)?[vV]isible/,
      );
      const settled = (flow) =>
        new RegExp(
          `^(?:${readFileSync(join(target, `batch/${flow}.yaml`), 'utf8')
            .match(/file: developer-menu\.yaml\s+env:\s+SETTLED: '(.*)'/)[1]
            .replaceAll("''", "'")})$`,
        );
      for (const flow of ['session', 'sign-out', 'reopen']) {
        for (const code of ['en', 'es', 'fr', 'pt']) {
          expect(catalogues[code].signIn.title).toMatch(settled(flow));
        }
      }
      for (const flow of ['session', 'sign-out', 'reopen', 'reset']) {
        for (const code of ['en', 'es', 'fr', 'pt']) {
          expect(catalogues[code].todayScreen.tab.today).toMatch(settled(flow));
        }
      }
      for (const code of ['en', 'es', 'fr', 'pt']) {
        expect(catalogues[code].todayScreen.tab.today).toMatch(someoneSignedIn);
      }
      for (const flow of ['session', 'sign-in-form']) {
        const [, paused, today] = readFileSync(join(target, `batch/${flow}.yaml`), 'utf8').match(
          /when:\s+notVisible: '(.*)'\s+visible: '(.*)'\s+file: to-settings\.yaml/,
        );
        const pattern = (alternatives) => new RegExp(`^(?:${alternatives.replaceAll("''", "'")})$`);
        for (const code of ['en', 'es', 'fr', 'pt']) {
          expect(catalogues[code].todayScreen.tab.today).toMatch(pattern(today));
          expect(catalogues[code].accessPaused.badge).toMatch(pattern(paused));
        }
      }
      const atSettings = new RegExp(
        `^(?:${readFileSync(join(target, 'batch/to-settings.yaml'), 'utf8')
          .match(/extendedWaitUntil:\s+visible: '(.*)'/)[1]
          .replaceAll("''", "'")})$`,
      );
      for (const code of ['en', 'es', 'fr', 'pt']) {
        expect(catalogues[code].signInRules.overdueTitle).toMatch(atSettings);
        expect(
          catalogues[code].settings.personLabelWithRole.replace(/\{\{\w+\}\}/g, 'Ada'),
        ).toMatch(atSettings);
        expect(catalogues[code].todayScreen.tab.today).not.toMatch(atSettings);
        expect(catalogues[code].settings.title).not.toMatch(atSettings);
      }
      const upright = readFileSync(join(target, 'batch/session.yaml'), 'utf8');
      expect(upright.indexOf('setOrientation: PORTRAIT')).toBeGreaterThan(-1);
      expect(upright.indexOf('ASK: /portrait')).toBeGreaterThan(
        upright.indexOf('setOrientation: PORTRAIT'),
      );
      expect(upright.indexOf('ASK: /portrait')).toBeLessThan(
        upright.indexOf('file: to-settings.yaml'),
      );
      const reset = readFileSync(join(target, 'batch/reset.yaml'), 'utf8');
      expect(reset.match(/file: developer-menu\.yaml\s+env:\s+SETTLED: '(.*)'/)[1]).toBe(
        reset.match(/notVisible: '(.*)'/)[1],
      );
      const resetSettled = new RegExp(
        `^(?:${reset.match(/extendedWaitUntil:\s+visible: '(.*)'/)[1].replaceAll("''", "'")})$`,
      );
      expect(reset.match(/extendedWaitUntil:\s+visible: '(.*)'/)[1]).toBe(
        reset.match(/notVisible: '(.*)'/)[1],
      );
      for (const code of ['en', 'es', 'fr', 'pt']) {
        expect(catalogues[code].steps.invitedTitle).toMatch(resetSettled);
        expect(catalogues[code].steps.organisationTitle).toMatch(resetSettled);
      }
      expect(reset).toContain('ASK: /running');
      expect(reset).toMatch(
        /ASK: \/reload(?:\s|#.*)+- runFlow:\s+when:\s+true: \$\{!output\.helper\.reloaded\}\s+file: reopen\.yaml[\s\S]*openLink: \$\{METRO_URL\}\/--\//,
      );
      expect(reset).not.toMatch(/when:\s+(not)?[vV]isible/);
      expect(reset).toMatch(
        /ASK: \/membership\?change=clear\s+(?:#.*\s+)*- evalScript: \$\{output\.away = output\.helper\.away === true\}/,
      );
      expect(reset.trimEnd()).toMatch(
        /- runFlow: signed-out\.yaml\s+- runFlow:\s+when:\s+true: \$\{output\.away\}\s+file: session\.yaml$/,
      );
      for (const code of ['en', 'es', 'fr', 'pt']) {
        expect(catalogues[code].welcome.withEmail).toMatch(resetSettled);
        expect(catalogues[code].signIn.title).toMatch(resetSettled);
      }
      const signedOut = readFileSync(join(target, 'batch/signed-out.yaml'), 'utf8');
      expect(signedOut).not.toMatch(/when:\s+visible/);
      expect(signedOut).toMatch(
        /when:\s+true: \$\{output\.signedOut\}\s+commands:\s+- runFlow: sign-in-form\.yaml/,
      );
      expect(readdirSync(join(target, 'batch')).filter((f) => f.includes('save-password'))).toEqual(
        [],
      );
      expect(readFileSync(join(target, 'sign-in.yaml'), 'utf8')).toContain('stopApp: true');
    } finally {
      rmSync(target, { recursive: true, force: true });
    }
  }, 30_000);
});

describe('a check that runs a sibling check', () => {
  it('carries the sibling into _checks, so its runFlow resolves without naming it', () => {
    const source = mkdtempSync(join(tmpdir(), 'qa-source-'));
    const target = mkdtempSync(join(tmpdir(), 'qa-batch-'));
    mkdirSync(join(source, 'checks'));
    writeFileSync(
      join(source, 'checks', 'outer.yaml'),
      "appId: x\n---\n- runFlow:\n    file: once.yaml\n    env:\n      RUN: '1'\n- runFlow: once.yaml\n",
    );
    writeFileSync(
      join(source, 'checks', 'once.yaml'),
      "appId: x\n---\n- tapOn: '{{t:hello}}'\n- assertVisible: x\n- takeScreenshot: shot-${RUN}\n- runFlow: inner.yaml\n",
    );
    writeFileSync(join(source, 'checks', 'inner.yaml'), "appId: x\n---\n- tapOn: '{{t:hello}}'\n");
    try {
      composeBatch(source, target, {
        checks: ['outer'],
        languages: ['en', 'es'],
        cold: false,
        catalogues: { en: { hello: 'Hello' }, es: { hello: 'Hola' } },
        email: 'qa@soirely.test',
        onAndroid: false,
      });
      const checks = join(target, '_checks');
      expect(readdirSync(checks).sort()).toEqual([
        'outer.en.once.flow.yaml',
        'outer.en.once.inner.flow.yaml',
        'outer.en.yaml',
        'outer.es.once.flow.yaml',
        'outer.es.once.inner.flow.yaml',
        'outer.es.yaml',
      ]);
      const outer = readFileSync(join(checks, 'outer.es.yaml'), 'utf8');
      expect(outer).toContain('    file: outer.es.once.flow.yaml\n');
      expect(outer).toContain('- runFlow: outer.es.once.flow.yaml\n');
      expect(outer).not.toMatch(/once\.yaml/);
      const once = readFileSync(join(checks, 'outer.es.once.flow.yaml'), 'utf8');
      expect(once).toContain("'Hola'");
      expect(once).toContain('- runFlow: outer.es.once.inner.flow.yaml');
      expect(once).not.toContain('ASK:');
      expect(once).toContain('- takeScreenshot: outer.es.once-shot-${RUN}\n');
      expect(readFileSync(join(checks, 'outer.en.once.flow.yaml'), 'utf8')).toContain(
        '- takeScreenshot: outer.en.once-shot-${RUN}\n',
      );
      expect(readFileSync(join(checks, 'outer.en.once.inner.flow.yaml'), 'utf8')).toContain(
        "'Hello'",
      );
    } finally {
      rmSync(source, { recursive: true, force: true });
      rmSync(target, { recursive: true, force: true });
    }
  });

  it('rewrites the file of an inline runFlow map', () => {
    const source = mkdtempSync(join(tmpdir(), 'qa-source-'));
    const target = mkdtempSync(join(tmpdir(), 'qa-batch-'));
    mkdirSync(join(source, 'checks', 'part'), { recursive: true });
    writeFileSync(
      join(source, 'checks', 'outer.yaml'),
      'appId: x\n---\n- runFlow: { file: part/state.yaml, env: { STATE: first } }\n- runFlow: {file: \'part/state.yaml\'}\n- runFlow: { env: { STATE: first }, file: part/state.yaml }\n- runFlow: { when: { platform: iOS }, file: "part/state.yaml" }\n',
    );
    writeFileSync(
      join(source, 'checks', 'part', 'state.yaml'),
      'appId: x\n---\n- assertVisible: x\n- takeScreenshot: shot\n',
    );
    try {
      composeBatch(source, target, {
        checks: ['outer'],
        languages: ['en'],
        cold: false,
        catalogues: { en: {} },
        email: 'qa@soirely.test',
        onAndroid: false,
      });
      const checks = join(target, '_checks');
      const outer = readFileSync(join(checks, 'outer.en.yaml'), 'utf8');
      expect(outer).toContain(
        '- runFlow: { file: part/outer.en.part.state.flow.yaml, env: { STATE: first } }\n',
      );
      expect(outer).toContain('- runFlow: {file: part/outer.en.part.state.flow.yaml}\n');
      expect(outer).toContain(
        '- runFlow: { env: { STATE: first }, file: part/outer.en.part.state.flow.yaml }\n',
      );
      expect(outer).toContain(
        '- runFlow: { when: { platform: iOS }, file: part/outer.en.part.state.flow.yaml }\n',
      );
      expect(readdirSync(join(checks, 'part'))).toEqual(['outer.en.part.state.flow.yaml']);
    } finally {
      rmSync(source, { recursive: true, force: true });
      rmSync(target, { recursive: true, force: true });
    }
  });

  it('keeps a sibling that is also named as a check apart from its run', () => {
    const source = mkdtempSync(join(tmpdir(), 'qa-source-'));
    const target = mkdtempSync(join(tmpdir(), 'qa-batch-'));
    mkdirSync(join(source, 'checks'));
    writeFileSync(join(source, 'checks', 'outer.yaml'), 'appId: x\n---\n- runFlow: once.yaml\n');
    writeFileSync(
      join(source, 'checks', 'once.yaml'),
      'appId: x\n---\n- assertVisible: x\n- takeScreenshot: shot\n',
    );
    try {
      composeBatch(source, target, {
        checks: ['outer', 'once'],
        languages: ['es'],
        cold: false,
        catalogues: { es: {} },
        email: 'qa@soirely.test',
        onAndroid: false,
      });
      const checks = join(target, '_checks');
      expect(readdirSync(checks).sort()).toEqual([
        'once.es.yaml',
        'outer.es.once.flow.yaml',
        'outer.es.yaml',
      ]);
      expect(readFileSync(join(checks, 'once.es.yaml'), 'utf8')).toContain('ASK:');
      expect(readFileSync(join(checks, 'outer.es.once.flow.yaml'), 'utf8')).not.toContain('ASK:');
    } finally {
      rmSync(source, { recursive: true, force: true });
      rmSync(target, { recursive: true, force: true });
    }
  });
  it('gives each run of a repeated check its own copy of the sibling', () => {
    const source = mkdtempSync(join(tmpdir(), 'qa-source-'));
    const target = mkdtempSync(join(tmpdir(), 'qa-batch-'));
    mkdirSync(join(source, 'checks'));
    writeFileSync(join(source, 'checks', 'outer.yaml'), 'appId: x\n---\n- runFlow: once.yaml\n');
    writeFileSync(
      join(source, 'checks', 'once.yaml'),
      'appId: x\n---\n- assertVisible: x\n- takeScreenshot: shot\n',
    );
    try {
      composeBatch(source, target, {
        checks: ['outer', 'outer'],
        languages: ['es'],
        cold: false,
        catalogues: { es: {} },
        email: 'qa@soirely.test',
        onAndroid: false,
      });
      const checks = join(target, '_checks');
      expect(readFileSync(join(checks, 'outer.es.yaml'), 'utf8')).toContain(
        '- runFlow: outer.es.once.flow.yaml\n',
      );
      expect(readFileSync(join(checks, 'outer.es.run2.yaml'), 'utf8')).toContain(
        '- runFlow: outer.es.run2.once.flow.yaml\n',
      );
      expect(readFileSync(join(checks, 'outer.es.once.flow.yaml'), 'utf8')).toContain(
        '- takeScreenshot: outer.es.once-shot',
      );
      expect(readFileSync(join(checks, 'outer.es.run2.once.flow.yaml'), 'utf8')).toContain(
        '- takeScreenshot: outer.es.run2.once-shot',
      );
    } finally {
      rmSync(source, { recursive: true, force: true });
      rmSync(target, { recursive: true, force: true });
    }
  });

  it('hides the keys before a check only on Android with KEYTO=off', () => {
    const source = mkdtempSync(join(tmpdir(), 'qa-source-'));
    mkdirSync(join(source, 'checks'));
    writeFileSync(join(source, 'checks', 'home.yaml'), 'appId: x\n---\n- tapOn: a\n');
    const hides = (onAndroid, keyTo) => {
      const target = mkdtempSync(join(tmpdir(), 'qa-batch-'));
      try {
        composeBatch(source, target, {
          checks: ['home'],
          languages: ['any'],
          cold: false,
          catalogues: {},
          email: 'qa@soirely.test',
          onAndroid,
          keyTo,
        });
        const checks = join(target, '_checks');
        return readdirSync(checks).some((file) =>
          readFileSync(join(checks, file), 'utf8').includes('/hide-keys'),
        );
      } finally {
        rmSync(target, { recursive: true, force: true });
      }
    };
    try {
      expect(hides(true, 'off')).toBe(true);
      expect(hides(true, undefined)).toBe(false);
      expect(hides(true, 'on')).toBe(false);
      expect(hides(false, 'off')).toBe(false);
    } finally {
      rmSync(source, { recursive: true, force: true });
    }
  });

  it('names the cycle when two checks run each other', () => {
    const source = mkdtempSync(join(tmpdir(), 'qa-source-'));
    const target = mkdtempSync(join(tmpdir(), 'qa-batch-'));
    mkdirSync(join(source, 'checks'));
    writeFileSync(join(source, 'checks', 'a.yaml'), 'appId: x\n---\n- runFlow: b.yaml\n');
    writeFileSync(join(source, 'checks', 'b.yaml'), 'appId: x\n---\n- runFlow: a.yaml\n');
    try {
      expect(() =>
        composeBatch(source, target, {
          checks: ['a'],
          languages: ['es'],
          cold: false,
          catalogues: { es: {} },
          email: 'qa@soirely.test',
          onAndroid: false,
        }),
      ).toThrow('a → b → a: a check runs itself');
    } finally {
      rmSync(source, { recursive: true, force: true });
      rmSync(target, { recursive: true, force: true });
    }
  });
});

describe('the harness in .qa/bin', () => {
  it('imports nothing from beside itself, so a copy refreshed alone runs', () => {
    const source = readFileSync(join(import.meta.dirname, 'qa-env.mjs'), 'utf8');
    expect([...source.matchAll(/from '\.{1,2}\/[^']+'/g)]).toEqual([]);
  });

  it('runs from a copy alone in a folder', () => {
    const bin = mkdtempSync(join(tmpdir(), 'qa-bin-'));
    writeFileSync(join(bin, 'qa-env.mjs'), readFileSync(join(import.meta.dirname, 'qa-env.mjs')));
    return expect(import(join(bin, 'qa-env.mjs'))).resolves.toHaveProperty('databaseCommands');
  });

  it('removes a worker the checked-out compose.yaml no longer names', () => {
    expect(REBUILD).toContain('--remove-orphans');
  });

  describe('the rebuild', () => {
    const services = { postgres: {}, init: { restart: 'no' }, api: {}, mercure: {} };
    const joined = (standing) => rebuildCommands(services, standing).map((args) => args.join(' '));

    it('rebuilds and waits for everything when no run container stands in', () => {
      expect(joined([])).toEqual([
        'compose up -d --build --remove-orphans',
        'compose up -d --wait --no-recreate postgres api mercure',
      ]);
    });

    it('leaves a service a run container answers for, over the dead record up fails on', () => {
      expect(joined(['mercure'])).toEqual([
        'compose up -d --build --remove-orphans --no-deps postgres init api',
        'compose up -d --wait --no-recreate --no-deps postgres api',
      ]);
    });
  });

  it('removes a scheduler an earlier story left running', () => {
    expect(SCHEDULER_OFF).toEqual(['compose', '--profile', 'scheduler', 'rm', '-sf', 'scheduler']);
  });
});

describe('the dependencies, from a checkout', () => {
  it('clears the api cache after both installs', () => {
    const steps = dependencySteps(false, false);
    expect(steps.at(-1)).toBe('clearApiCache');
    expect(steps.slice(0, -1).map((entry) => entry.run[0])).toEqual(['npm', 'node']);
  });

  it('still clears it when neither lockfile changed', () => {
    expect(dependencySteps(true, true)).toEqual([
      { step: 'Node dependencies', run: null },
      { step: 'PHP dependencies', run: null },
      'clearApiCache',
    ]);
  });
});

describe('the database, from a checkout', () => {
  const console_ = ['console'];
  const verbs = (commands) => commands.map((args) => args.slice(0, 2).join(' '));
  const testDatabase = [
    'console doctrine:database:drop',
    'console doctrine:database:create',
    'console doctrine:migrations:migrate',
  ];

  it('stops the worker before the drop and recreates it after migrating', () => {
    expect(verbs(databaseCommands(console_, ['notification-worker'], false))).toEqual([
      'compose stop',
      'console doctrine:database:drop',
      'console doctrine:database:create',
      'console doctrine:migrations:migrate',
      'compose up',
      ...testDatabase,
    ]);
  });

  it('keeps the data, and still recreates the worker after migrating', () => {
    expect(verbs(databaseCommands(console_, ['notification-worker'], true))).toEqual([
      'console doctrine:database:create',
      'console doctrine:migrations:migrate',
      'compose up',
      ...testDatabase,
    ]);
  });

  it('touches no service on a commit with nothing waiting for migrations', () => {
    const commands = databaseCommands(console_, [], false);
    expect(commands.filter(([first]) => first === 'compose')).toEqual([]);
    expect(commands).toHaveLength(6);
  });

  it('recovers a checkout stopped after the drop: a rerun creates, migrates and restarts the workers', () => {
    for (const keepData of [false, true]) {
      const rerun = databaseCommands(console_, ['notification-worker'], keepData);
      const at = (verb) => rerun.findIndex((args) => args.includes(verb));
      expect(at('doctrine:database:create')).toBeGreaterThan(-1);
      expect(at('doctrine:database:create')).toBeLessThan(at('doctrine:migrations:migrate'));
      expect(rerun.findIndex((args) => args[1] === 'up')).toBeGreaterThan(
        at('doctrine:migrations:migrate'),
      );
    }
    const keeping = databaseCommands(console_, [], true)[0];
    expect(keeping).toContain('--if-not-exists');
  });

  it('names a step that overruns its bound', () => {
    expect(databaseStepName([...console_, 'doctrine:database:drop', '--force'])).toBe(
      'doctrine:database:drop',
    );
    expect(databaseStepName([...console_, 'doctrine:database:create', '--env=test'])).toBe(
      'doctrine:database:create (test)',
    );
    expect(databaseStepName(['compose', 'stop', 'w'])).toBe('docker compose stop');
  });

  it('fails an overrunning step with its name, and says it may still be running', () => {
    const overrun = { status: null, error: { code: 'ETIMEDOUT' } };
    const context = { command: 'docker', args: ['compose', 'exec'], timeout: 300_000 };
    expect(stepFailure(overrun, { ...context, name: 'doctrine:database:drop' }).message).toMatch(
      /^doctrine:database:drop ran past 300 s; .*wait for it to end/,
    );
    expect(stepFailure(overrun, context).message).toMatch(/^docker compose exec ran past 300 s/);
    expect(stepFailure(overrun, { ...context, optional: true })).toBeNull();
    expect(stepFailure({ status: 1 }, context).message).toBe('docker compose exec exited 1');
    expect(stepFailure({ status: 0 }, context)).toBeNull();
  });

  it('empties Redis with the database it drops, and never when keeping the data', () => {
    const flushes = (keepData) =>
      databaseCommands(console_, ['notification-worker'], keepData, true).filter((args) =>
        args.includes('FLUSHALL'),
      );
    expect(flushes(false)).toEqual([['compose', 'exec', '-T', 'redis', 'redis-cli', 'FLUSHALL']]);
    expect(verbs(databaseCommands(console_, [], false, true)).slice(0, 3)).toEqual([
      'console doctrine:database:drop',
      'console doctrine:database:create',
      'compose exec',
    ]);
    expect(flushes(true)).toEqual([]);
  });

  it('rebuilds the test database from nothing, even keeping the data', () => {
    for (const keepData of [false, true]) {
      const test = databaseCommands(console_, [], keepData).filter((args) =>
        args.includes('--env=test'),
      );
      expect(verbs(test)).toEqual(testDatabase);
    }
  });
});

describe('renewingSession', () => {
  const refused = () => Object.assign(new Error('answered 401'), { status: 401 });
  const tokens = (n) => ({ accessToken: `access-${n}`, refreshToken: `refresh-${n}` });

  it('signs in once and reuses the token while it is accepted', async () => {
    let opened = 0;
    const session = renewingSession({
      open: async () => tokens(++opened),
      refresh: async () => {},
    });
    await session(async (token) => token);
    expect(await session(async (token) => token)).toBe('access-1');
    expect(opened).toBe(1);
  });

  it('renews with the refresh token on a 401 and asks once more', async () => {
    const presented = [];
    const session = renewingSession({
      open: async () => tokens(1),
      refresh: async (refreshToken) => (presented.push(refreshToken), tokens(2)),
    });
    await session(async (token) => token);
    const answer = await session(async (token) => {
      if (token === 'access-1') throw refused();
      return token;
    });
    expect(answer).toBe('access-2');
    expect(presented).toEqual(['refresh-1']);
  });

  it('signs in again when the refresh is refused', async () => {
    let opened = 0;
    const session = renewingSession({
      open: async () => tokens(++opened),
      refresh: async () => {
        throw refused();
      },
    });
    const answer = await session(async (token) => {
      if (token === 'access-1') throw refused();
      return token;
    });
    expect(answer).toBe('access-2');
  });

  it('shares one renewal between calls refused at the same time', async () => {
    let refreshed = 0;
    const session = renewingSession({
      open: async () => tokens(1),
      refresh: async () => (refreshed++, tokens(2)),
    });
    const call = () =>
      session(async (token) => {
        if (token === 'access-1') throw refused();
        return token;
      });
    expect(await Promise.all([call(), call()])).toEqual(['access-2', 'access-2']);
    expect(refreshed).toBe(1);
  });

  it('signs in fresh on the next call when a renewal fails', async () => {
    let opened = 0;
    const session = renewingSession({
      open: async () => {
        opened += 1;
        if (opened === 2) throw new Error('network blip');
        return tokens(opened);
      },
      refresh: async () => {
        throw refused();
      },
    });
    const call = () =>
      session(async (token) => {
        if (token === 'access-1') throw refused();
        return token;
      });
    await expect(call()).rejects.toThrow('network blip');
    expect(await call()).toBe('access-3');
  });

  it('signs in again for a call refused after another renewal failed', async () => {
    let opened = 0;
    const session = renewingSession({
      open: async () => {
        opened += 1;
        if (opened === 2) throw new Error('network blip');
        return tokens(opened);
      },
      refresh: async () => {
        throw refused();
      },
    });
    let answerSecond;
    const secondAnswered = new Promise((resolve) => (answerSecond = resolve));
    const first = session(async (token) => {
      if (token === 'access-1') throw refused();
      return token;
    });
    const second = session(async (token) => {
      if (token === 'access-1') {
        await secondAnswered;
        throw refused();
      }
      return token;
    });
    await expect(first).rejects.toThrow('network blip');
    answerSecond();
    expect(await second).toBe('access-3');
  });

  it('signs in again on the next call when the first sign-in fails', async () => {
    let opened = 0;
    const session = renewingSession({
      open: async () => {
        opened += 1;
        if (opened === 1) throw new Error('network blip');
        return tokens(opened);
      },
      refresh: async () => {},
    });
    await expect(session(async (token) => token)).rejects.toThrow('network blip');
    expect(await session(async (token) => token)).toBe('access-2');
  });

  it('passes any other failure through', async () => {
    const session = renewingSession({ open: async () => tokens(1), refresh: async () => {} });
    const broken = Object.assign(new Error('answered 500'), { status: 500 });
    await expect(
      session(async () => {
        throw broken;
      }),
    ).rejects.toBe(broken);
  });
});

describe('the account --ready reports', () => {
  const made = { email: 'a@qa.test', password: 'pw', accessToken: 'tok', sessionId: 'sess' };

  it('names the session it signed in with', () => {
    const report = readyReport({ ...made, secret: null });

    expect(report).toMatch(/accessToken {2}tok\n/);
    expect(report).toMatch(/sessionId {4}sess\n/);
    expect(report).not.toContain('TOTP_SECRET');
  });

  it('adds the two-factor secret when it turned two-factor on', () => {
    const report = readyReport({ ...made, secret: 'S3CR3T' });

    expect(report).toContain('two-factor on');
    expect(report).toContain('TOTP_SECRET  S3CR3T');
    expect(report).toContain('EMAIL=a@qa.test PASSWORD=pw TOTP_SECRET=S3CR3T');
  });

  it('names no organisation for an account in none', () => {
    const report = readyReport({ ...made, secret: null, organisation: false });

    expect(report).toContain('profile complete, in no organisation');
    expect(report).not.toContain('QA Organisation');
    expect(report).toContain('EMAIL=a@qa.test PASSWORD=pw\n');
  });
});

describe('the account --ready --json report', () => {
  const made = { email: 'a@qa.test', password: 'pw', accessToken: 'tok', sessionId: 'sess' };

  it('prints the fields as JSON, with null for what is absent', () => {
    expect(JSON.parse(readyJson({ ...made, secret: null }))).toEqual({
      ...made,
      secret: null,
      organisation: true,
      second: null,
    });
  });

  it('carries the two-factor secret, the second owner and no organisation', () => {
    const parsed = JSON.parse(
      readyJson({
        ...made,
        secret: 'S3CR3T',
        organisation: false,
        second: { email: 'b@qa.test', password: 'pw2', role: 'admin', accessToken: 'x' },
      }),
    );

    expect(parsed.secret).toBe('S3CR3T');
    expect(parsed.organisation).toBe(false);
    expect(parsed.second).toEqual({ email: 'b@qa.test', password: 'pw2', role: 'admin' });
  });
});

describe('a run-alone maestro flow', () => {
  it('re-reverses the emulator ports before it drives the device', () => {
    const source = readFileSync(new URL('./qa-env.mjs', import.meta.url), 'utf8');
    const body = source.slice(source.indexOf('async function maestro(args) {'));
    const alone = body.slice(0, body.indexOf("'test',"));

    expect(alone).toMatch(/if \(onAndroid\) await reversePorts\(androidTools\(\)\);/);
  });
});

describe('the account flags', () => {
  it('takes --no-organisation alone, passing the rest on', () => {
    expect(accountKind(['--no-organisation', '--lang', 'fr'])).toEqual({
      kind: 'no-organisation',
      passed: ['--lang', 'fr'],
      secondOwner: false,
      secondRole: null,
    });
  });

  it.each([
    [['--no-organisation', '--ready'], '--ready'],
    [['--two-factor', '--no-organisation'], '--two-factor'],
    [['--no-organisation', '--ready', '--two-factor'], '--ready or --two-factor'],
  ])('refuses %j before anything is made', (args, named) => {
    expect(() => accountKind(args)).toThrow(`--no-organisation cannot go with ${named}`);
  });

  it('keeps what account, --ready and --two-factor already make', () => {
    expect(accountKind([]).kind).toBe('plain');
    expect(accountKind(['--ready']).kind).toBe('ready');
    expect(accountKind(['--two-factor']).kind).toBe('two-factor');
    expect(accountKind(['--ready', '--two-factor'])).toEqual({
      kind: 'two-factor',
      passed: [],
      secondOwner: false,
      secondRole: null,
    });
  });

  it('takes --second-owner as --ready, or beside --two-factor', () => {
    expect(accountKind(['--second-owner'])).toEqual({
      kind: 'ready',
      passed: [],
      secondOwner: true,
      secondRole: 'owner',
    });
    expect(accountKind(['--two-factor', '--second-owner']).kind).toBe('two-factor');
    expect(() => accountKind(['--no-organisation', '--second-owner'])).toThrow(
      '--no-organisation cannot go with --second-owner',
    );
  });
});

describe('account --role', () => {
  it('takes the role and keeps its value out of the registration arguments', () => {
    expect(accountKind(['--role', 'member', '--lang', 'fr'])).toEqual({
      kind: 'ready',
      passed: ['--lang', 'fr'],
      secondOwner: false,
      secondRole: 'member',
    });
    expect(accountKind(['--role', 'owner']).secondOwner).toBe(true);
  });

  it('refuses a missing role, --second-owner beside it, and --no-organisation', () => {
    expect(() => accountKind(['--role', 'admin'])).toThrow('owner, administrator, member');
    expect(() => accountKind(['--role'])).toThrow('--role needs a role');
    expect(() => accountKind(['--role', '--ready'])).toThrow('--role needs a role');
    expect(() => accountKind(['--role', 'member', '--second-owner'])).toThrow('--second-owner');
    expect(() => accountKind(['--no-organisation', '--role', 'member'])).toThrow(
      '--no-organisation cannot go with --role',
    );
  });

  it('invites a Member without the password proof', async () => {
    const calls = [];
    const api = async (path, options = {}) => {
      calls.push({ path, ...options });
      if (path === '/api/orgs')
        return { organisations: [{ id: 'org-1', name: 'QA Organisation' }] };
      if (path.endsWith('/roles')) return { roles: [{ id: 'role-member', seededAs: 'member' }] };
      return { invitation: { id: 'inv-1' } };
    };
    const made = await secondOwner({
      role: 'member',
      owner: api,
      password: 'pw',
      second: async () => ({ email: 'b@qa.test', password: 'pw2', session: async () => {} }),
    });

    expect(calls.some((c) => c.path === '/api/auth/proof')).toBe(false);
    expect(calls.find((c) => c.path.endsWith('/invite')).body).toEqual({
      email: 'b@qa.test',
      roleId: 'role-member',
    });
    expect(made.role).toBe('member');
  });

  it('names an unknown role and the seeded ones', async () => {
    await expect(
      inviteAndAccept({
        inviter: async () => ({ roles: [{ id: 'r', seededAs: 'owner' }] }),
        org: 'o',
        seededAs: 'wizard',
        email: 'x',
        session: async () => {},
      }),
    ).rejects.toThrow('no role seeded as wizard: owner');
  });
});

describe('account --second-owner', () => {
  const ownerApi =
    (calls) =>
    async (path, options = {}) => {
      calls.push({ path, ...options });
      if (path === '/api/orgs')
        return { organisations: [{ id: 'org-1', name: 'QA Organisation' }] };
      if (path.endsWith('/roles'))
        return {
          roles: [
            { id: 'role-admin', seededAs: 'administrator' },
            { id: 'role-owner', seededAs: 'owner' },
          ],
        };
      if (path === '/api/auth/proof') return { proof: 'PROOF' };
      if (path.endsWith('/members/invite')) return { invitation: { id: 'inv-1' } };
      throw new Error(`unexpected ${path}`);
    };

  it('invites the second account as an Owner with the password proof, and it accepts', async () => {
    const calls = [];
    const accepted = [];
    const made = await secondOwner({
      owner: ownerApi(calls),
      password: 'pw',
      second: async () => ({
        email: 'b@qa.test',
        password: 'pw2',
        session: async (path) => accepted.push(path),
      }),
    });

    expect(calls.find((c) => c.path === '/api/auth/proof').body).toEqual({ password: 'pw' });
    expect(calls.find((c) => c.path === '/api/orgs/org-1/members/invite').body).toEqual({
      email: 'b@qa.test',
      roleId: 'role-owner',
      proof: 'PROOF',
    });
    expect(accepted).toEqual(['/api/invitations/inv-1/accept']);
    expect(made).toEqual({ email: 'b@qa.test', password: 'pw2', role: 'owner' });
  });

  it('refuses before registering anyone when the account owns no QA Organisation', async () => {
    let registered = false;
    await expect(
      secondOwner({
        owner: async () => ({ organisations: [] }),
        password: 'pw',
        second: async () => {
          registered = true;
        },
      }),
    ).rejects.toThrow('owns no QA Organisation');
    expect(registered).toBe(false);
  });

  it('names the second owner in the report', () => {
    const report = readyReport({
      email: 'a@qa.test',
      password: 'pw',
      accessToken: 'tok',
      sessionId: 'sess',
      secret: null,
      second: { email: 'b@qa.test', password: 'pw2' },
    });

    expect(report).toContain('owning QA Organisation with a second owner');
    expect(report).toContain('2nd owner    b@qa.test / pw2');
  });

  it('names a member as a member, not an owner', () => {
    const report = readyReport({
      email: 'a@qa.test',
      password: 'pw',
      accessToken: 'tok',
      sessionId: 'sess',
      secret: null,
      second: { email: 'b@qa.test', password: 'pw2', role: 'member' },
    });

    expect(report).toContain('with a second member');
    expect(report).toContain('2nd member   b@qa.test / pw2');
    expect(report).not.toContain('2nd owner');
  });
});

function mp4Header(size, type) {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(size, 0);
  header.write(type, 4);
  return header;
}

describe('the API taken from the device', () => {
  it('removes only its own reverse for the moves, and puts it back after', async () => {
    const ran = [];
    const adb = (args) => ran.push(args.join(' '));
    await withoutReverse(18080, adb, async () => ran.push('moves'));
    expect(ran).toEqual(['reverse --remove tcp:18080', 'moves', 'reverse tcp:18080 tcp:18080']);
  });

  it('puts the reverse back when the moves fail', async () => {
    const ran = [];
    const adb = (args) => ran.push(args.join(' '));
    await expect(
      withoutReverse(18080, adb, async () => {
        throw new Error('pause failed');
      }),
    ).rejects.toThrow('pause failed');
    expect(ran).toEqual(['reverse --remove tcp:18080', 'reverse tcp:18080 tcp:18080']);
  });
});

describe('a membership change a check asks for', () => {
  const MEMBERSHIP = '01a1ae45-86aa-7b0a-b43c-1524b2b5e0ab';
  const ALONE = '02b2bf56-97bb-7c1b-a54d-2635c3c6f1bc';
  const changesFor = ({ alone, terms } = {}) => {
    const calls = [];
    const foundingBodies = [];
    const statements = [];
    let made = 0;
    let owners = 0;
    const asked = [];
    let refusing = false;
    const invited = [];
    const ownerNumbered =
      (n) =>
      async (path, options = {}) => {
        calls.push(`owner${n === 1 ? '' : `-${n}`} ${options.method ?? 'POST'} ${path}`);
        if (path === '/api/orgs' && options.method !== 'GET') {
          foundingBodies.push(options.body);
          if (refusing) {
            refusing = false;
            throw Object.assign(new Error('Too many new organisations'), { status: 429 });
          }
          return { organisation: { id: `org-${++made}` } };
        }
        if (path.endsWith('/roles')) {
          return {
            roles: [
              { id: 'r-owner', seededAs: 'owner' },
              { id: 'r-administrator', seededAs: 'administrator' },
              { id: 'r-member', seededAs: 'member' },
            ],
          };
        }
        if (path.endsWith('/members/invite')) {
          invited.push(options.body.roleId);
          return { invitation: { id: `inv-${made}` } };
        }
        if (path.endsWith('/members') && options.method === 'GET') {
          return {
            members: [
              { id: 'other', user: { email: 'owner@soirely.test' } },
              { id: MEMBERSHIP, user: { email: 'qa@soirely.test' } },
              { id: ALONE, user: { email: 'alone@soirely.test' } },
            ],
          };
        }
        return null;
      };
    const change = membershipChanges({
      email: 'qa@soirely.test',
      member: async (path) => calls.push(`member ${path}`),
      ownerOf: async ({ fresh }) => {
        asked.push(fresh);
        owners += 1;
        return ownerNumbered(owners);
      },
      sql: async (statement) => statements.push(statement),
      alone,
      ...(terms ? { terms } : {}),
    });
    const refuseNextCreate = () => {
      refusing = true;
    };
    return {
      change,
      calls,
      statements,
      invited,
      owners: () => owners,
      refuseNextCreate,
      asked,
      foundingBodies,
    };
  };

  it('makes the organisation and the batch account an administrator in it', async () => {
    const { change, calls, invited } = changesFor();
    expect(await change('join', 'Alpha Hall')).toEqual({
      membership: 'join',
      org: 'Alpha Hall',
      id: 'org-1',
    });
    expect(calls).toEqual([
      'owner POST /api/orgs',
      'owner GET /api/orgs/org-1/roles',
      'owner POST /api/orgs/org-1/members/invite',
      'member /api/invitations/inv-1/accept',
    ]);
    expect(invited).toEqual(['r-administrator']);
  });

  it('founds an organisation with the date of the Terms in force', async () => {
    const { change, calls, foundingBodies } = changesFor({
      terms: async () => ({ termsAccepted: '2027-01-15' }),
    });
    await change('join', 'Alpha Hall');
    expect(calls[0]).toBe('owner POST /api/orgs');
    expect(foundingBodies).toEqual([
      {
        name: 'Alpha Hall',
        countryCode: 'GB',
        timezone: 'Europe/London',
        termsAccepted: '2027-01-15',
      },
    ]);
  });

  it('registers one owner for every organisation in the batch', async () => {
    const { change, owners } = changesFor();
    await change('join', 'Alpha Hall');
    await change('join', 'Bravo');
    expect(owners()).toBe(1);
  });

  it('suspends and removes the batch account through the API as the owner', async () => {
    const { change, calls } = changesFor();
    await change('join', 'Alpha Hall');
    calls.length = 0;
    await change('suspend', 'Alpha Hall');
    await change('remove', 'Alpha Hall');
    expect(calls).toEqual([
      'owner GET /api/orgs/org-1/members',
      `owner POST /api/orgs/org-1/members/${MEMBERSHIP}/suspend`,
      'owner GET /api/orgs/org-1/members',
      `owner DELETE /api/orgs/org-1/members/${MEMBERSHIP}`,
    ]);
  });

  it("pauses through the database, the batch account's membership only", async () => {
    const { change, statements } = changesFor();
    await change('join', 'Alpha Hall');
    await change('pause', 'Alpha Hall');
    expect(statements).toEqual([domainPause(MEMBERSHIP, 'qa@soirely.test')]);
    expect(statements[0]).toContain(`WHERE id = '${MEMBERSHIP}'`);
    expect(statements[0]).toContain("suspension = 'domain_closed'");
  });

  it('deletes the organisation it made, and a name joined again is a new one', async () => {
    const { change, calls } = changesFor();
    await change('join', 'Alpha Hall');
    await change('pause', 'Alpha Hall');
    calls.length = 0;
    await change('join', 'Alpha Hall');
    expect(calls.slice(0, 2)).toEqual(['owner DELETE /api/orgs/org-1', 'owner POST /api/orgs']);
    await change('delete', 'Alpha Hall');
    await expect(change('suspend', 'Alpha Hall')).rejects.toThrow('was not joined in this batch');
  });

  it('hands over to a new owner once one may make no more organisations', async () => {
    const { change, calls, owners, refuseNextCreate, asked } = changesFor();
    await change('join', 'Alpha Hall');
    refuseNextCreate();
    await change('join', 'Bravo');
    expect(owners()).toBe(2);
    expect(asked).toEqual([false, true]);
    calls.length = 0;
    await change('suspend', 'Alpha Hall');
    await change('suspend', 'Bravo');
    expect(calls.filter((call) => call.includes('GET'))).toEqual([
      'owner GET /api/orgs/org-1/members',
      'owner-2 GET /api/orgs/org-2/members',
    ]);
  });

  it('clears every organisation the batch joined, and none twice', async () => {
    const { change, calls, owners } = changesFor();
    expect(await change('clear')).toEqual({ membership: 'clear' });
    expect(owners()).toBe(0);
    await change('join', 'Alpha Hall');
    await change('join', 'Bravo');
    await change('suspend', 'Alpha Hall');
    calls.length = 0;
    await change('clear');
    await change('clear');
    expect(calls).toEqual(['owner DELETE /api/orgs/org-1', 'owner DELETE /api/orgs/org-2']);
  });

  const aloneAccount = () => {
    const made = [];
    const alone = async () => {
      made.push(true);
      return {
        email: 'alone@soirely.test',
        password: 'alone-pass',
        session: async (path) => made.push(`alone ${path}`),
      };
    };
    return { alone, made };
  };

  it('joins a second account alone, an administrator rather than the owner, and hands it over', async () => {
    const { alone, made } = aloneAccount();
    const { change, calls, invited } = changesFor({ alone });
    expect(await change('alone', 'Alpha')).toEqual({
      membership: 'alone',
      org: 'Alpha',
      id: 'org-1',
      email: 'alone@soirely.test',
      password: 'alone-pass',
    });
    expect(invited).toEqual(['r-administrator']);
    expect(calls.some((call) => call.startsWith('member'))).toBe(false);
    expect(made).toEqual([true, 'alone /api/invitations/inv-1/accept']);
  });

  it('suspends, removes and deletes the second account, joined again before each', async () => {
    const { alone } = aloneAccount();
    const { change, calls } = changesFor({ alone });
    for (const what of ['suspend', 'remove', 'delete']) {
      await change('alone', 'Alpha');
      await change(what, 'Alpha');
    }
    expect(calls.filter((call) => !call.includes('GET') && !call.includes('invite'))).toEqual([
      'owner POST /api/orgs',
      `owner POST /api/orgs/org-1/members/${ALONE}/suspend`,
      'owner DELETE /api/orgs/org-1',
      'owner POST /api/orgs',
      `owner DELETE /api/orgs/org-2/members/${ALONE}`,
      'owner DELETE /api/orgs/org-2',
      'owner POST /api/orgs',
      'owner DELETE /api/orgs/org-3',
    ]);
  });

  it('asks for the second account once a batch, and again after it could not make one', async () => {
    let tries = 0;
    const alone = async () => {
      tries += 1;
      if (tries === 1) throw new Error('Too many sign-ups from this address');
      return { email: 'alone@soirely.test', password: 'p', session: async () => {} };
    };
    const { change } = changesFor({ alone });
    await expect(change('alone', 'Alpha')).rejects.toThrow(
      'no account in no organisation: Too many sign-ups from this address',
    );
    await change('alone', 'Alpha');
    await change('alone', 'Alpha');
    expect(tries).toBe(2);
  });

  it('says on the clear after it that the second account may be signed in, once', async () => {
    const { alone } = aloneAccount();
    const { change, calls } = changesFor({ alone });
    await change('alone', 'Alpha');
    calls.length = 0;
    expect(await change('clear')).toEqual({ membership: 'clear', away: true });
    expect(calls).toEqual(['owner DELETE /api/orgs/org-1']);
    expect(await change('clear')).toEqual({ membership: 'clear' });
  });

  it('refuses alone in a batch with no second account', async () => {
    const { change } = changesFor();
    await expect(change('alone', 'Alpha')).rejects.toThrow('no second account');
  });

  it('refuses a change it does not know, or one with no organisation', async () => {
    const { change } = changesFor();
    await expect(change('wipe', 'Alpha Hall')).rejects.toThrow('no membership change wipe');
    await expect(change('suspend', null)).rejects.toThrow('in which organisation?');
    await expect(change('remove', 'Nowhere')).rejects.toThrow('Nowhere was not joined');
  });

  it('writes no statement from an id or an address that is not one', () => {
    expect(() => domainPause("x'; DROP TABLE memberships; --", 'qa@soirely.test')).toThrow(
      'not a membership id',
    );
    expect(() => domainPause(MEMBERSHIP, "qa@x'; --")).toThrow('no domain');
  });
});

describe('the owner a batch makes organisations as', () => {
  const ownerWith = ({ kept, signIn = async () => {} }) => {
    const registered = [];
    const keptNow = [];
    const asOwner = (fresh) =>
      keptOwner({
        fresh,
        kept,
        signIn,
        register: async () => {
          registered.push(true);
          return { email: `owner-${registered.length}@soirely.test`, password: 'p' };
        },
        keep: (owner) => keptNow.push(owner.email),
      });
    return { asOwner, registered, keptNow };
  };
  const kept = { email: 'kept@soirely.test', password: 'p' };

  it('is the one an earlier batch registered, while it still signs in', async () => {
    const { asOwner, registered } = ownerWith({ kept });
    expect(await asOwner(false)).toBe(kept);
    expect(registered).toEqual([]);
  });

  it('is registered and kept when none was, or the kept one no longer signs in', async () => {
    const first = ownerWith({ kept: null });
    expect((await first.asOwner(false)).email).toBe('owner-1@soirely.test');
    expect(first.keptNow).toEqual(['owner-1@soirely.test']);
    const refused = Object.assign(new Error('refused'), { status: 401 });
    const gone = ownerWith({
      kept,
      signIn: async () => {
        throw refused;
      },
    });
    expect((await gone.asOwner(false)).email).toBe('owner-1@soirely.test');
  });

  it('is registered when the kept one signs in but is no longer usable', async () => {
    const unusable = ownerWith({ kept, signIn: async () => false });
    expect((await unusable.asOwner(false)).email).toBe('owner-1@soirely.test');
  });

  it('is a new one when the batch asks for fresh, and an unreachable API is no reason to register', async () => {
    const fresh = ownerWith({ kept });
    expect((await fresh.asOwner(true)).email).toBe('owner-1@soirely.test');
    const down = ownerWith({
      kept,
      signIn: async () => {
        throw new Error('fetch failed');
      },
    });
    await expect(down.asOwner(false)).rejects.toThrow('fetch failed');
    expect(down.registered).toEqual([]);
  });

  it('is no reason to register when the API refuses for any reason but a bad sign-in', async () => {
    for (const status of [429, 503]) {
      const refused = ownerWith({
        kept,
        signIn: async () => {
          throw Object.assign(new Error(`answered ${status}`), { status });
        },
      });
      await expect(refused.asOwner(false)).rejects.toThrow(`answered ${status}`);
      expect(refused.registered).toEqual([]);
      expect(refused.keptNow).toEqual([]);
    }
  });
});

describe('driverStartupMs', () => {
  const host = { ssh: 'me@laptop' };

  it('gives the iOS driver five minutes on a loaded Mac', () => {
    expect(IOS_DRIVER_STARTUP_MS).toBe(5 * 60_000);
    expect(driverStartupMs(false, null, {})).toBe(IOS_DRIVER_STARTUP_MS);
  });

  it("gives an emulator on another computer two minutes, and a local one Maestro's own", () => {
    expect(REMOTE_DRIVER_STARTUP_MS).toBe(2 * 60_000);
    expect(driverStartupMs(true, host, {})).toBe(REMOTE_DRIVER_STARTUP_MS);
    expect(driverStartupMs(true, null, {})).toBe(0);
  });

  it('keeps what the tester set, on either platform', () => {
    const env = { MAESTRO_DRIVER_STARTUP_TIMEOUT: '600000' };
    expect(driverStartupMs(false, null, env)).toBe(600_000);
    expect(driverStartupMs(true, host, env)).toBe(600_000);
  });
});

describe('maestroBudgetMs', () => {
  it("adds the driver's start to the run's budget", () => {
    expect(maestroBudgetMs(1, IOS_DRIVER_STARTUP_MS)).toBe(runBudgetMs(1) + IOS_DRIVER_STARTUP_MS);
    expect(maestroBudgetMs(3, 0)).toBe(runBudgetMs(3));
  });
});

describe('clearDriver', () => {
  it('stops what an earlier run left on the iPhone before a run alone', async () => {
    const calls = [];
    await clearDriver(false, 'SIM-1', { stop: (...call) => calls.push(call) });
    expect(calls).toEqual([['SIM-1', false, { leftOver: true }]]);
  });

  it('leaves Android alone', async () => {
    const calls = [];
    await clearDriver(true, 'emulator-5554', { stop: (...call) => calls.push(call) });
    expect(calls).toEqual([]);
  });
});

describe('maestroDriverEnv', () => {
  const host = { ssh: 'me@laptop' };

  it('tells Maestro the time driverStartupMs gives', () => {
    expect(maestroDriverEnv(false, null, {})).toEqual({ MAESTRO_DRIVER_STARTUP_TIMEOUT: '300000' });
    expect(maestroDriverEnv(true, host, {})).toEqual({ MAESTRO_DRIVER_STARTUP_TIMEOUT: '120000' });
  });

  it('keeps what the caller set, and leaves a local emulator to Maestro', () => {
    const env = { MAESTRO_DRIVER_STARTUP_TIMEOUT: '600000' };
    expect(maestroDriverEnv(false, null, env)).toEqual({});
    expect(maestroDriverEnv(true, host, env)).toEqual({});
    expect(maestroDriverEnv(true, null, {})).toEqual({});
  });
});

describe('maestroTooOld', () => {
  it('refuses a version below the minimum, by number and not by text', () => {
    expect(maestroTooOld('2.8.0', '2.11.0')).toBe(true);
    expect(maestroTooOld('1.40.3', '2.11.0')).toBe(true);
    expect(maestroTooOld('2.10.9', '2.11.0')).toBe(true);
  });

  it('takes the minimum and anything above it', () => {
    expect(maestroTooOld('2.11.0', '2.11.0')).toBe(false);
    expect(maestroTooOld('2.11.1', '2.11.0')).toBe(false);
    expect(maestroTooOld('3.0.0', '2.11.0')).toBe(false);
  });

  it('reads the version past a notice Maestro prints first', () => {
    expect(maestroVersion('A new version is available\n2.11.0\n')).toEqual([2, 11, 0]);
  });

  it('refuses an answer with no version in it', () => {
    expect(maestroTooOld(null)).toBe(true);
    expect(maestroTooOld('')).toBe(true);
  });

  it('holds the current minimum', () => {
    expect(maestroTooOld(MAESTRO_MINIMUM)).toBe(false);
  });
});

describe('waitForBoot', () => {
  const pause = async () => {};

  it('fails on the first pass after the emulator stops, with the reason', async () => {
    let passes = 0;
    const gone = () => (++passes > 2 ? 'the unit stopped' : null);
    await expect(
      waitForBoot({ name: 'qa_pixel', booted: () => false, gone, pause }),
    ).rejects.toThrow('qa_pixel: the unit stopped');
    expect(passes).toBe(3);
  });

  it('returns once the device reports booted while the emulator runs', async () => {
    let passes = 0;
    const booted = () => ++passes === 5;
    await waitForBoot({ name: 'qa_pixel', booted, gone: () => null, pause });
    expect(passes).toBe(5);
  });

  it.each([
    ['a local emulator', null, 180, 3],
    ['one on another computer', { ssh: 'me@laptop' }, 360, 6],
  ])('gives %s its own wait, and names it', async (_, host, passes, minutes) => {
    let pauses = 0;
    await expect(
      waitForBoot({
        name: 'qa_pixel',
        booted: () => false,
        gone: () => null,
        pause: async () => void pauses++,
        tries: bootTries(host),
      }),
    ).rejects.toThrow(`qa_pixel did not boot within ${minutes} minutes`);
    expect(pauses).toBe(passes);
  });

  it('names an unauthorized device and the adb-key step, not a boot timeout', async () => {
    let passes = 0;
    const unauthorized = () => (++passes, 'emulator-5578');
    const waiting = waitForBoot({
      name: 'Soirely_QA4_Tablet',
      booted: () => false,
      gone: () => null,
      pause,
      unauthorized,
    });
    await expect(waiting).rejects.toThrow(
      'Soirely_QA4_Tablet: adb here sees emulator-5578 as unauthorized',
    );
    await expect(waiting).rejects.toThrow('machines.md, An emulator on another computer, step 2');
    expect(passes).toBe(30);
  });

  it('still boots a device that was unauthorized only for a while', async () => {
    let passes = 0;
    const unauthorized = () => (++passes < 29 ? 'emulator-5578' : null);
    const booted = () => passes === 40;
    await waitForBoot({ name: 'qa_pixel', booted, gone: () => null, pause, unauthorized });
    expect(passes).toBe(40);
  });

  it('counts unauthorized passes in a row, so a device that flaps still boots', async () => {
    let passes = 0;
    const unauthorized = () => (++passes === 16 || passes > 31 ? null : 'emulator-5578');
    const booted = () => passes === 35;
    await waitForBoot({ name: 'qa_pixel', booted, gone: () => null, pause, unauthorized });
    expect(passes).toBe(35);
  });
});

describe('emulatorJournalArgs', () => {
  it('reads only the journal lines since this boot started', () => {
    expect(emulatorJournalArgs('soirely-qa-emulator', 1762500000)).toEqual([
      '--user',
      '-u',
      'soirely-qa-emulator',
      '--since=@1762500000',
      '-n',
      '20',
      '--no-pager',
    ]);
  });
});

describe('emulatorUnitGone', () => {
  const journal = () => 'emulator: core dumped';

  it('keeps waiting while the unit is active or activating', () => {
    expect(emulatorUnitGone('soirely-qa-emulator', 'active', journal)).toBeNull();
    expect(emulatorUnitGone('soirely-qa-emulator', 'activating', journal)).toBeNull();
  });

  it('names the unit and prints its journal once it has failed or been collected', () => {
    expect(emulatorUnitGone('soirely-qa-emulator', 'failed', journal)).toBe(
      'the emulator unit soirely-qa-emulator stopped (failed) before it booted:\nemulator: core dumped',
    );
    expect(emulatorUnitGone('soirely-qa-emulator', '', journal)).toContain('stopped (gone)');
  });
});

describe('missingCmdlineTools', () => {
  const message = missingCmdlineTools({
    sdk: '/sdk',
    avdmanager: '/sdk/cmdline-tools/latest/bin/avdmanager',
  });

  it('names the avdmanager path setup expected', () => {
    expect(message).toContain('/sdk/cmdline-tools/latest/bin/avdmanager');
  });

  it('gives both ways to install the tools and says to run setup again', () => {
    expect(message).toContain('Android SDK Command-line Tools (latest)');
    expect(message).toContain('/sdk/cmdline-tools/latest/bin');
    expect(message).toContain('developer.android.com/studio#command-tools');
    expect(message).toContain('run `node scripts/qa-env.mjs setup` again');
  });
});

describe('madeAccount', () => {
  it('reads the account qa-account printed', () => {
    expect(madeAccount({ status: 0, stdout: '{"email":"a@b.c"}\n', stderr: '' })).toEqual({
      email: 'a@b.c',
    });
  });

  it('names the call and status qa-account failed on', () => {
    expect(() =>
      madeAccount({
        status: 1,
        stdout: '',
        stderr: '\n✗ /api/auth/register answered 429: Too Many Requests\n',
      }),
    ).toThrow('/api/auth/register answered 429');
  });

  it('says why when qa-account never ran', () => {
    expect(() =>
      madeAccount({ status: null, error: new Error('spawnSync node ENOENT'), stderr: null }),
    ).toThrow('spawnSync node ENOENT');
    expect(() => madeAccount({ status: null, signal: 'SIGKILL', stderr: '' })).toThrow(
      'killed by SIGKILL',
    );
  });

  it('falls back to the exit status when qa-account said nothing', () => {
    expect(() => madeAccount({ status: 2, stdout: '', stderr: '' })).toThrow('exited 2');
  });
});

describe('setUpLocalEmulators', () => {
  it("raises an existing AVD's RAM when avdmanager is missing", () => {
    const home = mkdtempSync(join(tmpdir(), 'avd-'));
    mkdirSync(join(home, 'Soirely_QA_Phone.avd'));
    writeFileSync(join(home, 'Soirely_QA_Phone.avd/config.ini'), 'hw.ramSize=2048\n');
    const tools = {
      sdk: join(home, 'sdk'),
      avdmanager: join(home, 'sdk/cmdline-tools/latest/bin/avdmanager'),
      vars: { ANDROID_AVD_HOME: home },
      env: {},
    };
    const phone = { name: 'Soirely_QA_Phone', device: 'pixel_8', ramMb: 4096 };
    const tablet = { name: 'Soirely_QA_Tablet', device: 'pixel_tablet', ramMb: 4096 };

    const printed = [];
    const log = vi
      .spyOn(console, 'log')
      .mockImplementation((...args) => printed.push(args.join(' ')));
    try {
      setUpLocalEmulators(tools, [phone, tablet], ['Soirely_QA_Phone']);
    } finally {
      log.mockRestore();
    }

    expect(printed).toContain(missingCmdlineTools(tools));
    expect(printed.filter((line) => line.includes('Soirely_QA_Tablet'))).toEqual([]);
    expect(readFileSync(join(home, 'Soirely_QA_Phone.avd/config.ini'), 'utf8')).toBe(
      'hw.ramSize=4096\n',
    );
    expect(existsSync(join(home, 'Soirely_QA_Tablet.avd'))).toBe(false);
  });
  it('makes an AVD that names its own image only once the image is installed', () => {
    const home = mkdtempSync(join(tmpdir(), 'avd-'));
    const tools = {
      sdk: join(home, 'sdk'),
      avdmanager: join(home, 'sdk/cmdline-tools/latest/bin/avdmanager'),
      vars: { ANDROID_AVD_HOME: home },
      env: {},
    };
    const image = 'system-images;android-30;google_apis;arm64-v8a';
    const printed = [];
    const log = vi
      .spyOn(console, 'log')
      .mockImplementation((...args) => printed.push(args.join(' ')));
    try {
      setUpLocalEmulators(tools, [{ ...API30_EMULATOR, image }], []);
    } finally {
      log.mockRestore();
    }
    expect(printed).toContain(
      `  Soirely_QA_Phone_API30: not made, ${image} is not installed: sdkmanager "${image}"`,
    );
  });
});

describe('withAvdRam', () => {
  it('raises a lower hw.ramSize', () => {
    expect(withAvdRam('a=1\nhw.ramSize=2048\nb=2\n', 4096)).toBe('a=1\nhw.ramSize=4096\nb=2\n');
  });

  it('leaves an equal or higher one alone', () => {
    expect(withAvdRam('hw.ramSize=4096\n', 4096)).toBe('hw.ramSize=4096\n');
    expect(withAvdRam('hw.ramSize=8192\n', 4096)).toBe('hw.ramSize=8192\n');
  });

  it('adds the line when the config has none', () => {
    expect(withAvdRam('a=1', 4096)).toBe('a=1\nhw.ramSize=4096\n');
  });
});

describe('staleInContainer', () => {
  const a = 'a'.repeat(64);
  const b = 'b'.repeat(64);
  const host = new Map([
    ['src/Enum/ErrorCode.php', a],
    ['tests/Double/ScriptedMenuPicks.php', b],
  ]);

  it('finds nothing when the container serves the host bytes', () => {
    const output = `${a}  src/Enum/ErrorCode.php\n${b}  tests/Double/ScriptedMenuPicks.php\n`;
    expect(staleInContainer(host, output)).toEqual([]);
  });

  it('names a file served with other bytes', () => {
    const output = `${a}  src/Enum/ErrorCode.php\n${a}  tests/Double/ScriptedMenuPicks.php\n`;
    expect(staleInContainer(host, output)).toEqual(['tests/Double/ScriptedMenuPicks.php']);
  });

  it('names a file the container did not hash at all', () => {
    expect(staleInContainer(host, `${a}  ./src/Enum/ErrorCode.php\n`)).toEqual([
      'tests/Double/ScriptedMenuPicks.php',
    ]);
  });
});

describe('execOutput', () => {
  it('takes an exit code the caller accepts', () => {
    expect(execOutput({ status: 123, stdout: 'x\n', stderr: '' }, 'exec', [0, 123])).toBe('x\n');
    expect(() => execOutput({ status: 123, stdout: '', stderr: '' }, 'exec')).toThrow(/exited 123/);
  });

  it('returns the stdout of an exec that succeeded', () => {
    expect(execOutput({ status: 0, stdout: 'ok\n', stderr: '' }, 'exec')).toBe('ok\n');
  });

  it('throws with the stderr when the exec failed, rather than reading empty stdout', () => {
    expect(() =>
      execOutput({ status: 1, stdout: '', stderr: 'service "api" is not running\n' }, 'exec api'),
    ).toThrow('exec api exited 1: service "api" is not running');
  });

  it('throws when docker could not be spawned', () => {
    expect(() =>
      execOutput({ status: null, error: new Error('spawn docker ENOENT') }, 'exec api'),
    ).toThrow('exec api: spawn docker ENOENT');
  });
});

describe("a Maestro run's debug logs", () => {
  const run = () => {
    const out = mkdtempSync(join(tmpdir(), 'maestro-logs-'));
    const write = (under, text, at) => {
      mkdirSync(join(out, under), { recursive: true });
      const path = join(out, under, 'maestro.log');
      writeFileSync(path, text);
      if (at) utimesSync(path, at / 1000, at / 1000);
      return path;
    };
    const evidence = join(out, '.maestro/tests/2026-11-17_044334/screenshot-1.png');
    const log = write('.maestro/tests/2026-11-17_044334', 'run log', Date.now() - 1000);
    const batch = write('_batch/logs', 'batch log', Date.now());
    writeFileSync(evidence, 'png');
    writeFileSync(join(out, '.maestro/tests/2026-11-17_044334/commands.json'), '[]');
    return { out, log, batch, evidence };
  };

  it('are deleted after a run that passed, both copies, and the evidence stays', () => {
    const { out, log, batch, evidence } = run();
    trimMaestroLogs(out, { failed: false });
    expect([existsSync(log), existsSync(batch), existsSync(evidence)]).toEqual([
      false,
      false,
      true,
    ]);
    expect(existsSync(join(out, '.maestro/tests/2026-11-17_044334/commands.json'))).toBe(true);
  });

  it('keep one copy after a run that failed, the newest', () => {
    const { out, log, batch } = run();
    trimMaestroLogs(out, { failed: true });
    expect([existsSync(log), readFileSync(batch, 'utf8')]).toEqual([false, 'batch log']);
  });

  it("keep a failed run's last 5 MB", () => {
    const { out, batch } = run();
    writeFileSync(
      batch,
      Buffer.concat([Buffer.alloc(100, 'a'), Buffer.alloc(KEPT_LOG_BYTES, 'z')]),
    );
    trimMaestroLogs(out, { failed: true });
    const kept = readFileSync(batch);
    expect([kept.length, kept.includes('a')]).toEqual([KEPT_LOG_BYTES, false]);
  });

  it("leave an earlier run's kept log to that run", () => {
    const { out, log, batch } = run();
    trimMaestroLogs(out, { since: Date.now() - 500, failed: false });
    expect([existsSync(log), existsSync(batch)]).toEqual([true, false]);
  });

  const DEVICE_LOGS = [
    'device-simulator.log',
    'device-logcat.txt',
    'device-xctest.log',
    'xctest_runner_2026-11-17_044334.log',
  ];
  const withDeviceLogs = (out, under, at) =>
    DEVICE_LOGS.map((name) => {
      const path = join(out, under, name);
      writeFileSync(path, name);
      utimesSync(path, at / 1000, at / 1000);
      return path;
    });

  it("delete the device's logs after a run that passed, every copy, and the evidence stays", () => {
    const { out, evidence } = run();
    const logs = [
      ...withDeviceLogs(out, '.maestro/tests/2026-11-17_044334', Date.now() - 1000),
      ...withDeviceLogs(out, '_batch/logs', Date.now()),
    ];
    trimMaestroLogs(out, { failed: false });
    expect(logs.filter(existsSync)).toEqual([]);
    expect(existsSync(evidence)).toBe(true);
  });

  it("keep the newest of each of the device's logs after a run that failed", () => {
    const { out } = run();
    const older = withDeviceLogs(out, '.maestro/tests/2026-11-17_044334', Date.now() - 1000);
    const newer = withDeviceLogs(out, '_batch/logs', Date.now());
    trimMaestroLogs(out, { failed: true });
    expect([older.filter(existsSync), newer.filter(existsSync)]).toEqual([[], newer]);
  });

  it("cut a failed run's device log to its last 5 MB", () => {
    const { out } = run();
    const [simulator] = withDeviceLogs(out, '_batch/logs', Date.now());
    writeFileSync(
      simulator,
      Buffer.concat([Buffer.alloc(100, 'a'), Buffer.alloc(KEPT_LOG_BYTES, 'z')]),
    );
    trimMaestroLogs(out, { failed: true });
    const kept = readFileSync(simulator);
    expect([kept.length, kept.includes('a')]).toEqual([KEPT_LOG_BYTES, false]);
  });

  it('ask nothing of a run that left no folder', () => {
    expect(() => trimMaestroLogs(join(tmpdir(), 'no-such-maestro-run'))).not.toThrow();
  });
});

describe('a batch folder', () => {
  it('keeps the last run of the same name beside the new one', () => {
    const root = mkdtempSync(join(tmpdir(), 'qa-batch-'));
    mkdirSync(join(root, '.qa/shots'), { recursive: true });
    writeFileSync(join(root, '.qa/shots/first.png'), '');

    const out = freshBatchDir(root, 'shots');

    expect(out).toBe(join(root, '.qa/shots'));
    expect(readdirSync(out)).toEqual([]);
    expect(readdirSync(join(root, '.qa/shots.previous'))).toEqual(['first.png']);
  });

  it('keeps only one run back', () => {
    const root = mkdtempSync(join(tmpdir(), 'qa-batch-'));
    mkdirSync(join(root, '.qa/shots.previous'), { recursive: true });
    writeFileSync(join(root, '.qa/shots.previous/oldest.png'), '');
    mkdirSync(join(root, '.qa/shots'));
    writeFileSync(join(root, '.qa/shots/second.png'), '');

    freshBatchDir(root, 'shots');

    expect(readdirSync(join(root, '.qa/shots.previous'))).toEqual(['second.png']);
  });
});

describe('push', () => {
  const sent = (messages, path = '/expo/--/api/v2/push/send') => ({
    request: { method: 'POST', path, body: JSON.stringify(messages) },
  });

  it('reads the product messages from Smocker newest first, skipping other mocks', () => {
    const history = [
      sent([{ title: 'first' }]),
      { request: { method: 'GET', path: '/nominatim/search', body: '' } },
      sent([{ title: 'second' }, { title: 'third' }]),
    ];
    expect(expoPushes(history).map(({ title }) => title)).toEqual(['third', 'second', 'first']);
  });

  it('finds no push in a history of other mocks', () => {
    const history = [
      { request: { method: 'GET', path: '/nominatim/search', body: '' } },
      { request: { method: 'POST', path: '/twilio/messages', body: '{}' } },
    ];
    expect(expoPushes(history)).toEqual([]);
  });

  it('takes a body Smocker already parsed', () => {
    const history = [
      { request: { method: 'POST', path: '/expo/--/api/v2/push/send', body: [{ title: 'a' }] } },
    ];
    expect(expoPushes(history)).toEqual([{ title: 'a' }]);
  });

  it('builds the APNs payload Expo would, with the data where expo-notifications reads it', () => {
    expect(
      apnsPayload({
        to: 'ExponentPushToken[x]',
        title: 'Your shift changed',
        body: 'Now 18:00',
        data: { place: '/shifts', recipient: 'u1' },
        threadId: 'shift-1',
        interruptionLevel: 'time-sensitive',
      }),
    ).toEqual({
      aps: {
        alert: { title: 'Your shift changed', body: 'Now 18:00' },
        'thread-id': 'shift-1',
        'interruption-level': 'time-sensitive',
      },
      body: { place: '/shifts', recipient: 'u1' },
    });
  });

  it('leaves out what the product did not set', () => {
    expect(apnsPayload({ title: 't', body: 'b' })).toEqual({
      aps: { alert: { title: 't', body: 'b' } },
      body: {},
    });
  });

  it('sends the newest unless a number picks another', () => {
    expect(pushPick(['--ipad'])).toBe(1);
    expect(pushPick(['3', '--se'])).toBe(3);
    expect(pushPick(['0'])).toBe(1);
  });
});

describe('withoutRunMark', () => {
  it('drops the run mark and keeps the rest', () => {
    expect(withoutRunMark({ PATH: '/bin', SQ_RUN_DIR: '/tmp/run' })).toEqual({ PATH: '/bin' });
  });

  it('starts the bundler without the run mark the process carries', () => {
    const options = serveSpawnOptions(
      '/repo',
      { PORT: '8081' },
      { PATH: '/bin', SQ_RUN_DIR: '/tmp/run' },
      7,
    );
    expect(options.env).toEqual({ PATH: '/bin', PORT: '8081' });
    expect(options.detached).toBe(true);
  });

  it('points the bundler output at the log, never at the terminal', () => {
    const options = bundlerSpawnOptions('/repo', { PORT: '8081' }, 7);
    expect(options.stdio).toEqual(['ignore', 7, 7]);
    expect(options.detached).toBe(true);
    expect(options.env).toEqual({ PORT: '8081' });
  });
});

describe('talkback', () => {
  const emu = (x, y, down) => ({
    emu: ['event', 'mouse', String(x), String(y), '0', down ? '1' : '0'],
  });

  const downAt = (steps) => steps[0].emu.slice(2, 4).map(Number);

  it('holds a touch, nudged and back, so TalkBack 17 explores it', () => {
    expect(talkbackSteps('touch', { x: 100, y: 200 })).toEqual([
      emu(100, 200, true),
      { wait: 100 },
      emu(98, 200, true),
      { wait: 100 },
      emu(100, 200, true),
      { wait: TALKBACK_HOLD_MS },
      emu(100, 200, false),
    ]);
    expect(talkbackSteps('touch', { x: 0, y: 5 })[2]).toEqual(emu(2, 5, true));
  });

  it('sends an upright tablet touch in the console landscape frame (sc-141232)', () => {
    expect(
      downAt(
        talkbackSteps('touch', { x: 100, y: 200, width: 1600, height: 2560, consoleRotation: 1 }),
      ),
    ).toEqual([2360, 100]);
  });

  it('sends the touch the other way round when the tablet is upright at rotation 3', () => {
    expect(
      downAt(
        talkbackSteps('touch', { x: 100, y: 200, width: 1600, height: 2560, consoleRotation: 3 }),
      ),
    ).toEqual([200, 1500]);
  });

  describe('the console point for a screenshot point, as the device reports itself', () => {
    const device = (panel, rotation) => ({
      wmSize: `Physical size: ${panel}`,
      dumpsysInput: [
        '      Viewport INTERNAL: displayId=-1, uniqueId=, orientation=0, isActive=[0]',
        `      Viewport INTERNAL: displayId=0, uniqueId=local:1, orientation=${rotation}, isActive=[1]`,
      ].join('\n'),
    });
    const sent = (panel, rotation, x, y) =>
      downAt(talkbackPlan('touch', [String(x), String(y)], device(panel, rotation)));

    // Measured on Soirely_QA_Tablet (1600x2560) on tolu-mac, each focusing the button drawn there.
    it.each([
      [1, 188, 338, 1262, 188],
      [1, 2370, 338, 1262, 2370],
      [1, 1280, 920, 680, 1280],
      [1, 188, 1500, 100, 188],
      [1, 2370, 1500, 100, 2370],
      [3, 188, 338, 338, 2372],
      [3, 2370, 338, 338, 190],
      [3, 1280, 920, 920, 1280],
      [3, 188, 1500, 1500, 2372],
      [3, 2370, 1500, 1500, 190],
      [0, 188, 338, 188, 338],
      [0, 1410, 2460, 1410, 2460],
    ])('a portrait-native tablet at rotation %i sends %i,%i as %i,%i', (rotation, x, y, cx, cy) => {
      expect(sent('1600x2560', rotation, x, y)).toEqual([cx, cy]);
    });

    it('turns a landscape-native tablet held upright, either way, and not when it lies flat', () => {
      expect(sent('2560x1600', 1, 100, 200)).toEqual([2360, 100]);
      expect(sent('2560x1600', 3, 100, 200)).toEqual([200, 1500]);
      expect(sent('2560x1600', 0, 100, 200)).toEqual([100, 200]);
    });

    it('turns a phone on its side, either way, and not when it stands upright (sc-197531)', () => {
      expect(sent('1080x2400', 1, 100, 200)).toEqual([880, 100]);
      expect(sent('1080x2400', 3, 100, 200)).toEqual([200, 2300]);
      expect(sent('1080x2400', 0, 100, 200)).toEqual([100, 200]);
    });
  });

  it('decides the console rotation from the panel and the surface rotation', () => {
    const tablet = 'Physical size: 2560x1600';
    const phone = 'Physical size: 1080x2400';
    expect(talkbackConsoleRotation(tablet, 1)).toBe(1);
    expect(talkbackConsoleRotation(tablet, 3)).toBe(3);
    expect(talkbackConsoleRotation(tablet, 0)).toBe(0);
    expect(talkbackConsoleRotation(phone, 0)).toBe(0);
    expect(talkbackConsoleRotation(phone, 1)).toBe(1);
    expect(talkbackConsoleRotation(phone, 3)).toBe(3);
    expect(talkbackConsoleRotation('Physical size: 1600x2560', 1)).toBe(1);
    expect(talkbackConsoleRotation('Physical size: 1600x2560', 3)).toBe(3);
    expect(talkbackConsoleRotation('Physical size: 1600x2560', 0)).toBe(0);
    expect(talkbackConsoleRotation(null, 1)).toBe(0);
  });

  it('swipes next down the console frame on an upright tablet', () => {
    const next = talkbackSteps('next', { width: 1600, height: 2560, consoleRotation: 1 });
    expect(next[0]).toEqual(emu(2560 - 1280, 320, true));
    expect(next.at(-1)).toEqual(emu(2560 - 1280, 1280, false));
  });

  it('asks for the point a touch needs', () => {
    expect(() => talkbackSteps('touch', {})).toThrow(/talkback touch <x> <y>/);
  });

  it('double-taps twice, quickly, at the middle', () => {
    const steps = talkbackSteps('double-tap', { width: 1000, height: 2000 });
    expect(steps.map((s) => s.emu?.slice(2, 3).concat(s.emu.slice(5)) ?? 'wait')).toEqual([
      ['500', '1'],
      ['500', '0'],
      'wait',
      ['500', '1'],
      ['500', '0'],
    ]);
  });

  it('swipes right for next and left for prev, on the middle row', () => {
    const next = talkbackSteps('next', { width: 1000, height: 2000 });
    expect(next[0]).toEqual(emu(200, 1000, true));
    expect(next.at(-1)).toEqual(emu(800, 1000, false));
    expect(next.slice(0, -1).every((s) => s.emu[5] === '1')).toBe(true);
    const prev = talkbackSteps('prev', { width: 1000, height: 2000 });
    expect(prev[0]).toEqual(emu(800, 1000, true));
    expect(prev.at(-1)).toEqual(emu(200, 1000, false));
  });

  it('sends every event down one console connection, after auth', async () => {
    const net = await import('node:net');
    const received = [];
    let connections = 0;
    const server = net.createServer((socket) => {
      connections += 1;
      let pending = '';
      socket.write('Android Console\r\nOK\r\n');
      socket.on('data', (chunk) => {
        pending += chunk;
        const lines = pending.split('\n');
        pending = lines.pop();
        for (const line of lines) {
          received.push(line);
          socket.write('OK\r\n');
        }
      });
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    try {
      await sendConsoleSteps({
        port: server.address().port,
        token: 'secret',
        steps: talkbackSteps('double-tap', { width: 1000, height: 2000 }),
      });
    } finally {
      server.close();
    }
    expect(connections).toBe(1);
    expect(received).toEqual([
      'auth secret',
      'event mouse 500 1000 0 1',
      'event mouse 500 1000 0 0',
      'event mouse 500 1000 0 1',
      'event mouse 500 1000 0 0',
    ]);
  });

  async function withConsole(onConnect, run) {
    const net = await import('node:net');
    const server = net.createServer(onConnect);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    try {
      return await run(server.address().port);
    } finally {
      server.close();
    }
  }

  it('rejects a wrong token', async () => {
    await withConsole(
      (socket) => {
        socket.write('Android Console\r\nOK\r\n');
        socket.on('data', () => socket.write('KO: authentication token does not match\r\n'));
      },
      (port) =>
        expect(
          sendConsoleSteps({ port, token: 'wrong', steps: talkbackSteps('double-tap', {}) }),
        ).rejects.toThrow(/refused: KO: authentication token/),
    );
  });

  it('rejects when the console drops the connection part way', async () => {
    await withConsole(
      (socket) => {
        socket.write('Android Console\r\nOK\r\n');
        socket.once('data', () => socket.end());
      },
      (port) =>
        expect(
          sendConsoleSteps({ port, token: 's', steps: talkbackSteps('double-tap', {}) }),
        ).rejects.toThrow(/closed before every event/),
    );
  });

  it('rejects a console that never answers', async () => {
    await withConsole(
      (socket) => socket.write('Android Console\r\nOK\r\n'),
      (port) =>
        expect(
          sendConsoleSteps({
            port,
            token: 's',
            steps: talkbackSteps('double-tap', {}),
            replyTimeoutMs: 100,
          }),
        ).rejects.toThrow(/did not answer/),
    );
  });

  it('refuses a command it does not know', () => {
    expect(() => talkbackSteps('shake')).toThrow(/touch <x> <y>/);
  });

  it('reads what was spoken from logcat', () => {
    const log = [
      '12-03 10:00:00.1 123 123 I TalkBack: other line',
      '12-03 10:00:00.2 123 123 I FeedbackItem: Speaking fragment text=Time zone, Europe/London queueMode=1',
      '12-03 10:00:00.3 123 123 I FeedbackItem: Speaking fragment text=Button',
    ].join('\n');
    expect(talkbackSaid(log)).toEqual(['Time zone, Europe/London', 'Button']);
    const seventeen =
      '12-20 17:18:26.761 9870 9870 V talkback: SpeechControllerImpl: Speaking fragment text="Bottom left. Button", utteranceId=talkback_66, TtsSpan=null';
    expect(talkbackSaid(seventeen)).toEqual(['Bottom left. Button']);
    expect(talkbackSaid('nothing here')).toEqual([]);
  });

  it('omits an unquoted null entry but keeps a spoken "null"', () => {
    const log = [
      'I/talkback: Speaking fragment text="None of the 2", utteranceId=talkback_6, TtsSpan=null, locale=en_US, event=null',
      'I/talkback: Speaking fragment text=null, utteranceId=talkback_6, TtsSpan=null, locale=null, event=null',
      'I/talkback: Speaking fragment text="Add an email, or a phone", utteranceId=talkback_6, TtsSpan=null, locale=null',
      'I/talkback: Speaking fragment text="null", utteranceId=talkback_7, TtsSpan=null, locale=null',
      'I/talkback: Speaking fragment text="Null and void", utteranceId=talkback_8, TtsSpan=null, locale=null',
    ].join('\n');
    expect(talkbackSaid(log)).toEqual([
      'None of the 2',
      'Add an email, or a phone',
      'null',
      'Null and void',
    ]);
  });

  it('gives nothing for a log of only null entries', () => {
    const log = [
      'text=null, utteranceId=talkback_1, TtsSpan=null, locale=null',
      'text=null, utteranceId=talkback_2, TtsSpan=null, locale=null',
    ]
      .map((l) => `V/talkback: Speaking fragment ${l}`)
      .join('\n');
    expect(talkbackSaid(log)).toEqual([]);
  });

  it('replays an excerpt of the sc-204984 log: both spoken lines in order, no null', () => {
    const log = [
      'text="None of the 2 can be told yet", utteranceId=talkback_20, TtsSpan=null, locale=en_US',
      'text=null, utteranceId=talkback_20, TtsSpan=null, locale=null',
      'text="Add an email address or a phone number first, or mark them as told in person.", utteranceId=talkback_20, TtsSpan=null',
    ]
      .map((l) => `V/talkback: SpeechControllerImpl( 1171): Speaking fragment ${l}`)
      .join('\n');
    expect(talkbackSaid(log)).toEqual([
      'None of the 2 can be told yet',
      'Add an email address or a phone number first, or mark them as told in person.',
    ]);
  });
});

describe('serviceStatement', () => {
  const event = '11111111-1111-4111-8111-111111111111';
  const other = '22222222-2222-4222-8222-222222222222';

  it('names each change by its event', () => {
    expect(serviceStatement({ change: 'draft', event })).toContain(`WHERE id = '${event}'`);
    expect(serviceStatement({ change: 'fire', event, course: other, table: other })).toContain(
      `'table:${other}'`,
    );
  });

  it('refuses a change it does not know, an event that is not an id and a fire without its ids', () => {
    expect(() => serviceStatement({ change: 'drop', event })).toThrow('no service change drop');
    expect(() => serviceStatement({ change: 'reset', event: "x'; --" })).toThrow('whose service');
    expect(() => serviceStatement({ change: 'fire', event })).toThrow('fire which course');
    expect(() => serviceStatement({ change: 'toserve', event, guest: "x'; --" })).toThrow(
      'whose plate',
    );
  });

  it("puts one guest's plates back to To serve at that event (sc-126043)", () => {
    expect(serviceStatement({ change: 'toserve', event, guest: other })).toBe(
      `UPDATE service_plates SET stage = 'toServe', tray_id = NULL, marks = '[]', marked_at = '{}', to_follow = '[]' WHERE event_id = '${event}' AND guest_id = '${other}'`,
    );
  });
});

describe('deliveredReport', () => {
  it('is the shape the webhook controller reads: object, entry, changes, statuses (sc-99215)', () => {
    expect(JSON.parse(deliveredReport('wamid.x.1'))).toEqual({
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'development',
          changes: [
            { field: 'messages', value: { statuses: [{ id: 'wamid.x.1', status: 'delivered' }] } },
          ],
        },
      ],
    });
  });
});

describe('snsPost', () => {
  it("is signed as SNS signs, with the key a local stack's API trusts (sc-218916)", () => {
    const pem = (name) =>
      readFileSync(new URL(`../services/api/config/sns-stand-in/${name}.pem`, import.meta.url));
    const post = JSON.parse(snsPost({ eventType: 'Delivery' }, 'mail-events', pem('key')));
    const signed = ['Message', 'MessageId', 'Timestamp', 'TopicArn', 'Type']
      .map((name) => `${name}\n${post[name]}\n`)
      .join('');

    expect(post.TopicArn).toBe('arn:aws:sns:eu-west-1:000000000000:mail-events');
    expect(
      createVerify('RSA-SHA256')
        .update(signed)
        .verify(pem('certificate'), post.Signature, 'base64'),
    ).toBe(true);
  });
});

describe('mailEvent', () => {
  const email = { delivery: 'd-1', address: 'guest@example.com' };

  it("is SES's event, tagged with the delivery the email carried", () => {
    expect(mailEvent('delivered', email)).toEqual({
      eventType: 'Delivery',
      delivery: { smtpResponse: '250 ok' },
      mail: {
        destination: ['guest@example.com'],
        tags: { delivery: ['d-1'] },
      },
    });
  });

  it("tells a hard bounce from a refusal by SES's own list", () => {
    expect(mailEvent('bounced', email).bounce.bounceSubType).toBe('General');
    expect(mailEvent('blocked', email).bounce.bounceSubType).toBe('Suppressed');
  });

  it('refuses an event it does not know', () => {
    expect(() => mailEvent('opened', email)).toThrow(/none of delivered, bounced/);
  });
});

describe('mailReceived', () => {
  it("carries the guest's mail inside, with the verdict asked for", () => {
    const received = mailReceived({
      from: 'ada@example.com',
      to: 'reply+0a@reply.example.com',
      text: 'Est-ce qu’il y a un parking ?',
      id: 'm-1',
      spam: 'FAIL',
    });
    const [head, body] = Buffer.from(received.content, 'base64').toString().split('\r\n\r\n');

    expect(head).toContain('From: ada@example.com');
    expect(Buffer.from(body, 'base64').toString()).toBe('Est-ce qu’il y a un parking ?');
    expect(received.receipt.recipients).toEqual(['reply+0a@reply.example.com']);
    expect(received.receipt.spamVerdict.status).toBe('FAIL');
  });
});

describe('reportableEmailsSql', () => {
  const id = '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';

  it('picks the sent emails no report has reached yet', () => {
    expect(reportableEmailsSql()).toMatch(
      /d\.channel = 'email' AND d\.status = 'sent' AND d\.provider_report IS NULL/,
    );
  });

  it('takes a delivered email too for a bounce or a complaint', () => {
    expect(reportableEmailsSql(id, 'complained')).not.toContain('provider_report');
  });

  it("narrows to one message's emails", () => {
    expect(reportableEmailsSql(id)).toContain(`d.source_id = '${id}'`);
  });

  it('refuses a message that is not an id, which goes into the statement', () => {
    expect(() => reportableEmailsSql("x' OR '1'='1")).toThrow(/is no id/);
  });
});

describe('the lan stack push file', () => {
  const file = [
    '# the project',
    'EXPO_PUSH_API_BASE=https://exp.host',
    'EXPO_ACCESS_TOKEN=',
    'export EAS_PROJECT_ID="03452f35-f110-4fbf-9471-a8c2ce8375f2"',
    'OTHER=ignored',
  ].join('\n');

  it('keeps the three keys and drops empty and foreign lines', () => {
    expect(lanPushValues(file)).toEqual({
      EXPO_PUSH_API_BASE: 'https://exp.host',
      EAS_PROJECT_ID: '03452f35-f110-4fbf-9471-a8c2ce8375f2',
    });
    expect(lanPushValues('OTHER=1')).toBeNull();
  });

  it('sends the lan stack to Expo and hands the project id to the bundler', () => {
    const { overrides, app } = qaConfig(LAN, '192.168.1.40', { push: lanPushValues(file) });
    expect(overrides.EXPO_PUSH_API_BASE).toBe('https://exp.host');
    expect(overrides).not.toHaveProperty('EXPO_ACCESS_TOKEN');
    expect(app.EAS_PROJECT_ID).toBe('03452f35-f110-4fbf-9471-a8c2ce8375f2');
  });

  it('changes nothing with no file, and never touches a tester stack', () => {
    const none = savedLanPush('/x', () => {
      throw Object.assign(new Error('no'), { code: 'ENOENT' });
    });
    expect(none).toBeNull();
    expect(qaConfig(LAN, '192.168.1.40', { push: none }).overrides).not.toHaveProperty(
      'EXPO_PUSH_API_BASE',
    );
    expect(qaConfig(1, undefined, { push: lanPushValues(file) }).overrides).not.toHaveProperty(
      'EXPO_PUSH_API_BASE',
    );
  });

  it('loads the file into the lan config, and leaves a tester stack alone', () => {
    const read = () => 'EXPO_PUSH_API_BASE=https://exp.host\nEAS_PROJECT_ID=x';
    const lan = configFor(LAN, '/lan', read);
    expect(lan.overrides.EXPO_PUSH_API_BASE).toBe('https://exp.host');
    expect(lan.app.EAS_PROJECT_ID).toBe('x');
    const missing = () => {
      throw Object.assign(new Error('missing'), { code: 'ENOENT' });
    };
    expect(configFor(2, '/qa2', missing).overrides).not.toHaveProperty('EXPO_PUSH_API_BASE');
  });
});

describe('real push, for one checkout (sc-147507)', () => {
  const file =
    'EXPO_PUSH_API_BASE=https://exp.host\nEXPO_ACCESS_TOKEN=secret-token\nEAS_PROJECT_ID=proj-1\n';
  const home = '/home/t';
  const keys = (files, firebase = true) =>
    realPushKeys({
      env: {},
      home,
      read: (path) => {
        if (path in files) return files[path];
        throw Object.assign(new Error('no'), { code: 'ENOENT' });
      },
      exists: () => firebase,
    });

  it('sends a tester stack to Expo and hands the build the project id and the Firebase file', () => {
    const real = keys({ [`${home}/.soirely/qa-lan-push.env`]: file });
    const config = qaConfig(2, undefined, { realPush: real });
    expect(config.overrides.EXPO_PUSH_API_BASE).toBe('https://exp.host');
    expect(config.overrides.EXPO_ACCESS_TOKEN).toBe('secret-token');
    expect(config.app.EAS_PROJECT_ID).toBe('proj-1');
    expect(config.nativeApp.GOOGLE_SERVICES_JSON).toBe(
      `${home}/.config/soirely/google-services.json`,
    );
    expect(config.realPush).toBe(true);
  });

  it('leaves a stack on Smocker without the opt-in', () => {
    const config = qaConfig(2);
    expect(config.overrides).not.toHaveProperty('EXPO_ACCESS_TOKEN');
    expect(config.overrides).not.toHaveProperty('EXPO_PUSH_API_BASE');
    expect(config.nativeApp).not.toHaveProperty('GOOGLE_SERVICES_JSON');
    expect(config.app).not.toHaveProperty('EAS_PROJECT_ID');
    expect(config.realPush).toBe(false);
  });

  it('refuses with no push file, no project id, or no Firebase file, and names which', () => {
    expect(() => keys({})).toThrow(/push file \/home\/t\/\.soirely\/qa-lan-push\.env/);
    expect(() =>
      keys({ [`${home}/.soirely/qa-lan-push.env`]: 'EXPO_PUSH_API_BASE=https://exp.host' }),
    ).toThrow(/EAS_PROJECT_ID in/);
    expect(() => keys({ [`${home}/.soirely/qa-lan-push.env`]: file }, false)).toThrow(
      /Firebase file \/home\/t\/\.config\/soirely\/google-services\.json/,
    );
  });

  it('never prints a key in a refusal', () => {
    expect.assertions(2);
    const refuse = () =>
      keys({ [`${home}/.soirely/qa-lan-push.env`]: 'EXPO_ACCESS_TOKEN=secret-token' });
    expect(refuse).toThrow();
    expect(() => refuse()).not.toThrow(/secret-token/);
  });

  it('keeps a real-push build apart from one without the Firebase file', () => {
    const sha = 'c8646738ce1413ea1e718dce85ff4973f0f9b22c';
    expect(releaseApk('/qa', sha, true)).toBe('/qa/.qa/release/soirely-c8646738ce14-push.apk');
    expect(staleBuilds(['soirely-c8646738ce14-push.apk'], releaseApk('/qa', sha))).toEqual([
      'soirely-c8646738ce14-push.apk',
    ]);
  });

  it('takes the marker only from the checkout that asked for it', () => {
    const read = (path) => {
      if (path.endsWith(REAL_PUSH_FILE)) return 'real push';
      if (path.endsWith('qa-lan-push.env')) return file;
      throw Object.assign(new Error('no'), { code: 'ENOENT' });
    };
    expect(configFor(2, '/qa2', read, { realPush: null }).realPush).toBe(false);
    expect(firebaseFile({ SOIRELY_GOOGLE_SERVICES_JSON: '/x.json' }, home)).toBe('/x.json');
  });

  describe('a checkout whose marker is read by status and release', () => {
    const withMarker = (marker) => (path) => {
      if (path.endsWith(REAL_PUSH_FILE)) {
        if (marker) return 'real push';
      } else if (path.endsWith('qa-lan-push.env')) return file;
      throw Object.assign(new Error('no'), { code: 'ENOENT' });
    };

    it('is real push when the marker and the keys are there', () => {
      vi.stubEnv('SOIRELY_GOOGLE_SERVICES_JSON', process.execPath);
      try {
        expect(configFor(2, '/qa2', withMarker(true)).realPush).toBe(true);
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it('is plain without the marker', () => {
      expect(configFor(2, '/qa2', withMarker(false)).realPush).toBe(false);
    });

    it('refuses, never falls back, when the marker is there and a key is gone', () => {
      vi.stubEnv('SOIRELY_GOOGLE_SERVICES_JSON', '/nowhere/google-services.json');
      try {
        expect(() => configFor(2, '/qa2', withMarker(true))).toThrow(/Firebase file/);
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it('words that refusal for a stack on real push, naming the way back', () => {
      vi.stubEnv('SOIRELY_GOOGLE_SERVICES_JSON', '/nowhere/google-services.json');
      try {
        expect(() => configFor(2, '/qa2', withMarker(true))).toThrow(
          /on real push for this checkout.*checkout <target>/s,
        );
        expect(() => configFor(2, '/qa2', withMarker(true))).not.toThrow(/Nothing was checked out/);
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it('lets a plain checkout start, back to the mock, with a key gone', () => {
      vi.stubEnv('SOIRELY_GOOGLE_SERVICES_JSON', '/nowhere/google-services.json');
      try {
        expect(() =>
          configFor(2, '/qa2', withMarker(true), startupOptions('checkout')),
        ).not.toThrow();
        expect(configFor(2, '/qa2', withMarker(true), startupOptions('checkout')).realPush).toBe(
          false,
        );
        expect(() => configFor(2, '/qa2', withMarker(true), startupOptions('status'))).toThrow();
        expect(() => configFor(2, '/qa2', withMarker(true), startupOptions('release'))).toThrow();
      } finally {
        vi.unstubAllEnvs();
      }
    });
  });
});

describe('releaseDecision', () => {
  const none = { apk: false, rebuild: false, running: false, log: false };
  it('knows a build that exists', () => {
    expect(releaseDecision({ ...none, apk: true, log: true })).toBe('built');
  });
  it('waits for a build under way, even with --rebuild', () => {
    expect(releaseDecision({ ...none, running: true, log: true })).toBe('wait');
    expect(releaseDecision({ ...none, running: true, apk: true, rebuild: true })).toBe('wait');
  });
  it('names a failed build before building again', () => {
    expect(releaseDecision({ ...none, log: true })).toBe('failed');
  });
  it('builds when nothing is there, or when asked to rebuild', () => {
    expect(releaseDecision(none)).toBe('build');
    expect(releaseDecision({ ...none, apk: true, rebuild: true })).toBe('build');
  });
  it('names the unit by project and commit', () => {
    expect(releaseBuildUnit('qa2', 'a'.repeat(40))).toBe('soirely-release-qa2-aaaaaaaaaaaa');
  });
});

describe('releaseUnitArgs', () => {
  const args = releaseUnitArgs({
    unit: 'soirely-release-qa2-aaaaaaaaaaaa',
    log: '/qa/.qa/release/build-aaaaaaaaaaaa.log',
    root: '/elsewhere/qa',
    sha: 'a'.repeat(40),
    env: {
      PATH: '/sdk/platform-tools:/usr/bin',
      HOME: '/home/t',
      ANDROID_HOME: '/sdk',
      ANDROID_SDK_ROOT: '/sdk',
      JAVA_HOME: '/jdk',
      SOIRELY_QA_WORKTREE: '/elsewhere/qa',
      SSH_AUTH_SOCK: '/run/agent',
    },
    node: '/usr/bin/node',
    script: '/qa/scripts/qa-env.mjs',
    tester: 2,
  });

  it('hands the unit the environment the build reads, and no more', () => {
    expect(args.filter((arg) => arg.startsWith('--setenv='))).toEqual([
      '--setenv=PATH=/sdk/platform-tools:/usr/bin',
      '--setenv=HOME=/home/t',
      '--setenv=ANDROID_HOME=/sdk',
      '--setenv=ANDROID_SDK_ROOT=/sdk',
      '--setenv=JAVA_HOME=/jdk',
      '--setenv=SOIRELY_QA_WORKTREE=/elsewhere/qa',
    ]);
  });

  it('has the unit build in the root its caller waits on, capped at 10 GB', () => {
    expect(args.slice(-3)).toEqual(['release-build', 'a'.repeat(40), '/elsewhere/qa']);
    expect(args).toContain('MemoryMax=10G');
  });
});

describe('staleLogs', () => {
  it('takes the log of each apk that goes, and no log for an app', () => {
    expect(staleLogs(['soirely-0123456789ab.apk', 'soirely-c8646738ce14.app'])).toEqual([
      'build-0123456789ab.log',
    ]);
  });
});

describe('pressUnchangedNote', () => {
  it('names the chords that changed nothing and the exit code', () => {
    const note = pressUnchangedNote(['space', 'up']);
    expect(note).toContain('space up');
    expect(note).toContain(`even ${PRESS_SETTLE_SECONDS} s later`);
    expect(note).toContain('Exit 3');
  });
});

describe('sandbox-return (sc-98774)', () => {
  it('finds the sandbox page among Chrome tabs', () => {
    const url = 'http://10.0.2.2:18089/google/authorize?state=s&redirect_uri=x';
    expect(
      sandboxTab([
        { type: 'page', url: 'about:blank' },
        { type: 'page', url },
      ]),
    ).toBe(url);
    expect(() => sandboxTab([{ type: 'page', url: 'about:blank' }])).toThrow(/sign-in page/);
  });

  it('posts the name the way the sandbox page does', () => {
    const form = sandboxForm(' owner  a ');
    expect(form.get('username')).toBe('owner-a');
    expect(JSON.parse(form.get('claims'))).toEqual({
      email: 'owner-a@example.com',
      email_verified: true,
    });
    expect(JSON.parse(sandboxForm('x@y.org').get('claims')).email).toBe('x@y.org');
    expect(() => sandboxForm('')).toThrow(/who signs in/);
  });

  it('takes only a soirely:// redirect', () => {
    expect(sandboxRedirect(302, 'soirely://oauth/google?code=a')).toBe(
      'soirely://oauth/google?code=a',
    );
    expect(() => sandboxRedirect(200, null)).toThrow(/answered 200/);
    expect(() => sandboxRedirect(302, 'https://x')).toThrow(/not a soirely/);
  });
});

describe('completeProfile', () => {
  const registered = { accessToken: 'tok', name: 'QA Account' };

  it('founds the organisation with the Terms in force, so account --ready is not refused', async () => {
    const sent = [];
    await completeProfile(registered, 'QA Org', {
      terms: async () => ({ termsAccepted: '2026-12-01' }),
      request: async (path, options) => sent.push({ path, options }),
    });
    expect(sent).toEqual([
      {
        path: '/api/auth/complete-profile',
        options: {
          method: 'PATCH',
          token: 'tok',
          body: {
            name: 'QA Account',
            organisationName: 'QA Org',
            countryCode: 'GB',
            timezone: 'Europe/London',
            termsAccepted: '2026-12-01',
          },
        },
      },
    ]);
  });

  it('sends no acceptance while no Terms are published', async () => {
    const sent = [];
    await completeProfile(registered, 'QA Org', {
      terms: async () => ({}),
      request: async (path, options) => sent.push(options.body),
    });
    expect(sent[0]).not.toHaveProperty('termsAccepted');
  });
});

describe('an emulator unit that will not stop (sc-69546)', () => {
  it('stops the unit where systemd runs the emulator, even with no remote host', () => {
    const stop = vi.fn();
    emulatorUnitStopper('qa-emulator', { systemd: () => true, stop })();
    expect(stop).toHaveBeenCalledWith('qa-emulator');
  });

  it('leaves the unit alone where systemd does not run the emulator', () => {
    const stop = vi.fn();
    emulatorUnitStopper('qa-emulator', { systemd: () => false, stop })();
    expect(stop).not.toHaveBeenCalled();
  });

  it('stops the unit once the emulator is still up after 15 seconds', async () => {
    const stopUnit = vi.fn();
    let seconds = 0;
    const stopped = await waitForEmulatorStop({
      online: () => seconds <= 15,
      stopping: () => false,
      stopUnit,
      wait: async () => {
        seconds++;
      },
    });
    expect(stopped).toBe(true);
    expect(stopUnit).toHaveBeenCalledTimes(1);
    expect(seconds).toBe(16);
  });

  it('leaves the unit alone when the emulator stops on its own', async () => {
    const stopUnit = vi.fn();
    const stopped = await waitForEmulatorStop({
      online: () => false,
      stopping: () => false,
      stopUnit,
      wait: async () => {},
    });
    expect(stopped).toBe(true);
    expect(stopUnit).not.toHaveBeenCalled();
  });

  it('gives up after a minute', async () => {
    expect(
      await waitForEmulatorStop({
        online: () => true,
        stopping: () => false,
        stopUnit: () => {},
        wait: async () => {},
      }),
    ).toBe(false);
  });

  it('stops a leftover unit before systemd-run, and resets it when failed', () => {
    const stop = vi.fn();
    const reset = vi.fn();
    clearEmulatorUnit('u', { state: () => 'active', stop, reset });
    expect(stop).toHaveBeenCalledWith('u');
    expect(reset).not.toHaveBeenCalled();
    clearEmulatorUnit('u', { state: () => 'failed', stop, reset });
    expect(reset).toHaveBeenCalledWith('u');
  });

  it('does nothing when no unit is left', () => {
    const stop = vi.fn();
    clearEmulatorUnit('u', { state: () => 'inactive', stop, reset: stop });
    clearEmulatorUnit('u', { state: () => '', stop, reset: stop });
    expect(stop).not.toHaveBeenCalled();
  });
});

describe('capture', () => {
  const say =
    "process.stdout.write('out\\n'); process.stderr.write('No shell command implementation.\\n')";

  it('keeps stderr when asked, where API 36 says it has no clipboard command', () => {
    expect(capture(process.execPath, ['-e', say], { stderr: true })).toBe(
      'out\nNo shell command implementation.',
    );
  });

  it('keeps only stdout by default', () => {
    expect(capture(process.execPath, ['-e', say])).toBe('out');
  });
});

describe('pasteOnEmulator', () => {
  it('puts the address on the device clipboard, then sends the paste key', () => {
    const sent = [];
    const adb = (args) => (sent.push(args), '');
    expect(pasteOnEmulator('a.b+c@soirely.test', { adb })).toBe(true);
    expect(sent).toEqual([
      ['shell', 'cmd', 'clipboard', 'set-text', "'a.b+c@soirely.test'"],
      ['shell', 'input', 'keyevent', '279'],
    ]);
  });

  it('pastes nothing when the emulator refuses the clipboard', () => {
    const sent = [];
    const adb = (args) => (sent.push(args), 'Error: unknown command');
    expect(() => pasteOnEmulator('a@soirely.test', { adb })).toThrow(
      /would not take the clipboard/,
    );
    expect(sent).toHaveLength(1);
  });

  it('types the address once where the image has no clipboard command (API 36)', () => {
    const sent = [];
    const adb = (args) => (
      sent.push(args),
      args[2] === 'clipboard' ? 'No shell command implementation.\n' : ''
    );
    expect(pasteOnEmulator('a@soirely.test', { adb })).toBe(true);
    expect(sent).toEqual([
      ['shell', 'cmd', 'clipboard', 'set-text', "'a@soirely.test'"],
      ['shell', 'input', 'text', "'a@soirely.test'"],
    ]);
  });

  it('types the address when the missing clipboard command comes with other output', () => {
    const sent = [];
    const adb = (args) => (
      sent.push(args),
      args[2] === 'clipboard' ? '\nNo shell command implementation.\nlinker: warning' : ''
    );
    expect(pasteOnEmulator('a@soirely.test', { adb })).toBe(true);
    expect(sent.at(-1)).toEqual(['shell', 'input', 'text', "'a@soirely.test'"]);
  });

  it('refuses text the shell would read as more than the address', () => {
    expect(() => pasteOnEmulator("a'; reboot; '@x", { adb: () => '' })).toThrow(/paste what/);
  });
});

describe('the machine’s shared services (sc-158892)', () => {
  const tester = qaConfig(3);

  it('puts every agent QA stack on the testers’ shared sandbox and its own database', () => {
    expect(tester.ports.OIDC_PORT).toBe(SHARED_OIDC_PORTS.testers);
    expect(tester.overrides.SHARED_NETWORK).toBe('soirely-shared-testers');
    expect(tester.overrides.DATABASE_URL).toBe(
      'postgresql://soirely_qa3:{{STACK_DATABASE_PASSWORD}}@postgres:5432/soirely_qa3?serverVersion=17&charset=utf8',
    );
    expect(tester.overrides.OAUTH_GOOGLE_ISSUERS.split(',')).toContain(
      `http://127.0.0.1:${SHARED_OIDC_PORTS.testers}/google`,
    );
    expect(tester.overrides.SOIRELY_GOOGLE_AUTHORIZE_URL).toBe(
      `http://127.0.0.1:${SHARED_OIDC_PORTS.testers}/google/authorize`,
    );
    expect(tester.overrides.OIDC_CONFIG).toBe('interactive.json');
  });

  it('leaves the lan stack and a stack with no shared network on its own', () => {
    expect(qaConfig(LAN, '192.168.1.40').overrides.SHARED_NETWORK).toBeUndefined();
    expect(stackConfig('soirely-x', 100).overrides.SHARED_NETWORK).toBeUndefined();
    expect(stackConfig('soirely-x', 100).ports.OIDC_PORT).toBe(8189);
    expect(() => sharedOverrides('soirely-x', 'everyone')).toThrow(/no shared network/);
    expect(() => sharedOverrides('Soirely x', 'testers')).toThrow(/no database name/);
  });

  it('keeps the stack’s database password across a rewrite, and makes one the first time', () => {
    const overrides = sharedOverrides('soirely-qa2', 'testers');
    const first = renderQaEnv('DATABASE_URL=x\n', overrides, 'soirely-qa2');
    const password = /^STACK_DATABASE_PASSWORD=(.+)$/m.exec(first)[1];
    expect(first).toContain(`DATABASE_URL=postgresql://soirely_qa2:${password}@postgres:5432/`);
    const again = renderQaEnv('DATABASE_URL=x\n', overrides, 'soirely-qa2', undefined, first);
    expect(again).toContain(`soirely_qa2:${password}@`);
    expect(renderQaEnv('DATABASE_URL=x\n', overrides, 'soirely-qa2')).not.toContain(password);
    expect(withStackPassword({ A: '1' }, '')).toEqual({ A: '1' });
  });

  it('reads a shared stack’s database from its .env, and refuses one that names another role', () => {
    const env = renderQaEnv('', sharedOverrides('soirely-lead', 'developers'), 'soirely-lead');
    expect(stackDatabase(env)).toEqual({
      name: 'soirely_lead',
      password: /^STACK_DATABASE_PASSWORD=(.+)$/m.exec(env)[1],
    });
    expect(
      stackDatabase('DATABASE_URL=postgresql://soirely:soirely@postgres:5432/soirely\n'),
    ).toBeNull();
    expect(() =>
      stackDatabase(
        `SHARED_NETWORK=soirely-shared-testers\nDATABASE_URL=postgresql://soirely_qa2:${'a'.repeat(48)}@postgres:5432/soirely_qa3\n`,
      ),
    ).toThrow(/not a shared stack/);
  });

  it('makes a role that owns its database, makes test databases, and lets nobody else connect', () => {
    const sql = provisionSql({ name: 'soirely_qa3', password: 'ab'.repeat(24) });
    expect(sql).toContain('ALTER ROLE "soirely_qa3" WITH LOGIN CREATEDB NOSUPERUSER NOCREATEROLE');
    expect(sql).toContain("format('CREATE DATABASE %I OWNER %I', 'soirely_qa3', 'soirely_qa3')");
    expect(sql).toContain('\\gexec');
    expect(sql).toContain(
      "format('REVOKE ALL ON DATABASE %I FROM PUBLIC', datname) FROM pg_database\n  WHERE datdba = (SELECT oid FROM pg_roles WHERE rolname = 'soirely_qa3')\\gexec",
    );
  });

  it('closes every database the stack’s role owns, not only the one it was given', () => {
    expect(lockSql('soirely_qa3')).toContain(
      "WHERE datdba = (SELECT oid FROM pg_roles WHERE rolname = 'soirely_qa3')",
    );
    expect(lockSql('soirely_qa3')).not.toContain("datname = 'soirely_qa3'");
  });

  it('marks a new database as moving, and makes one still marked so again', () => {
    const sql = provisionSql({ name: 'soirely_qa3', password: 'ab'.repeat(24) });
    expect(sql).toContain(`format('COMMENT ON DATABASE %I IS %L', 'soirely_qa3', '${MOVING}')`);
    expect(sql).toContain(
      `WHERE datname = 'soirely_qa3' AND shobj_description(oid, 'pg_database') = '${MOVING}'`,
    );
    expect(sql.indexOf('DROP DATABASE')).toBeLessThan(sql.indexOf("SELECT 'created'"));
  });

  it('empties every database of the stack’s role and marks its own as moved, so the old volume is not read back', () => {
    const sql = emptySql({ name: 'soirely_qa3', password: 'ab'.repeat(24) });
    expect(sql.split('\n')[0]).toContain("format('DROP DATABASE %I WITH (FORCE)', datname)");
    expect(sql).toContain(
      "WHERE datdba = (SELECT oid FROM pg_roles WHERE rolname = 'soirely_qa3')",
    );
    expect(sql.trimEnd().split('\n').at(-1)).toBe(
      `COMMENT ON DATABASE "soirely_qa3" IS '${MOVED}';`,
    );
  });

  it('takes one stack’s database down without stopping the server', () => {
    const moves = sharedDbMoves(['-p', 'soirely-shared'], 'soirely_qa3');
    expect(moves.down.join(' ')).toContain('ALTER DATABASE "soirely_qa3" ALLOW_CONNECTIONS false');
    expect(moves.down.join(' ')).toContain(
      "pg_terminate_backend(pid)) FROM pg_stat_activity WHERE datname = 'soirely_qa3'",
    );
    expect(moves.up.join(' ')).toContain('ALTER DATABASE "soirely_qa3" ALLOW_CONNECTIONS true');
    for (const move of Object.values(moves)) expect(move).not.toContain('stop');
  });

  it('stops and starts only the services a stack runs itself', () => {
    expect(
      ownServices(['api', 'mercure', 'storage', 'oidc'], { api: {}, mercure: {}, storage: {} }),
    ).toEqual(['api', 'mercure', 'storage']);
  });

  it('lays the shared postgres and oidc over the stack’s own, from the services it has', () => {
    const root = fileURLToPath(new URL('..', import.meta.url));
    const read = (env, profiles = ['--profile', '*']) =>
      spawnSync('docker', ['compose', ...profiles, 'config', '--format', 'json'], {
        cwd: root,
        encoding: 'utf8',
        env: { ...process.env, ...env },
      });
    const own = read({ COMPOSE_FILE: 'compose.yaml' });
    if (own.error) return;
    expect(own.status, own.stderr).toBe(0);
    const overlay = sharedOverlay(JSON.parse(own.stdout).services, 'soirely-shared-testers');
    expect(Object.keys(overlay.services).sort()).toEqual(
      ['api', 'notification-worker', 'oidc', 'postgres', 'scheduler', 'service-heartbeat'].sort(),
    );
    const file = join(mkdtempSync(join(tmpdir(), 'overlay-')), 'stack.yaml');
    writeFileSync(file, JSON.stringify(overlay));
    const laid = read({ COMPOSE_FILE: `compose.yaml:${file}` }, ['--profile', 'scheduler']);
    expect(laid.status, laid.stderr).toBe(0);
    const { services, networks } = JSON.parse(laid.stdout);
    expect(services.postgres).toBeUndefined();
    expect(services.oidc).toBeUndefined();
    expect(services.api.depends_on.postgres.required).toBe(false);
    expect(services.api.depends_on.redis.required).toBe(true);
    expect(Object.keys(services.scheduler.networks)).toEqual(['default', 'shared']);
    expect(networks.shared).toMatchObject({ external: true, name: 'soirely-shared-testers' });
  });

  it('leaves out a service an older checkout does not have', () => {
    const overlay = sharedOverlay(
      { api: { depends_on: { postgres: {} } }, web: {}, redis: {} },
      'soirely-shared-developers',
    );
    expect(Object.keys(overlay.services)).toEqual(['postgres', 'oidc', 'api']);
  });

  it('pins the overlay in the stack’s .env, replacing one it had', () => {
    expect(withComposeFile('A=1\n', 'compose.yaml:/x.yaml')).toBe(
      'A=1\nCOMPOSE_FILE=compose.yaml:/x.yaml\n',
    );
    expect(withComposeFile('COMPOSE_FILE=old\nA=1\n', 'new')).toBe('COMPOSE_FILE=new\nA=1\n');
  });

  it('runs the image main’s compose.yaml names', () => {
    const shared = readFileSync(new URL('../infra/shared/compose.yaml', import.meta.url), 'utf8');
    const own = readFileSync(new URL('../compose.yaml', import.meta.url), 'utf8');
    const image = /\n {2}postgres:\n(?: +#.*\n)* +image: (\S+)/;
    expect(image.exec(shared)[1]).toBe(image.exec(own)[1]);
  });
});

describe('qa-env proxy', () => {
  it('sits on 13491 plus the stack offset and reaches that stack API', () => {
    const { urls } = qaConfig(2);
    expect(urls.proxy).toBe('http://127.0.0.1:33491');
    expect(flowUrls(urls).PROXY_URL).toBe(urls.proxy);
    const args = proxyArgs(urls, '/qa');
    expect(args).toContain(urls.api);
    expect(args[args.indexOf('--port') + 1]).toBe('33491');
    expect(qaConfig(1).urls.proxy).not.toBe(urls.proxy);
  });

  it('has no proxy on the lan stack, whose offset passes the last port, and sends no PROXY_URL', () => {
    const { urls } = qaConfig('lan', '192.168.1.5');
    expect(urls.proxy).toBeNull();
    expect(flowUrls(urls)).not.toHaveProperty('PROXY_URL');
  });

  it('keeps every stack it does serve under the last port', () => {
    for (const tester of TESTERS) {
      expect(Number(new URL(qaConfig(tester).urls.proxy).port)).toBeLessThanOrEqual(65535);
    }
  });

  it('takes a pid for the proxy only while its command line says so', () => {
    const proxy = () => 'node /qa/scripts/qa-slow-proxy.mjs --target http://x';
    expect(isProxy(4242, proxy)).toBe(true);
    expect(isProxy(4242, () => 'node metro.js')).toBe(false);
    expect(isProxy(4242, () => '')).toBe(false);
    expect(isProxy(Number.NaN, proxy)).toBe(false);
  });

  describe('proxyEnv', () => {
    const urls = { proxy: 'http://127.0.0.1:13491' };
    const stackWith = (pid) => {
      const root = mkdtempSync(join(tmpdir(), 'qa-proxy-'));
      mkdirSync(join(root, '.qa'));
      if (pid !== null) writeFileSync(join(root, '.qa/proxy.pid'), String(pid));
      return root;
    };
    const live = () => 'node /qa/scripts/qa-slow-proxy.mjs --target http://x';

    it('points the app at the proxy while it runs', () => {
      expect(proxyEnv(stackWith(4242), urls, live, {})).toEqual({ QA_API_URL: urls.proxy });
    });

    it('uses the selected fixture proxy for both Metro and Android port reversal', () => {
      const QA_API_URL = 'http://127.0.0.1:18999';
      const env = proxyEnv(stackWith(4242), urls, live, { QA_API_URL });

      expect(bundlerEnv(env, { EXPO_PUBLIC_API_URL: 'http://api' }).EXPO_PUBLIC_API_URL).toBe(
        QA_API_URL,
      );
      const ports = reversedPorts(QA_PORTS, env);
      expect(ports).toContain(18999);
      expect(ports).not.toContain(13491);
    });

    it('leaves the app alone for a stale pid, no pid file, or a stack without a proxy', () => {
      expect(proxyEnv(stackWith(4242), urls, () => 'node metro.js', {})).toEqual({});
      expect(proxyEnv(stackWith(null), urls, live, {})).toEqual({});
      expect(proxyEnv(stackWith(4242), { proxy: null }, live, {})).toEqual({});
    });
  });
});

describe('a renamed compose project (sc-182591)', () => {
  const named = (name) => ({ SOIRELY_QA_COMPOSE_PROJECT: name });

  it('keeps the usual project, ports and worktree with no override', () => {
    const config = configFor(
      3,
      '/nowhere',
      () => {
        throw Object.assign(new Error(), { code: 'ENOENT' });
      },
      { realPush: null },
      {},
    );
    expect(config.project).toBe('soirely-qa3');
    expect(config.worktree).toBe('soirely-qa3');
    expect(config.overrides.COMPOSE_PROJECT_NAME).toBe('soirely-qa3');
    expect(config.ports).toEqual(qaConfig(3).ports);
  });

  it('renames the project but not the ports or the worktree', () => {
    const config = configFor(
      3,
      '/nowhere',
      () => {
        throw Object.assign(new Error(), { code: 'ENOENT' });
      },
      { realPush: null },
      named('soirely-qa3b'),
    );
    expect(config.project).toBe('soirely-qa3b');
    expect(config.worktree).toBe('soirely-qa3');
    expect(config.overrides.COMPOSE_PROJECT_NAME).toBe('soirely-qa3b');
    expect(config.ports).toEqual(qaConfig(3).ports);
  });

  it('refuses another stack’s project, a bad name, and the lan stack', () => {
    expect(() => composeProjectOverride(3, named('soirely-qa2'))).toThrow(/not a compose project/);
    expect(() => composeProjectOverride(3, named('Bad Name'))).toThrow(/not a compose project/);
    for (const other of ['soirely-shared', 'soirely-dev2', 'soirely', '3b']) {
      expect(() => composeProjectOverride(3, named(other))).toThrow(/not a compose project/);
    }
    expect(() => composeProjectOverride(1, named('soirely-qa3b'))).toThrow(/not a compose project/);
    expect(composeProjectOverride(1, named('soirely-qab'))).toBe('soirely-qab');
    expect(composeProjectOverride(3, named('soirely-qa3b'))).toBe('soirely-qa3b');
    expect(() => composeProjectOverride('lan', named('x'))).toThrow(/lan/);
    expect(composeProjectOverride(3, named('soirely-qa3'))).toBeNull();
  });
});

describe("finishing a batch's composed flows", () => {
  const composed = () => {
    const root = mkdtempSync(join(tmpdir(), 'batch-'));
    const flows = join(root, '.batch');
    const out = join(root, 'run');
    mkdirSync(flows);
    mkdirSync(out);
    writeFileSync(join(flows, '_batch.yaml'), 'x');
    return { root, flows, out };
  };

  it('prints the evidence line, then removes the flows once the batch passed', () => {
    const { root, flows, out } = composed();
    const said = [];
    finishBatch(flows, out, {
      passed: true,
      say: (line) => said.push([line, existsSync(flows)]),
    });
    expect(said).toEqual([[`Evidence in ${out}`, true]]);
    expect(existsSync(flows)).toBe(false);
    expect(existsSync(out)).toBe(true);
    rmSync(root, { recursive: true, force: true });
  });

  it('keeps them, stamped with when the run ended, when the batch failed', () => {
    const { root, flows, out } = composed();
    finishBatch(flows, out, { passed: false, say: () => {} });
    expect(existsSync(join(flows, '_batch.yaml'))).toBe(true);
    expect(existsSync(join(flows, '_ended'))).toBe(true);
    rmSync(root, { recursive: true, force: true });
  });
});
