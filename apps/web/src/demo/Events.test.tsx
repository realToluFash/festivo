import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { peopleOn } from './guests.ts';
import { KW, kitchenAt, resetKitchen } from './kitchen.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const WEDDING = 'Adaeze & Tunde’s wedding';
const EVENTS_CSS = [
  'events.css',
  '../components/eventsDesk.css',
  '../components/EventsList.css',
  '../components/eventPage.css',
]
  .map((file) => readFileSync(join(import.meta.dirname, file), 'utf8'))
  .join('\n');

function cssValue(selector: string, property: string): string | undefined {
  const start = EVENTS_CSS.indexOf(`\n${selector} {`);
  const body = start < 0 ? '' : EVENTS_CSS.slice(start, EVENTS_CSS.indexOf('}', start));

  return new RegExp(`\\s${property}: ([^;]+);`, 'u').exec(body)?.[1];
}

function main(): HTMLElement {
  return screen.getByRole('main');
}

function side(): HTMLElement {
  return screen.getByRole('navigation', { name: 'Soirely' });
}

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);

  return router;
}

async function list(path = '/demo/events?state=') {
  const router = open(path);
  await screen.findByRole('heading', { level: 1, name: 'Events' });

  return router;
}

async function page(path: string, name = WEDDING) {
  const router = open(path);
  await screen.findByRole('heading', { level: 1, name });

  return router;
}

