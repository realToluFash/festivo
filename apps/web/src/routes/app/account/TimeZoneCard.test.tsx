import type { TimeZoneOption } from '@soirely/api-client';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { api } from '../../../api.ts';
import { TimeZoneCard } from './TimeZoneCard.tsx';

function zone(id: string, city: string, country: string): TimeZoneOption {
  return { id, city, ianaCity: city, aliases: [], formerName: null, country, offset: '+01:00' };
}

const ZONES = [
  zone('Africa/Abidjan', 'Abidjan', 'Côte d’Ivoire'),
  zone('Africa/Accra', 'Accra', 'Ghana'),
  zone('Africa/Addis_Ababa', 'Addis Ababa', 'Ethiopia'),
  zone('Africa/Algiers', 'Algiers', 'Algeria'),
];

it('scrolls to the keyboard option using the nearest edges, including after wheel scrolling', async () => {
  vi.spyOn(api, 'timezones').mockResolvedValue(ZONES);
  const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');

  try {
    render(<TimeZoneCard timezone="Africa/Lagos" onSaved={async () => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Change' }));
    const field = screen.getByRole<HTMLInputElement>('combobox');
    fireEvent.change(field, { target: { value: 'a' } });

    const list = screen.getByRole('listbox');
    const [first, second] = screen.getAllByRole('option');
    if (first == null || second == null) throw new Error('fewer than two zones match a');
    fireEvent.mouseMove(first, { clientX: 40, clientY: 90 });
    expect(scroll).not.toHaveBeenCalled();

    fireEvent.keyDown(field, { key: 'ArrowDown' });
    expect(scroll.mock.contexts.at(-1)).toBe(second);
    expect(scroll).toHaveBeenLastCalledWith({ block: 'nearest' });
    expect(field.getAttribute('aria-activedescendant')).toBe(second.id);

    list.scrollTop = 48;
    scroll.mockImplementationOnce(() => {
      expect(list.scrollTop).toBe(0);
    });
    fireEvent.keyDown(field, { key: 'ArrowUp' });
    expect(scroll.mock.contexts.at(-1)).toBe(first);
    expect(list.scrollTop).toBe(0);

    fireEvent.wheel(list, { deltaY: 48 });
    list.scrollTop = 48;
    scroll.mockClear();
    fireEvent.keyDown(field, { key: 'ArrowUp' });
    expect(scroll.mock.contexts).toEqual([first]);
    expect(list.scrollTop).toBe(0);
    expect(field.getAttribute('aria-activedescendant')).toBe(first.id);

    fireEvent.mouseMove(second, { clientX: 40, clientY: 90 });
    expect(field.getAttribute('aria-activedescendant')).toBe(first.id);
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(field.value).toContain('Abidjan');
  } finally {
    vi.restoreAllMocks();
  }
});

it('scrolls the last time zone back into view on Down after wheeling to the top', async () => {
  vi.spyOn(api, 'timezones').mockResolvedValue(ZONES);
  const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');

  try {
    render(<TimeZoneCard timezone="Africa/Lagos" onSaved={async () => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Change' }));
    const field = screen.getByRole('combobox');
    fireEvent.change(field, { target: { value: 'a' } });

    const list = screen.getByRole('listbox');
    const options = screen.getAllByRole('option');
    const last = screen.getByRole('option', { name: /Algiers/ });
    for (let index = 0; index < options.length; index += 1) {
      fireEvent.keyDown(field, { key: 'ArrowDown' });
    }
    expect(field.getAttribute('aria-activedescendant')).toBe(last.id);

    fireEvent.wheel(list, { deltaY: -48 });
    list.scrollTop = 0;
    scroll.mockClear();
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    expect(field.getAttribute('aria-activedescendant')).toBe(last.id);
    expect(scroll.mock.contexts).toEqual([last]);
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest' });
  } finally {
    vi.restoreAllMocks();
  }
});

describe('the Time zone list under a pointer (sc-163970)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('makes the row a moving pointer reaches the active one, and a pointer still on the row Down left keeps Down’s choice until it reaches another row', async () => {
    vi.spyOn(api, 'timezones').mockResolvedValue(ZONES);
    render(<TimeZoneCard timezone="Africa/Lagos" onSaved={async () => {}} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Change' }));
    const field = screen.getByRole('combobox');
    fireEvent.change(field, { target: { value: 'a' } });
    const second = screen.getAllByRole('option')[1];
    if (second == null) throw new Error('fewer than two zones match a');

    fireEvent.mouseMove(second, { clientX: 40, clientY: 90 });
    expect(field.getAttribute('aria-activedescendant')).toBe(second.id);

    fireEvent.keyDown(field, { key: 'ArrowDown' });
    const third = screen.getAllByRole('option')[2];
    expect(field.getAttribute('aria-activedescendant')).toBe(third?.id);

    fireEvent.mouseMove(second, { clientX: 40, clientY: 90 });
    expect(field.getAttribute('aria-activedescendant')).toBe(third?.id);

    fireEvent.mouseMove(second, { clientX: 60, clientY: 94 });
    expect(field.getAttribute('aria-activedescendant')).toBe(third?.id);

    const first = screen.getAllByRole('option')[0];
    if (first == null) throw new Error('no first row');
    fireEvent.mouseLeave(second);
    fireEvent.mouseMove(first, { clientX: 60, clientY: 60 });
    expect(field.getAttribute('aria-activedescendant')).toBe(first.id);
  });

  it('shades the row a pointer moves inside after typing, since typing leaves no row chosen (sc-163970)', async () => {
    vi.spyOn(api, 'timezones').mockResolvedValue(ZONES);
    render(<TimeZoneCard timezone="Africa/Lagos" onSaved={async () => {}} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Change' }));
    const field = screen.getByRole('combobox');
    fireEvent.change(field, { target: { value: 'a' } });
    const third = screen.getAllByRole('option')[2];
    if (third == null) throw new Error('fewer than three zones match a');

    fireEvent.mouseMove(third, { clientX: 40, clientY: 120 });
    fireEvent.change(field, { target: { value: 'A' } });
    const row = screen.getAllByRole('option')[2];
    if (row == null) throw new Error('fewer than three zones match A');
    expect(field.getAttribute('aria-activedescendant')).toBeNull();

    fireEvent.mouseMove(row, { clientX: 80, clientY: 122 });
    expect(field.getAttribute('aria-activedescendant')).toBe(row.id);
  });
});
