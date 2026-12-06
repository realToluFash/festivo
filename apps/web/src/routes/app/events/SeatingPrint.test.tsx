import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@soirely/api-client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import '../../../i18n/index.ts';
import { api } from '../../../api.ts';
import { SeatingPrint } from './SeatingPrint.tsx';

vi.mock('./kitchenSheet.ts', () => ({ saveSheet: vi.fn() }));

describe('SeatingPrint', () => {
  afterEach(() => vi.restoreAllMocks());

  it('retries a failed image as an image, not as the PDF', async () => {
    const make = vi
      .spyOn(api, 'seatingPrintPdf')
      .mockRejectedValueOnce(new Error('no'))
      .mockResolvedValue({ name: 'plan.png', bytes: new Uint8Array() } as never);

    render(<SeatingPrint eventId="ev_1" readOnly={false} />);
    fireEvent.click(screen.getByRole('button', { name: /print/i }));
    fireEvent.click(screen.getByRole('button', { name: /floor plan as an image/i }));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));

    await waitFor(() => expect(make).toHaveBeenCalledTimes(2));
    expect(make.mock.calls[0]?.[3]).toBe('png');
    expect(make.mock.calls[1]?.[3]).toBe('png');
  });

  it('says a plan too dense for one page could not be made, with no try again', async () => {
    vi.spyOn(api, 'seatingPrintPdf').mockRejectedValue(
      new ApiError({
        type: 'https://soirely.com/errors/seating_plan_too_dense',
        title:
          'Some tables, rows and seats are too close together to label each one clearly, even across several pages.',
        status: 409,
      } as never),
    );

    render(<SeatingPrint eventId="ev_1" readOnly={false} />);
    fireEvent.click(screen.getByRole('button', { name: /print/i }));
    fireEvent.click(screen.getByRole('button', { name: /floor plan as an image/i }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Floor plan could not be made: some tables, rows and seats are too close together to label each one clearly, even across several pages. Nothing on the plan changed.',
    );
    expect(screen.queryByRole('button', { name: /try again/i })).toBeNull();
  });
});
