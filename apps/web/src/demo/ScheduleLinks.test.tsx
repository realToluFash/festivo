import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const SLOW = { timeout: 15000 };
const tested = config();

function open(path: string) {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
}

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  __setConfig(tested);
});

describe('Schedule links when something fails (sc-3896)', () => {
  it('keeps the old link when Replace link fails', SLOW, async () => {
    open('/demo/events/evt-wed-4/schedule?state=cuesReplaceFailed');
    const dialog = await screen.findByRole('dialog', { name: 'Schedule links' }, SLOW);
    const kemi = within(dialog).getByRole('listitem', { name: 'Kemi Adebayo' });

    expect(within(dialog).getByRole('status').textContent).toBe(
      'The link for Kemi Adebayo was not replaced, so the old link still works. Try again.',
    );
    expect(within(kemi).queryByText(/Replaced at/)).toBeNull();
    expect(document.activeElement).toBe(within(kemi).getByRole('button', { name: 'Replace link' }));
  });

  it('says the preview did not load, and Try again loads it', SLOW, async () => {
    open('/demo/events/evt-wed-4/schedule/cues/kemi-adebayo?load=failed');
    const frame = await screen.findByRole('region', { name: 'Preview' }, SLOW);

    expect(within(frame).getByRole('status').textContent).toBe('The preview did not load.');
    expect(screen.getByRole('link', { name: 'Back to the schedule' })).toBeDefined();
    fireEvent.click(within(frame).getByRole('button', { name: 'Try again' }));
    expect(within(frame).getByRole('status').textContent).toBe('Loading the preview…');
    expect(await within(frame).findByText('Your cues, Kemi Adebayo', {}, SLOW)).toBeDefined();
  });
});

