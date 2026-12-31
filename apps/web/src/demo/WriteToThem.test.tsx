import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { coursesAt } from './menuCourses.ts';
import { changed, draftOf, keepInbox, keptInbox, outsIn, resetInbox, seedOf } from './messages.ts';
import { SW, chooseFor, needsHost, picksAt, picksStart } from './seePicks.ts';
import { allAnswered, leadsOwing, openWriteTo } from './writeToThem.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const MESSAGES = '/demo/events/evt-wed-4/messages';

async function at(path: string) {
  cleanup();
  const router = createMemoryRouter(routes, { initialEntries: [path] });

  render(<RouterProvider router={router} />);

  return router;
}

async function list(path: string) {
  const router = await at(path);

  await screen.findByRole('heading', { level: 1, name: SW.title }, WAIT);

  return router;
}

const write = () => screen.queryByRole('button', { name: 'Write to them' });
const press = () => fireEvent.click(screen.getByRole('button', { name: 'Write to them' }));

async function chosen(): Promise<string[]> {
  const chips = await screen.findByRole('list', { name: 'Chosen guests' }, WAIT);

  return within(chips)
    .getAllByRole('listitem')
    .map((one) => one.textContent ?? '');
}

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
  resetInbox();
});

describe('who Write to them chooses (sc-216604)', () => {
  const world = picksStart('writeAll').world;
  const leads = (course: string | null, of = world) =>
    leadsOwing(of, course).map((one) => one.replier);

  it('is each party’s lead once, on the open courses only', () => {
    expect(leads(null)).toEqual(['Bisi Adewale', 'Lucía Ortega', 'Kwame Mensah']);
    expect(leads('k2')).toEqual(['Bisi Adewale']);
    expect(leads('k3')).toEqual(['Bisi Adewale', 'Lucía Ortega', 'Kwame Mensah']);
    expect(leads('k1')).toEqual([]);
  });

  it('counts a Menu changed pick whose person is under Needs the host too, until they pick again', () => {
    expect(needsHost(world).map((one) => one.person.name)).toEqual(['Kwame Mensah']);

    const picked = chooseFor(world, 'k3', 'kwame-mensah', { kind: 'kitchen' });

    expect(needsHost(picked)).toEqual([]);
    expect(leads(null, picked)).toEqual(['Bisi Adewale', 'Lucía Ortega']);
    expect(leads('k3', picked)).toEqual(['Bisi Adewale', 'Lucía Ortega']);
  });

  it('is nobody once everyone who could has answered', () => {
    expect(leads(null, allAnswered(world))).toEqual([]);
  });

  it('leaves out a person only the host can pick for, and a course that asks nothing', () => {
    const room = picksStart('picks').world;

    expect(leads('k1', room)).toEqual([]);
    expect(leads('k2', room)).toEqual(['Bea Mensah', 'Kwame Asante', 'Nadia Petrova']);
  });
});