describe('Events in A at a desk (sc-30304)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
  });

  it(
    'opens from the Today sidebar with the soonest event as the card and the rest as rows',
    SLOW,
    async () => {
      const router = open('/demo/today');
      const side = await screen.findByRole('navigation', { name: 'Soirely' }, WAIT);

      fireEvent.click(within(side).getByRole('link', { name: 'Events' }));

      expect(await screen.findByRole('heading', { level: 1, name: 'Events' })).toBeDefined();
      expect(router.state.location.pathname).toBe('/demo/events');
      expect(screen.getByRole('heading', { level: 2, name: WEDDING })).toBeDefined();
      expect(within(main()).getByRole('link', { name: /^Ireti at 40/ })).toBeDefined();
      expect(screen.getByText('4 events · Sorted by date')).toBeDefined();
    },
  );

  it('keeps the card’s link over all of the card but its own step', () => {
    const link = Number(cssValue('.ev-card-link::after', 'z-index'));
    const step = Number(cssValue('.ev-card-foot :is(a, button)', 'z-index'));

    expect(link).toBeGreaterThan(0);
    expect(step).toBeGreaterThan(link);
    expect(cssValue('.ev-card-foot', 'z-index')).toBeUndefined();
  });

  it('leaves a time field room for 06:00 PM beside its clock', () => {
    expect(
      parseInt(cssValue('.ev-when-pair .ev-input.is-time', 'width') ?? '0', 10),
    ).toBeGreaterThanOrEqual(160);
  });

  it('puts each count under its word from 641 to 767 px, on the Events strip only and without clipping its ring', () => {
    const at = EVENTS_CSS.indexOf('@media (40rem < width < 48rem) {');
    const block = EVENTS_CSS.slice(at, EVENTS_CSS.indexOf('\n}', at)).replace(
      /\/\*[^]*?\*\//gu,
      '',
    );
    const selectors = [...block.matchAll(/^ {2}([^\s}][^{}]*) \{/gmu)].map((rule) => rule[1]);

    expect(at).toBeGreaterThan(-1);
    expect(block).toContain('flex-wrap: wrap;');
    expect(block).not.toContain('overflow');
    expect(selectors.length).toBeGreaterThan(0);
    expect(selectors.every((selector) => selector.startsWith('.ev-list-tabs '))).toBe(true);
  });

  it('keeps the search in the address, so Back brings it back', SLOW, async () => {
    const router = await list();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search events' }), {
      target: { value: 'lucia' },
    });

    await waitFor(() => expect(router.state.location.search).toBe('?q=lucia'));
    expect(await screen.findByText('3 events')).toBeDefined();
    expect(screen.getByRole('link', { name: /Lucía’s quinceañera/ })).toBeDefined();

    fireEvent.click(screen.getByRole('link', { name: /Gala Fundación Lucía/ }));
    await screen.findByRole('heading', { level: 1, name: 'Gala Fundación Lucía' });
    await act(() => router.navigate(-1));

    expect(router.state.location.search).toBe('?q=lucia');
    expect(
      (screen.getByRole('searchbox', { name: 'Search events' }) as HTMLInputElement).value,
    ).toBe('lucia');
  });

  it('filters by type from the address and says when nothing matches', SLOW, async () => {
    await list('/demo/events?q=garden+party&type=wedding');

    expect(screen.getByRole('heading', { name: 'No events match' })).toBeDefined();
    expect(
      screen.getByText('You searched for “garden party” and filtered by Wedding.'),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: /Wedding/ })).toBeDefined();
  });

  it('draws each phase’s one step on the card', SLOW, async () => {
    await page('/demo/events/evt-draft-4?state=draft', 'Bisi & Kola’s engagement');
    expect(screen.getByRole('button', { name: /Make live/ })).toBeDefined();
  });

  it('locks the dates once an event is called off, and offers Duplicate', SLOW, async () => {
    await page('/demo/events/evt-off?state=calledOff', 'Team offsite');

    expect(screen.getByText(/Called off on Fri, Oct 30, before it started/)).toBeDefined();
    expect(
      screen.getByText(/This event was called off, so its start, end and time zone/),
    ).toBeDefined();
    expect(screen.queryByText(/This event is over/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Thu, Nov 12, 2026/ })).toBeNull();
    expect(screen.getAllByRole('button', { name: /Duplicate/ }).length).toBeGreaterThan(0);
  });

  it('edits the name in place and asks before Cancel drops a change', SLOW, async () => {
    await page('/demo/events/evt-wed-4?state=name');
    const part = screen.getByRole('group', { name: 'Event name' });

    fireEvent.change(within(part).getByRole('textbox'), {
      target: { value: 'Adaeze & Tunde’s big day' },
    });
    fireEvent.click(within(part).getByRole('button', { name: 'Cancel' }));

    const ask = await screen.findByRole('alertdialog', { name: 'Discard your change?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep editing' }));
    fireEvent.click(within(part).getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Adaeze & Tunde’s big day' }),
    ).toBeDefined();
    expect(screen.queryByRole('group', { name: 'Event name' })).toBeNull();
  });

  it('asks before a sidebar area drops a change, and goes there on Discard', SLOW, async () => {
    const router = await page('/demo/events/evt-wed-4?state=name');
    const part = screen.getByRole('group', { name: 'Event name' });
    const areas = screen.getByRole('navigation', { name: WEDDING });

    fireEvent.change(within(part).getByRole('textbox'), { target: { value: 'Our big day' } });
    fireEvent.click(within(areas).getByRole('link', { name: 'Schedule' }));

    const ask = await screen.findByRole('alertdialog', { name: 'Discard your change?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep editing' }));

    expect(router.state.location.search).toBe('?state=name');
    expect((within(part).getByRole('textbox') as HTMLInputElement).value).toBe('Our big day');

    fireEvent.click(within(areas).getByRole('link', { name: 'Schedule' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog', { name: 'Discard your change?' })).getByRole(
        'button',
        { name: 'Discard' },
      ),
    );

    expect(await screen.findByRole('heading', { level: 1, name: /^Schedule · / })).toBeDefined();
    expect(router.state.location.pathname).toBe('/demo/events/evt-wed-4/schedule');
  });

  it('asks before Back drops a change, and the browser asks on reload', SLOW, async () => {
    const router = createMemoryRouter(routes, {
      initialEntries: ['/demo/events', '/demo/events/evt-wed-4?state=name'],
      initialIndex: 1,
    });
    render(<RouterProvider router={router} />);
    await screen.findByRole('heading', { level: 1, name: WEDDING });
    const part = screen.getByRole('group', { name: 'Event name' });
    const reload = (): boolean =>
      !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

    expect(reload()).toBe(false);
    fireEvent.change(within(part).getByRole('textbox'), { target: { value: 'Our big day' } });
    expect(reload()).toBe(true);

    await act(() => router.navigate(-1));
    fireEvent.click(
      within(await screen.findByRole('alertdialog', { name: 'Discard your change?' })).getByRole(
        'button',
        { name: 'Discard' },
      ),
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'Events' })).toBeDefined();
    expect(router.state.location.pathname).toBe('/demo/events');
    expect(reload()).toBe(false);

    await act(() => router.navigate(1));
    await screen.findByRole('heading', { level: 1, name: WEDDING });
    const again = screen.getByRole('group', { name: 'Event name' });

    fireEvent.change(within(again).getByRole('textbox'), { target: { value: 'Our big day' } });
    fireEvent.click(within(again).getByRole('button', { name: 'Save' }));
    expect(reload()).toBe(false);
    await act(() => router.navigate(-1));

    expect(await screen.findByRole('heading', { level: 1, name: 'Events' })).toBeDefined();
    expect(screen.queryByRole('alertdialog', { name: 'Discard your change?' })).toBeNull();
  });

  it('leaves without a second ask once Duplicate is confirmed', SLOW, async () => {
    const router = await page('/demo/events/evt-wed-4?state=name');
    const part = screen.getByRole('group', { name: 'Event name' });
    const manage = screen.getByRole('region', { name: 'Manage' });

    fireEvent.change(within(part).getByRole('textbox'), { target: { value: 'Our big day' } });
    fireEvent.click(within(manage).getByRole('button', { name: 'Duplicate' }));
    fireEvent.click(
      within(await screen.findByRole('dialog', { name: 'Duplicate' })).getByRole('button', {
        name: 'Create draft',
      }),
    );

    expect(await screen.findByText('Draft created. Opening it.', {}, WAIT)).toBeDefined();
    expect(router.state.location.pathname).not.toBe('/demo/events/evt-wed-4');
    expect(screen.queryByRole('alertdialog', { name: 'Discard your change?' })).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: WEDDING })).toBeDefined();
  });

  it(
    'refuses a copy with no start on the field, and keeps Create draft pressable',
    SLOW,
    async () => {
      const router = await page('/demo/events/evt-wed-4?state=duplicateNoStart');
      const dialog = await screen.findByRole('dialog', { name: 'Duplicate' });
      const create = within(dialog).getByRole('button', { name: 'Create draft' });

      expect(create.getAttribute('aria-disabled')).not.toBe('true');
      expect(within(dialog).getByRole('alert').textContent).toContain(
        'Choose when the copy starts.',
      );

      const date = within(dialog).getByLabelText('Starts, Date');

      fireEvent.change(date, { target: { value: '2027-05-15' } });
      fireEvent.click(create);

      expect(within(dialog).getByRole('alert').textContent).toContain(
        'Choose the time the copy starts.',
      );
      expect(document.activeElement).toBe(within(dialog).getByLabelText('Starts, Time'));
      expect(router.state.location.pathname).toBe('/demo/events/evt-wed-4');

      fireEvent.change(within(dialog).getByLabelText('Starts, Time'), {
        target: { value: '16:00' },
      });

      expect(within(dialog).queryByRole('alert')).toBeNull();
    },
  );

  it('leaves without a second ask once Delete is confirmed by name', SLOW, async () => {
    const router = await page('/demo/events/evt-ireti-2', 'Ireti at 40');

    fireEvent.click(screen.getByRole('button', { name: /^Ireti at 40\s*Event name/ }));
    const part = screen.getByRole('group', { name: 'Event name' });
    const manage = screen.getByRole('region', { name: 'Manage' });

    fireEvent.change(within(part).getByRole('textbox'), { target: { value: 'Our big day' } });
    fireEvent.click(within(manage).getByRole('button', { name: 'Delete event…' }));

    const ask = await screen.findByRole('alertdialog', { name: 'Delete Ireti at 40?' });

    fireEvent.change(within(ask).getByRole('textbox'), { target: { value: 'Ireti at 40' } });
    fireEvent.click(within(ask).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('Ireti at 40 was deleted.')).toBeDefined();
    expect(router.state.location.pathname).toBe('/demo/events');
    expect(screen.queryByRole('alertdialog', { name: 'Discard your change?' })).toBeNull();
  });

  it(
    'deletes a live event only once its name is typed, then says so on the list',
    SLOW,
    async () => {
      const router = await page('/demo/events/evt-wed-4?state=delete');
      const ask = screen.getByRole('alertdialog', { name: `Delete ${WEDDING}?` });
      const field = within(ask).getByRole('textbox');

      fireEvent.change(field, { target: { value: 'Adaeze and Tunde' } });
      fireEvent.click(within(ask).getByRole('button', { name: 'Delete' }));
      expect(within(ask).getByRole('alert').textContent).toBe(
        `Type ${WEDDING} exactly as shown to delete it.`,
      );

      fireEvent.change(field, { target: { value: "Adaeze & Tunde's wedding" } });
      fireEvent.click(within(ask).getByRole('button', { name: 'Delete' }));

      expect(await screen.findByText(`${WEDDING} was deleted.`)).toBeDefined();
      expect(router.state.location.pathname).toBe('/demo/events');
      expect(within(main()).queryByRole('link', { name: new RegExp(WEDDING) })).toBeNull();
      expect(within(side()).queryByRole('link', { name: WEDDING })).toBeNull();
    },
  );

  it(
    'counts the guest list among what Delete removes, as the Guests header does',
    SLOW,
    async () => {
      await page('/demo/events/evt-wed-4?state=delete');
      const ask = screen.getByRole('alertdialog', { name: `Delete ${WEDDING}?` });
      const people = peopleOn('evt-wed-4');

      expect(people).toBeGreaterThan(1);
      expect(
        within(ask)
          .getAllByRole('listitem')
          .map((item) => item.textContent),
      ).toEqual([
        'the event, its details and its schedule',
        `its guest list, with the ${people} people on it`,
      ]);
    },
  );

  it(
    'asks for the name of a Draft with people on its list, and not of one without',
    SLOW,
    async () => {
      const draft = 'Bisi & Kola’s engagement';
      await page('/demo/events/evt-draft-4?state=deleteDraftGuests', draft);
      const ask = screen.getByRole('alertdialog', { name: `Delete ${draft}?` });

      expect(
        within(ask).getByRole('textbox', { name: `Type ${draft} to delete it` }),
      ).toBeDefined();
      expect(within(ask).getByText('its guest list, with the 12 people on it')).toBeDefined();
      cleanup();

      const empty = 'Cena benéfica Fundación Lucía';
      await page('/demo/events/evt-cena-4?state=deleteDraft', empty);
      const plain = screen.getByRole('alertdialog', { name: `Delete ${empty}?` });

      expect(within(plain).queryByRole('textbox')).toBeNull();
      expect(
        within(plain).getByText(
          "It's a draft with nobody on its guest list. It will be removed for your whole team.",
        ),
      ).toBeDefined();
    },
  );

  it('shows an area that is coming, and opens People from the event’s sidebar', SLOW, async () => {
    await page('/demo/events/evt-wed-4?area=menu', 'Menu');

    expect(screen.getByText('The menu for this event is coming.')).toBeDefined();
    expect(
      within(screen.getByRole('navigation', { name: WEDDING }))
        .getByRole('link', { name: 'People' })
        .getAttribute('href'),
    ).toBe('/demo/people');
  });

  it('says Off or On beside Just for you’s switch', SLOW, async () => {
    open('/demo/events/evt-wed-4');
    const mute = await screen.findByRole('switch', { name: 'Mute this event' }, WAIT);

    expect(mute.getAttribute('aria-checked')).toBe('false');
    expect(mute.textContent).toBe('Off');

    fireEvent.click(mute);

    expect(mute.getAttribute('aria-checked')).toBe('true');
    expect(mute.textContent).toBe('On');
  });
});

