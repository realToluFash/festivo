import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { servicesAfterMigrations, servicesToWait } from './qa-env.mjs';

const services = {
  postgres: { restart: 'unless-stopped' },
  'db-seed': { restart: 'no' },
  'notification-worker': {
    restart: 'unless-stopped',
    labels: { 'soirely.after-migrations': 'true' },
  },
  web: { restart: 'unless-stopped', labels: { other: 'true' } },
};

describe('the services a stack waits on', () => {
  it('leaves out one-shot containers and those that need the migrations', () => {
    expect(servicesToWait(services)).toEqual(['postgres', 'web']);
  });

  it('waits on the ones that need the migrations after migrating', () => {
    expect(servicesAfterMigrations(services)).toEqual(['notification-worker']);
  });
});

describe('compose.yaml', () => {
  const { services: stack } = parse(
    readFileSync(new URL('../compose.yaml', import.meta.url), 'utf8'),
    { merge: true },
  );

  it('brings every lasting service back after Docker restarts', () => {
    const lasting = [...servicesToWait(stack), ...servicesAfterMigrations(stack)];

    expect(lasting.filter((name) => stack[name].restart !== 'unless-stopped')).toEqual([]);
  });

  it("keeps one image for every service built from the API's Dockerfile", () => {
    const built = Object.values(stack).filter(
      (service) => service.build?.context === './services/api',
    );

    expect(built.length).toBeGreaterThan(1);
    expect(new Set(built.map((service) => service.image)).size).toBe(1);
    expect(built[0].image).toBeDefined();
  });

  it('runs the bucket script each time the store starts', () => {
    expect(stack.storage.volumes).toContain(
      './infra/storage/ready.d:/etc/localstack/init/ready.d:ro',
    );
  });

  it("copies the store's objects to a volume and puts them back, as LocalStack keeps none (sc-205453)", () => {
    expect(stack.storage.volumes).toContain(
      './infra/storage/persist.py:/etc/localstack/persist.py:ro',
    );
    expect(stack.storage.volumes).toContain('storage-data:/persist');
    expect(stack.storage.entrypoint).toEqual(['/etc/localstack/entrypoint.sh']);
  });

  it('puts the saved objects back after the buckets are configured and before it starts saving', () => {
    const script = readFileSync(
      new URL('../infra/storage/ready.d/buckets.sh', import.meta.url),
      'utf8',
    );
    const configured = script.indexOf('put-bucket-policy');
    const restored = script.indexOf('persist.py restore');
    const saving = script.indexOf('persist.py loop');

    expect(configured).toBeGreaterThanOrEqual(0);
    expect(restored).toBeGreaterThan(configured);
    expect(saving).toBeGreaterThan(restored);
  });

  it('copies a running store out before anything recreates it (sc-205453)', () => {
    const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
    const justfile = source('../Justfile');
    const up = justfile.slice(justfile.indexOf('\nup:'));

    expect(up.indexOf('seed-storage-volume.mjs')).toBeGreaterThan(0);
    expect(up.indexOf('seed-storage-volume.mjs')).toBeLessThan(up.indexOf('{{COMPOSE}} up'));

    const qa = source('./qa-env.mjs');
    const checkout = qa.slice(qa.indexOf('function checkout('));
    expect(checkout.indexOf('seed-storage-volume.mjs')).toBeGreaterThan(0);
    expect(checkout.indexOf('seed-storage-volume.mjs')).toBeLessThan(
      checkout.indexOf('rebuildCommands('),
    );

    const dev = source('./dev-env.mjs');
    const start = dev.slice(dev.indexOf('export function startStack'));
    expect(start.indexOf('seed-storage-volume.mjs')).toBeGreaterThan(0);
    expect(start.indexOf('seed-storage-volume.mjs')).toBeLessThan(
      start.indexOf("'compose', 'up', '-d', '--build'"),
    );
  });

  it('saves on a stop only once the objects are back', () => {
    const script = readFileSync(
      new URL('../infra/storage/ready.d/buckets.sh', import.meta.url),
      'utf8',
    );

    expect(script.indexOf('touch ')).toBeGreaterThan(script.indexOf('persist.py restore'));
    expect(script.indexOf('touch ')).toBeLessThan(script.indexOf('persist.py loop'));
  });

  it('loads the mocks each time Smocker starts, as they are lost with the process', () => {
    expect(stack.smocker.volumes).toContain('./infra/smocker:/mocks:ro');
    expect(stack.smocker.command.at(-1)).toContain('--post-file /tmp/mocks.yml');
  });

  it('forwards the mocked invoice PDF port from inside the api and scheduler, not from a sidecar', () => {
    expect(Object.keys(stack).filter((name) => name.endsWith('-smocker-loopback'))).toEqual([]);
    expect(stack.api.environment.SMOCKER_LOOPBACK_PORT).toContain('SMOCKER_MOCK_PORT');
    expect(stack.scheduler.environment).toBe(stack.api.environment);
    expect(
      readFileSync(new URL('../services/api/bin/docker-entrypoint', import.meta.url), 'utf8'),
    ).toMatch(/^\s*socat "TCP6-LISTEN:\$\{SMOCKER_LOOPBACK_PORT\}[^"]*" TCP:smocker:8080 &$/m);
  });

  it('puts the published port into the mocks before either loader posts them', () => {
    const substitution = 's/SMOCKER_MOCK_PORT/$$SMOCKER_MOCK_PORT/g';
    const loaders = {
      smocker: stack.smocker.command.at(-1),
      'smocker-init': stack['smocker-init'].entrypoint.at(-1),
    };

    for (const [name, script] of Object.entries(loaders)) {
      const substituted = script.indexOf(substitution);
      const posted = script.search(
        /--post-file \/tmp\/mocks\.yml|--data-binary "@\/tmp\/mocks\.yml"/,
      );

      expect(substituted, name).toBeGreaterThanOrEqual(0);
      expect(posted, name).toBeGreaterThan(substituted);
    }
  });
});
