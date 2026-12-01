import { describe, expect, it } from 'vitest';

import { classifyLayout } from '../../layout/classify.ts';
import { closeCard, done, OFFLINE_ACTION, openPanel, roomSeed } from './ServiceRoomModel.ts';
import { lineInCard, panelPlace, uprightOf, uprightOrder } from './serviceUprightLayout.ts';

const room = { line: false, started: true, hasPlan: true, manage: true };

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

  it('shows Service hasn’t started before the room', () => {
    expect(uprightOrder('going', { ...room, started: false })).toEqual([
      'header',
      'strip',
      'views',
      'notStarted',
    ]);
    expect(uprightOrder('plan', { ...room, started: false })).toEqual([
      'header',
      'strip',
      'views',
      'notStarted',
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