describe('Guests can write from their page, on the Overview (sc-3978)', () => {
  const NAME = 'Guests can write from their page';

  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
  });

  async function guestsSwitch(state?: string): Promise<HTMLElement> {
    open(state == null ? '/demo/events/evt-wed-4' : `/demo/events/evt-wed-4?state=${state}`);

    return screen.findByRole('switch', { name: NAME }, WAIT);
  }

  it(
    'sits under the dashed preview, on, and saves Off at once after a busy moment',
    SLOW,
    async () => {
      const write = await guestsSwitch();
      const block = write.closest('section') as HTMLElement;

      expect(within(block).getByRole('heading', { name: 'Guests’ page' })).toBeDefined();
      expect(write.closest('.ev-dashed')).toBeNull();
      expect(block.querySelector('.ev-dashed')).not.toBeNull();
      expect(
        within(block).getAllByText(
          'Changes it for everyone on this event. Texts and emails still arrive.',
        ),
      ).toHaveLength(2);
      expect(write.getAttribute('aria-checked')).toBe('true');
      expect(write.textContent).toBe('On');

      fireEvent.click(write);
      expect(write.getAttribute('aria-checked')).toBe('false');
      expect(write.getAttribute('aria-busy')).toBe('true');
      fireEvent.click(write);
      expect(write.getAttribute('aria-checked')).toBe('false');

      await waitFor(() => expect(write.getAttribute('aria-busy')).toBe('false'), WAIT);
      expect(write.textContent).toBe('Off');
    },
  );

  it('opens Off, Saving busy, and Not saved back On', SLOW, async () => {
    const off = await guestsSwitch('guestsCanWriteOff');

    expect(off.getAttribute('aria-checked')).toBe('false');
    expect(off.textContent).toBe('Off');
    cleanup();

    const saving = await guestsSwitch('guestsCanWriteSaving');

    expect(saving.getAttribute('aria-checked')).toBe('false');
    expect(saving.getAttribute('aria-busy')).toBe('true');
    cleanup();

    const failed = await guestsSwitch('guestsCanWriteFailed');
    const block = failed.closest('section') as HTMLElement;

    expect(failed.getAttribute('aria-checked')).toBe('true');
    expect(within(block).getByRole('alert').textContent).toBe('Not saved. Try again.');
    fireEvent.click(failed);
    expect(within(block).queryByRole('alert')).toBeNull();
    await waitFor(() => expect(failed.getAttribute('aria-busy')).toBe('false'), WAIT);
    expect(failed.getAttribute('aria-checked')).toBe('false');
  });

  it('cannot be changed without messages.manage, and says why', SLOW, async () => {
    const fixed = await guestsSwitch('guestsCanWriteReadOnly');

    expect(fixed.getAttribute('aria-disabled')).toBe('true');
    expect(fixed.textContent).toBe('On');
    fireEvent.click(fixed);
    expect(fixed.getAttribute('aria-checked')).toBe('true');
    expect(fixed.getAttribute('aria-busy')).toBeNull();
    const why = screen.getByText('Only members who manage messages can change this.');

    expect(fixed.getAttribute('aria-describedby')?.split(' ')).toContain(why.id);
  });
});

