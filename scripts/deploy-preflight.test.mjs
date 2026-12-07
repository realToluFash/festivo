import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const preflight = (env) => {
  const dir = mkdtempSync(join(tmpdir(), 'deploy-preflight-'));
  const envFile = join(dir, '.env');
  writeFileSync(envFile, env, { mode: 0o600 });
  const { stdout } = spawnSync('bash', ['deploy/preflight.sh'], {
    env: { PATH: process.env.PATH, DEPLOY_ENV_FILE: envFile, DEPLOY_SECRETS_DIR: dir },
    encoding: 'utf8',
  });
  return stdout.split('\n');
};

const rangesLines = (ranges) =>
  preflight(`MAIL_WEBHOOK_ALLOWED_RANGES="${ranges}"\n`).filter((line) =>
    line.includes('MAIL_WEBHOOK_ALLOWED_RANGES holds'),
  );

describe('the pre-flight', () => {
  it.each(['RP_HOST', 'SOIRELY_ANDROID_CERT_SHA256', 'SOIRELY_APPLE_APP_ID'])(
    'passes %s left empty, which turns its passkey file off',
    (key) => {
      expect(preflight(`${key}=\n`).filter((line) => line.includes(` ${key} `))).toEqual([]);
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

  describe('the QA mark (sc-127942)', () => {
    const channelKeys = [
      'SMS_CODES_AUTH_TOKEN',
      'SMS_EVENTS_AUTH_TOKEN',
      'WHATSAPP_ACCESS_TOKEN',
      'STORAGE_KEY',
      'ASSISTANT_API_KEY',
      'MAIL_WEBHOOK_SECRET',
      'OAUTH_GOOGLE_WEB_CLIENT_ID',
      'OAUTH_APPLE_WEB_PRIVATE_KEY',
    ];
    const qa = (extra = '') =>
      preflight(`DEPLOY_KIND=qa\nINBOX_HOST=inbox.example.com\nINBOX_PASSWORD=pw\n${extra}`);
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
});
