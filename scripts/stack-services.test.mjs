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

  it('loads the mocks each time Smocker starts, as they are lost with the process', () => {
    expect(stack.smocker.volumes).toContain('./infra/smocker:/mocks:ro');
    expect(stack.smocker.command.at(-1)).toContain('--post-file /mocks/mocks.yml');
  });
});