describe('A thank-you for your guests, on a Finished event (sc-6476)', () => {
  const TITLE = 'A thank-you for your guests';
  const HOSTS = 'Adaeze Obi and Tunde Bakare';

  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
  });

  function thankYou(): HTMLElement {
    return screen.getByRole('heading', { level: 2, name: TITLE }).closest('section') as HTMLElement;
  }

  it('comes first on a Finished Overview, with Add a thank-you', SLOW, async () => {
    await page('/demo/events/evt-wed-4?state=finished');
    const card = thankYou();

    expect(card.closest('.ev-left')?.firstElementChild).toBe(card);
    expect(
      within(card).getByText('Every guest sees it on their page, signed with the hosts’ names.'),
    ).toBeDefined();
    expect(within(card).getByRole('button', { name: 'Add a thank-you' })).toBeDefined();
  });

  it('is not on a live, paused or called-off event', SLOW, async () => {
    for (const [path, name] of [
      ['/demo/events/evt-wed-4?state=live', WEDDING],
      ['/demo/events/evt-party-2?state=paused', undefined],
      ['/demo/events/evt-off?state=calledOff', undefined],
    ] as const) {
      open(path);
      if (name == null) await screen.findAllByRole('heading', { level: 1 }, WAIT);
      else await screen.findByRole('heading', { level: 1, name }, WAIT);
      expect(screen.queryByRole('heading', { name: TITLE })).toBeNull();
      cleanup();
    }
  });

  it('adds a line: cleaned, signed with the hosts, then Edit thank-you', SLOW, async () => {
    await page('/demo/events/evt-wed-4?state=finished');
    fireEvent.click(within(thankYou()).getByRole('button', { name: 'Add a thank-you' }));
    const field = within(thankYou()).getByRole('textbox', { name: TITLE });

    expect(document.activeElement).toBe(field);
    expect(within(thankYou()).getByText('0/280')).toBeDefined();
    fireEvent.change(field, { target: { value: '  Thank you\n\nall  ' } });
    expect(within(thankYou()).getByText('13/280').id).toBeTruthy();
    expect(field.getAttribute('aria-describedby')).toContain(
      within(thankYou()).getByText('13/280').id,
    );
    fireEvent.click(within(thankYou()).getByRole('button', { name: 'Save' }));
    expect(within(thankYou()).getByRole('button', { name: 'Saving…' })).toBeDefined();

    await waitFor(
      () => expect(within(thankYou()).getByText('Thank you all').tagName).toBe('BLOCKQUOTE'),
      WAIT,
    );
    expect(within(thankYou()).getByText(HOSTS)).toBeDefined();
    expect(await screen.findByText('Thank-you saved.')).toBeDefined();
    expect(document.activeElement).toBe(
      within(thankYou()).getByRole('button', { name: 'Edit thank-you' }),
    );
  });

  it('removes the line when saved empty, and Add comes back', SLOW, async () => {
    await page('/demo/events/evt-wed-4?state=thankYouEditing');
    const field = within(thankYou()).getByRole('textbox', { name: TITLE });

    expect(within(thankYou()).getByText('Save it empty to remove it.')).toBeDefined();
    fireEvent.change(field, { target: { value: '   ' } });
    fireEvent.click(within(thankYou()).getByRole('button', { name: 'Save' }));

    expect(
      await within(thankYou()).findByRole('button', { name: 'Add a thank-you' }, WAIT),
    ).toBeDefined();
    expect(await screen.findByText('Thank-you removed.')).toBeDefined();
  });

  it('refuses over 280 without sending, naming the limit', SLOW, async () => {
    await page('/demo/events/evt-wed-4?state=thankYouOver');
    const field = within(thankYou()).getByRole('textbox', { name: TITLE });
    const said = within(thankYou()).getByText('A thank-you can be at most 280 characters.');

    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(field.getAttribute('aria-describedby')?.split(' ')).toContain(said.id);
    expect(field.hasAttribute('maxlength')).toBe(false);
    fireEvent.click(within(thankYou()).getByRole('button', { name: 'Save' }));
    expect(within(thankYou()).queryByRole('button', { name: 'Saving…' })).toBeNull();
  });

  it('keeps the text when not saved, and Save goes again', SLOW, async () => {
    await page('/demo/events/evt-wed-4?state=thankYouNotSaved');

    expect(within(thankYou()).getByRole('alert').textContent).toBe(
      'Not saved. Check your connection and try again. Your text is still here.',
    );
    fireEvent.click(within(thankYou()).getByRole('button', { name: 'Save' }));
    expect(
      await within(thankYou()).findByRole('button', { name: 'Edit thank-you' }, WAIT),
    ).toBeDefined();
  });

  it(
    'shows the line read-only without the permission to end it, and no card without a line',
    SLOW,
    async () => {
      await page('/demo/events/evt-wed-4?state=thankYouReadOnly');

      expect(within(thankYou()).getByText(HOSTS)).toBeDefined();
      expect(within(thankYou()).queryByRole('button')).toBeNull();
      cleanup();

      await page('/demo/events/evt-wed-4?state=thankYouReadOnlyNone');
      expect(screen.queryByRole('heading', { name: TITLE })).toBeNull();
    },
  );

  it('ends the event from End now with the field empty, as before', SLOW, async () => {
    await page('/demo/events/evt-wed-4?state=endNow');
    const ask = screen.getByRole('alertdialog', { name: `End ${WEDDING} now?` });

    expect(within(ask).getByRole('textbox', { name: `${TITLE} · Optional` })).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'End now' }));
    expect(within(ask).getByRole('button', { name: 'Ending…' })).toBeDefined();

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull(), WAIT);
    expect(within(thankYou()).getByRole('button', { name: 'Add a thank-you' })).toBeDefined();
  });

  it('ends the event and saves the line in one go', SLOW, async () => {
    await page('/demo/events/evt-wed-4?state=endNowThankYou');
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'End now' }),
    );

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull(), WAIT);
    expect(within(thankYou()).getByText(HOSTS)).toBeDefined();
    expect(within(thankYou()).getByRole('button', { name: 'Edit thank-you' })).toBeDefined();
    expect(await screen.findByText('Your thank-you is on every guest’s page.')).toBeDefined();
  });

  it('does not end over 280, and says why', SLOW, async () => {
    await page('/demo/events/evt-wed-4?state=endNowOver');
    const ask = screen.getByRole('alertdialog');
    const field = within(ask).getByRole('textbox');

    expect(document.activeElement).toBe(field);
    expect(within(ask).getByText('A thank-you can be at most 280 characters.')).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'End now' }));
    expect(within(ask).queryByRole('button', { name: 'Ending…' })).toBeNull();
  });

  it('keeps the thank-you when not ended', SLOW, async () => {
    await page('/demo/events/evt-wed-4?state=endNowNotEnded');
    const ask = screen.getByRole('alertdialog');

    expect(within(ask).getByRole('alert').textContent).toContain(
      'Not ended. Check your connection and try again. Your thank-you is still here.',
    );
    expect((within(ask).getByRole('textbox') as HTMLTextAreaElement).value).not.toBe('');

    const field = within(ask).getByRole('textbox');
    const alert = within(ask).getByRole('alert');
    const keep = within(ask).getByRole('button', { name: 'Keep it on' });
    const end = within(ask).getByRole('button', { name: 'End now' });
    expect(field.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(alert.compareDocumentPosition(keep) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(keep.classList.contains('desk-ask-keep')).toBe(true);
    expect(end.classList.contains('desk-text')).toBe(true);
    expect(end.classList.contains('is-red')).toBe(false);
  });

  it('opens End now a second time empty, as the app does', SLOW, async () => {
    await page('/demo/events/evt-wed-4?state=endNowNotEnded');
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Keep it on' }),
    );
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Manage' })).getByRole('button', {
        name: 'End now…',
      }),
    );
    const again = await screen.findByRole('alertdialog');

    expect((within(again).getByRole('textbox') as HTMLTextAreaElement).value).toBe('');
    expect(within(again).queryByRole('alert')).toBeNull();
  });
});

