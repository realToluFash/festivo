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
          'The plan has too many tables, rows and seats too close together to label each one clearly on one page.',
        status: 409,
      } as never),
    );

    render(<SeatingPrint eventId="ev_1" readOnly={false} />);
    fireEvent.click(screen.getByRole('button', { name: /print/i }));
    fireEvent.click(screen.getByRole('button', { name: /floor plan as an image/i }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Floor plan could not be made: the plan has too many tables, rows and seats too close together to label each one clearly on one page. Nothing on the plan changed.',
    );
    expect(screen.queryByRole('button', { name: /try again/i })).toBeNull();
  });

  it('offers Who sits where as a PDF, says it is preparing, then names the file it saved', async () => {
    let made: (file: { name: string; bytes: Uint8Array<ArrayBuffer> }) => void = () => {};
    const make = vi.spyOn(api, 'seatingPrintPdf').mockReturnValue(
      new Promise((resolve) => {
        made = resolve;
      }),
    );

    render(<SeatingPrint eventId="ev_1" readOnly />);
    fireEvent.click(screen.getByRole('button', { name: /print/i }));
    expect(screen.getByText('For the door')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Download Who sits where' }));

    expect((await screen.findByRole('status')).textContent).toBe('Preparing Who sits where…');
    expect(make.mock.calls[0]?.slice(0, 2)).toEqual(['ev_1', 'who-sits-where']);
    made({ name: 'Owambe – Who sits where.pdf', bytes: new Uint8Array() });
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe(
        'Downloaded: Owambe – Who sits where.pdf',
      ),
    );
  });
});
