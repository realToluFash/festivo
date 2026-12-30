import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { startWords } from '../startLanguage.ts';
import { StartFailed } from './StartFailed.tsx';

function later(): { promise: Promise<boolean>; settle: (opened: boolean) => void } {
  let settle: (opened: boolean) => void = () => {};
  const promise = new Promise<boolean>((resolve) => {
    settle = resolve;
  });

  return { promise, settle };
}

describe('the web’s start-up failure (sc-162066)', () => {
  it('says Soirely could not open and offers Try again, with nothing from the error', () => {
    render(<StartFailed words={startWords('en')} lang="en" tryAgain={async () => false} />);

    expect(
      screen.getByText('Soirely could not open. Check your connection, then try again.'),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Try again' }).classList.contains('button-primary'),
    ).toBe(true);
    expect(document.body.textContent).not.toMatch(/fetch|could not start/i);
  });

  it('is busy while it tries, and a second press starts nothing more', async () => {
    const attempt = later();
    const tryAgain = vi.fn(() => attempt.promise);
    render(<StartFailed words={startWords('es')} lang="es" tryAgain={tryAgain} />);

    const button = screen.getByRole('button', { name: 'Reintentar' });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(tryAgain).toHaveBeenCalledTimes(1);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.textContent).toBe('Intentándolo de nuevo…');
    expect(screen.getByRole('status').textContent).toBe('Intentándolo de nuevo…');

    await act(async () => attempt.settle(false));

    expect(button.textContent).toBe('Reintentar');
    expect(button.getAttribute('aria-busy')).toBe('false');
    expect(screen.getByRole('status').textContent).toBe(startWords('es').line);

    fireEvent.click(button);
    expect(tryAgain).toHaveBeenCalledTimes(2);
  });

  it('carries the language it shows in', () => {
    const { container } = render(
      <StartFailed words={startWords('fr')} lang="fr" tryAgain={async () => false} />,
    );

    expect(container.firstElementChild?.getAttribute('lang')).toBe('fr');
  });
});