describe('Delete refused while a guest is Invited (sc-14445)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
  });

  it(
    'says to call it off first, asks for no name, and Call off asks as the page does',
    SLOW,
    async () => {
      const router = await page('/demo/events/evt-wed-4?state=deleteRefused');
      const ask = screen.getByRole('alertdialog', { name: `Call off ${WEDDING} first?` });

      expect(within(ask).queryByRole('textbox')).toBeNull();
      expect(within(ask).getByRole('button', { name: 'Keep it' })).toBeDefined();
      fireEvent.click(within(ask).getByRole('button', { name: 'Call off' }));

      const callOff = await screen.findByRole('alertdialog', { name: `Call off ${WEDDING}?` });

      expect(screen.queryByRole('alertdialog', { name: `Call off ${WEDDING} first?` })).toBeNull();
      fireEvent.click(within(callOff).getByRole('button', { name: 'Call off' }));

      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      expect(router.state.location.pathname).toBe('/demo/events/evt-wed-4');
      fireEvent.click(
        within(screen.getByRole('region', { name: 'Manage' })).getByRole('button', {
          name: 'Delete event…',
        }),
      );
      expect(
        within(await screen.findByRole('alertdialog', { name: `Delete ${WEDDING}?` })).getByRole(
          'textbox',
        ),
      ).toBeDefined();
    },
  );

  it(
    'says to end it first once it has started, and End now asks as the page does',
    SLOW,
    async () => {
      await page('/demo/events/evt-wed-4?state=deleteRefusedStarted');
      const ask = screen.getByRole('alertdialog', { name: `End ${WEDDING} first?` });

      expect(within(ask).queryByRole('textbox')).toBeNull();
      fireEvent.click(within(ask).getByRole('button', { name: 'End now' }));

      expect(await screen.findByRole('alertdialog', { name: `End ${WEDDING} now?` })).toBeDefined();
    },
  );

  it('closes on Keep it and refuses again from Delete event…', SLOW, async () => {
    await page('/demo/events/evt-wed-4?state=deleteRefused');

    fireEvent.click(
      within(screen.getByRole('alertdialog', { name: `Call off ${WEDDING} first?` })).getByRole(
        'button',
        { name: 'Keep it' },
      ),
    );
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());

    fireEvent.click(
      within(screen.getByRole('region', { name: 'Manage' })).getByRole('button', {
        name: 'Delete event…',
      }),
    );
    expect(
      await screen.findByRole('alertdialog', { name: `Call off ${WEDDING} first?` }),
    ).toBeDefined();
  });

  it(
    'says who can, and offers only Keep it, to a reader without Events at Change',
    SLOW,
    async () => {
      for (const [state, title, who] of [
        [
          'deleteRefusedRead',
          `Call off ${WEDDING} first?`,
          'Ask someone who can change Events in Ire Events to call it off.',
        ],
        [
          'deleteRefusedStartedRead',
          `End ${WEDDING} first?`,
          'Ask someone who can change Events in Ire Events to end it.',
        ],
      ] as const) {
        await page(`/demo/events/evt-wed-4?state=${state}`);
        const ask = screen.getByRole('alertdialog', { name: title });
        const manage = screen.getByRole('region', { name: 'Manage' });

        expect(within(ask).getByText(who)).toBeDefined();
        expect(
          within(ask)
            .getAllByRole('button')
            .map((one) => one.textContent),
        ).toEqual(['Keep it']);
        expect(within(manage).queryByRole('button', { name: /^Pause/ })).toBeNull();
        expect(within(manage).queryByRole('button', { name: /^Call off/ })).toBeNull();
        expect(within(manage).queryByRole('button', { name: /^End now/ })).toBeNull();
        expect(within(manage).getByRole('button', { name: 'Delete event…' })).toBeDefined();
        expect(
          within(screen.getByRole('navigation', { name: WEDDING })).getByRole('button', {
            name: 'Ana Souza, Coordinator',
          }),
        ).toBeDefined();
        cleanup();
      }
    },
  );

  it(
    'turns the name screen into the refusal when a guest was invited before Delete',
    SLOW,
    async () => {
      const router = await page('/demo/events/evt-wed-4?state=deleteRace');
      const ask = screen.getByRole('alertdialog', { name: `Delete ${WEDDING}?` });

      expect((within(ask).getByRole('textbox') as HTMLInputElement).value).toBe(WEDDING);
      fireEvent.click(within(ask).getByRole('button', { name: 'Delete' }));

      const refused = await screen.findByRole('alertdialog', {
        name: `Call off ${WEDDING} first?`,
      });

      expect(within(refused).queryByRole('textbox')).toBeNull();
      await waitFor(() =>
        expect(document.activeElement).toBe(
          within(refused).getByRole('heading', { name: `Call off ${WEDDING} first?` }),
        ),
      );
      expect(within(refused).getByRole('button', { name: 'Call off' })).toBeDefined();
      expect(router.state.location.pathname).toBe('/demo/events/evt-wed-4');
      expect(screen.queryByText(`${WEDDING} was deleted.`)).toBeNull();
    },
  );

  it(
    'turns the name screen into who can, with Keep it alone, for a reader at Read',
    SLOW,
    async () => {
      const router = await page('/demo/events/evt-wed-4?state=deleteRaceRead');
      const ask = screen.getByRole('alertdialog', { name: `Delete ${WEDDING}?` });

      expect((within(ask).getByRole('textbox') as HTMLInputElement).value).toBe(WEDDING);
      expect(
        within(screen.getByRole('navigation', { name: WEDDING })).getByRole('button', {
          name: 'Ana Souza, Coordinator',
        }),
      ).toBeDefined();
      fireEvent.click(within(ask).getByRole('button', { name: 'Delete' }));

      const refused = await screen.findByRole('alertdialog', {
        name: `Call off ${WEDDING} first?`,
      });

      expect(within(refused).queryByRole('textbox')).toBeNull();
      expect(
        within(refused).getByText(
          'Ask someone who can change Events in Ire Events to call it off.',
        ),
      ).toBeDefined();
      expect(
        within(refused)
          .getAllByRole('button')
          .map((one) => one.textContent),
      ).toEqual(['Keep it']);
      expect(router.state.location.pathname).toBe('/demo/events/evt-wed-4');
      expect(screen.queryByText(`${WEDDING} was deleted.`)).toBeNull();
    },
  );

  it('refuses the Paused party as a Live event, and Call off calls it off', SLOW, async () => {
    const party = 'Ire Events end-of-year party';
    const router = await page('/demo/events/evt-party-2?state=deleteRefusedPaused', party);
    const ask = screen.getByRole('alertdialog', { name: `Call off ${party} first?` });

    expect(within(ask).queryByRole('textbox')).toBeNull();
    expect(
      within(ask)
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Keep it', 'Call off']);
    fireEvent.click(within(ask).getByRole('button', { name: 'Call off' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog', { name: `Call off ${party}?` })).getByRole(
        'button',
        { name: 'Call off' },
      ),
    );

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(router.state.location.pathname).toBe('/demo/events/evt-party-2');
  });
});

