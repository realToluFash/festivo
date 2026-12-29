import { ApiError, type PhoneCodeOpening } from '@soirely/api-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({
  phoneOpening: vi.fn(),
  resendPhoneCode: vi.fn(),
  textPhoneCodeInstead: vi.fn(),
}));
const restart = vi.hoisted(() => vi.fn());
vi.mock('../api.ts', () => ({ api: server }));
vi.mock('../components/Field.tsx', () => ({ keysStayDown: () => undefined }));
vi.mock('./useCountdown.ts', () => ({ useCountdown: () => ({ left: 0, restart }) }));

// Just enough of React for one hook: state keeps its slot, and effects run once, on the first render.
const hook = vi.hoisted(() => ({ slots: [] as { value: unknown }[], at: 0, first: true }));
vi.mock('react', () => ({
  useState: (first: unknown) => {
    const state = (hook.slots[hook.at++] ??= { value: first });
    return [
      state.value,
      (next: unknown) => {
        state.value = typeof next === 'function' ? next(state.value) : next;
      },
    ];
  },
  useCallback: (made: unknown) => made,
  useEffect: (run: () => void) => {
    if (hook.first) run();
  },
}));

const { useCodeCheck: codeCheck } = await import('./useCodeCheck.ts');

const REFUSED = new ApiError({
  type: 'https://soirely.com/errors/phone_code_undeliverable',
  title: 'No.',
  status: 422,
});

function render() {
  hook.at = 0;
  const check = codeCheck('phone', 'p1');
  hook.first = false;

  return check;
}

async function opened(opening: Partial<PhoneCodeOpening>) {
  server.phoneOpening.mockResolvedValue({
    cooldownSeconds: 30,
    codeState: 'live',
    route: 'whatsapp',
    textAvailable: true,
    whatsAppFailed: false,
    ...opening,
  });
  render();
  await vi.waitFor(() => expect(restart).toHaveBeenCalledWith(30));
  restart.mockClear();

  return render();
}

describe('a phone code no text can follow (sc-201615)', () => {
  beforeEach(() => {
    Object.assign(hook, { slots: [], at: 0, first: true });
    vi.clearAllMocks();
  });

  it('offers no text while texts are closed, and says when WhatsApp failed', async () => {
    expect((await opened({ textAvailable: false })).wording).toMatchObject({
      offerText: false,
      undelivered: false,
    });
    Object.assign(hook, { slots: [], first: true });
    expect((await opened({ textAvailable: false, whatsAppFailed: true })).wording.undelivered).toBe(
      true,
    );
  });

  it('takes a refused text away, with the code, its channel and the countdown as they were', async () => {
    const check = await opened({});
    expect(check.wording.offerText).toBe(true);
    server.textPhoneCodeInstead.mockRejectedValue(REFUSED);

    await expect(check.textInstead()).resolves.toBe('refused');
    const after = render();
    expect(after.noText).toEqual({ which: 'text' });
    expect(after.textingFailed).toBeNull();
    expect(after.wording).toMatchObject({ line: 'whatsapp', offerText: false });
    expect(restart).not.toHaveBeenCalled();
  });

  it('keeps the last code and starts no countdown for a refused new one', async () => {
    const check = await opened({ route: 'sms_chosen', textAvailable: false });
    server.resendPhoneCode.mockRejectedValue(REFUSED);

    await expect(check.resend()).resolves.toBe('refused');
    const after = render();
    expect(after.noText).toEqual({ which: 'resend' });
    expect(after.status.kind).toBe('entering');
    expect(restart).not.toHaveBeenCalled();
  });

  it('drops the failure once a new code has gone', async () => {
    const check = await opened({ textAvailable: false, whatsAppFailed: true });
    server.resendPhoneCode.mockResolvedValue(60);
    server.phoneOpening.mockReturnValue(new Promise(() => {}));

    await expect(check.resend()).resolves.toBe('sent');
    expect(render().wording.undelivered).toBe(false);
    expect(restart).toHaveBeenCalledWith(60);
  });
});
