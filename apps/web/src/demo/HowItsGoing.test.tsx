import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { cssRule, mediaBlock, stylesheet } from '../test-styles.ts';
import { OFFLINE_LINE } from './howItsGoing.ts';
import { UNLOADED_LINE } from './runOut.ts';
import { OFFLINE_LINE as SERVICE_OFFLINE_LINE } from './serviceFire.ts';

const tested = config();

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => __setConfig(tested));

async function open(state: string): Promise<void> {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/how-its-going?state=${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Service' }, { timeout: 8000 });
}

const button = (name: string | RegExp) => screen.queryByRole('button', { name });
const alerts = () => screen.getByRole('region', { name: 'Alerts' });

describe('/demo/how-its-going (sc-34107)', () => {
  it('opens on How it’s going with the course line and the four counts', async () => {
    await open('populated');
    expect(button('How it’s going')?.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('heading', { name: '108 of 194 guests have had Mains' })).toBeTruthy();
    for (const word of [
      'On a tray',
      'Waiting on the kitchen',
      'To serve',
      'Served',
      'Not here yet',
    ])
      expect(screen.getByText(word)).toBeTruthy();
    expect(screen.queryByText(/\blate\b/i)).toBeNull();
  });

  it('pauses a started tray from its waiter’s line, and raises the alert', async () => {
    await open('populated');
    fireEvent.click(button('Pause Kunle Ajayi’s tray for Table 4') as HTMLElement);
    expect(button('Pause Kunle Ajayi’s tray for Table 4')).toBeNull();
    expect(within(alerts()).getByText('Kunle Ajayi’s tray is paused')).toBeTruthy();
    expect(within(alerts()).getByText('Table 4 · paused by Ifeoma Nduka')).toBeTruthy();
  });

  it('gives a paused tray from its alert, and the alert leaves', async () => {
    await open('populated');
    fireEvent.click(within(alerts()).getByRole('button', { name: 'Give to…' }));
    const dialog = screen.getByRole('dialog', { name: 'Give Table 9’s tray to…' });
    expect(within(dialog).getByText('Tray in hand · Table 6')).toBeTruthy();
    expect(within(dialog).getByText('As well')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: /Bisi Lawal/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(alerts()).queryByText('Funmi Bakare’s tray is paused')).toBeNull();
    expect(screen.getByText('Table 9’s tray is Bisi Lawal’s now.')).toBeTruthy();
    expect(document.activeElement?.getAttribute('data-line')).toBe('B:Bisi Lawal');
  });

  it('names who paused the tray, not its waiter', async () => {
    await open('giveNobody');
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText('Kunle Ajayi · Section A · paused by Ifeoma Nduka'),
    ).toBeTruthy();
  });

  it('keeps Tab inside Give to…, and Cancel returns to its Give to…', async () => {
    await open('populated');
    const opener = within(alerts()).getByRole('button', { name: 'Give to…' });
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole('dialog');
    const cancel = within(dialog).getByRole('button', { name: 'Cancel' });
    cancel.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.click(cancel);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(within(alerts()).getByRole('button', { name: 'Give to…' }));
  });

  it('says nobody else is on the section, with Team one press away', async () => {
    await open('giveNobody');
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Nobody else is on Section A.')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Team' })).toBeTruthy();
  });

  it('closes Give to… on Escape', async () => {
    await open('giveTo');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('draws the three Team alerts with no button until sc-36034 lands', async () => {
    await open('noTeam');
    expect(within(alerts()).queryByRole('button', { name: 'Team' })).toBeNull();
    expect(within(alerts()).getByText('Nobody on Section C')).toBeTruthy();
  });

  it('opens on Plan without service.manage, with no How it’s going', async () => {
    await open('noManage');
    expect(button('How it’s going')).toBeNull();
    expect(button('Plan')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('draws no Earlier courses before a course has finished', async () => {
    await open('firstCourse');
    expect(screen.getByRole('heading', { name: '108 of 194 guests have had Mains' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Earlier courses' })).toBeNull();
  });

  it('reads the Sections line in the settled English (sc-140368)', async () => {
    await open('populated');
    expect(
      screen.getByText('Sections with nobody first, then the most left for each person.'),
    ).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Earlier courses' })).toBeTruthy();
  });

  it('shows only the not-started state before service starts', async () => {
    await open('notStarted');
    expect(button('Start service')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Alerts' })).toBeNull();
    expect(screen.queryByText(/guests have had/)).toBeNull();
  });

  it('puts Start service in the service line above the switch, and nothing under it (sc-4009)', async () => {
    await open('notStarted');
    const start = button('Start service') as HTMLElement;
    const views = screen.getByRole('group', { name: 'Show' });
    expect(start.compareDocumentPosition(views) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('Service hasn’t started').closest('.sf-line')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Service hasn’t started' })).toBeNull();
    expect(document.querySelector('.hig-scroll')?.children).toHaveLength(0);
  });

  it('draws Start service disabled offline before service starts, with the AC’s line', async () => {
    await open('notStarted');
    fireEvent.click(button('Go offline') as HTMLElement);
    expect(button('Start service')?.getAttribute('aria-disabled')).toBe('true');
    const line = screen.getByText('Starting service needs a connection.').closest('.sf-offline');
    expect(line?.hasAttribute('data-tried')).toBe(false);
    fireEvent.click(button('Start service') as HTMLElement);
    expect(line?.hasAttribute('data-tried')).toBe(true);
  });

  it('puts the started service line, Fire and Next course above the switch (sc-4009)', async () => {
    await open('populated');
    const line = screen.getByText('Service · Mains · course 3 of 4 since 20:12');
    const views = screen.getByRole('group', { name: 'Show' });
    expect(line.compareDocumentPosition(views) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(button('Fire mains')).toBeTruthy();
    expect(button('Next course')).toBeTruthy();
    expect(screen.queryByText(/^Mains · /)).toBeNull();
  });

  it('counts the first course under way as course 1', async () => {
    await open('firstCourse');
    expect(screen.getByText('Service · Mains · course 1 of 4 since 20:12')).toBeTruthy();
  });

  it('draws Fire and Next course disabled offline, with the AC’s line marked once pressed', async () => {
    await open('offline');
    expect(button('Fire mains')?.getAttribute('aria-disabled')).toBe('true');
    expect(button('Next course')?.getAttribute('aria-disabled')).toBe('true');
    const line = screen.getByText(SERVICE_OFFLINE_LINE).closest('.sf-offline');
    expect(line?.hasAttribute('data-tried')).toBe(false);
    fireEvent.click(button('Fire mains') as HTMLElement);
    expect(line?.hasAttribute('data-tried')).toBe(true);
    expect(screen.queryByText(/are sc-4009’s/)).toBeNull();
  });

  it('speaks the offline line when Fire is pressed offline', async () => {
    await open('offline');
    const live = document.querySelector('.sf-bar [aria-live="polite"]');
    expect(live?.textContent).toBe('');
    fireEvent.click(button('Fire mains') as HTMLElement);
    expect(live?.textContent).toBe(SERVICE_OFFLINE_LINE);
  });

  it('forgets a press once the connection, service.manage or the demo starts again', async () => {
    await open('offline');
    fireEvent.click(button('Fire mains') as HTMLElement);
    fireEvent.click(button('Back online') as HTMLElement);
    fireEvent.click(button('Go offline') as HTMLElement);
    const line = screen.getAllByText(SERVICE_OFFLINE_LINE)[0]?.closest('.sf-offline');
    expect(line?.hasAttribute('data-tried')).toBe(false);
    fireEvent.click(button('Back online') as HTMLElement);
    fireEvent.click(button('Fire mains') as HTMLElement);
    expect(screen.queryByText(/are sc-4009’s/)).toBeTruthy();
    fireEvent.click(button('View without service.manage') as HTMLElement);
    fireEvent.click(button('View with service.manage') as HTMLElement);
    expect(screen.queryByText(/are sc-4009’s/)).toBeNull();
    fireEvent.click(button('Fire mains') as HTMLElement);
    fireEvent.click(button('Start again') as HTMLElement);
    expect(screen.queryByText(/are sc-4009’s/)).toBeNull();
  });

  it('keeps the service line without its buttons for a lead without service.manage', async () => {
    await open('noManage');
    expect(screen.getByText('Service · Mains · course 3 of 4 since 20:12')).toBeTruthy();
    expect(button('Fire mains')).toBeNull();
    expect(button('Next course')).toBeNull();
  });

  it('keeps the figures offline and refuses the pause with a line', async () => {
    await open('populated');
    fireEvent.click(button('Go offline') as HTMLElement);
    expect(screen.getByText('No connection · as of 20:22')).toBeTruthy();
    fireEvent.click(button('Pause Kunle Ajayi’s tray for Table 4') as HTMLElement);
    expect(
      screen.getAllByText(
        'Pausing a tray and Give to… need a connection. Nothing is kept to send later.',
      ).length,
    ).toBeGreaterThan(0);
    expect(button('Pause Kunle Ajayi’s tray for Table 4')).toBeTruthy();
    expect(screen.getByRole('heading', { name: '108 of 194 guests have had Mains' })).toBeTruthy();
  });

  it('opens offline with no refusal until Pause is pressed', async () => {
    await open('offline');
    expect(screen.queryByText(OFFLINE_LINE)).toBeNull();
    fireEvent.click(button('Pause Kunle Ajayi’s tray for Table 4') as HTMLElement);
    expect(screen.getAllByText(OFFLINE_LINE).length).toBeGreaterThan(0);
  });
});

describe('/demo/how-its-going with Chicken run out (sc-59384)', () => {
  const panel = () => screen.getByRole('dialog', { name: 'Chicken has run out' });
  const kitchen = () => screen.getByRole('region', { name: 'The kitchen' });

  it('counts Waiting for a choice first, and raises the alert with one button, Choose', async () => {
    await open('runOutAlert');
    const counts = screen.getByRole('region', { name: /guests have had Mains/ });
    const words = within(counts)
      .getAllByRole('listitem')
      .map((li) => li.querySelector('.hig-count-word')?.textContent);
    expect(words[0]).toBe('Waiting for a choice');
    expect(within(alerts()).getByText('Chicken has run out')).toBeTruthy();
    expect(within(alerts()).getByText('Grill · 9 waiting for a choice')).toBeTruthy();
    expect(within(kitchen()).getByText('Chicken · Grill · Run out')).toBeTruthy();
  });

  it('opens the panel from Choose, and gives focus back to Choose on close', async () => {
    await open('runOutAlert');
    const choose = within(alerts()).getByRole('button', { name: 'Choose' });
    choose.focus();
    fireEvent.click(choose);
    expect(within(panel()).getByText('Marked by Tayo Bamidele on Grill at 20:06')).toBeTruthy();
    expect(document.activeElement?.id).toBe('rout-title');
    fireEvent.click(within(panel()).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(within(alerts()).getByRole('button', { name: 'Choose' }));
  });

  it('opens the panel from the kitchen line, and goes back to it on Escape', async () => {
    await open('runOutAlert');
    fireEvent.click(within(kitchen()).getByRole('button', { name: /Chicken · Grill · Run out/ }));
    expect(panel()).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement?.getAttribute('data-run-out')).toBe('kitchen');
  });

  it('confirms a bulk choice with its count, Cancel first', async () => {
    await open('runOutPanel');
    fireEvent.click(within(panel()).getByRole('button', { name: 'Serve Beef' }));
    const ask = screen.getByRole('alertdialog', {
      name: 'Serve Beef to 4 guests instead of Chicken?',
    });
    const names = within(ask)
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(names).toEqual(['Cancel', 'Serve Beef']);
    fireEvent.click(within(ask).getByRole('button', { name: 'Serve Beef' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(within(panel()).getByText('Applies to guests still to come')).toBeTruthy();
  });

  it('shows the standing choice as a line, not a button, and the others as buttons', async () => {
    await open('runOutStands');
    const line = within(panel()).getByText('Applies to guests still to come');
    expect(line.closest('button')).toBeNull();
    expect(within(panel()).queryByRole('button', { name: 'Serve Beef' })).toBeNull();
    expect(within(panel()).getByRole('button', { name: 'Serve Grilled fish' })).toBeTruthy();
    expect(within(panel()).getByRole('button', { name: 'Choose for Musa Bello' })).toBeTruthy();
  });

  it('confirms for guests still to come when only flagged guests wait', async () => {
    await open('runOutConfirmLater');
    expect(
      screen.getByRole('alertdialog', {
        name: 'Serve Grilled fish instead of Chicken for guests still to come?',
      }),
    ).toBeTruthy();
  });

  it('shows a conflicting item as words that can’t be chosen', async () => {
    await open('runOutChooseFor');
    const pick = screen.getByRole('dialog', { name: 'Choose for Funke Adeyemi' });
    expect(within(pick).getAllByText('Not for Funke Adeyemi · Fish allergy')).toHaveLength(2);
    expect(within(pick).queryByRole('button', { name: 'Serve Beef' })).toBeNull();
    expect(within(pick).getByRole('button', { name: 'Serve without Chicken' })).toBeTruthy();
  });

  it('opens the panel offline to read, refuses Serve Beef inside it, and keeps nothing', async () => {
    await open('runOutAlert');
    fireEvent.click(button('Go offline') as HTMLElement);
    fireEvent.click(within(alerts()).getByRole('button', { name: 'Choose' }));
    expect(
      screen.queryByText('Needs a connection to choose. Nothing is kept to send later.'),
    ).toBeNull();
    fireEvent.click(within(panel()).getByRole('button', { name: 'Serve Beef' }));
    expect(
      within(panel()).getByText('Needs a connection to choose. Nothing is kept to send later.'),
    ).toBeTruthy();
    expect(within(alerts()).getByText('Grill · 9 waiting for a choice')).toBeTruthy();
  });

  it('heads the empty list with no count once everyone is chosen for (#186275)', async () => {
    await open('runOutNobodyWaiting');
    const p = panel();
    expect(within(p).getByText('Nobody is waiting for a choice now.')).toBeTruthy();
    expect(within(p).getByRole('heading', { name: 'Waiting for a choice' })).toBeTruthy();
    expect(within(p).queryByRole('heading', { name: /Waiting for a choice · / })).toBeNull();
    expect(within(kitchen()).getByText('Chicken · Grill · Run out')).toBeTruthy();
  });

  it('marks Chicken available again: Ready, the alert and the count gone', async () => {
    await open('runOutPanel');
    fireEvent.click(within(panel()).getByRole('button', { name: 'Mark available again' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(alerts()).queryByText('Chicken has run out')).toBeNull();
    expect(screen.queryByText('Waiting for a choice')).toBeNull();
    expect(within(kitchen()).queryByText('Chicken · Grill · Run out')).toBeNull();
  });

  it('reads Waiting for a choice on Plan for tables 9, 12, 14 and 3', async () => {
    await open('runOutPlan');
    for (const n of [9, 12, 14, 3])
      expect(
        screen.getByRole('button', { name: new RegExp(`^Table ${n}, Waiting for a choice`) }),
      ).toBeTruthy();
  });

  it('fits a narrow window as Service’s own room does, an opened table’s panel in view (sc-215199)', async () => {
    const seen: string[] = [];
    const before = Element.prototype.scrollIntoView;
    const side = document.createElement('style');
    side.textContent = '.sr-side { position: static; }';
    document.head.append(side);
    Element.prototype.scrollIntoView = function (this: Element) {
      seen.push(this.className);
    };
    try {
      await open('runOutPlan');
      expect(document.querySelector('.sr-fit > .sr-room')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: /^Table 9, Waiting for a choice/ }));
      expect(document.activeElement?.id).toBe('sr-panel-title');
      expect(seen).toEqual(['hig-card sr-side sr-panel']);
    } finally {
      Element.prototype.scrollIntoView = before;
      side.remove();
    }
  });

  it('without service.manage: no How it’s going, and a choice by link refused (403)', async () => {
    await open('runOutNoManage');
    expect(button('How it’s going')).toBeNull();
    fireEvent.click(button('Open the choice panel by link') as HTMLElement);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen.getAllByText('Only the floor lead chooses what guests get instead. Nothing changed.')
        .length,
    ).toBeGreaterThan(0);
  });
});

describe('/demo/how-its-going with guests asked at the table (sc-59426)', () => {
  const panel = () => screen.getByRole('dialog', { name: 'Chicken has run out' });

  it('lists Ask each guest last and confirms for 9 guests, Cancel first', async () => {
    await open('runOutAskConfirm');
    const ask = screen.getByRole('alertdialog', { name: 'Ask 9 guests at their tables?' });
    expect(
      within(ask)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Cancel', 'Ask each guest']);
    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
    const bulk = within(panel())
      .getAllByRole('button')
      .filter((b) => b.hasAttribute('data-bulk'))
      .map((b) => b.textContent);
    expect(bulk.at(-1)).toBe('Ask each guest');
    expect(within(panel()).queryByText('Asking at the table')).toBeNull();
  });

  it('reads Asking at the table on each row, keeps Choose for, and counts 0 of 9', async () => {
    await open('runOutAsking');
    expect(within(panel()).getAllByText('Asking at the table')).toHaveLength(9);
    expect(within(panel()).queryByRole('button', { name: /^Ask / })).toBeNull();
    expect(within(panel()).getByRole('button', { name: 'Choose for Tunde Bakare' })).toBeTruthy();
    const line = within(panel()).getByText('Choices at the table: 0 of 9');
    expect(line.parentElement?.textContent).toContain('AC, not yet built');
    const stands = within(panel()).getByText('Ask each guest');
    expect(stands.closest('button')).toBeNull();
    expect(stands.closest('.rout-stands')?.textContent).toContain('AC, not yet built');
    expect(within(alerts()).getByText('Choices at the table: 0 of 9')).toBeTruthy();
  });

  it('records an answer from the board switch: 1 of 9, and the guest in Already changed', async () => {
    await open('runOutAsking');
    fireEvent.click(
      within(panel()).getByRole('button', {
        name: 'Board only: Tunde Bakare answers Beef at table 9',
      }),
    );
    expect(within(panel()).getByText('Choices at the table: 1 of 9')).toBeTruthy();
    const done = within(panel()).getByRole('region', { name: 'Already changed' });
    expect(within(done).getByText('Tunde Bakare')).toBeTruthy();
    expect(within(panel()).getAllByText('Asking at the table')).toHaveLength(8);
  });

  it('asks one guest from their row, and the row keeps Choose for', async () => {
    await open('runOutPanel');
    fireEvent.click(within(panel()).getByRole('button', { name: 'Ask Tunde Bakare' }));
    expect(within(panel()).getAllByText('Asking at the table')).toHaveLength(1);
    expect(within(panel()).getByText('Choices at the table: 0 of 1')).toBeTruthy();
    expect(document.activeElement?.getAttribute('data-choose-for')).toBe('tb');
    expect(within(panel()).queryByText('Applies to guests still to come')).toBeNull();
  });

  it('asks a late arrival at once under a standing Ask', async () => {
    await open('runOutAskStands');
    expect(within(panel()).getAllByText('Asking at the table')).toHaveLength(10);
    expect(within(panel()).getByText('Choices at the table: 0 of 10')).toBeTruthy();
  });

  it('confirms Ask each guest for guests still to come once everyone is asked', async () => {
    await open('runOutAskLater');
    expect(
      screen.getByRole('alertdialog', { name: 'Ask guests still to come at their tables?' }),
    ).toBeTruthy();
  });

  it('leaves asked guests out of Serve Beef, and says they stay asked', async () => {
    await open('runOutServeWhileAsked');
    const ask = screen.getByRole('alertdialog', {
      name: 'Serve Beef to 2 guests instead of Chicken?',
    });
    expect(within(ask).getByText('Guests already asked at their tables stay asked')).toBeTruthy();
  });

  it('refuses asking offline, and keeps nothing', async () => {
    await open('runOutAskOffline');
    expect(
      within(panel()).getByText('Needs a connection to ask. Nothing is kept to send later.'),
    ).toBeTruthy();
    expect(within(panel()).queryByText('Asking at the table')).toBeNull();
  });

  it('opens offline before any detail arrived on the alert’s count alone (#179336)', async () => {
    await open('runOutOfflineUnloaded');
    const p = panel();
    expect(within(p).getByRole('heading', { name: '9 waiting for a choice' })).toBeTruthy();
    expect(within(p).getByText(UNLOADED_LINE)).toBeTruthy();
    expect(
      within(p).getByText(
        'Needs a connection to mark Chicken available again. Nothing is kept to send later.',
      ),
    ).toBeTruthy();
    expect(within(p).queryByRole('button', { name: /Serve|Choose for|Ask/ })).toBeNull();
    expect(within(p).getByRole('button', { name: 'Mark available again' })).toBeTruthy();
  });

  it('fills the unloaded panel in place on Back online', async () => {
    await open('runOutOfflineUnloaded');
    expect(within(panel()).queryByText(/^Marked by /)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back online' }));
    const p = panel();
    expect(within(p).queryByText(UNLOADED_LINE)).toBeNull();
    expect(within(p).getByRole('heading', { name: 'Waiting for a choice · 9' })).toBeTruthy();
    expect(within(p).getByText(/^Marked by /)).toBeTruthy();
    expect(within(p).getAllByRole('button', { name: /Choose for/ }).length).toBeGreaterThan(0);
  });

  it('ends every ask on Mark available again', async () => {
    await open('runOutAskAnswered');
    fireEvent.click(within(panel()).getByRole('button', { name: 'Mark available again' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText(/Choices at the table/)).toBeNull();
  });
});

describe('/demo/how-its-going with Queue on the page (sc-156471)', () => {
  const queueCard = () => screen.getByRole('region', { name: 'Queue' });

  it('puts Queue after Sections and before The kitchen, on Section A', async () => {
    await open('queue');
    const order = ['Sections', 'Section A', 'The kitchen'].map((name) =>
      screen.getByRole('heading', { level: 2, name }),
    );
    expect(order[0]?.compareDocumentPosition(order[1] as Node)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(order[1]?.compareDocumentPosition(order[2] as Node)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(button('Show Section A in Queue')?.getAttribute('aria-pressed')).toBe('true');
    expect(within(queueCard()).getAllByText(/1 waiting for a choice/u).length).toBeGreaterThan(0);
    expect(within(queueCard()).getAllByText(/waiting on the kitchen/u).length).toBeGreaterThan(0);
  });

  it('shows another section’s queue when it is chosen in Sections', async () => {
    await open('queue');
    fireEvent.click(button('Show Section B in Queue') as HTMLElement);
    expect(button('Show Section B in Queue')?.getAttribute('aria-pressed')).toBe('true');
    expect(button('Show Section A in Queue')?.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('heading', { level: 2, name: 'Section B' })).toBeTruthy();
    expect(button('Move Table 6 down')).toBeTruthy();
  });

  it('moves the first table down its queue, as on main', async () => {
    await open('queue');
    const first = () => within(queueCard()).getAllByRole('listitem')[0] as HTMLElement;
    const name = within(first()).getByRole('strong').textContent;
    fireEvent.click(within(first()).getByRole('button', { name: /down$/u }));
    expect(within(first()).getByRole('strong').textContent).not.toBe(name);
    expect(button(`Move ${name} up`)).toBeTruthy();
    expect(screen.getByText(new RegExp(`^${name ?? ''} moved to 2 of \\d+$`, 'u'))).toBeTruthy();
  });

  it('refuses a move offline, as /demo/queue does', async () => {
    await open('queue');
    fireEvent.click(button('Go offline') as HTMLElement);
    const first = () => within(queueCard()).getAllByRole('listitem')[0] as HTMLElement;
    const name = within(first()).getByRole('strong').textContent;
    fireEvent.click(within(first()).getByRole('button', { name: /down$/u }));
    expect(within(first()).getByRole('strong').textContent).toBe(name);
    expect(within(queueCard()).getByText('Changing the queue needs a connection.')).toBeTruthy();
  });

  it('stands Queue and its own section list under Start service before service starts', async () => {
    await open('queueNotStarted');
    expect(button('Start service')).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Sections' })).toBeTruthy();
    expect(button('Show Section A in Queue')).toBeNull();
  });

  it('keeps the course counts two by two up to 1056 px, and five in a row from 1057', () => {
    const sheet = stylesheet(import.meta.dirname, 'howItsGoing.css');
    const counts = mediaBlock('(40rem < width <= 66rem)', sheet);
    expect(cssRule('.hig-counts', counts)).toContain('flex-direction: column');
    expect(cssRule('.hig-count-list', counts)).toContain('repeat(2, minmax(0, 1fr))');
    expect(cssRule('.hig-count:last-child:nth-child(odd)', counts)).toContain(
      'grid-column: 1 / -1',
    );
    expect(cssRule('.hig-not-here', counts)).toContain('min-width: 0');
    expect(cssRule('.hig-count-list', mediaBlock('(40rem < width <= 60rem)', sheet))).toBe('');
  });

  it('lays the page out in one column from 641 to 960 px, and wraps a row by its column', () => {
    const sheet = stylesheet(import.meta.dirname, 'howItsGoing.css');
    const narrow = mediaBlock('(40rem < width <= 60rem)', sheet);
    expect(cssRule('.hig-grid', narrow)).toContain('flex-direction: column');
    expect(cssRule('.hig-grid', narrow)).toContain('align-items: stretch');
    const wide = sheet.slice(sheet.indexOf('At every width a Queue row'));
    expect(cssRule('.hig-scroll .queue-row', wide)).toContain('flex-wrap: wrap');
    expect(cssRule('.hig-scroll .queue-row > .queue-what', wide)).toContain(
      'flex: 1 1 min(15rem, 100% - 32px - var(--spacePillEnd))',
    );
    expect(cssRule('.hig-scroll .queue-tag', wide)).toContain('padding-block: var(--spaceHair)');
    expect(cssRule('.hig-scroll .queue-controls', wide)).toContain('margin-left: auto');
    expect(cssRule('.hig-scroll .queue-build-foot', wide)).toContain('flex-wrap: wrap');
    expect(cssRule('.hig-waiter-line', sheet)).toContain(
      'flex: 1 1 min(12rem, 100% - var(--sizeAvatar) - var(--spaceMd))',
    );
  });

  it('reflows into one column up to 640 px, as 400% zoom shows it, every word whole (sc-160540)', () => {
    const sheet = stylesheet(import.meta.dirname, 'howItsGoing.css');
    const at320 = mediaBlock('(width <= 40rem)', sheet);
    expect(cssRule('.hig-desk', at320)).toMatch(/flex-direction: column;\s+height: auto;/u);
    expect(cssRule('.hig-side', at320)).toContain('width: auto');
    expect(cssRule('.hig-scroll', at320)).toContain('overflow: visible');
    expect(cssRule('.hig-grid', at320)).toContain('flex-direction: column');
    expect(cssRule('.hig-grid', at320)).toContain('align-items: stretch');
    expect(cssRule('.hig-counts', at320)).toContain('flex-direction: column');
    expect(cssRule('.hig-count-list', at320)).toContain('grid-template-columns: minmax(0, 1fr)');
    expect(cssRule('.hig-count', at320)).toContain(
      'grid-template-columns: auto minmax(0, 1fr) auto',
    );
    expect(cssRule('.hig-not-here', at320)).toContain('min-width: 0');
    expect(cssRule('.hig-alert', at320)).toContain('flex-wrap: wrap');
    expect(cssRule('.hig-alert-button', at320)).toContain('white-space: normal');
    expect(cssRule('.hig-alert-button', at320)).not.toContain('margin-left');
    expect(cssRule('.hig-alert > .hig-alert-button', at320)).toContain('margin-left');
    expect(sheet.match(/@media \(width <= 40rem\)/gu)).toHaveLength(1);
  });

  it('holds the Queue row’s and the Show switch’s wrapping once, for every width (sc-160540)', () => {
    const sheet = stylesheet(import.meta.dirname, 'howItsGoing.css');
    expect(sheet).not.toContain('@media (width > 40rem)');
    const rules = (selector: string) => sheet.split(`${selector} {`).length - 1;
    expect(rules('.hig-scroll .queue-row')).toBe(1);
    expect(rules('.hig-scroll .queue-tag')).toBe(1);
    expect(rules('.hig-view')).toBe(1);
  });
});

describe('/demo/how-its-going’s Show switch (sc-159873)', () => {
  const show = () => within(screen.getByRole('group', { name: /^(Show|Afficher|Mostrar)$/ }));
  const order = () =>
    show()
      .getAllByRole('button')
      .map((one) => one.textContent);

  it('offers the product’s four, in its order, and Team shows its own', async () => {
    await open('populated');
    expect(order()).toEqual(['How it’s going', 'Plan', 'List', 'Team']);
    fireEvent.click(show().getByRole('button', { name: 'Team' }));
    expect(show().getByRole('button', { name: 'Team' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('link', { name: 'Open Team’s demo' })).toBeTruthy();
  });

  it('draws the same four before Start service', async () => {
    await open('notStarted');
    expect(order()).toEqual(['How it’s going', 'Plan', 'List', 'Team']);
  });

  it('draws Plan and List without service.manage', async () => {
    await open('noManage');
    expect(order()).toEqual(['Plan', 'List']);
  });

  it('draws the French row, the longest', async () => {
    await open('populated&lang=fr');
    expect(order()).toEqual(['Où en est le service', 'Plan', 'Liste', 'Équipe']);
  });

  it('at every width goes onto more lines between buttons, never shrinking one below its words', () => {
    const sheet = stylesheet(import.meta.dirname, 'howItsGoing.css');
    const own = sheet.slice(sheet.indexOf('The Show switch goes onto'));
    expect(cssRule('.hig-views', own)).toContain('flex-wrap: wrap');
    expect(cssRule('.hig-view', own)).toContain('flex: none');
    expect(cssRule('.hig-view', own)).toContain('max-width: 100%');
    expect(cssRule('.hig-view', own)).toContain('overflow-wrap: normal');
  });
});
