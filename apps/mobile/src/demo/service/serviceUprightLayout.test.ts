import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { classifyLayout } from '../../layout/classify.ts';
import { closeCard, done, OFFLINE_ACTION, openPanel, roomSeed } from './ServiceRoomModel.ts';
import {
  columnOrder,
  fireParts,
  lineInCard,
  panelPlace,
  phoneOrder,
  uprightOf,
  uprightOrder,
  viewsA11y,
  viewsFor,
  viewWithout,
} from './serviceUprightLayout.ts';

const room = { line: false, started: true, hasPlan: true, manage: true, open: false };

describe('Service in one column', () => {
  it('reads How it’s going in the phone’s order', () => {
    expect(uprightOrder('going', room)).toEqual([
      'header',
      'strip',
      'views',
      'course',
      'sections',
      'kitchen',
      'alerts',
      'earlier',
    ]);
  });

  it('puts Plan between the section cards and Alerts', () => {
    expect(uprightOrder('plan', room)).toEqual([
      'header',
      'strip',
      'views',
      'sections',
      'plan',
      'alerts',
    ]);
  });

  it('puts List between the section cards and Alerts', () => {
    expect(uprightOrder('list', room)).toEqual([
      'header',
      'strip',
      'views',
      'sections',
      'list',
      'alerts',
    ]);
  });

  it('says there is no floor plan where Plan would be', () => {
    expect(uprightOrder('plan', { ...room, hasPlan: false })).toEqual([
      'header',
      'strip',
      'views',
      'sections',
      'noPlan',
      'alerts',
    ]);
  });

  it('shows the offline line under the header, above the views', () => {
    expect(uprightOrder('list', { ...room, line: true }).slice(0, 4)).toEqual([
      'header',
      'strip',
      'line',
      'views',
    ]);
  });

  it('leaves Alerts out without service.manage', () => {
    expect(uprightOrder('plan', { ...room, manage: false })).not.toContain('alerts');
  });

  it('keeps Service hasn’t started in the header, as sc-4009’s bar, with no block of its own', () => {
    expect(uprightOrder('going', { ...room, started: false })).toEqual([
      'header',
      'strip',
      'views',
    ]);
    expect(uprightOrder('plan', { ...room, started: false })).toEqual([
      'header',
      'strip',
      'views',
      'sections',
      'plan',
      'alerts',
    ]);
  });
});

describe('the upright boundary', () => {
  it('keeps a window 743 wide on the phone’s layout and its bottom sheet', () => {
    const size = { width: 743, height: 1133 };
    expect(uprightOf(size)).toBe(false);
    expect(panelPlace(classifyLayout(size))).toBe('bottomSheet');
  });

  it('takes 744 wide as a tablet upright, the panel a centred card', () => {
    const size = { width: 744, height: 1133 };
    expect(uprightOf(size)).toBe(true);
    expect(panelPlace(classifyLayout(size))).toBe('card');
  });

  it('takes 834 wide as a tablet upright too', () => {
    expect(uprightOf({ width: 834, height: 1194 })).toBe(true);
  });

  it('docks the panel on its side', () => {
    const size = { width: 1133, height: 744 };
    expect(uprightOf(size)).toBe(false);
    expect(panelPlace(classifyLayout(size))).toBe('docked');
  });
});

describe('a request refused offline in the open card', () => {
  const refused = done(openPanel(roomSeed('offline'), 9), 'blind');

  it('shows the line in the card upright, and nowhere else in a panel', () => {
    expect(refused.refused).toBe(OFFLINE_ACTION);
    expect(lineInCard('card', true)).toBe(true);
    expect(lineInCard('card', false)).toBe(false);
    expect(lineInCard('docked', true)).toBe(false);
    expect(lineInCard('bottomSheet', true)).toBe(false);
  });

  it('keeps the line under the header once the card closes, and says nothing again', () => {
    const closed = closeCard(refused);
    expect(closed.open).toBeNull();
    expect(closed.refused).toBe(OFFLINE_ACTION);
    expect(closed.say).toBe('');
    expect(uprightOrder('plan', { ...room, line: closed.refused !== '' })).toContain('line');
  });
});

