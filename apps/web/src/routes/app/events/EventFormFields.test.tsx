import type { AddressSuggestion } from '@soirely/api-client';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { VenueFieldsView } from './EventFormFields.tsx';

const SUGGESTIONS: AddressSuggestion[] = [
  { id: 'p1', text: 'Eko Hotel', secondaryText: 'Victoria Island, Lagos' },
  { id: 'p2', text: 'Eko Atlantic', secondaryText: 'Lagos' },
  { id: 'p3', text: 'Ekoro Hall', secondaryText: 'Abule Egba, Lagos' },
];

describe('the venue Address list under a pointer (sc-163970)', () => {
  it('makes the row a moving pointer reaches the active one, and a pointer still on the row Down left keeps Down’s choice until it reaches another row', () => {
    const none = () => {};
    render(
      <VenueFieldsView
        venue={{ name: '', address: 'Eko', addressId: null, note: '' }}
        errors={{}}
        suggestions={SUGGESTIONS}
        down={false}
        offer={null}
        zoneSet={null}
        onVenue={none}
        onType={none}
        onDismiss={none}
        onPick={none}
        onUseZone={none}
        onKeepZone={none}
      />,
    );
    const field = screen.getByRole('combobox');
    const [, second, third] = screen.getAllByRole('option');
    if (second == null || third == null) throw new Error('fewer than three suggestions shown');

    fireEvent.mouseMove(second, { clientX: 40, clientY: 90 });
    expect(field.getAttribute('aria-activedescendant')).toBe(second.id);

    fireEvent.keyDown(field, { key: 'ArrowDown' });
    expect(field.getAttribute('aria-activedescendant')).toBe(third.id);

    fireEvent.mouseMove(second, { clientX: 40, clientY: 90 });
    expect(field.getAttribute('aria-activedescendant')).toBe(third.id);

    fireEvent.mouseMove(second, { clientX: 60, clientY: 94 });
    expect(field.getAttribute('aria-activedescendant')).toBe(third.id);

    const first = screen.getAllByRole('option')[0];
    if (first == null) throw new Error('no first row');
    fireEvent.mouseLeave(second);
    fireEvent.mouseMove(first, { clientX: 60, clientY: 60 });
    expect(field.getAttribute('aria-activedescendant')).toBe(first.id);
  });
});
