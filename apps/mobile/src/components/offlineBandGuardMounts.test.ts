import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const components = join('src', 'components');
const frame = readFileSync(join(components, 'AppFrame.tsx'), 'utf8');
const notifications = readFileSync(join(components, 'NotificationsFeed.tsx'), 'utf8');
const messages = readFileSync(join(components, 'messages', 'EventMessages.tsx'), 'utf8');

describe('the offline band touch guard mounts (sc-197443)', () => {
  it('measures the band and mounts the guard in the signed-in frame', () => {
    expect(frame).toMatch(
      /<OfflineBandBounds onBounds=\{bandGuard\.onBounds\}>\s*\{offlineBand\.band\}\s*<\/OfflineBandBounds>/,
    );
    expect(frame).toContain('{bandGuard.layer}');
  });

  it('passes the measured band and the guard layer to the notifications frame', () => {
    expect(notifications).toMatch(
      /band=\{\s*<OfflineBandBounds onBounds=\{bandGuard\.onBounds\}>\s*<OfflineBand stale=\{stale\} inFront=\{opened\} \/>\s*<\/OfflineBandBounds>\s*\}/,
    );
    expect(notifications).toContain('bandGuard={bandGuard.layer}');
  });

  it('measures the band and mounts the guard in the phone conversation', () => {
    expect(messages).toMatch(
      /<OfflineBandBounds onBounds=\{conversationGuard\.onBounds\}>\s*<OfflineBand stale=\{offline\} inFront=\{inFront\} \/>\s*<\/OfflineBandBounds>/,
    );
    expect(messages).toContain('{conversationGuard.layer}');
  });

  it('measures the band and mounts the guard in New message', () => {
    expect(messages).toMatch(
      /<OfflineBandBounds onBounds=\{composeGuard\.onBounds\}>\s*<OfflineBand stale=\{offline\} inFront=\{inFront\} \/>\s*<\/OfflineBandBounds>/,
    );
    expect(messages).toContain('{composeGuard.layer}');
  });
});
