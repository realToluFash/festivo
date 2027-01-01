import type { CueTexts } from '@soirely/api-client';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TextMeCard, TextMePreview } from './TextMeCard.tsx';
import { textLine } from './textMe.ts';

const AT = '2027-03-06T19:00:00+01:00';

function json(body: unknown, status = 200): Response {
  return status === 204
    ? new Response(null, { status })
    : new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/problem+json' },
      });
}

function refused(reason: string, status = 409): Response {
  return json(
    { type: 'https://soirely.com/errors/conflict', title: 'Refused', status, reason },
    status,
  );
}

function cue(time: string, title: string, text: CueTexts['cues'][number]['text'] = null) {
  return { id: `it_${title}`, title, startsAt: `2027-03-06T${time}:00+01:00`, text };
}

const OFF: CueTexts = {
  cues: [cue('19:40', 'Welcome'), cue('20:15', 'Toasts')],
  running: false,
  country: 'NG',
  host: 'Ìrè Events',
  on: null,
  code: null,
  refused: null,
  preview: false,
};

const CODE: NonNullable<CueTexts['code']> = {
  number: '+234 •••• 4567',
  changing: false,
  channel: 'whatsapp',
  cooldownSeconds: 0,
  codeState: 'live',
  unreachable: false,
  expiresAt: '2027-03-06T19:15:00+01:00',
  length: 6,
};

function answering(answers: Record<string, () => Response>): string[] {
  const asked: string[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = new URL(String(input)).pathname;
    asked.push(`${path} ${String(init?.body ?? '')}`);

    return (answers[path] ?? (() => json({ whatsAppFirst: true })))();
  });

  return asked;
}

function card(texts: CueTexts, { offline = false, onChanged = () => {} } = {}) {
  return render(
    <TextMeCard
      token="tok_tunde"
      texts={texts}
      at={AT}
      askedAt={0}
      offline={offline}
      onChanged={onChanged}
    />,
  );
}

