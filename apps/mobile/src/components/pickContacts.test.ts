import { beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({
  platform: { OS: 'android' },
  picker: {
    canPickMany: vi.fn(() => true as boolean | undefined),
    pickMany: vi.fn(async () => [] as unknown[]),
    allowed: vi.fn(() => false),
    asked: vi.fn(() => false),
    ask: vi.fn(async () => false),
    pickOne: vi.fn(async () => null as unknown),
  },
}));

vi.mock('react-native', () => ({
  Platform: native.platform,
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
  codegenNativeCommands: () => ({}),
}));
vi.mock('../../modules/contact-picker/index.ts', () => ({ contactPicker: native.picker }));
vi.mock('@soirely/api-client', () => ({ ApiError: class {}, ApiUnreachableError: class {} }));
vi.mock('@soirely/domain', () => ({}));
vi.mock('react-native-safe-area-context', () => ({}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../api.ts', () => ({ api: {} }));
vi.mock('../contactNumberLabel.ts', () => ({}));
vi.mock('../i18n/index.ts', () => ({ currentLocale: () => 'en' }));
vi.mock('../theme/tokens.ts', () => ({ tokens: new Proxy({}, { get: () => 0 }) }));
vi.mock('./AlertLine.tsx', () => ({}));
vi.mock('./Amber.tsx', () => ({}));
vi.mock('./EventsSearch.tsx', () => ({}));
vi.mock('./Field.tsx', () => ({}));
vi.mock('./FormLayers.tsx', () => ({}));
vi.mock('./Glyph.tsx', () => ({}));
vi.mock('./AccountCard.tsx', () => ({}));
vi.mock('./PhoneEntry.tsx', () => ({}));
vi.mock('./RadioMark.tsx', () => ({}));
vi.mock('./ReadOnlyRefusal.tsx', () => ({}));
vi.mock('./ReadOut.tsx', () => ({}));
vi.mock('./screenReaderFocus.ts', () => ({}));
vi.mock('./SettingsParts.tsx', () => ({}));
vi.mock('./SummaryOverlays.tsx', () => ({}));
vi.mock('./SummaryRows.tsx', () => ({}));
vi.mock('./Text.tsx', () => ({}));
vi.mock('./useLeaveAsk.ts', () => ({}));
vi.mock('../signedIn.ts', () => ({}));

const { pickContacts } = await import('./GuestsFromContacts.tsx');

const person = { name: 'Ada', numbers: [], email: null };

describe('From contacts on Android 17 and later asks for no permission (sc-105996)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    native.picker.allowed.mockReturnValue(false);
    native.picker.asked.mockReturnValue(false);
    native.platform.OS = 'android';
    native.picker.canPickMany.mockReturnValue(true);
    native.picker.pickMany.mockResolvedValue([person]);
  });

  it('picks many without asking, checking or falling back to the one-person picker', async () => {
    expect(await pickContacts()).toEqual({ kind: 'picked', people: [person], refused: false });
    expect(native.picker.allowed).not.toHaveBeenCalled();
    expect(native.picker.ask).not.toHaveBeenCalled();
    expect(native.picker.pickOne).not.toHaveBeenCalled();
  });

  it('says nothing was picked, and not refused, when the pick is empty', async () => {
    native.picker.pickMany.mockResolvedValue([]);

    expect(await pickContacts()).toEqual({ kind: 'nothing', refused: false });
  });

  it.each([false, undefined])('keeps the sc-7579 order when canPickMany is %s', async (can) => {
    native.picker.canPickMany.mockReturnValue(can);
    native.picker.allowed.mockReturnValue(true);

    expect(await pickContacts()).toEqual({ kind: 'choose' });
    expect(native.picker.pickMany).not.toHaveBeenCalled();
  });

  it('asks once, then falls to the one-person picker once refused, below Android 17', async () => {
    native.picker.canPickMany.mockReturnValue(false);
    native.picker.pickOne.mockResolvedValue(person);

    expect(await pickContacts()).toEqual({ kind: 'picked', people: [person], refused: true });
    expect(native.picker.ask).toHaveBeenCalledOnce();
  });
});