describe('a reader who cannot change the event (sc-50996)', () => {
  const PAST = 'This event’s end has passed, so it cannot be made live. Change its dates first.';
  const PAST_READ =
    'This event’s end has passed, so it cannot be made live. Someone who can edit this event can change its dates.';
  const PAUSED = 'Paused. Guests can’t reply or change anything until you resume it.';
  const PAUSED_READ = 'Paused. Guests can’t reply or change anything until it is resumed.';
  const SHOWER = 'Kemi’s baby shower';
  const PARTY = 'Ire Events end-of-year party';

  function readerManage() {
    const manage = screen.getByRole('region', { name: 'Manage' });

    expect(within(manage).queryByRole('button', { name: /^Pause/ })).toBeNull();
    expect(within(manage).queryByRole('button', { name: /^Call off/ })).toBeNull();
    expect(within(manage).queryByRole('button', { name: /^End now/ })).toBeNull();
    expect(within(manage).getByRole('button', { name: 'Duplicate' })).toBeDefined();
    expect(within(manage).getByRole('button', { name: 'Delete event…' })).toBeDefined();
  }

  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
  });

  it(
    'tells a reader on the Drafts card who can change the dates, with no button',
    SLOW,
    async () => {
      await list('/demo/events?state=draftsReader');
      const card = screen.getByRole('region', { name: SHOWER });

      expect(within(card).getByText(PAST_READ)).toBeDefined();
      expect(within(card).queryByText(PAST)).toBeNull();
      expect(within(card).queryByRole('button')).toBeNull();
      expect(screen.getByLabelText('Ana Souza, Member')).toBeDefined();
      expect(screen.queryByRole('button', { name: 'New event' })).toBeNull();

      cleanup();
      await list('/demo/events?state=drafts');
      const managers = screen.getByRole('region', { name: SHOWER });

      expect(within(managers).getByText(PAST)).toBeDefined();
      expect(within(managers).getByRole('button', { name: 'Change dates' })).toBeDefined();
    },
  );

  it('gives a reader the fact on the event’s page, with no Change dates', SLOW, async () => {
    await page('/demo/events/evt-shower-2?state=draftPastReader', SHOWER);

    expect(within(main()).getByText(PAST_READ)).toBeDefined();
    expect(within(main()).queryByText(PAST)).toBeNull();
    expect(within(main()).queryByRole('button', { name: 'Change dates' })).toBeNull();
    expect(screen.getByLabelText('Ana Souza, Member')).toBeDefined();
    readerManage();
  });

  it('gives a reader the Paused line without you, and no Resume or Pause', SLOW, async () => {
    await page('/demo/events/evt-party-2?state=pausedReader', PARTY);

    expect(within(main()).getByText(PAUSED_READ)).toBeDefined();
    expect(within(main()).queryByText(PAUSED)).toBeNull();
    expect(within(main()).queryByRole('button', { name: 'Resume' })).toBeNull();
    readerManage();

    cleanup();
    await page('/demo/events/evt-party-2?state=paused', PARTY);

    expect(within(main()).getByText(PAUSED)).toBeDefined();
    expect(within(main()).getByRole('button', { name: 'Resume' })).toBeDefined();
    expect(
      within(screen.getByRole('region', { name: 'Manage' })).getByRole('button', {
        name: /^Call off/,
      }),
    ).toBeDefined();
  });
});

