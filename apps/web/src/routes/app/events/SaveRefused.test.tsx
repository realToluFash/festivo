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

it('takes focus in the commit that draws the form away (sc-210538)', async () => {
  render(<Form />);
  const save = screen.getByRole('button', { name: 'Save' });
  save.focus();
  const focused: (Element | null)[] = [];
  const watch = new MutationObserver(() => focused.push(document.activeElement));
  watch.observe(document.body, { childList: true, subtree: true });
  fireEvent.click(save);

  const alert = await screen.findByRole('alert');
  watch.disconnect();
  expect(focused[0]).toBe(alert);
});