describe('Write to them on Who hasn’t picked (sc-216604)', () => {
  it('opens New message with the three leads, blank, focus in Subject', SLOW, async () => {
    const router = await list(picksAt('writeAll'));

    press();
    expect(await chosen()).toEqual(['Bisi Adewale', 'Lucía Ortega', 'Kwame Mensah']);
    expect(router.state.location.pathname).toBe(MESSAGES);
    expect(screen.getByRole('button', { name: /Choose guests · 3/u })).toBeDefined();

    const subject = screen.getByRole('textbox', { name: /^Subject/u });

    expect(subject).toHaveProperty('value', '');
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe('');
    await waitFor(() => expect(document.activeElement).toBe(subject));
  });

  it.each([
    [picksAt('writeAll'), 3],
    [picksAt('writeAll', 'k2'), 1],
  ])('goes back from New message to %s, focus on the button', SLOW, async (path, count) => {
    const router = await list(path);

    press();
    expect(await chosen()).toHaveLength(count);
    fireEvent.click(screen.getByRole('button', { name: SW.title }));
    await screen.findByRole('heading', { level: 1, name: SW.title }, WAIT);

    expect(router.state.location.pathname + router.state.location.search).toBe(path);
    await waitFor(() => expect(document.activeElement).toBe(write()));
  });

  const subject = () => screen.findByRole('textbox', { name: /^Subject/u }, WAIT);
  const type = async (words: string) =>
    fireEvent.change(await subject(), { target: { value: words } });

  it('keeps a message left by ‹ See picks when pressed again', SLOW, async () => {
    await list(picksAt('writeAll'));
    press();
    await type('Your picks');
    fireEvent.click(screen.getByRole('button', { name: SW.title }));
    await screen.findByRole('heading', { level: 1, name: SW.title }, WAIT);
    press();

    expect(await subject()).toHaveProperty('value', '');

    const [, first] = screen.getAllByRole('link', {
      name: /^New message, To chosen guests · not sent yet/,
    });

    fireEvent.click(first as HTMLElement);
    await waitFor(async () => expect(await subject()).toHaveProperty('value', 'Your picks'));
    expect(await chosen()).toEqual(['Bisi Adewale', 'Lucía Ortega', 'Kwame Mensah']);
  });

  it('keeps a New started in Messages and left for the list', SLOW, async () => {
    await at(MESSAGES);
    fireEvent.click(await screen.findByRole('button', { name: 'New' }, WAIT));
    await type('Parking');
    await list(picksAt('writeAll'));
    press();

    expect(await subject()).toHaveProperty('value', '');
    expect(
      screen.getByRole('link', { name: /^New message, To all guests · not sent yet/ }),
    ).toBeDefined();
  });

  it('keeps a follow-up left in its conversation’s box', () => {
    const body = [{ kind: 'text' as const, text: 'One more thing' }];
    const draft = { ...draftOf({ kind: 'all' }, 'write', false, 'new'), body };

    keepInbox(changed(seedOf('sent'), { kind: 'compose', draft }));
    expect(outsIn(keptInbox(), 'new').length).toBeGreaterThan(0);
    openWriteTo(leadsOwing(picksStart('writeAll').world, null), picksAt('writeAll'));

    expect(keptInbox().draft?.body).toEqual([]);
    expect(changed(keptInbox(), { kind: 'open', id: 'new' }).draft).toMatchObject({ body });
  });

  it('comes back to the heading when the last party answered meanwhile', SLOW, async () => {
    await list(picksAt('writeLastWhile'));
    press();
    expect(await chosen()).toEqual(['Lucía Ortega']);
    fireEvent.click(screen.getByRole('button', { name: SW.title }));
    await screen.findByRole('heading', { level: 1, name: SW.title }, WAIT);

    expect(write()).toBeNull();
    await waitFor(() => expect(document.activeElement?.textContent).toBe(SW.whoHasnt));
  });

  it('opens no composer when the last party answered first', SLOW, async () => {
    const router = await list(picksAt('writeLastBefore'));

    press();
    expect(router.state.location.pathname).not.toBe(MESSAGES);
    expect(write()).toBeNull();
    expect(document.activeElement?.textContent).toBe(SW.whoHasnt);
  });

  it.each([
    ['nobody can still pick', picksAt('writeNobody')],
    ['the member can’t write, or the event can’t send', picksAt('writeCannot')],
    ['the course has closed', picksAt('writeAll', 'k1')],
  ])('is not there when %s, and Choose for them stays', SLOW, async (_, path) => {
    await list(path);

    expect(write()).toBeNull();
    expect(screen.getAllByRole('button', { name: /^Choose for / }).length).toBeGreaterThan(0);
  });

  it('gives a New message started in Messages no ‹ See picks', SLOW, async () => {
    await at(MESSAGES);
    fireEvent.click(await screen.findByRole('button', { name: 'New' }, WAIT));
    await screen.findByRole('textbox', { name: /^Subject/u }, WAIT);

    expect(screen.queryByRole('button', { name: SW.title })).toBeNull();
  });
});

describe('Who hasn’t picked on the Menu’s open courses (sc-216604)', () => {
  it('opens each course’s own list, open or closed, on its heading', SLOW, async () => {
    const router = await at(coursesAt('menuWrite'));

    for (const [course, id] of [
      ['Starter', 'k1'],
      ['Main', 'k2'],
      ['Dessert', 'k3'],
    ] as const)
      expect(
        (
          await screen.findByRole('link', { name: `Who hasn’t picked ${course}` }, WAIT)
        ).getAttribute('href'),
      ).toBe(picksAt('writeAll', id));

    await act(async () => {
      fireEvent.click(screen.getByRole('link', { name: 'Who hasn’t picked Main' }));
    });
    await screen.findByRole('heading', { level: 1, name: SW.title }, WAIT);
    expect(router.state.location.search).toBe('?state=writeAll&course=k2');

    const own = screen.getByRole('region', { name: 'Who hasn’t picked · Main' });

    expect(within(own).queryByText('Mateo Ortega')).toBeNull();
    expect(document.activeElement?.textContent).toBe('Who hasn’t picked · Main');
  });

  it.each(['Starter', 'Main', 'Dessert'])(
    'opens %s closed, with no button, from the Menu with every course closed',
    SLOW,
    async (course) => {
      await at(coursesAt('picksAllClosed'));
      fireEvent.click(
        await screen.findByRole('link', { name: `Who hasn’t picked ${course}` }, WAIT),
      );
      await screen.findByRole('region', { name: `Who hasn’t picked · ${course}` }, WAIT);

      expect(write()).toBeNull();
      expect(screen.getAllByRole('button', { name: /^Choose for / }).length).toBeGreaterThan(0);
    },
  );

  it('opens an open course nobody owes, with no button', SLOW, async () => {
    await list(picksAt('writeLastWhile', 'k2'));

    expect(screen.getByText(SW.whoHasntNoneOn('Main'))).toBeDefined();
    expect(write()).toBeNull();
  });
});