describe('the guest counts on Events (sc-23284)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
  });

  it('shows the invited and the replies across the upcoming events', SLOW, async () => {
    await list();
    const tiles = within(main()).getByRole('list', { name: 'Guests across your events' });

    expect(within(tiles).getByText('367')).toBeDefined();
    expect(within(tiles).getByText('211 coming')).toBeDefined();
    expect(within(tiles).getByText('266')).toBeDefined();
    expect(within(tiles).getByText('101 haven’t replied')).toBeDefined();
  });

  it('shows 0 when nobody is invited yet', SLOW, async () => {
    await list('/demo/events?state=noGuests');
    const tiles = within(main()).getByRole('list', { name: 'Guests across your events' });

    expect(within(tiles).getAllByText('0')).toHaveLength(2);
    expect(within(tiles).getByText('0 coming')).toBeDefined();
    expect(within(tiles).getByText('0 haven’t replied')).toBeDefined();
  });

  it('draws the list loading as shapes, with search and Filter off', SLOW, async () => {
    await list('/demo/events?state=loading');

    const status = within(main()).getByRole('status');
    expect(status.textContent).toBe('Loading events…');
    expect(status.querySelector('.desk-unseen')?.textContent).toBe('Loading events…');
    expect(status.querySelectorAll('.desk-row.is-bones')).toHaveLength(3);
    expect(
      within(main())
        .getByRole('searchbox', { name: 'Search events' })
        .getAttribute('aria-disabled'),
    ).toBe('true');
    expect(within(main()).queryByRole('tablist')).toBeNull();
    expect(within(main()).queryByText('Search needs a connection.')).toBeNull();
    expect(within(main()).getByRole('button', { name: 'New event' })).toBeDefined();
  });

  it('asks a role without Create events to ask an owner', SLOW, async () => {
    await list('/demo/events?state=firstAsk');

    expect(within(main()).getByText(/Ask an owner if you need to create one/)).toBeDefined();
    expect(within(main()).queryByRole('button', { name: 'Create an event' })).toBeNull();
    expect(within(main()).queryByRole('button', { name: 'New event' })).toBeNull();
    expect(within(side()).getByRole('button', { name: 'Ana Souza, Member' })).toBeDefined();
  });

  it('empties the sidebar’s upcoming events with the Upcoming tab', SLOW, async () => {
    await list('/demo/events?state=emptyUpcoming');

    for (const name of [WEDDING, 'Ireti at 40', 'Ire Events end-of-year party']) {
      expect(within(side()).queryByRole('link', { name })).toBeNull();
    }
    expect(within(side()).getByRole('link', { name: 'Bisi & Kola’s engagement' })).toBeDefined();
  });

  it.each([
    ['emptyUpcoming', 'Nothing coming up'],
    ['emptyDrafts', 'No drafts'],
    ['emptyPast', 'Nothing finished yet'],
  ])('draws %s with its title and line, and no footer', SLOW, async (state, title) => {
    await list(`/demo/events?state=${state}`);

    expect(within(main()).getByRole('heading', { level: 2, name: title })).toBeDefined();
    expect(within(main()).queryByText(/Sorted by date/)).toBeNull();
    expect(within(main()).getByRole('button', { name: 'New event' })).toBeDefined();
  });

  it('has no counts on a first run', SLOW, async () => {
    await list('/demo/events?state=first');

    expect(within(main()).queryByRole('list', { name: 'Guests across your events' })).toBeNull();
  });
});

