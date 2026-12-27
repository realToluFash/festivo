import { beforeEach, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({ OS: 'ios', setColorScheme: vi.fn() }));

vi.mock('react-native', () => ({
  Appearance: { setColorScheme: phone.setColorScheme },
  Platform: phone,
}));

beforeEach(() => {
  vi.resetModules();
  phone.setColorScheme.mockReset();
});

it('asks iOS to draw its own controls light, whatever the phone is set to (sc-190496)', async () => {
  phone.OS = 'ios';
  await import('./launchLight.ts');

  expect(phone.setColorScheme.mock.calls).toEqual([['light']]);
});

it('asks nothing of Android', async () => {
  phone.OS = 'android';
  await import('./launchLight.ts');

  expect(phone.setColorScheme).not.toHaveBeenCalled();
});