describe('the phone keeps main’s Service', () => {
  it('keeps the strip in the header and the line under the views', () => {
    expect(phoneOrder('plan', { ...room, line: true })).toEqual([
      'header',
      'views',
      'line',
      'sections',
      'plan',
      'alerts',
    ]);
  });

  it('shows How it’s going’s placeholder before service starts too', () => {
    expect(phoneOrder('going', room)).toEqual(['header', 'views', 'course']);
    expect(phoneOrder('going', { ...room, started: false, line: true })).toEqual([
      'header',
      'views',
      'course',
    ]);
  });

  it('puts nothing between the line and the room before service starts', () => {
    expect(phoneOrder('list', { ...room, started: false, line: true })).toEqual([
      'header',
      'views',
      'line',
      'sections',
      'list',
      'alerts',
    ]);
  });

  it('hides Alerts while the sheet is open', () => {
    expect(phoneOrder('plan', { ...room, open: true })).not.toContain('alerts');
  });

  it('takes the phone’s order everywhere but a tablet upright', () => {
    expect(columnOrder('phone', 'plan', room)).toEqual(phoneOrder('plan', room));
    expect(columnOrder('tabletPortrait', 'plan', room)).toEqual(uprightOrder('plan', room));
  });
});

describe('the offline line in the card, as the screen writes it', () => {
  const screen = readFileSync(join(__dirname, 'ServiceRoomScreen.tsx'), 'utf8');
  const sheet = screen.slice(screen.indexOf('if (inSheet)'));
  const head = sheet.slice(sheet.indexOf('styles.sheetHead'), sheet.indexOf('<SheetScrollView'));

  it('sits in the card’s fixed head, not in the part that scrolls', () => {
    expect(head).toContain('testID="room.card.refused"');
    expect(sheet.indexOf('room.card.refused')).toBeLessThan(sheet.indexOf('room.sheet.scroll'));
    expect(screen.match(/room\.card\.refused/g)).toHaveLength(1);
  });

  it('is announced from the card, and the copy under the header stays quiet', () => {
    expect(head).not.toContain('quiet');
    expect(screen).toContain('<Refused key="line" words={r.refused} quiet={inCard} />');
  });
});

describe('the views as a screen reader hears them', () => {
  it('keeps main’s tab row, one tab selected, on the phone and on its side', () => {
    expect(viewsA11y(uprightOf({ width: 390, height: 844 }), true)).toEqual({
      row: 'tablist',
      role: 'tab',
      state: { selected: true },
    });
    expect(viewsA11y(uprightOf({ width: 1194, height: 834 }), false)).toEqual({
      row: 'tablist',
      role: 'tab',
      state: { selected: false },
    });
  });

  it('makes them pressed buttons on a tablet upright only', () => {
    expect(viewsA11y(uprightOf({ width: 834, height: 1194 }), true)).toEqual({
      row: undefined,
      role: 'togglebutton',
      state: { checked: true },
    });
  });

  it('is told the layout by the room', () => {
    const screen = readFileSync(join(__dirname, 'ServiceRoomScreen.tsx'), 'utf8');
    expect(screen).toMatch(/<ViewButtons(?:(?!\/>)[\s\S])*upright={upright}/);
  });
});

describe('the views without service.manage', () => {
  it('offers How it’s going to service.manage alone', () => {
    expect(viewsFor(true)).toEqual(['going', 'plan', 'list']);
    expect(viewsFor(false)).toEqual(['plan', 'list']);
  });

  it('leaves How it’s going for Plan, or List with no floor plan', () => {
    expect(viewWithout('going', true)).toBe('plan');
    expect(viewWithout('going', false)).toBe('list');
    expect(viewWithout('list', true)).toBe('list');
  });

  it('opens noManage on Plan', () => {
    expect(roomSeed('noManage')).toMatchObject({ manage: false, view: 'plan' });
  });

  it('hands the room’s service.manage to its view buttons', () => {
    const screen = readFileSync(join(__dirname, 'ServiceRoomScreen.tsx'), 'utf8');
    expect(screen).toMatch(/<ViewButtons(?:(?!\/>)[\s\S])*manage={r\.manage}/);
  });
});

describe('the service line without service.manage', () => {
  it('keeps the line and drops Fire, Next course and the offline line', () => {
    expect(fireParts('Mains', false, true)).toEqual({
      label: 'Fire mains',
      buttons: false,
      offline: false,
    });
    expect(fireParts('Mains', false, false).offline).toBe(false);
  });

  it('gives service.manage the buttons, and the offline line only offline', () => {
    expect(fireParts('Mains', true, true)).toMatchObject({ buttons: true, offline: false });
    expect(fireParts('Mains', true, false)).toMatchObject({ buttons: true, offline: true });
  });

  it('draws the line whenever service has started, in both screens', () => {
    const room = readFileSync(join(__dirname, 'ServiceRoomScreen.tsx'), 'utf8');
    const going = readFileSync(join(__dirname, 'HowItsGoingScreen.tsx'), 'utf8');
    expect(room).toMatch(/\{r\.started && \(\s*<FireControls[^/]*manage={r\.manage}/);
    expect(going).toMatch(/s\.started && \(\s*<FireControls[^/]*manage={s\.manage}/);
  });
});