describe('Needs you on the Overview at a desk (sc-32801)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetKitchen();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function card(): HTMLElement {
    return screen.getByRole('region', { name: /^Needs you/ });
  }

  it(
    'lists the rows, overdue first, with the button only where there is an action',
    SLOW,
    async () => {
      await page('/demo/events/evt-wed-4?state=needsYou');

      const rows = within(card()).getAllByRole('listitem');

      expect(
        screen.getByRole('heading', { level: 2, name: /^Needs you\s*, 4 things$/ }),
      ).toBeDefined();
      expect(rows.map((row) => row.textContent)).toEqual([
        'Give final numbers to the kitchen2 days overdueOpen the kitchen sheet',
        'Pay the band’s balanceDue today',
        'Seat the last 12 guestsDue tomorrow',
        'Confirm the cakeDue Thu, Nov 5',
      ]);
      expect(within(card()).queryByRole('button')).toBeNull();
      expect(
        within(card())
          .getAllByRole('link')
          .map((link) => [link.textContent, link.getAttribute('href')]),
      ).toEqual([[KW.openSheet, kitchenAt('evt-wed-4')]]);
      expect(within(card()).queryByText(WEDDING)).toBeNull();
    },
  );

  it(
    'lists the kitchen milestone while it is Next up, and opens Kitchen sheet for this event',
    SLOW,
    async () => {
      const router = await page('/demo/events/evt-wed-4?state=finalNumbers');

      expect(screen.getByText('Next up: Give final numbers to the kitchen')).toBeDefined();
      expect(
        within(card())
          .getAllByRole('listitem')
          .map((row) => row.textContent),
      ).toEqual([`Give final numbers to the kitchenDue today${KW.openSheet}`]);

      fireEvent.click(within(card()).getByRole('link', { name: KW.openSheet }));
      expect(router.state.location.pathname).toBe(kitchenAt('evt-wed-4'));
    },
  );

  it('lists the same rows as All dates', SLOW, async () => {
    open('/demo/events/evt-wed-4/dates?state=needsYou');
    await screen.findByRole('heading', { level: 1, name: KW.allDates }, WAIT);

    for (const title of [
      'Give final numbers to the kitchen',
      'Pay the band’s balance',
      'Seat the last 12 guests',
      'Confirm the cake',
    ])
      expect(screen.getByText(title)).toBeDefined();
  });

  it('drops the row once a copy is recorded on Kitchen sheet', SLOW, async () => {
    await page('/demo/events/evt-wed-4?state=finalNumbers');
    fireEvent.click(within(card()).getByRole('link', { name: KW.openSheet }));
    await screen.findByRole('heading', { level: 1, name: KW.title }, WAIT);

    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(screen.getByRole('button', { name: KW.give }));
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: KW.download }),
    );
    await act(() => vi.advanceTimersByTimeAsync(1000));
    fireEvent.click(screen.getByRole('link', { name: WEDDING }));
    await screen.findByRole('heading', { level: 1, name: WEDDING }, WAIT);

    expect(within(card()).getByText('Nothing needs you')).toBeDefined();
    expect(within(card()).queryByRole('listitem')).toBeNull();
  });

  it(
    'says nothing needs you, with no count, on an event with no row and once it has started',
    SLOW,
    async () => {
      await page('/demo/events/evt-wed-4?state=now');

      expect(screen.getByRole('heading', { level: 2, name: 'Needs you' })).toBeDefined();
      expect(within(card()).getByText('Nothing needs you')).toBeDefined();
    },
  );

  it('shows a member who only reads no row', SLOW, async () => {
    await page('/demo/events/evt-wed-4?state=needsYouReadOnly');

    expect(within(card()).getByText('Nothing needs you')).toBeDefined();
    expect(within(card()).queryByRole('listitem')).toBeNull();
  });

  it('shows no row, count or tick until the load answers, or when it fails', SLOW, async () => {
    await page('/demo/events/evt-wed-4?state=needsYouFailed');

    expect(screen.getByRole('heading', { level: 2, name: 'Needs you' })).toBeDefined();
    expect(within(card()).queryByText('Nothing needs you')).toBeNull();

    fireEvent.click(within(card()).getByRole('button', { name: 'Try again' }));

    expect(within(card()).getByText('Nothing needs you')).toBeDefined();
  });
});
