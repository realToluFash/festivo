import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { COVER_STATES, REFUSED_LINE, SWATCHES } from './coverChoice.ts';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };

async function open(state: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/cover-choice?state=${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1 }, FIRST_LOAD);
}

const editor = () => screen.getByRole('group', { name: 'Cover' });
const save = () => within(editor()).getByRole('button', { name: 'Save' });
const swatches = () => within(editor()).getByRole('group', { name: 'Colour' });

describe('a colour as the event’s cover, on the web (sc-190511)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('opens Colour with no swatch chosen, Save off and the reason given', async () => {
    await open('colourOpen');

    expect(save().getAttribute('aria-disabled')).toBe('true');
    expect(within(swatches()).getAllByRole('radio')).toHaveLength(6);
    expect(within(swatches()).queryByRole('radio', { checked: true })).toBeNull();
    expect(screen.getByText('Choose a colour to save it.')).toBeDefined();
    expect(screen.getByText('No colour chosen yet')).toBeDefined();
  });

  it('names each swatch, and saves the one chosen by its name', async () => {
    await open('colourOpen');
    fireEvent.click(within(swatches()).getByRole('radio', { name: 'Forest' }));

    expect(within(swatches()).getByRole('radio', { name: 'Forest' })).toHaveProperty(
      'checked',
      true,
    );
    expect(save().getAttribute('aria-disabled')).toBe('false');

    fireEvent.click(save());

    expect(screen.getByText('Cover saved · Colour · Forest')).toBeDefined();
    expect(screen.queryByRole('group', { name: 'Cover' })).toBeNull();
  });

  it('paints each swatch from its own value, whatever the viewer’s scheme', async () => {
    await open('colourOpen');
    const fills = [...swatches().querySelectorAll<HTMLElement>('[data-swatch]')];

    expect(fills.map((fill) => fill.style.getPropertyValue('--ccFill'))).toEqual(
      SWATCHES.map(({ hex }) => hex),
    );
  });

  it('reopens a saved colour with its swatch chosen and Save off', async () => {
    await open('colourSaved');

    expect(within(swatches()).getByRole('radio', { name: 'Berry' })).toHaveProperty(
      'checked',
      true,
    );
    expect(save().getAttribute('aria-disabled')).toBe('true');
  });

  it('keeps the previous cover and says so when the server refuses', async () => {
    await open('refused');
    fireEvent.click(save());

    expect(screen.getByRole('alert').textContent).toContain(REFUSED_LINE);
    expect(editor()).toBeDefined();
  });

  it('offers a reader no way to change the cover', async () => {
    await open('viewOnly');

    expect(screen.queryByRole('group', { name: 'Cover' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Colour · Berry/u })).toBeNull();
    const line = screen.getByText(
      'You can view this event. Someone who can manage it can change the cover.',
    );
    expect(line.querySelector('svg')).not.toBeNull();
  });

  it.each(COVER_STATES.map((one) => one.key))('draws ?state=%s', async (state) => {
    await open(state);

    expect(screen.getByRole('heading', { level: 1 })).toBeDefined();
  });

  it('keeps a colour on show, and Save off, until a new photo is uploaded', async () => {
    await open('photoFromColour');

    expect(save().getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText('Upload a photo to save it.')).toBeDefined();
    expect(
      within(editor())
        .getByRole('button', { name: 'Upload a photo' })
        .getAttribute('aria-describedby'),
    ).toBe(screen.getByText(/^JPEG, PNG, WebP or HEIC/u).id);

    fireEvent.click(within(editor()).getByRole('button', { name: 'Upload a photo' }));

    expect(save().getAttribute('aria-disabled')).toBe('false');
  });
});
