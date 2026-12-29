import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

// The stub lists its services and then thousands more, so a pipe into grep -q would
// break compose's output on every run rather than on some.
const restore = (services, { failing } = {}) => {
  const dir = mkdtempSync(join(tmpdir(), 'deploy-restore-'));
  const log = join(dir, 'docker.log');
  const docker = join(dir, 'docker');
  writeFileSync(
    docker,
    `#!/usr/bin/env bash
echo "$*" >>"${log}"
if [[ " $* " == *" config --services "* ]]; then
  printf '%s\\n' ${services.join(' ')}
  for i in $(seq 1 20000); do echo "unrelated-$i"; done
fi
if [[ " $* " == *" run --rm --no-deps api sh -ec "* ]]; then
  cd services/api && exec sh -ec "\${!#}"
fi
exit 0
`,
  );
  chmodSync(docker, 0o755);
  const php = join(dir, 'php');
  writeFileSync(
    php,
    `#!/usr/bin/env bash
echo "php $*" >>"${log}"
[[ "$2" != "${failing ?? ''}" ]]
`,
  );
  chmodSync(php, 0o755);
  const identity = join(dir, 'identity');
  writeFileSync(identity, '');
  const result = spawnSync('bash', ['deploy/restore.sh', '2026-11-23', identity], {
    env: {
      PATH: `${dir}:${process.env.PATH}`,
      RESTORE_KEY: 'key',
      RESTORE_SECRET: 'secret',
      RESTORE_PROJECT: 'rehearsal',
      RESTORE_COMPOSE_FILE: join(dir, 'compose.yaml'),
      RESTORE_IMAGE: 'soirely-backup:rehearsal',
      BACKUP_BUCKET: 'bucket',
      BACKUP_REGION: 'region',
    },
    encoding: 'utf8',
  });
  const calls = readFileSync(log, 'utf8').trim().split('\n');
  return { status: result.status, stderr: result.stderr, calls };
};

describe('the restore (sc-30204)', () => {
  it('reads the services once and stops every one that serves', () => {
    const { status, calls } = restore([
      'postgres',
      'proxy',
      'api',
      'notification-worker',
      'service-heartbeat',
      'scheduler',
      'backup',
    ]);

    expect(status).toBe(0);
    expect(calls.filter((call) => call.includes('config --services'))).toHaveLength(1);
    expect(calls.find((call) => call.includes(' stop '))).toMatch(
      / stop proxy api notification-worker service-heartbeat scheduler backup$/,
    );
  });

  it.each(['app:replay-guest-erasures', 'app:replay-staffing-erasures'])(
    'runs %s before the API serves, a step the scheduler never runs',
    (replay) => {
      const { calls } = restore(['postgres', 'api']);
      const run = calls.findIndex((call) => call.includes(replay));

      expect(run).toBeGreaterThan(-1);
      expect(calls.findIndex((call) => call.includes(' up -d --wait'))).toBeGreaterThan(run);
      expect(readFileSync('services/api/config/crontab', 'utf8')).not.toContain(replay);
    },
  );

  it('replays the record of deletions before any prune, a step the scheduler never runs (sc-156088)', () => {
    const { calls } = restore(['postgres', 'api']);
    const log = calls.join('\n');
    const replay = log.indexOf('app:replay-deletions');

    expect(replay).toBeGreaterThan(log.indexOf('doctrine:migrations:migrate'));
    expect(log.indexOf('app:(prune|erase)')).toBeGreaterThan(replay);
    expect(readFileSync('services/api/config/crontab', 'utf8')).not.toContain(
      'app:replay-deletions',
    );
  });

  it('erases overdue Assistant text and actors before the API serves (sc-206829)', () => {
    const { calls } = restore(['postgres', 'api']);
    const log = calls.join('\n');
    const [, pattern] = log.match(/grep -oE "([^"]+)" config\/crontab/);
    const crontab = readFileSync('services/api/config/crontab', 'utf8');

    expect(crontab.match(new RegExp(pattern, 'g'))).toContain('app:erase-assistant-text');
    expect(log.indexOf(' up -d --wait')).toBeGreaterThan(log.indexOf(pattern));
  });

  it('erases who pressed from stored cards before the API serves (sc-210734)', () => {
    const { status, calls } = restore(['postgres', 'api']);
    const erase = calls.indexOf(
      'php bin/console app:erase-run-of-show-card-links --no-interaction',
    );

    expect(status).toBe(0);
    expect(erase).toBeGreaterThan(-1);
    expect(calls.findIndex((call) => call.includes(' up -d --wait'))).toBeGreaterThan(erase);
  });

  it('erases overdue event update and guest reply deliveries before the API serves (sc-207432)', () => {
    const { status, calls } = restore(['postgres', 'api']);
    const erase = calls.indexOf('php bin/console app:erase-member-deliveries --no-interaction');

    expect(status).toBe(0);
    expect(erase).toBeGreaterThan(-1);
    expect(calls.findIndex((call) => call.includes(' up -d --wait'))).toBeGreaterThan(erase);
  });

  it('takes provider text off member email failures before the API serves or the worker resumes (sc-217316)', () => {
    const { status, calls } = restore(['postgres', 'api', 'notification-worker']);
    const erase = calls.indexOf(
      'php bin/console app:erase-member-failure-reasons --no-interaction',
    );

    expect(status).toBe(0);
    expect(erase).toBeGreaterThan(-1);
    expect(calls.findIndex((call) => call.includes(' up -d --wait'))).toBeGreaterThan(erase);
  });

  it.each(['app:erase-run-of-show-card-links', 'app:replay-staffing-erasures'])(
    'keeps the API closed when %s fails (sc-210734)',
    (failing) => {
      const { status, stderr, calls } = restore(['postgres', 'api'], { failing });

      expect(status).not.toBe(0);
      expect(stderr).toMatch(/The API stays closed/);
      expect(calls.some((call) => call.includes(' up -d'))).toBe(false);
    },
  );

  it('deletes expired audit entries before the API serves (sc-206776)', () => {
    const { status, calls } = restore(['postgres', 'api']);
    const prune = calls.indexOf('php bin/console app:prune-audit-entries --no-interaction');

    expect(status).toBe(0);
    expect(prune).toBeGreaterThan(-1);
    expect(calls.findIndex((call) => call.includes(' up -d --wait'))).toBeGreaterThan(prune);
  });

  it('keeps the API closed when the audit prune fails (sc-206776)', () => {
    const { status, stderr, calls } = restore(['postgres', 'api'], {
      failing: 'app:prune-audit-entries',
    });

    expect(status).not.toBe(0);
    expect(stderr).toMatch(/The API stays closed/);
    expect(calls).toContain('php bin/console app:prune-audit-entries --no-interaction');
    expect(calls.some((call) => call.includes(' up -d'))).toBe(false);
  });

  it('stops only those the project has', () => {
    const { calls } = restore(['postgres', 'api', 'scheduler']);

    expect(calls.find((call) => call.includes(' stop '))).toMatch(/ stop api scheduler$/);
  });

  it('refuses before fetching anything when the project has no api', () => {
    const { status, stderr, calls } = restore(['postgres', 'proxy']);

    expect(status).not.toBe(0);
    expect(stderr).toMatch(/no api service/);
    expect(calls.some((call) => call.startsWith('run '))).toBe(false);
  });
});
