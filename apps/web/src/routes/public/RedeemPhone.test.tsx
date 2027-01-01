import { ApiError } from '@soirely/api-client';
import { createRef } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from '../../api.ts';
import { PhoneCodeStep } from './RedeemPhone.tsx';

const NOTE = 'The text could not be sent. Try again in a moment.';

function codeStep() {
  render(
    <PhoneCodeStep
      signIn={async () => ({})}
      handle="h1"
      number="+2348035550142"
      titleRef={createRef()}
      fieldRef={createRef()}
      onLeave={() => undefined}
    />,
  );
}

describe('a failed Text it to me instead on the staff link’s code step (sc-146027)', () => {
  beforeEach(() => {
    vi.spyOn(api, 'phoneSignInOpening').mockResolvedValue({
      cooldownSeconds: 0,
      codeState: 'live',
      route: 'whatsapp',
      textAvailable: true,
      whatsAppFailed: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('says the text could not be sent, as an alert, and keeps the step as it was', async () => {
    vi.spyOn(api, 'textPhoneSignInInstead').mockRejectedValue(
      new ApiError({ type: 'about:blank', title: 'Conflict', status: 409 }),
    );
    codeStep();
    const tap = await screen.findByRole('button', { name: 'Text it to me instead' });
    tap.focus();
    fireEvent.click(tap);

    expect((await screen.findByRole('alert')).textContent).toBe(NOTE);
    expect(screen.getByRole('heading', { name: 'Check WhatsApp' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Text it to me instead' })).toBe(
      document.activeElement,
    );
  });

  it('says the same when the tap never reaches the server', async () => {
    vi.spyOn(api, 'textPhoneSignInInstead').mockRejectedValue(new TypeError('Failed to fetch'));
    codeStep();
    fireEvent.click(await screen.findByRole('button', { name: 'Text it to me instead' }));

    expect((await screen.findByRole('alert')).textContent).toBe(NOTE);
  });

  it('drops the note once the next tap gets through', async () => {
    vi.spyOn(api, 'textPhoneSignInInstead')
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(undefined);
    codeStep();
    fireEvent.click(await screen.findByRole('button', { name: 'Text it to me instead' }));
    await screen.findByText(NOTE);
    fireEvent.click(screen.getByRole('button', { name: 'Text it to me instead' }));

    expect(await screen.findByRole('heading', { name: 'Check your messages' })).toBeTruthy();
    expect(screen.queryByText(NOTE)).toBeNull();
  });
});
