import { describe, expect, it } from 'vitest';

import { currentPlace, sessionFor } from '../OrgSwitcherModel.ts';
import {
  AREA_LINK_BOARDS,
  AREA_LINK_STATES,
  EVENT_IN,
  LINK_BOARDS,
  LINK_STATES,
  WORKING_IN,
  answerOf,
  areaLinkStateOf,
  eventOrgOf,
  linkMoved,
  linkStateOf,
  moveOf,
} from './EventLink.ts';

describe('an event link from another organisation', () => {
  it('moves only once the event has loaded', () => {
    expect(moveOf('loading', EVENT_IN, WORKING_IN)).toBeNull();
    expect(moveOf('failed', EVENT_IN, WORKING_IN)).toBeNull();
    expect(moveOf('unavailable', EVENT_IN, WORKING_IN)).toBeNull();
    expect(moveOf('loaded', EVENT_IN, WORKING_IN)).toBe(EVENT_IN);
  });

  it('does not move for an event of the organisation already worked in', () => {
    expect(moveOf('loaded', eventOrgOf('same'), WORKING_IN)).toBeNull();
    expect(moveOf('loaded', EVENT_IN, EVENT_IN)).toBeNull();
  });

  it('leaves the account in Casa Lumen Eventos, so Back to Events lists its events', () => {
    const before = sessionFor('populated');
    const after = linkMoved(before, EVENT_IN);

    expect(currentPlace(before).name).toBe('Ire Events');
    expect(currentPlace(after).name).toBe('Casa Lumen Eventos');
    expect(after.places).toEqual(before.places);
  });

  it('loads after Try again', () => {
    expect(answerOf('failed', 0)).toBe('failed');
    expect(answerOf('failed', 1)).toBe('loaded');
  });

  it('holds loading and not available as they are', () => {
    expect(answerOf('loading', 3)).toBe('loading');
    expect(answerOf('unavailable', 1)).toBe('unavailable');
    expect(answerOf('moved', 0)).toBe('loaded');
  });

  it('reads its state from the query', () => {
    expect(linkStateOf('moved')).toBe('moved');
    expect(linkStateOf('elsewhere')).toBeNull();
    expect(linkStateOf(undefined)).toBeNull();
  });

  it('lists a board for every state', () => {
    expect(LINK_BOARDS.map(({ href }) => href)).toEqual(
      LINK_STATES.map((state) => `/demo/events/evt-wed-4?link=${state}`),
    );
  });
});

describe('a link to an area of an event from another organisation, sc-133431', () => {
  it('moves for a role that may not open the area, as for one that may', () => {
    expect(answerOf('refused', 0)).toBe('loaded');
    expect(moveOf(answerOf('refused', 0), eventOrgOf('refused'), WORKING_IN)).toBe(EVENT_IN);
  });

  it('reads refused only as an area link', () => {
    expect(areaLinkStateOf('refused')).toBe('refused');
    expect(linkStateOf('refused')).toBeNull();
  });

  it('lists a Messages board for every state', () => {
    expect(AREA_LINK_BOARDS.map(({ href }) => href)).toEqual(
      AREA_LINK_STATES.map((state) => `/demo/events/evt-wed-4?area=messages&link=${state}`),
    );
  });
});
