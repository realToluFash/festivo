import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const journal = `# /usr/lib/systemd/journald.conf
[Journal]
#Storage=auto
# /etc/systemd/journald.conf.d/soirely.conf
[Journal]
Storage=persistent
MaxRetentionSec=30day
SystemMaxUse=3G
RateLimitIntervalSec=0
`;

const preflight = (env, backupEnv, journalConfig = journal) => {
  const dir = mkdtempSync(join(tmpdir(), 'deploy-preflight-'));
  const envFile = join(dir, '.env');
  writeFileSync(envFile, env, { mode: 0o600 });
  const backupEnvFile = join(dir, 'backup.env');
  if (backupEnv !== undefined) writeFileSync(backupEnvFile, backupEnv, { mode: 0o600 });
  const journalFile = join(dir, 'journald.conf');
  writeFileSync(journalFile, journalConfig);
  const { stdout } = spawnSync('bash', ['deploy/preflight.sh'], {
    env: {
      PATH: process.env.PATH,
      DEPLOY_ENV_FILE: envFile,
      DEPLOY_SECRETS_DIR: dir,
      BACKUP_ENV_FILE: backupEnvFile,
      JOURNALD_CONFIG_FILE: journalFile,
    },
    encoding: 'utf8',
  });
  return stdout.split('\n');
};

const rangesLines = (ranges) =>
  preflight(`MAIL_WEBHOOK_ALLOWED_RANGES="${ranges}"\n`).filter((line) =>
    line.includes('MAIL_WEBHOOK_ALLOWED_RANGES holds'),
  );

