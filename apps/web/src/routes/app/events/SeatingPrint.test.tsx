import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@soirely/api-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../../i18n/index.ts';
import { api } from '../../../api.ts';
import { __setSessionState, type Session } from '../../../session.ts';
import { membership } from '../../../test-memberships.ts';
import { saveSheet } from './kitchenSheet.ts';
import { SeatingPrint } from './SeatingPrint.tsx';

vi.mock('./kitchenSheet.ts', () => ({ saveSheet: vi.fn() }));

function inOrganisation(countryCode: string): void {
  const session: Session = {
    name: 'Folake Adeyemi',
    email: 'folake@ire.events',
    verified: true,
    complete: true,
    awaiting: null,
    providers: [],
    userId: 'u1',
    needsOrganisation: false,
    hasPassword: true,
    organisation: membership({ countryCode }),
    organisations: [],
    organisationCountry: countryCode,
    timezone: null,
    waitingFor: null,
  };

  __setSessionState({ status: 'signedIn', session });
}

function openPrint(): void {
  render(<SeatingPrint eventId="ev_1" readOnly={false} around={(button) => button} />);
  fireEvent.click(screen.getByRole('button', { name: /print/i }));
}

describe('SeatingPrint', () => {
  beforeEach(() => inOrganisation('GB'));
  afterEach(() => vi.restoreAllMocks());

  it('opens on A4 for an organisation in the United Kingdom, whatever the browser’s language', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-US');
    openPrint();

    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'A4' }).checked).toBe(true);
    expect(
      screen.getByText('A4 is the usual size where Ìrè Events is based (United Kingdom).'),
    ).toBeTruthy();
  });

  it('opens on US Letter for an organisation in the United States, whatever the browser’s language', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-GB');
    inOrganisation('US');
    openPrint();

    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'US Letter' }).checked).toBe(true);
    expect(
      screen.getByText('US Letter is the usual size where Ìrè Events is based (United States).'),
    ).toBeTruthy();
  });

  it('opens on A4 for a country code CLDR does not know, naming it as the settings hold it', () => {
    inOrganisation('XX');
    openPrint();

    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'A4' }).checked).toBe(true);
    expect(screen.getByText('A4 is the usual size where Ìrè Events is based (XX).')).toBeTruthy();
  });

  it('prints the other size when it is chosen', async () => {
    const make = vi
      .spyOn(api, 'seatingPrintPdf')
      .mockResolvedValue({ name: 'lists.pdf', bytes: new Uint8Array() } as never);
    openPrint();
    fireEvent.click(screen.getByRole('radio', { name: 'US Letter' }));
    fireEvent.click(screen.getAllByRole('button', { name: /download/i })[0]!);

    await waitFor(() => expect(make).toHaveBeenCalled());
    expect(make.mock.calls[0]?.[2]).toBe('letter');
  });

  it('retries a failed image as an image, not as the PDF', async () => {
    const make = vi
      .spyOn(api, 'seatingPrintPdf')
      .mockRejectedValueOnce(new Error('no'))
      .mockResolvedValue({ name: 'plan.png', bytes: new Uint8Array() } as never);

    render(<SeatingPrint eventId="ev_1" readOnly={false} around={(button) => button} />);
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

    render(<SeatingPrint eventId="ev_1" readOnly={false} around={(button) => button} />);
    fireEvent.click(screen.getByRole('button', { name: /print/i }));
    fireEvent.click(screen.getByRole('button', { name: /floor plan as an image/i }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Floor plan could not be made: some tables, rows and seats are too close together to label each one clearly, even across several pages. Nothing on the plan changed.',
    );
    expect(screen.queryByRole('button', { name: /try again/i })).toBeNull();
  });

  it('offers Who sits where as a PDF, says it is preparing, then names the file it saved', async () => {
    let made: (file: {
      name: string;
      type: string;
      bytes: Uint8Array<ArrayBuffer>;
    }) => void = () => {};
    const make = vi.spyOn(api, 'seatingPrintPdf').mockReturnValue(
      new Promise((resolve) => {
        made = resolve;
      }),
    );

    render(<SeatingPrint eventId="ev_1" readOnly around={(button) => button} />);
    fireEvent.click(screen.getByRole('button', { name: /print/i }));
    expect(screen.getByText('For the door')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Download Who sits where' }));

    expect((await screen.findByRole('status')).textContent).toBe('Preparing Who sits where…');
    expect(make.mock.calls[0]?.slice(0, 2)).toEqual(['ev_1', 'who-sits-where']);
    made({
      name: 'Owambe – Who sits where.pdf',
      type: 'application/pdf',
      bytes: new Uint8Array(),
    });
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe(
        'Downloaded: Owambe – Who sits where.pdf',
      ),
    );
  });

  it('saves a parted plan sent with no file name as the .zip the response says it is', async () => {
    vi.spyOn(api, 'seatingPrintPdf').mockResolvedValue({
      name: null,
      type: 'application/zip',
      bytes: new Uint8Array(),
    } as never);

    render(<SeatingPrint eventId="ev_1" readOnly={false} around={(button) => button} />);
    fireEvent.click(screen.getByRole('button', { name: /print/i }));
    fireEvent.click(screen.getByRole('button', { name: /floor plan as an image/i }));

    await waitFor(() =>
      expect(saveSheet).toHaveBeenCalledWith(
        expect.any(Uint8Array),
        'Floor plan.zip',
        'application/zip',
      ),
    );
  });
});
