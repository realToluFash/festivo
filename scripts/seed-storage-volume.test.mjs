import { describe, expect, it } from 'vitest';

import { bucketsOf, needsSeeding } from './seed-storage-volume.mjs';

describe('seeding the storage volume', () => {
  it('seeds a running store that has no /persist mount', () => {
    expect(needsSeeding({ State: { Running: true }, Mounts: [] })).toBe(true);
  });

  it('leaves a store that already keeps its files, and one that is stopped', () => {
    const mounted = { State: { Running: true }, Mounts: [{ Destination: '/persist' }] };

    expect(needsSeeding(mounted)).toBe(false);
    expect(needsSeeding({ State: { Running: false }, Mounts: [] })).toBe(false);
    expect(needsSeeding(undefined)).toBe(false);
  });

  it("names the buckets from the running store's own environment", () => {
    const env = ['BUCKET_PRIVATE=priv', 'BUCKET_PUBLIC=pub', 'OTHER=x=y'];

    expect(bucketsOf({ Config: { Env: env } })).toEqual(['pub', 'priv']);
  });
});