// deploy/preflight.sh searches the whole history once for each secret that is set, which alone
// can pass vitest's five seconds.
describe('the pre-flight', { timeout: 60_000 }, () => {
  it.each(['PHP_MEMORY_LIMIT', 'PHP_BUILD_MEMORY_LIMIT'])(
    'passes %s left empty in production, which keeps its default',
    (key) => {
      const lines = preflight(`${key}=\n`);

      expect(lines).not.toContain(`FAIL  ${key} is not empty`);
      expect(lines).not.toContain(`FAIL  ${key} is set`);
    },
  );

  it.each(['PHP_MEMORY_LIMIT', 'PHP_BUILD_MEMORY_LIMIT'])(
    'fails %s missing from deploy/.env',
    (key) => {
      expect(preflight('APP_HOST=x\n')).toContain(`FAIL  ${key} is set`);
    },
  );

  it.each(['RP_HOST', 'SOIRELY_ANDROID_CERT_SHA256', 'SOIRELY_APPLE_APP_ID'])(
    'passes %s left empty, which turns its passkey file off',
    (key) => {
      expect(preflight(`${key}=\n`).filter((line) => line.includes(` ${key} `))).toEqual([]);
    },
  );

  it('passes OAUTH_GOOGLE_APP_CLIENT_ID left empty in production, and no other Google key', () => {
    const keys = readFileSync('deploy/env.example', 'utf8').match(/^OAUTH_GOOGLE_[A-Z_]+(?==)/gm);
    const lines = preflight(keys.map((key) => `${key}=\n`).join(''));

    expect(keys).toContain('OAUTH_GOOGLE_APP_CLIENT_ID');
    expect(lines.filter((line) => /^FAIL {2}OAUTH_GOOGLE_\w+ is not empty$/.test(line))).toEqual(
      keys
        .filter((key) => key !== 'OAUTH_GOOGLE_APP_CLIENT_ID')
        .map((key) => `FAIL  ${key} is not empty`),
    );
  });

  describe('the Enterprise offer date', () => {
    const offerLines = (value) =>
      preflight(`ENTERPRISE_OFFER_LAST_START=${value}\n`).filter((line) =>
        line.includes(' ENTERPRISE_OFFER_LAST_START '),
      );

    it('holds the offer back when the date is empty', () => {
      expect(offerLines('')).toEqual([
        'ok    ENTERPRISE_OFFER_LAST_START is empty: Pricing shows no Enterprise offer',
      ]);
    });

    it('names the date the offer runs to when one is set', () => {
      expect(offerLines('2027-05-16')).toEqual([
        'ok    ENTERPRISE_OFFER_LAST_START is 2027-05-16: Pricing shows the Enterprise offer to that date',
      ]);
    });

    it('refuses to publish an offer date during Paddle review', () => {
      expect(
        preflight('PADDLE_REVIEW_PREVIEW=1\nENTERPRISE_OFFER_LAST_START=2027-05-16\n'),
      ).toContain('FAIL  ENTERPRISE_OFFER_LAST_START must be empty during Paddle review preview');
    });

    it('refuses a value that is not a date, naming it', () => {
      expect(offerLines('16/05/2027')).toEqual([
        "FAIL  ENTERPRISE_OFFER_LAST_START is '16/05/2027': it takes a real YYYY-MM-DD date, or empty to hold the offer back",
      ]);
    });

    it.each(['2027-02-30', '2027-13-01', '2027-02-29', '2027-04-31', '2027-00-10'])(
      'refuses %s, a date the calendar does not have',
      (value) => {
        expect(offerLines(value)).toEqual([
          `FAIL  ENTERPRISE_OFFER_LAST_START is '${value}': it takes a real YYYY-MM-DD date, or empty to hold the offer back`,
        ]);
      },
    );

    it('takes 29 February in a leap year', () => {
      expect(offerLines('2028-02-29')[0]).toMatch(
        /^ok {4}ENTERPRISE_OFFER_LAST_START is 2028-02-29/,
      );
    });

    it('fails the line missing, which would publish the production default', () => {
      expect(preflight('APP_HOST=x\n')).toContain('FAIL  ENTERPRISE_OFFER_LAST_START is set');
    });
  });

  it('fails a key holding only a comment, which compose reads as its value', () => {
    expect(preflight('RP_HOST=   # empty otherwise\n')).toContain(
      'FAIL  RP_HOST holds only a comment, which compose reads as its value: move the comment to its own line in deploy/.env',
    );
    expect(preflight('APP_HOST=app.example.test # the web\n').join('\n')).not.toContain(
      'holds only a comment',
    );
  });

  it('fails a backup.env key holding only a comment, which compose reads as its value', () => {
    expect(preflight('', 'BACKUP_ENDPOINT=   # empty on AWS\n')).toContain(
      'FAIL  BACKUP_ENDPOINT holds only a comment, which compose reads as its value: move the comment to its own line in deploy/backup.env',
    );
    expect(preflight('', 'BACKUP_ENDPOINT=\n').join('\n')).not.toContain('holds only a comment');
  });

  it.each(['MERCURE_PUBLISHER_KEY', 'MERCURE_SUBSCRIBER_KEY'])(
    'refuses %s under the 32 bytes lcobucci/jwt signs with',
    (key) => {
      expect(preflight(`${key}=${'a'.repeat(31)}\n`)).toContain(
        `FAIL  ${key} is 31 bytes, under the 32 a signing key needs`,
      );
      expect(preflight(`${key}=${'a'.repeat(32)}\n`)).toContain(
        `ok    ${key} is at least 32 bytes`,
      );
    },
  );

  it('fails a required key left empty', () => {
    expect(preflight('APP_HOST=\n')).toContain('FAIL  APP_HOST is not empty');
  });

  it('refuses a server without the key both email lists are hashed under', () => {
    expect(preflight('')).toContain('FAIL  GUEST_COMPLAINT_KEY is set');
    expect(preflight('GUEST_COMPLAINT_KEY=\n')).toContain('FAIL  GUEST_COMPLAINT_KEY is not empty');
  });

  it.each([
    'not-a-range',
    '10.0.0.0/33',
    '300.1.2.3/32',
    '3.4.5.0/',
    '3.4.5.0/24/8',
    '2600:1f18::/129',
    '2600:zz::/32',
  ])('refuses %s, which it cannot read', (range) => {
    const lines = rangesLines(range);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^FAIL/);
    expect(lines[0]).toContain(range);
  });

  it.each([
    '169.254.0.0/16',
    '100.64.1.0/24',
    '198.51.100.0/24',
    '224.0.0.1',
    '0.0.0.0/0',
    '8.0.0.0/4',
    '10.1.0.0/16',
    '172.20.1.1',
    '192.168.0.0/16',
    '::1',
    '::/0',
    'fd00::/8',
    'fe80::/10',
    'ff02::1',
    '::ffff:3.4.5.6',
    '2001:db8::/32',
  ])('refuses %s, which reaches addresses no internet caller comes from', (range) => {
    const lines = rangesLines(`3.4.5.0/24, ${range}`);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^FAIL/);
    expect(lines[0]).toContain(range);
    expect(lines[0]).not.toContain('3.4.5.0/24');
  });

  it('names every refused item in one line', () => {
    const lines = rangesLines('not-a-range, 3.4.5.0/24, fd00::/8, 10.1.0.0/16');
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^FAIL .*not-a-range fd00::\/8 10\.1\.0\.0\/16/);
  });

  it.each([',', ', ,'])('refuses %j, which holds no item', (ranges) => {
    expect(rangesLines(ranges)).toEqual([expect.stringMatching(/^FAIL/)]);
  });

  it.each([
    '3.4.5.0/24',
    '3.4.5.6',
    '3.4.5.6/24',
    '3.4.5.0/24, 52.1.0.0/16',
    '172.32.0.0/16',
    '2600:1f18::/32',
    '2a00:1450::/32',
    ' 3.4.5.0/24 , 2600:1f18::/32 ',
    '3.4.5.0/24,',
  ])('accepts %j', (ranges) => {
    expect(rangesLines(ranges)).toEqual([expect.stringMatching(/^ok/)]);
  });

  it.each([
    ['MAIL_WEBHOOK_SECRET', 'postmark:development-webhook-secret'],
    ['MAIL_INBOUND_SECRET', 'postmark:development-inbound-secret'],
  ])('fails %s left at the value the repository carries', (key, value) => {
    expect(preflight(`${key}=${value}\n`)).toContain(
      `FAIL  ${key} appears in the repository's history: generate a fresh one`,
    );
  });

  describe('the QA mark (sc-127942)', () => {
    const channelKeys = [
      'SMS_CODES_API_KEY_SECRET',
      'SMS_CODES_AUTH_TOKEN',
      'SMS_EVENTS_API_KEY_SECRET',
      'SMS_EVENTS_AUTH_TOKEN',
      'WHATSAPP_ACCESS_TOKEN',
      'WHATSAPP_BUSINESS_ACCOUNT_ID',
      'STORAGE_KEY',
      'ASSISTANT_API_KEY',
      'MAIL_WEBHOOK_SECRET',
      'OAUTH_GOOGLE_WEB_CLIENT_ID',
      'OAUTH_APPLE_WEB_PRIVATE_KEY',
    ];
    const qa = (extra = '', backupEnv) =>
      preflight(
        `DEPLOY_KIND=qa\nINBOX_HOST=inbox.example.com\nINBOX_PASSWORD=pw\n${extra}`,
        backupEnv,
      );
    const empty = channelKeys.map((key) => `${key}=\n`).join('');

    it('refuses a kind that is neither qa nor empty, naming the key and the value', () => {
      expect(preflight('DEPLOY_KIND=prod\n')).toContain(
        "FAIL  DEPLOY_KIND is 'prod': it accepts only 'qa', or empty for production",
      );
    });

    it('takes an empty kind as production', () => {
      expect(preflight('DEPLOY_KIND=\n')).toContain(
        'ok    DEPLOY_KIND is empty: a production deploy',
      );
    });

    it.each(channelKeys)('passes %s empty under qa', (key) => {
      expect(qa(`${key}=\n`)).not.toContain(`FAIL  ${key} is not empty`);
    });

    it.each(channelKeys)('refuses %s empty without the mark', (key) => {
      expect(preflight(`${key}=\n`)).toContain(`FAIL  ${key} is not empty`);
    });

    it('says each channel is off when its keys are empty', () => {
      const lines = qa(empty);
      expect(lines).toContain('ok    SMS is off (QA)');
      expect(lines).toContain('ok    WhatsApp is off (QA)');
      expect(lines).toContain('ok    storage is off (QA)');
      expect(lines).toContain('ok    Google sign-in is off (QA)');
      expect(lines).toContain('ok    Apple sign-in is off (QA)');
      expect(lines).toContain('ok    assistant is off (QA)');
      expect(lines).toContain('ok    mail webhook is off (QA)');
    });

    it('does not say a channel is off while one of its keys is set', () => {
      expect(qa('SMS_CODES_AUTH_TOKEN=\nSMS_EVENTS_FROM=+15550001111\n')).not.toContain(
        'ok    SMS is off (QA)',
      );
    });

    it.each(['ADDRESS_API_KEY', 'SOIRELY_OWN_ORGANISATIONS'])(
      'passes %s empty under qa, and refuses it in production',
      (key) => {
        expect(qa(`${key}=\n`)).not.toContain(`FAIL  ${key} is not empty`);
        expect(preflight(`${key}=\n`)).toContain(`FAIL  ${key} is not empty`);
      },
    );

    it('runs a QA deploy with no backup.env without its backup, and production never', () => {
      expect(qa()).toContain('ok    the backup is off (QA): there is no deploy/backup.env');
      expect(qa()).not.toContain('FAIL  deploy/backup.env exists (copy deploy/backup.env.example)');
      expect(preflight('')).toContain(
        'FAIL  deploy/backup.env exists (copy deploy/backup.env.example)',
      );
    });

    it('tells deploy.sh the backup is off only on a QA deploy with no backup.env', () => {
      const dir = mkdtempSync(join(tmpdir(), 'deploy-preflight-'));
      const backup = (env, withBackupEnv) => {
        writeFileSync(join(dir, '.env'), env, { mode: 0o600 });
        const backupEnvFile = join(dir, withBackupEnv ? 'backup.env' : 'none.env');
        if (withBackupEnv) writeFileSync(backupEnvFile, '', { mode: 0o600 });
        return spawnSync('bash', ['deploy/preflight.sh', '--backup'], {
          env: {
            PATH: process.env.PATH,
            DEPLOY_ENV_FILE: join(dir, '.env'),
            BACKUP_ENV_FILE: backupEnvFile,
          },
          encoding: 'utf8',
        }).stdout.trim();
      };
      expect(backup('DEPLOY_KIND=qa\n', false)).toBe('off');
      expect(backup('DEPLOY_KIND=qa\n', true)).toBe('on');
      expect(backup('DEPLOY_KIND=\n', false)).toBe('on');
    });

    it("checks a QA deploy's backup.env as production's when it has one", () => {
      expect(qa('', 'BACKUP_RECIPIENT=nope\n')).toContain(
        'FAIL  BACKUP_RECIPIENT is not an age public key (age1…): the identity never goes on the server',
      );
    });

    it.each(['APP_HOST', 'MAILER_DSN'])('still refuses %s empty under qa', (key) => {
      expect(qa(`${key}=\n`)).toContain(`FAIL  ${key} is not empty`);
    });

    it('refuses an empty INBOX_PASSWORD under qa, and not in production', () => {
      expect(
        preflight('DEPLOY_KIND=qa\nINBOX_HOST=inbox.example.com\nINBOX_PASSWORD=\n'),
      ).toContain('FAIL  INBOX_PASSWORD is empty: a QA deploy catches its mail in the inbox');
      expect(
        preflight('INBOX_PASSWORD=\n').filter((line) => line.includes('INBOX_PASSWORD')),
      ).toEqual([]);
    });

    it.each(['"qa"', "'qa'", 'qa # the kind'])('reads the kind %s as qa', (value) => {
      expect(preflight(`DEPLOY_KIND=${value}\n`)).toContain(
        'ok    DEPLOY_KIND is qa: the paid channels may be off, and mail is caught in the inbox',
      );
    });
  });

  describe('the alerts and the log (sc-86645)', () => {
    const dsn = 'https://0123abcd@o4508.ingest.de.sentry.io/4509';

    it('refuses a server without the Sentry key, in production and under qa', () => {
      expect(preflight('')).toContain('FAIL  SENTRY_DSN is set');
      expect(preflight('SENTRY_DSN=\n')).toContain('FAIL  SENTRY_DSN is not empty');
      expect(
        preflight('DEPLOY_KIND=qa\nINBOX_HOST=inbox.example.com\nINBOX_PASSWORD=pw\nSENTRY_DSN=\n'),
      ).toContain('FAIL  SENTRY_DSN is not empty');
    });

    it("passes a DSN on Sentry's EU region", () => {
      expect(preflight(`SENTRY_DSN=${dsn}\n`)).toContain(
        "ok    SENTRY_DSN is a project on Sentry's EU region",
      );
    });

    it.each([
      'https://0123abcd@o4508.ingest.us.sentry.io/4509',
      'https://0123abcd@o4508.ingest.sentry.io/4509',
      'not-a-dsn',
    ])("refuses %s, which is not on Sentry's EU region", (value) => {
      expect(preflight(`SENTRY_DSN=${value}\n`)).toContain(
        "FAIL  SENTRY_DSN is not a DSN on Sentry's EU region (https://<key>@o<n>.ingest.de.sentry.io/<project>)",
      );
    });

    it('passes Axiom off with no token', () => {
      const lines = preflight('AXIOM_ENABLED=false\nAXIOM_TOKEN=\n');
      expect(lines).toContain('ok    AXIOM_ENABLED is false: the log is shipped nowhere');
      expect(lines.filter((line) => /^FAIL {2}AXIOM_(ENABLED|TOKEN)/.test(line))).toEqual([]);
    });

    it('refuses Axiom on with no token, naming the key', () => {
      expect(preflight('AXIOM_ENABLED=true\nAXIOM_TOKEN=\n')).toContain(
        'FAIL  AXIOM_TOKEN is empty: AXIOM_ENABLED is true, so the log shipper needs it',
      );
    });

    it('passes Axiom on with a token and an address', () => {
      expect(
        preflight(
          'AXIOM_ENABLED=true\nAXIOM_TOKEN=xaat-1\nAXIOM_URL=https://eu-central-1.aws.edge.axiom.co/v1/ingest/soirely\n',
        ),
      ).toContain(
        'ok    AXIOM_ENABLED is true: every line is shipped to https://eu-central-1.aws.edge.axiom.co/v1/ingest/soirely',
      );
    });

    it('refuses a setting that is neither true nor false', () => {
      expect(preflight('AXIOM_ENABLED=yes\n')).toContain(
        "FAIL  AXIOM_ENABLED is 'yes': it accepts only true or false",
      );
    });

    it("sends Axiom's address, by default, to its EU Central 1 edge", () => {
      expect(readFileSync('deploy/env.example', 'utf8')).toMatch(
        /^AXIOM_URL=https:\/\/eu-central-1\.aws\.edge\.axiom\.co\/v1\/ingest\/soirely$/m,
      );
      expect(readFileSync('deploy/env.example', 'utf8')).toMatch(/^AXIOM_ENABLED=false /m);
    });
  });
  describe('billing (sc-159404)', () => {
    const paddleKeys = [
      'PADDLE_API_BASE',
      'PADDLE_API_KEY',
      'PADDLE_WEBHOOK_SECRET',
      'PADDLE_CLIENT_TOKEN',
    ];
    const live = {
      PADDLE_API_BASE: 'https://api.paddle.com',
      PADDLE_API_KEY: randomUUID(),
      PADDLE_WEBHOOK_SECRET: randomUUID(),
      PADDLE_CLIENT_TOKEN: 'live_token',
    };
    const env = (values) =>
      Object.entries({
        PADDLE_REVIEW_PREVIEW: '0',
        PADDLE_REVIEW_ACCOUNT_IDS: '',
        PUBLIC_EUR_PRICES: '0',
        PADDLE_CHECKOUT_ENABLED: '0',
        ...values,
      })
        .map(([key, value]) => `${key}=${value}\n`)
        .join('');
    const fails = (lines) =>
      lines.filter((line) => line.startsWith('FAIL  ') && /PADDLE|billing/.test(line));

    it('lists the four keys under a Billing heading in env.example', () => {
      const example = readFileSync('deploy/env.example', 'utf8');
      expect(example).toMatch(/^# ── Billing /m);
      for (const key of paddleKeys) expect(example).toMatch(new RegExp(`^${key}=`, 'm'));
    });

    it('says billing is off in production when all four are empty', () => {
      const lines = preflight(env(Object.fromEntries(paddleKeys.map((key) => [key, '']))));
      expect(lines).toContain('ok    billing is off: the four Paddle keys are empty');
      expect(fails(lines)).toEqual([]);
    });

    it('says billing is on in production when all four are live', () => {
      const lines = preflight(env(live));
      expect(lines).toContain('ok    billing is on, against https://api.paddle.com');
      expect(fails(lines)).toEqual([]);
    });

    it.each([
      [
        'the sandbox base',
        { PADDLE_API_BASE: 'https://sandbox-api.paddle.com' },
        "FAIL  PADDLE_API_BASE is Paddle's sandbox: production bills against https://api.paddle.com or not at all",
      ],
      [
        'another base',
        { PADDLE_API_BASE: 'https://example.com' },
        'FAIL  PADDLE_API_BASE is not https://api.paddle.com',
      ],
      [
        'a test_ client token',
        { PADDLE_CLIENT_TOKEN: 'test_abc' },
        "FAIL  PADDLE_CLIENT_TOKEN starts with test_, which is Paddle's sandbox: use the live client-side token",
      ],
    ])('refuses %s', (_, change, failure) => {
      expect(fails(preflight(env({ ...live, ...change })))).toEqual([failure]);
    });

    it.each(paddleKeys)('refuses a production deploy with only %s empty', (key) => {
      expect(fails(preflight(env({ ...live, [key]: '' })))).toEqual([
        expect.stringContaining(`empty: ${key}`),
      ]);
    });

    it('refuses one set key with the other three empty', () => {
      const lines = preflight(
        env({
          ...Object.fromEntries(paddleKeys.map((key) => [key, ''])),
          PADDLE_API_KEY: randomUUID(),
        }),
      );
      expect(fails(lines)).toEqual([expect.stringContaining('billing is half set')]);
    });

    it('names each key a deploy without Paddle keys lacks', () => {
      expect(fails(preflight(env({ APP_HOST: 'x' })))).toEqual(
        paddleKeys.map((key) => `FAIL  ${key} is set`),
      );
    });

    it('lets a QA deploy leave all four empty, and say so', () => {
      const lines = preflight(
        `DEPLOY_KIND=qa\nINBOX_HOST=i\nINBOX_PASSWORD=p\n${env(Object.fromEntries(paddleKeys.map((key) => [key, ''])))}`,
      );
      expect(lines).toContain('ok    billing is off (QA)');
      expect(fails(lines)).toEqual([]);
    });

    it('does not refuse sandbox values under qa', () => {
      const lines = preflight(
        `DEPLOY_KIND=qa\nINBOX_HOST=i\nINBOX_PASSWORD=p\n${env({ ...live, PADDLE_API_BASE: 'https://sandbox-api.paddle.com', PADDLE_CLIENT_TOKEN: 'test_x' })}`,
      );
      expect(fails(lines)).toEqual([]);
    });
  });

  describe("the host's journal", () => {
    const passes = 'ok    the journal keeps 30 days, on disk, up to 3G, with no rate limit';

    it('passes a journal set to 30 days, on disk, 3G and no rate limit', () => {
      const lines = preflight('', undefined);

      expect(lines).toContain(passes);
      expect(lines.filter((line) => line.includes('journal'))).toEqual([passes]);
    });

    it('reads the last value set, as a drop-in overrides the main file', () => {
      expect(preflight('', undefined, `[Journal]\nMaxRetentionSec=1year\n${journal}`)).toContain(
        passes,
      );
      expect(preflight('', undefined, `${journal}MaxRetentionSec=1year\n`)).toContain(
        'FAIL  the journal lacks MaxRetentionSec=30day: set it in /etc/systemd/journald.conf.d, or lines are kept with no time limit',
      );
    });

    it.each([
      ['MaxRetentionSec', 'lines are kept with no time limit'],
      ['Storage', 'a reboot loses the logs'],
      ['SystemMaxUse', 'it can fill the disk'],
      ['RateLimitIntervalSec', 'a flood loses lines'],
    ])('refuses a journal without %s, naming it', (key, why) => {
      const without = journal.replace(new RegExp(`^${key}=.*\n`, 'm'), '');
      const lines = preflight('', undefined, without);

      expect(lines.filter((line) => line.includes('journal'))).toEqual([
        `FAIL  the journal lacks ${key}=${{ MaxRetentionSec: '30day', Storage: 'persistent', SystemMaxUse: '3G', RateLimitIntervalSec: '0' }[key]}: set it in /etc/systemd/journald.conf.d, or ${why}`,
      ]);
    });

    it('refuses a journal left on its defaults', () => {
      const lines = preflight('', undefined, '[Journal]\n#Storage=auto\n');

      expect(lines.filter((line) => line.startsWith('FAIL  the journal lacks'))).toHaveLength(4);
    });

    it('refuses a journal whose configuration reads as empty', () => {
      const lines = preflight('', undefined, '');

      expect(lines.filter((line) => line.includes('journal'))).toEqual([
        "FAIL  the journal's configuration could not be read (systemd-analyze cat-config systemd/journald.conf printed nothing): the deploy cannot tell how long lines are kept",
      ]);
    });

    it('refuses a host with no journald', () => {
      const dir = mkdtempSync(join(tmpdir(), 'deploy-preflight-'));
      const envFile = join(dir, '.env');
      writeFileSync(envFile, '', { mode: 0o600 });
      const { stdout } = spawnSync('/bin/bash', ['deploy/preflight.sh'], {
        env: { PATH: dir, DEPLOY_ENV_FILE: envFile, DEPLOY_SECRETS_DIR: dir },
        encoding: 'utf8',
      });

      expect(stdout).toContain('FAIL  the host has no journald');
    });
  });
});
