import { beforeEach, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({ OS: 'ios', setColorScheme: vi.fn() }));
const askedBeforeTheApp = vi.hoisted(() => vi.fn());

vi.mock('react-native', () => ({
  Appearance: { setColorScheme: phone.setColorScheme },
  Platform: phone,
}));
vi.mock('./launchScheme.ts', () => ({}));
vi.mock('expo-router/entry', () => {
  askedBeforeTheApp(phone.setColorScheme.mock.calls.length);

  return {};
});

beforeEach(() => {
  vi.resetModules();
  phone.setColorScheme.mockReset();
  askedBeforeTheApp.mockReset();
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

it('is asked before the app loads any screen', async () => {
  phone.OS = 'ios';
  await import('../../index.ts');

  expect(askedBeforeTheApp.mock.calls).toEqual([[1]]);
});
