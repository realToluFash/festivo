import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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
});
