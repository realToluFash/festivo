import { fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { ADULT } from './adultStaff.ts';
import { PRIVACY_LINK_PAGES } from './privacyLink.ts';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };
const PRIVACY = 'Privacy, opens in a new tab';

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => __setConfig(tested));

async function open(path: string, name = PRIVACY): Promise<HTMLElement> {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);

  return screen.findByRole('link', { name }, FIRST_LOAD);
}

const button = (name: string) => screen.getByRole('button', { name });

describe('Privacy before anyone gives their details (sc-206779)', () => {
  it.each([
    ['/demo/staff-sign-in?state=confirm', 'Send code', 'Not your number?'],
    ['/demo/redeem?state=enter', 'Continue', null],
    ['/demo/redeem?state=event', 'Send code', null],
    ['/demo/cue/kemi-adebayo?text=off', 'Text me', null],
    ['/demo/cue/kemi-adebayo?text=stopped', 'Text me', null],
    ['/demo/cue/kemi-adebayo?text=entering', 'Send code', 'Not now'],
    ['/demo/cue/kemi-adebayo?text=change', 'Send code', 'Keep +44\u00a0••••\u00a00142'],
  ])('on %s, comes straight after %s', async (path, main, next) => {
    const link = await open(path);

    expect(link.textContent).toBe('Privacy');
    expect(link.previousElementSibling).toBe(button(main));
    if (next == null) expect(link.nextElementSibling).toBeNull();
    else expect(link.nextElementSibling).toBe(button(next));
  });

  it('opens a new tab with no opener, no referrer and nothing of the page in its address', async () => {
    for (const { states } of PRIVACY_LINK_PAGES)
      for (const { to } of states) {
        const french = to.includes('lang=fr');
        const link = await open(
          to,
          french ? 'Confidentialité, s’ouvre dans un nouvel onglet' : PRIVACY,
        );

        expect(link.getAttribute('target')).toBe('_blank');
        expect(link.getAttribute('rel')).toBe('noopener noreferrer');
        expect(link.getAttribute('href')).toBe(french ? '/demo/privacy?state=fr' : '/demo/privacy');
        document.body.replaceChildren();
      }
  }, 60000);

  it('sends nothing, and keeps what was typed', async () => {
    const link = await open('/demo/redeem?state=event-adult-confirmed');
    const field = screen.getByLabelText('Your name') as HTMLInputElement;

    fireEvent.change(field, { target: { value: 'Kemi Adebayo' } });
    fireEvent.click(link);

    expect(field.value).toBe('Kemi Adebayo');
    expect(button('Send code').getAttribute('aria-busy')).toBeNull();

    fireEvent.submit(field.form!);
    expect(button('Send code').getAttribute('aria-busy')).toBe('true');
  });

  it('checks nothing', async () => {
    const link = await open('/demo/redeem?state=event');
    const adult = screen.getByRole('checkbox', { name: ADULT.confirm }) as HTMLInputElement;

    fireEvent.click(link);

    expect(screen.queryByText(ADULT.blank)).toBeNull();

    fireEvent.submit(adult.form!);
    expect(screen.getByText(ADULT.blank)).toBeTruthy();
  });

  it('is not on a step that asks for nothing', async () => {
    await open('/demo/cue/kemi-adebayo?text=entering');
    document.body.replaceChildren();

    const router = createMemoryRouter(routes, {
      initialEntries: ['/demo/cue/kemi-adebayo?text=on'],
    });
    render(<RouterProvider router={router} />);
    await screen.findByRole('heading', { name: 'Texts on' }, FIRST_LOAD);
    expect(screen.queryByRole('link', { name: PRIVACY })).toBeNull();
  });
});
