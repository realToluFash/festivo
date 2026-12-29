import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, it } from 'vitest';

import { SaveRefused } from './SaveRefused.tsx';

function Form() {
  const [refused, setRefused] = useState(false);

  return refused ? (
    <SaveRefused />
  ) : (
    <button type="button" onClick={() => window.setTimeout(() => setRefused(true), 0)}>
      Save
    </button>
  );
}

it('takes focus in the commit that draws the form away, its live region off so it is read once (sc-210538, sc-216905)', async () => {
  render(<Form />);
  const save = screen.getByRole('button', { name: 'Save' });
  save.focus();
  const focused: (Element | null)[] = [];
  const live: (string | null | undefined)[] = [];
  const watch = new MutationObserver(() => {
    focused.push(document.activeElement);
    live.push(document.activeElement?.getAttribute('aria-live'));
  });
  watch.observe(document.body, { childList: true, subtree: true });
  fireEvent.click(save);

  const alert = await screen.findByRole('alert');
  watch.disconnect();
  expect(focused[0]).toBe(alert);
  expect(live[0]).toBe('off');
});

it('stays live when the focus is left elsewhere (sc-216905)', () => {
  render(<SaveRefused takesFocus={false} />);

  expect(screen.getByRole('alert').hasAttribute('aria-live')).toBe(false);
});