describe('Schedule links (sc-212706)', () => {
  it('puts the crew link and its warning before the owners’ cue links', SLOW, async () => {
    open('/demo/events/evt-wed-4/schedule?state=cues');
    const dialog = await screen.findByRole('dialog', { name: 'Schedule links' }, SLOW);
    const crew = within(dialog).getByRole('region', { name: 'Crew link' });

    expect(
      within(dialog)
        .getAllByRole('heading', { level: 3 })
        .map((one) => one.textContent),
    ).toEqual(['Crew link', 'Cue links']);
    expect(
      within(crew)
        .getByText(/including items hidden from guests/)
        .compareDocumentPosition(within(crew).getByRole('button', { name: 'Copy crew link' })),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('shows the crew link alone when no item has an owner', SLOW, async () => {
    open('/demo/events/evt-wed-4/schedule?state=noOwners');
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule links' }, SLOW));
    const dialog = screen.getByRole('dialog', { name: 'Schedule links' });

    expect(within(dialog).getByRole('button', { name: 'Copy crew link' })).toBeDefined();
    expect(within(dialog).queryByRole('region', { name: 'Cue links' })).toBeNull();
  });

  it('offers nothing on an empty schedule', SLOW, async () => {
    open('/demo/events/evt-wed-4/schedule?state=empty');
    await screen.findByRole('heading', { level: 1, name: /^Schedule/ }, { timeout: 5000 });

    expect(screen.queryByRole('button', { name: 'Schedule links' })).toBeNull();
  });

  it.each(['crewFinished', 'crewCalledOff', 'ownersErased'])(
    'offers nothing once the event is over: %s',
    SLOW,
    async (state) => {
      open(`/demo/events/evt-wed-4/schedule?state=${state}`);
      await screen.findByRole('button', { name: 'Show on a screen' }, SLOW);

      expect(screen.queryByRole('button', { name: 'Schedule links' })).toBeNull();
    },
  );

  it('closes the open dialog when the event finishes', SLOW, async () => {
    open('/demo/events/evt-wed-4/schedule?state=crewFinishing');
    await screen.findByRole('dialog', { name: 'Schedule links' }, SLOW);

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), SLOW);
    expect(screen.queryByRole('button', { name: 'Schedule links' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });

  it('keeps the old crew link when Replace link fails', SLOW, async () => {
    open('/demo/events/evt-wed-4/schedule?state=crewReplaceFailed');
    const dialog = await screen.findByRole('dialog', { name: 'Schedule links' }, SLOW);
    const crew = within(dialog).getByRole('region', { name: 'Crew link' });

    expect(within(dialog).getByRole('status').textContent).toBe(
      'Could not replace the crew link. The old link still works. Try again.',
    );
    expect(within(crew).queryByText(/Replaced at/)).toBeNull();
    expect(document.activeElement).toBe(within(crew).getByRole('button', { name: 'Replace link' }));
  });

  it('replaces the crew link and leaves the cue links as they were', SLOW, async () => {
    open('/demo/events/evt-wed-4/schedule?state=cues');
    const dialog = await screen.findByRole('dialog', { name: 'Schedule links' }, SLOW);
    const crew = within(dialog).getByRole('region', { name: 'Crew link' });
    const cues = within(dialog).getByRole('region', { name: 'Cue links' });
    const linkIn = (part: HTMLElement) => within(part).getAllByText(/^https:/)[0]?.textContent;
    const before = [linkIn(crew), linkIn(cues)];

    fireEvent.click(within(crew).getByRole('button', { name: 'Replace link' }));
    expect(document.activeElement).toBe(
      within(crew).getByRole('button', { name: 'Keep this link' }),
    );
    fireEvent.click(within(crew).getByRole('button', { name: 'Replace link' }));

    expect(within(dialog).getByRole('status').textContent).toBe('Crew link replaced.');
    expect(linkIn(crew)).not.toBe(before[0]);
    expect(linkIn(cues)).toBe(before[1]);
  });

  it('marks what is on now on the crew page, with real headings and lists', SLOW, async () => {
    open('/demo/crew');
    await screen.findByRole('heading', { level: 1, name: 'Event schedule' }, SLOW);

    expect(screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent)).toEqual([
      'Thursday 5 November',
      'Friday 6 November',
    ]);
    expect(screen.getAllByText('Now').map((one) => one.closest('li')?.textContent)).toEqual([
      '15:05\u00a090 min\u00a0Now\u00a0Drinks reception\u00a0Garden · Venue',
      '15:05\u00a060 min\u00a0Now\u00a0Photos\u00a0Garden · Photographer',
    ]);
  });

  it.each([
    ['es-ES', 'Enlaces del programa', 'Enlace para el equipo', 'Enlaces de indicaciones'],
    ['fr-FR', 'Liens du programme', 'Lien pour l’équipe', 'Liens de consignes'],
    ['pt-BR', 'Ligações do programa', 'Ligação para a equipa', 'Ligações de indicações'],
  ])('reads in the planner’s language: %s', SLOW, async (locale, title, crew, cues) => {
    open(`/demo/events/evt-wed-4/schedule?state=cues&locale=${locale}`);
    const dialog = await screen.findByRole('dialog', { name: title }, SLOW);

    expect(within(dialog).getByRole('region', { name: crew })).toBeDefined();
    expect(within(dialog).getByRole('region', { name: cues })).toBeDefined();
    expect(dialog.textContent).not.toMatch(/cueLinks\.|\{\{/);
  });

  it.each([
    ['Vista previa', 'Así verá el equipo el programa. Esta vista se muestra en su idioma.'],
    ['Ver como Kemi Adebayo', /en el idioma que usted usa/],
  ])('keeps the planner’s language in Preview and back: %s', SLOW, async (name, line) => {
    open('/demo/events/evt-wed-4/schedule?state=cues&locale=es-ES');
    const dialog = await screen.findByRole('dialog', { name: 'Enlaces del programa' }, SLOW);

    fireEvent.click(within(dialog).getByRole('link', { name }));
    const frame = await screen.findByRole('region', { name: 'Vista previa' }, SLOW);

    expect(screen.getByText(line)).toBeDefined();
    expect(within(frame).getByRole('main').lang).toBe('es');
    fireEvent.click(screen.getByRole('link', { name: 'Volver al programa' }));
    expect(await screen.findByRole('button', { name: 'Enlaces del programa' }, SLOW)).toBeDefined();
  });

  it('keeps the last order offline, with its time in the reader’s language', SLOW, async () => {
    open('/demo/crew?state=offline&lang=es-ES');
    await screen.findByRole('heading', { level: 1, name: 'Programa del evento' }, SLOW);

    expect(screen.getByRole('status').textContent).toBe('Última actualización: 15:20');
  });

  it('opens at today and stays put on a refresh', SLOW, async () => {
    open('/demo/crew');
    const friday = await screen.findByRole('heading', { name: 'Friday 6 November' }, SLOW);
    const scrolled = vi.mocked(Element.prototype.scrollIntoView);

    expect(scrolled.mock.contexts).toEqual([friday]);
    fireEvent.click(screen.getByText('Move the clock on 5 min'));
    fireEvent.click(screen.getByText('Lose the connection'));
    fireEvent.click(screen.getByText('Reconnect'));
    expect(scrolled).toHaveBeenCalledTimes(1);
  });
});