describe('Text me before each cue (sc-14611)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('offers texts while a cue is over 10 minutes away, and opens the number on the venue’s country', async () => {
    answering({});
    card(OFF);

    expect(screen.getByRole('heading', { name: 'Text me 10 minutes before I’m on' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Text me' }));

    expect((screen.getByRole('combobox', { name: 'Country' }) as HTMLSelectElement).value).toBe(
      'NG',
    );
    expect(
      await screen.findByText(
        /We’ll send the code by WhatsApp, or by text if WhatsApp can’t reach this number\. Your texts come the same way, from Ìrè Events\./,
      ),
    ).toBeDefined();
  });

  it('says how long until the cue, and offers nothing, when every cue is 10 minutes away or less', () => {
    card({ ...OFF, cues: [cue('19:08', 'Welcome')] });

    expect(screen.getByRole('heading', { name: 'You’re on in about 8 minutes' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Text me' })).toBeNull();
  });

  it('rounds the minutes up to a whole one, and never says under 1', () => {
    const startingAt = (time: string) => ({
      ...OFF,
      cues: [{ ...cue('19:08', 'Welcome'), startsAt: `2027-03-06T${time}+01:00` }],
    });
    const heading = (time: string) => {
      const { unmount } = card(startingAt(time));
      const text = screen.getByRole('heading').textContent;
      unmount();
      return text;
    };

    expect(heading('19:07:10')).toBe('You’re on in about 8 minutes');
    expect(heading('19:00:20')).toBe('You’re on in about 1 minute');
    expect(heading('18:59:40')).toBe('You’re on in about 1 minute');
  });

  it('draws nothing once the owner has no cue left to start, their last one running included', () => {
    const { container, unmount } = card({ ...OFF, cues: [] });
    expect(container.textContent).toBe('');
    unmount();

    expect(card({ ...OFF, cues: [], running: true }).container.textContent).toBe('');
  });

  it('draws nothing while the owner’s last cue runs, with texts on too', () => {
    const on = { number: '+234 •••• 4567', channel: 'whatsapp' as const };

    expect(card({ ...OFF, cues: [], running: true, on }).container.textContent).toBe('');
  });

  it('refuses a blank number before anything is sent', () => {
    const asked = answering({});
    card(OFF);
    fireEvent.click(screen.getByRole('button', { name: 'Text me' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));

    expect(screen.getByText('Enter your mobile number.')).toBeDefined();
    expect(asked.filter((one) => one.includes('/texts/code '))).toEqual([]);
  });

  it('sends the code with the token in the body and asks for the page again', async () => {
    const onChanged = vi.fn();
    const asked = answering({ '/api/cue-links/texts/code': () => json(null, 204) });
    card(OFF, { onChanged });
    fireEvent.click(screen.getByRole('button', { name: 'Text me' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Mobile number' }), {
      target: { value: '0803 123 4567' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));

    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(screen.getByRole('textbox', { name: 'Mobile number' })).toBeDefined();
    expect(asked).toContain(
      '/api/cue-links/texts/code {"token":"tok_tunde","number":"0803 123 4567","countryCode":"NG","locale":"en"}',
    );
  });

  it('moves to the code step once the page has the code, on its field', async () => {
    answering({ '/api/cue-links/texts/code': () => json(null, 204) });
    const { rerender } = card(OFF);
    fireEvent.click(screen.getByRole('button', { name: 'Text me' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Mobile number' }), {
      target: { value: '0803 123 4567' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    await screen.findByText('Your code is on its way.');

    rerender(
      <TextMeCard
        token="tok_tunde"
        texts={{ ...OFF, code: CODE }}
        at={AT}
        askedAt={0}
        offline={false}
        onChanged={() => {}}
      />,
    );

    const field = screen.getByRole('textbox', { name: 'Code from WhatsApp' });
    expect(document.activeElement).toBe(field);
    expect(screen.queryByRole('textbox', { name: 'Mobile number' })).toBeNull();
  });

  it.each([
    [
      'number_stopped',
      'This number stopped texts from Ìrè Events. Text START to the number they came from to allow them again.',
    ],
    ['no_country_price', 'Texts cannot be sent to this country. Keep this screen open.'],
    ['codes_today', 'Too many codes for this link today.'],
    ['link_codes_spent', 'Too many codes for this link. Ask Ìrè Events for a new link.'],
  ])('says why Send code was refused: %s', async (reason, said) => {
    answering({
      '/api/cue-links/texts/code': () => refused(reason, reason.startsWith('n') ? 409 : 429),
    });
    card(OFF);
    fireEvent.click(screen.getByRole('button', { name: 'Text me' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Mobile number' }), {
      target: { value: '0803 123 4567' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));

    expect(await screen.findByText(said)).toBeDefined();
  });

  it('keeps the number typed and takes focus back to it when its country has no price', async () => {
    answering({ '/api/cue-links/texts/code': () => refused('no_country_price', 409) });
    card(OFF);
    fireEvent.click(screen.getByRole('button', { name: 'Text me' }));
    const typed = () => screen.getByRole('textbox', { name: 'Mobile number' }) as HTMLInputElement;
    fireEvent.change(typed(), { target: { value: '0803 123 4567' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));

    await screen.findByText('Texts cannot be sent to this country. Keep this screen open.');
    expect(typed().value).toBe('0803 123 4567');
    expect(document.activeElement).toBe(typed());
  });

  it('says nothing changed when Soirely does not answer, keeping what was typed', async () => {
    answering({ '/api/cue-links/texts/code': () => json({ status: 503 }, 503) });
    card(OFF);
    fireEvent.click(screen.getByRole('button', { name: 'Text me' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Mobile number' }), {
      target: { value: '0803 123 4567' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));

    expect(
      await screen.findByText('Soirely didn’t answer. Nothing changed. Try again.'),
    ).toBeDefined();
    expect((screen.getByRole('textbox', { name: 'Mobile number' }) as HTMLInputElement).value).toBe(
      '0803 123 4567',
    );
  });

  it('says nothing changed once Soirely has not answered for 15 seconds', async () => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) =>
      new URL(String(input)).pathname === '/api/cue-links/texts/code'
        ? new Promise<Response>((_, fail) =>
            init?.signal?.addEventListener('abort', () =>
              fail(new DOMException('Aborted', 'AbortError')),
            ),
          )
        : json({ whatsAppFirst: true }),
    );
    card(OFF);
    fireEvent.click(screen.getByRole('button', { name: 'Text me' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Mobile number' }), {
      target: { value: '0803 123 4567' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));

    await vi.advanceTimersByTimeAsync(14_999);
    expect(screen.getByRole('button', { name: 'Sending…' })).toBeDefined();
    expect(screen.queryByText('Soirely didn’t answer. Nothing changed. Try again.')).toBeNull();

    await vi.advanceTimersByTimeAsync(1);
    vi.useRealTimers();
    expect(
      await screen.findByText('Soirely didn’t answer. Nothing changed. Try again.'),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: 'Send code' })).toBeDefined();
  });

  it('sends nothing offline and says it needs a connection', () => {
    const asked = answering({});
    card(OFF, { offline: true });
    fireEvent.click(screen.getByRole('button', { name: 'Text me' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Mobile number' }), {
      target: { value: '0803 123 4567' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));

    expect(screen.getByText('This needs a connection. Nothing was sent.')).toBeDefined();
    expect(asked.filter((one) => one.includes('/texts/code '))).toEqual([]);
  });

  it('asks for the code from WhatsApp and says when it does not match', async () => {
    answering({
      '/api/cue-links/texts/verify': () =>
        json(
          {
            type: 'https://soirely.com/errors/verification_code_invalid',
            title: 'No',
            status: 422,
          },
          422,
        ),
    });
    card({ ...OFF, code: CODE });

    expect(screen.getByText('We sent a code by WhatsApp to +234 •••• 4567.')).toBeDefined();
    fireEvent.change(screen.getByRole('textbox', { name: 'Code from WhatsApp' }), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Turn on texts' }));

    expect(
      await screen.findByText('That code does not match. Check the newest message and try again.'),
    ).toBeDefined();
  });

  it('drops the failed press’s line once a second press of Turn on texts succeeds', async () => {
    let answers = 0;
    answering({
      '/api/cue-links/texts/verify': () =>
        (answers += 1) === 1 ? json({ status: 503 }, 503) : json(null, 204),
    });
    const { rerender } = card({ ...OFF, code: CODE });
    fireEvent.change(screen.getByRole('textbox', { name: 'Code from WhatsApp' }), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Turn on texts' }));
    expect(
      await screen.findByText('Soirely didn’t answer. Nothing changed. Try again.'),
    ).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Turn on texts' }));
    await waitFor(() => expect(answers).toBe(2));
    rerender(
      <TextMeCard
        token="tok_tunde"
        texts={{ ...OFF, on: { number: '+234 •••• 4567', channel: 'whatsapp' } }}
        at={AT}
        askedAt={0}
        offline={false}
        onChanged={() => {}}
      />,
    );

    expect(await screen.findByRole('heading', { name: 'Texts on' })).toBeDefined();
    expect(screen.queryByText('Soirely didn’t answer. Nothing changed. Try again.')).toBeNull();
  });

  it('says under the code that a new one replaces it, the countdown words and not a link', () => {
    card({ ...OFF, code: { ...CODE, cooldownSeconds: 42 } });

    expect(screen.getByText('No code?')).toBeDefined();
    expect(screen.getByText('A new code replaces the last one.')).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Send a new code in 0:42' }).getAttribute('aria-disabled'),
    ).toBe('true');
  });

  it('keeps the wait between codes after too many wrong tries, as words and not a button', () => {
    vi.useFakeTimers();
    card({ ...OFF, code: { ...CODE, codeState: 'exhausted', cooldownSeconds: 2 } });

    expect(screen.getByText('Send a new code in 0:02').tagName).toBe('P');
    expect(screen.queryByRole('button', { name: /Send a new code/ })).toBeNull();

    act(() => vi.advanceTimersByTime(1000));
    act(() => vi.advanceTimersByTime(1000));
    const button = screen.getByRole('button', { name: 'Send a new code' });
    expect(button.getAttribute('aria-disabled')).toBeNull();
  });

  it('offers a new code at once after too many wrong tries once the wait is over', () => {
    card({ ...OFF, code: { ...CODE, codeState: 'exhausted', cooldownSeconds: 0 } });

    expect(screen.getByRole('button', { name: 'Send a new code' })).toBeDefined();
    expect(screen.queryByText(/Send a new code in/)).toBeNull();
  });

  it('opens an expired code on its banner, with Send a new code', () => {
    card({ ...OFF, code: { ...CODE, codeState: 'expired' } });

    expect(
      screen.getByText(
        'That code has expired. Send a new one and use the code in the newest message.',
      ),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: 'Send a new code' })).toBeDefined();
  });

  it.each([
    ['codes_today', 'Too many codes for this link today.'],
    ['link_codes_spent', 'Too many codes for this link. Ask Ìrè Events for a new link.'],
  ])('says why Send a new code was refused, with no countdown: %s', async (reason, said) => {
    answering({
      '/api/cue-links/texts/code/resend': () =>
        reason === 'codes_today'
          ? new Response(JSON.stringify({ type: 'x', title: 'Refused', status: 429, reason }), {
              status: 429,
              headers: { 'Content-Type': 'application/problem+json', 'Retry-After': '86400' },
            })
          : refused(reason, 429),
    });
    card({ ...OFF, code: CODE });
    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }));

    expect(await screen.findByText(said)).toBeDefined();
    expect(screen.queryByText(/Send a new code in/)).toBeNull();
  });

  it('counts down to the next code only when the server asks to wait', async () => {
    answering({
      '/api/cue-links/texts/code/resend': () =>
        new Response(JSON.stringify({ type: 'x', title: 'Wait', status: 429 }), {
          status: 429,
          headers: { 'Content-Type': 'application/problem+json', 'Retry-After': '42' },
        }),
    });
    card({ ...OFF, code: CODE });
    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }));

    expect(await screen.findByRole('button', { name: 'Send a new code in 0:42' })).toBeDefined();
  });

  it('says why Send a new code did nothing, offline or with no answer', async () => {
    answering({ '/api/cue-links/texts/code/resend': () => json({ status: 503 }, 503) });
    const { unmount } = card({ ...OFF, code: CODE });
    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }));

    expect(
      await screen.findByText('Soirely didn’t answer. Nothing changed. Try again.'),
    ).toBeDefined();
    unmount();

    card({ ...OFF, code: { ...CODE, codeState: 'expired' } }, { offline: true });
    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    expect(await screen.findByText('This needs a connection. Nothing was sent.')).toBeDefined();
  });

  it('says texts can’t be sent tonight when the new code’s text could not be covered', async () => {
    answering({ '/api/cue-links/texts/code/resend': () => refused('no_credits') });
    card({ ...OFF, code: CODE });
    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }));

    expect(
      await screen.findByText('Texts can’t be sent tonight. Keep this screen open.', {
        selector: '.tm-aside',
      }),
    ).toBeDefined();
    expect(screen.queryByRole('textbox', { name: 'Code from WhatsApp' })).toBeNull();
    expect(screen.queryByText('Texts stopped.')).toBeNull();
  });

  it('says a number neither channel reached, with Change it', () => {
    card({ ...OFF, code: { ...CODE, unreachable: true } });

    expect(screen.getByText('We couldn’t reach +234 •••• 4567. Check the number.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Change it' }));
    expect(screen.getByRole('textbox', { name: 'Mobile number' })).toBeDefined();
  });

  it('stops saying the code is on its way once neither channel reached the number', async () => {
    answering({ '/api/cue-links/texts/code': () => json(null, 204) });
    const { rerender } = card(OFF);
    fireEvent.click(screen.getByRole('button', { name: 'Text me' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Mobile number' }), {
      target: { value: '0803 123 4567' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    await screen.findByText('Your code is on its way.');

    rerender(
      <TextMeCard
        token="tok_tunde"
        texts={{ ...OFF, code: { ...CODE, unreachable: true } }}
        at={AT}
        askedAt={0}
        offline={false}
        onChanged={() => {}}
      />,
    );

    expect(screen.getByRole('alert').textContent).toContain('We couldn’t reach');
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('does not say the code is on its way again on the number step after Change it', async () => {
    answering({ '/api/cue-links/texts/code': () => json(null, 204) });
    const { rerender } = card(OFF);
    fireEvent.click(screen.getByRole('button', { name: 'Text me' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Mobile number' }), {
      target: { value: '0803 123 4567' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    await screen.findByText('Your code is on its way.');
    rerender(
      <TextMeCard
        token="tok_tunde"
        texts={{ ...OFF, code: { ...CODE, unreachable: true } }}
        at={AT}
        askedAt={0}
        offline={false}
        onChanged={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Change it' }));

    expect(screen.getByRole('textbox', { name: 'Mobile number' })).toBeDefined();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('still announces the texts staying put when a change from 4c is refused for credits', async () => {
    answering({ '/api/cue-links/texts/code': () => refused('no_credits') });
    card({
      ...OFF,
      on: { number: '+234 •••• 4567', channel: 'whatsapp' },
      code: { ...CODE, number: '+234 •••• 0677', changing: true, unreachable: true },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Change it' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Mobile number' }), {
      target: { value: '0803 123 9999' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));

    expect(await screen.findByRole('button', { name: 'Keep +234 •••• 4567' })).toBeDefined();
    expect(screen.getByRole('status').textContent).toBe(
      'Your texts can’t move to this number. They stay on +234 •••• 4567.',
    );
  });

  it('shows texts on, naming the cues with no text, and stops them', async () => {
    const asked = answering({ '/api/cue-links/texts/stop': () => json(null, 204) });
    card({
      ...OFF,
      cues: [
        cue('19:05', 'Welcome', 'none'),
        cue('20:15', 'Toasts', 'uncovered'),
        cue('21:00', 'Dance', 'held'),
      ],
      on: { number: '+234 •••• 4567', channel: 'whatsapp' },
    });

    expect(screen.getByRole('heading', { name: 'Texts on' })).toBeDefined();
    expect(
      screen.getByText('We’ll text +234 •••• 4567 about 10 minutes before each cue.'),
    ).toBeDefined();
    expect(
      screen.getByText('Welcome is in about 5 minutes, so there’s no text for it.'),
    ).toBeDefined();
    expect(screen.getByText('There’s no text for Toasts: the credits have run out.')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Stop texts' }));

    await waitFor(() => expect(asked).toContain('/api/cue-links/texts/stop {"token":"tok_tunde"}'));
  });

  describe('when a refund or a reversal takes the credits for a text (sc-201663)', () => {
    type State = CueTexts['cues'][number]['text'];
    const SPEECHES = 'The text for Speeches is waiting for credits, so it may not arrive.';
    const TOASTS = 'The text for Toasts is waiting for credits, so it may not arrive.';
    const at = (speeches: State, toasts: State): CueTexts => ({
      ...OFF,
      cues: [cue('19:40', 'Speeches', speeches), cue('20:15', 'Toasts', toasts)],
      on: { number: '+234 •••• 4567', channel: 'whatsapp' },
    });
    const live = (texts: CueTexts, offline = false) => (
      <TextMeCard
        token="tok_tunde"
        texts={texts}
        at={AT}
        askedAt={0}
        offline={offline}
        onChanged={() => {}}
      />
    );
    const said = () => screen.getAllByRole('status')[0]?.textContent;
    const lines = () => [...document.querySelectorAll('.tm-aside')].map((line) => line.textContent);

    it('shows the line for each cue, keeps texts on, and announces none already there', () => {
      render(live(at('waiting', 'waiting')));

      expect(lines()).toEqual([SPEECHES, TOASTS]);
      expect(said()).toBe('');
      expect(screen.getByRole('heading', { name: 'Texts on' })).toBeDefined();
      expect(screen.getByRole('button', { name: 'Change number' })).toBeDefined();
      expect(screen.getByRole('button', { name: 'Stop texts' })).toBeDefined();
    });

    it('announces every cue at once in running order, as the lines come and as they go', () => {
      const { rerender } = render(live(at('held', 'held')));
      screen.getByRole('button', { name: 'Change number' }).focus();

      rerender(live(at('waiting', 'waiting')));
      expect(said()).toBe(`${SPEECHES} ${TOASTS}`);

      rerender(live(at('held', 'waiting')));
      expect(lines()).toEqual([TOASTS]);
      expect(said()).toBe('The text for Speeches is no longer waiting for credits.');

      rerender(live(at('sent', 'held')));
      expect(lines()).toEqual([]);
      expect(said()).toBe('The text for Toasts is no longer waiting for credits.');
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Change number' }));
    });

    it('empties the announcement once a cue starts or is skipped', () => {
      const { rerender } = render(live(at('held', 'held')));
      rerender(live(at('waiting', 'held')));
      expect(said()).toBe(SPEECHES);

      const started = at('waiting', 'held');
      rerender(live({ ...started, cues: started.cues.slice(1) }));

      expect(lines()).toEqual([]);
      expect(said()).toBe('');
    });

    it('keeps the lines while offline, and announces what changed once back', () => {
      const waits = at('waiting', 'held');
      const { rerender } = render(live(waits));
      rerender(live(waits, true));
      expect(lines()).toEqual([SPEECHES]);
      expect(said()).toBe('');

      rerender(live(at('held', 'waiting')));

      expect(said()).toBe(`The text for Speeches is no longer waiting for credits. ${TOASTS}`);
    });

    it('says a cue waits or has no credits, never both', () => {
      render(live(at('waiting', 'uncovered')));

      expect(lines()).toEqual(['There’s no text for Toasts: the credits have run out.', SPEECHES]);
    });

    it('says only that texts are on once Change number sets their credits aside', async () => {
      answering({ '/api/cue-links/texts/verify': () => json(null, 204) });
      const waits = at('waiting', 'waiting');
      const number = '+234 •••• 0677';
      const { rerender } = render(live({ ...waits, code: { ...CODE, number, changing: true } }));
      fireEvent.change(screen.getByRole('textbox', { name: 'Code from WhatsApp' }), {
        target: { value: '123456' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Use this number' }));
      const onSaid = `Texts on. We’ll text ${number} about 10 minutes before each cue.`;
      await waitFor(() => expect(said()).toBe(onSaid));

      rerender(live({ ...at('held', 'held'), on: { number, channel: 'whatsapp' } }));

      expect(said()).toBe(onSaid);
      expect(lines()).toEqual([]);
    });

    it.each([
      ['es', 'El aviso para Speeches está a la espera de créditos y puede que no llegue.'],
      ['fr', 'Le message pour Speeches est en attente de crédits et risque de ne pas arriver.'],
      ['pt', 'O aviso para Speeches está à espera de créditos e pode não chegar.'],
    ])('reads in %s', async (locale, line) => {
      await i18next.changeLanguage(locale);
      try {
        render(live(at('waiting', 'held')));
        expect(lines()).toEqual([line]);
      } finally {
        await i18next.changeLanguage('en');
      }
    });
  });

  describe('when a STOP sent from the number turns texts off (sc-206843)', () => {
    const ON: CueTexts = { ...OFF, on: { number: '+234 •••• 4567', channel: 'whatsapp' } };
    const live = (texts: CueTexts) => (
      <TextMeCard
        token="tok_tunde"
        texts={texts}
        at={AT}
        askedAt={0}
        offline={false}
        onChanged={() => {}}
      />
    );

    it('shows and announces that texts stopped, and gives focus back to Text me', () => {
      const { rerender } = render(live(ON));
      expect(screen.queryByText('Texts stopped.')).toBeNull();
      screen.getByRole('button', { name: 'Stop texts' }).focus();

      rerender(live(OFF));

      expect(screen.getByRole('status').textContent).toBe('Texts stopped.');
      expect(screen.getAllByText('Texts stopped.')).toHaveLength(2);
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Text me' }));
    });

    it('leaves the focus alone when it was not on the card', () => {
      const { rerender } = render(live(ON));

      rerender(live(OFF));

      expect(document.activeElement).toBe(document.body);
    });

    it('stays gone with no cue left to start', () => {
      const { container, rerender } = render(live({ ...ON, cues: [] }));

      rerender(live({ ...OFF, cues: [] }));

      expect(container.textContent).toBe('');
    });

    it('keeps the new number being typed, with no number left to keep', () => {
      answering({});
      const { rerender } = render(live(ON));
      fireEvent.click(screen.getByRole('button', { name: 'Change number' }));
      const field = () =>
        screen.getByRole('textbox', { name: 'Mobile number' }) as HTMLInputElement;
      fireEvent.change(field(), { target: { value: '0803' } });

      rerender(live(OFF));

      expect(field().value).toBe('0803');
      expect(screen.getByRole('status').textContent).toBe('Texts stopped.');
      expect(screen.queryByRole('button', { name: /^Keep/ })).toBeNull();
    });

    it('drops the line once texts are on again', () => {
      const { rerender } = render(live(ON));
      rerender(live(OFF));

      rerender(live(ON));

      expect(screen.queryByText('Texts stopped.')).toBeNull();
    });
  });

  describe('when the STOP comes during Change number (sc-209657)', () => {
    const OFFER = 'Text me 10 minutes before I’m on';
    const CANT_SEND = 'Texts can’t be sent tonight. Keep this screen open.';
    const ON: CueTexts = { ...OFF, on: { number: '+234 •••• 4567', channel: 'whatsapp' } };
    const NEW_CODE = { ...CODE, number: '+234 •••• 0677' };
    const live = (texts: CueTexts) => (
      <TextMeCard
        token="tok_tunde"
        texts={texts}
        at={AT}
        askedAt={0}
        offline={false}
        onChanged={() => {}}
      />
    );
    const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    const type = (name: string, value: string) =>
      fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
    const numberField = () =>
      screen.getByRole('textbox', { name: 'Mobile number' }) as HTMLInputElement;
    const stoppedLine = () => screen.queryByText('Texts stopped.', { selector: '.tm-aside' });
    const said = () => screen.getAllByRole('status')[0]?.textContent;

    function expectStoppedAboveHeading(): void {
      const heading = screen.getByRole('heading', { name: OFFER });
      expect(stoppedLine()?.nextElementSibling?.contains(heading)).toBe(true);
    }

    function changing(texts: CueTexts = ON) {
      const view = render(live(texts));
      press('Change number');
      return view;
    }

    function held(path: string): (answer: Response) => void {
      let answer: (response: Response) => void = () => {};
      vi.spyOn(globalThis, 'fetch').mockImplementation((input) =>
        new URL(String(input)).pathname === path
          ? new Promise((resolve) => {
              answer = resolve;
            })
          : Promise.resolve(json({ whatsAppFirst: true })),
      );
      return (response) => answer(response);
    }

    it('shows why above the heading, keeping the digits and the focus', () => {
      answering({});
      const { rerender } = changing();
      const field = numberField();
      type('Mobile number', '0803');
      field.focus();
      expect(stoppedLine()).toBeNull();

      rerender(live(OFF));

      expectStoppedAboveHeading();
      expect(said()).toBe('Texts stopped.');
      expect(numberField()).toBe(field);
      expect(field.value).toBe('0803');
      expect(document.activeElement).toBe(field);
      expect(screen.queryByRole('button', { name: /^Keep/ })).toBeNull();
    });

    it('goes to Stopped on Not now, and opens from there with no stopped line', () => {
      answering({});
      const { rerender } = changing();
      rerender(live(OFF));

      press('Not now');
      expectStoppedAboveHeading();
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Text me' }));

      press('Text me');
      expect(numberField()).toBeDefined();
      expect(stoppedLine()).toBeNull();
    });

    it('goes to Stopped on Not now after Change it, even when the server does not answer', async () => {
      const asked = answering({
        '/api/cue-links/texts/keep': () => json({ status: 503 }, 503),
      });
      const onChanged = vi.fn();
      const withCode = (texts: CueTexts) => (
        <TextMeCard
          token="tok_tunde"
          texts={texts}
          at={AT}
          askedAt={0}
          offline={false}
          onChanged={onChanged}
        />
      );
      const { rerender } = render(withCode({ ...ON, code: { ...NEW_CODE, changing: true } }));
      rerender(withCode({ ...OFF, code: NEW_CODE }));
      press('Change it');

      press('Not now');
      await waitFor(() => expect(onChanged).toHaveBeenCalled());

      expect(asked.some((one) => one.startsWith('/api/cue-links/texts/keep'))).toBe(true);
      expectStoppedAboveHeading();
      expect(screen.queryByRole('textbox', { name: 'Code from WhatsApp' })).toBeNull();
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Text me' }));
    });

    it('keeps the line through the code step and Change it, until the new number is on', async () => {
      answering({
        '/api/cue-links/texts/code': () => json(null, 204),
        '/api/cue-links/texts/verify': () => json(null, 204),
      });
      const { rerender } = changing();
      rerender(live(OFF));
      type('Mobile number', '0803 123 0677');
      press('Send code');
      await screen.findByText('Your code is on its way.');
      rerender(live({ ...OFF, code: NEW_CODE }));
      expect(screen.getByRole('textbox', { name: 'Code from WhatsApp' })).toBeDefined();
      expectStoppedAboveHeading();

      press('Change it');
      expect(numberField()).toBeDefined();
      expectStoppedAboveHeading();

      type('Mobile number', '0803 123 0677');
      press('Send code');
      await screen.findByText('Your code is on its way.');
      type('Code from WhatsApp', '123456');
      press('Turn on texts');
      await waitFor(() => expect(said()).toMatch(/^Texts on\./));
      rerender(live({ ...OFF, on: { number: NEW_CODE.number, channel: 'whatsapp' } }));
      expect(screen.getByRole('heading', { name: 'Texts on' })).toBeDefined();
      expect(stoppedLine()).toBeNull();
    });

    it('shows on the code step too, keeping the code being typed', () => {
      const { rerender } = render(live({ ...ON, code: { ...NEW_CODE, changing: true } }));
      type('Code from WhatsApp', '123');

      rerender(live({ ...OFF, code: NEW_CODE }));

      expectStoppedAboveHeading();
      expect(
        (screen.getByRole('textbox', { name: 'Code from WhatsApp' }) as HTMLInputElement).value,
      ).toBe('123');
      expect(screen.getByRole('button', { name: 'Turn on texts' })).toBeDefined();
    });

    it('shows and announces beside a new number that can’t be reached', () => {
      const code = { ...NEW_CODE, unreachable: true };
      const { rerender } = render(live({ ...ON, code: { ...code, changing: true } }));

      rerender(live({ ...OFF, code }));

      expectStoppedAboveHeading();
      expect(said()).toBe('Texts stopped.');
      expect(screen.getByText('We couldn’t reach +234 •••• 0677. Check the number.')).toBeDefined();
    });

    it.each(['no_credits', 'cannot_move'])(
      'has no number to keep when Send code is refused with %s after the STOP',
      async (reason) => {
        const answer = held('/api/cue-links/texts/code');
        const { rerender } = changing();
        type('Mobile number', '0803 123 0677');
        press('Send code');
        rerender(live(OFF));
        await act(async () => answer(refused(reason)));

        expect(await screen.findByText(CANT_SEND, { selector: '.tm-aside' })).toBeDefined();
        expectStoppedAboveHeading();
        expect(said()).toBe(CANT_SEND);
        expect(screen.queryByText(/They stay on/)).toBeNull();
        expect(screen.queryByRole('button', { name: /^Keep/ })).toBeNull();
      },
    );

    it.each([
      ['Use this number', '/api/cue-links/texts/verify'],
      ['Send a new code', '/api/cue-links/texts/code/resend'],
    ])('has no number to keep when %s is refused after the STOP', async (name, path) => {
      const answer = held(path);
      const { rerender } = render(live({ ...ON, code: { ...NEW_CODE, changing: true } }));
      type('Code from WhatsApp', '123456');
      press(name);
      rerender(live({ ...OFF, code: NEW_CODE }));
      await act(async () => answer(refused('cannot_move')));

      expect(await screen.findByText(CANT_SEND, { selector: '.tm-aside' })).toBeDefined();
      expectStoppedAboveHeading();
      expect(screen.queryByRole('button', { name: /^Keep/ })).toBeNull();
    });

    it('goes to Stopped when the change was already refused, its earlier code left behind', async () => {
      answering({ '/api/cue-links/texts/code/resend': () => refused('cannot_move') });
      const { rerender } = render(live({ ...ON, code: { ...NEW_CODE, changing: true } }));
      press('Send a new code');
      await screen.findByRole('button', { name: 'Keep +234 •••• 4567' });

      rerender(live({ ...OFF, code: NEW_CODE }));

      expectStoppedAboveHeading();
      expect(screen.getByRole('button', { name: 'Text me' })).toBeDefined();
    });

    it('says both when the code’s own SMS is refused for credits, and goes to Stopped once they return', async () => {
      answering({ '/api/cue-links/texts/code': () => json(null, 204) });
      const { rerender } = changing();
      rerender(live(OFF));
      type('Mobile number', '0803 123 0677');
      press('Send code');
      await screen.findByText('Your code is on its way.');
      rerender(live({ ...OFF, code: NEW_CODE }));

      rerender(live({ ...OFF, refused: 'credits' }));
      expectStoppedAboveHeading();
      expect(screen.getByText(CANT_SEND, { selector: '.tm-aside' })).toBeDefined();
      expect(said()).toBe(CANT_SEND);

      rerender(live(OFF));
      expectStoppedAboveHeading();
      expect(screen.queryByText(CANT_SEND)).toBeNull();
      expect(screen.getByRole('button', { name: 'Text me' })).toBeDefined();
    });

    it('has no stopped line in a change with no STOP', () => {
      answering({});
      changing();

      expect(screen.getByRole('heading', { name: 'Change number' })).toBeDefined();
      expect(stoppedLine()).toBeNull();
    });
  });

  describe('when the credits come back after a refusal (sc-209954)', () => {
    const CANT_SEND = 'Texts can’t be sent tonight. Keep this screen open.';
    const ON: CueTexts = { ...OFF, on: { number: '+234 •••• 4567', channel: 'whatsapp' } };
    const REFUSED: CueTexts = { ...OFF, refused: 'credits' };
    const NEW_CODE = { ...CODE, number: '+234 •••• 0677' };
    const LATER = Number.MAX_SAFE_INTEGER;
    const live = (texts: CueTexts, askedAt = 0) => (
      <TextMeCard
        token="tok_tunde"
        texts={texts}
        at={AT}
        askedAt={askedAt}
        offline={false}
        onChanged={() => {}}
      />
    );
    const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    const type = (name: string, value: string) =>
      fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
    const line = (text: string) => screen.queryByText(text, { selector: '.tm-aside' });
    const said = () => screen.getAllByRole('status')[0]?.textContent;

    function expectFreshForm(): void {
      press('Text me');
      const field = screen.getByRole('textbox', { name: 'Mobile number' }) as HTMLInputElement;
      expect(field.value).toBe('');
      expect(document.activeElement).toBe(field);
      expect(line('Texts stopped.')).toBeNull();
    }

    it.each([
      ['Send code', '/api/cue-links/texts/code'],
      ['Send a new code', '/api/cue-links/texts/code/resend'],
      ['Turn on texts', '/api/cue-links/texts/verify'],
    ])('goes back to Off after %s was refused, with a fresh form', async (name, path) => {
      answering({ [path]: () => refused('no_credits') });
      const before = name === 'Send code' ? OFF : { ...OFF, code: CODE };
      const { rerender } = render(live(before));
      if (name === 'Send code') {
        press('Text me');
        type('Mobile number', '0803 123 4567');
      } else type('Code from WhatsApp', '123456');
      press(name);
      await waitFor(() => expect(line(CANT_SEND)).not.toBeNull());

      rerender(live(before));
      expect(line(CANT_SEND), 'an answer asked for before the refusal').not.toBeNull();
      rerender(live(REFUSED, LATER));
      expect(line(CANT_SEND)).not.toBeNull();
      expect(said()).toBe(CANT_SEND);

      rerender(live(OFF, LATER));
      expect(line(CANT_SEND)).toBeNull();
      expect(said()).toBe('');
      expect(line('Texts stopped.')).toBeNull();
      expectFreshForm();
    });

    it.each([
      ['Send code', '/api/cue-links/texts/code'],
      ['Send a new code', '/api/cue-links/texts/code/resend'],
      ['Use this number', '/api/cue-links/texts/verify'],
    ])('goes back to Stopped when a STOP came before %s was refused', async (name, path) => {
      let answer: (response: Response) => void = () => {};
      vi.spyOn(globalThis, 'fetch').mockImplementation((input) =>
        new URL(String(input)).pathname === path
          ? new Promise((resolve) => {
              answer = resolve;
            })
          : Promise.resolve(json({ whatsAppFirst: true })),
      );
      const { rerender } = render(
        live(name === 'Send code' ? ON : { ...ON, code: { ...NEW_CODE, changing: true } }),
      );
      if (name === 'Send code') {
        press('Change number');
        type('Mobile number', '0803 123 0677');
      } else type('Code from WhatsApp', '123456');
      press(name);
      rerender(live(REFUSED));
      await act(async () => answer(refused('cannot_move')));
      rerender(live(REFUSED, LATER));
      expect(line(CANT_SEND)).not.toBeNull();
      expect(line('Texts stopped.')).not.toBeNull();
      expect(screen.queryByRole('button', { name: /^Keep/ })).toBeNull();

      rerender(live(OFF, LATER));
      expect(line(CANT_SEND)).toBeNull();
      expect(line('Texts stopped.')).not.toBeNull();
      expectFreshForm();
    });

    it('shows both lines when the refusal is the first this page hears of the STOP', async () => {
      const asked = answering({ '/api/cue-links/texts/code': () => refused('no_credits') });
      const { rerender } = render(live(ON));
      press('Change number');
      type('Mobile number', '0803 123 0677');
      press('Send code');
      await screen.findByRole('button', { name: /^Keep/ });

      rerender(live(REFUSED, LATER));

      expect(line('Texts stopped.')).not.toBeNull();
      expect(line(CANT_SEND)).not.toBeNull();
      expect(said()).toBe(CANT_SEND);
      expect(screen.queryByRole('button', { name: /^Keep/ })).toBeNull();
      expect(asked.some((one) => one.startsWith('/api/cue-links/texts/keep'))).toBe(false);
    });

    it('goes to Stopped when the STOP comes after the change was seen refused', async () => {
      const asked = answering({ '/api/cue-links/texts/code': () => refused('cannot_move') });
      const { rerender } = render(live(ON));
      press('Change number');
      type('Mobile number', '0803 123 0677');
      press('Send code');
      await screen.findByRole('button', { name: /^Keep/ });
      expect(asked).toContain('/api/cue-links/texts/keep {"token":"tok_tunde"}');

      rerender(live(REFUSED, LATER));

      expect(line('Texts stopped.')).not.toBeNull();
      expect(said()).toBe('Texts stopped.');
      expect(line(CANT_SEND)).toBeNull();
      expect(screen.getByRole('button', { name: 'Text me' })).toBeDefined();
    });

    it('counts down instead when every cue is 10 minutes away or less by then', () => {
      const { rerender } = render(live(REFUSED));

      rerender(live({ ...OFF, cues: [cue('19:08', 'Welcome')] }));

      expect(screen.getByRole('heading', { name: 'You’re on in about 8 minutes' })).toBeDefined();
      expect(screen.queryByRole('button', { name: 'Text me' })).toBeNull();
    });
  });

  it('keeps the number on when the texts cannot move to the new one', async () => {
    answering({ '/api/cue-links/texts/verify': () => refused('cannot_move') });
    card({
      ...OFF,
      on: { number: '+234 •••• 4567', channel: 'whatsapp' },
      code: { ...CODE, number: '+234 •••• 0677', changing: true },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Code from WhatsApp' }), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Use this number' }));

    expect(
      await screen.findAllByText(
        'Your texts can’t move to this number. They stay on +234 •••• 4567.',
      ),
    ).not.toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Keep +234 •••• 4567' })).toBeDefined();
  });

  it('says texts can’t be sent tonight when a code’s text could not be covered', () => {
    card({ ...OFF, refused: 'credits' });

    expect(screen.getByText('Texts can’t be sent tonight. Keep this screen open.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Text me' })).toBeNull();
  });

  it('draws Text me that does nothing in Preview as, and says so', () => {
    render(<TextMePreview line={textLine(OFF.cues, AT)} />);

    expect(screen.getByRole('button', { name: 'Text me' }).getAttribute('aria-disabled')).toBe(
      'true',
    );
    expect(screen.getByText('Preview: this button does nothing here.')).toBeDefined();
  });
});
