import { describe, expect, it } from 'vitest';

import { appPlace, askingAt, bellOpens, sameEventParams, withNotice } from './notificationPlace.ts';

describe("a bell item's place in the app (sc-3980)", () => {
  it("opens the app's screen for the web's path", () => {
    expect(appPlace('/app/events/e1')).toBe('/events/e1');
    expect(appPlace('/app/events')).toBe('/events');
    expect(appPlace('/app/account/notifications')).toBe('/settings/notifications');
  });

  it("opens a credits warning on the event's Messages, which the open event takes as its area (sc-163882)", () => {
    expect(appPlace('/app/events/e1/messages')).toBe('/events/e1?area=messages');
    expect(sameEventParams('/events/e1?area=messages', '/events/e1')).toMatchObject({
      area: 'messages',
    });
  });

  it("opens a run-of-show card's track on the night (sc-66580)", () => {
    expect(appPlace('/app/events/e1/schedule?track=2026-11-20%7CGarden')).toBe(
      '/events/e1/night?track=2026-11-20%7CGarden',
    );
  });

  it('opens Guest replies on the guest list under Changed since you looked, from the look before (sc-4331)', () => {
    expect(
      appPlace('/app/events/e1/guests?filter=changed&since=2026-11-02T09%3A01%3A00%2B00%3A00'),
    ).toBe('/events/e1?area=guests&filter=changed&since=2026-11-02T09%3A01%3A00%2B00%3A00');
    expect(appPlace('/app/events/e1/guests?filter=changed&since=all')).toBe(
      '/events/e1?area=guests&filter=changed&since=all',
    );
  });

  it("opens the person's shift page for a shift notice (sc-4333)", () => {
    expect(appPlace('/app/events/e1/my-night')).toBe('/events/e1/my-night');
  });

  it("opens the reminder's day on Your night, and its Can't make it asks there (sc-112423)", () => {
    expect(appPlace('/app/events/e1/my-night?day=2027-03-06')).toBe(
      '/events/e1/my-night?day=2027-03-06',
    );
    expect(askingAt('/events/e1/my-night?day=2027-03-06')).toBe(
      '/events/e1/my-night?day=2027-03-06&ask=1',
    );
    expect(askingAt('/events/e1/my-night')).toBe('/events/e1/my-night?ask=1');
    expect(askingAt('/events/e1')).toBe('/events/e1');
  });

  it("opens the organiser's Can't make it push on the Staff area on a tablet, and on Overview on a phone (sc-112423)", () => {
    expect(appPlace('/app/events/e1/staff', true)).toBe('/events/e1?area=staff');
    expect(appPlace('/app/events/e1/staff')).toBe('/events/e1');
  });

  it("opens a payment reminder's Due now, from its push and from the bell (sc-102309)", () => {
    expect(appPlace('/app/due/0193f0a4-7c2b-7d1e-9a3b-5c6d7e8f9a0b')).toBe(
      '/due/0193f0a4-7c2b-7d1e-9a3b-5c6d7e8f9a0b',
    );
    expect(appPlace('/app/due/r1/more')).toBeNull();
  });

  it('stays in the bell for a place the app has no screen for, or none', () => {
    expect(appPlace('/app/events/e1/guests')).toBeNull();
    expect(appPlace(null)).toBeNull();
  });

  it('never opens Plan and billing from a usage warning: credits are bought outside the app (sc-3931)', () => {
    expect(appPlace('/app/settings/plan-and-billing?organisation=o1#usage-this-period')).toBeNull();
  });
});

describe('a notification for the event already open opens it in place (sc-84453)', () => {
  it('shows the guests it names on the open page', () => {
    expect(sameEventParams('/events/e1?area=guests&filter=changed&since=t0', '/events/e1')).toEqual(
      {
        area: 'guests',
        filter: 'changed',
        since: 't0',
      },
    );
  });

  it('shows Overview for the rest, clearing the area that was open', () => {
    expect(sameEventParams('/events/e1', '/events/e1')).toEqual({
      area: undefined,
      filter: undefined,
      since: undefined,
    });
  });

  it('pushes another event, and anything not an event', () => {
    expect(sameEventParams('/events/e2', '/events/e1')).toBeNull();
    expect(sameEventParams('/events', '/events')).toBeNull();
    expect(sameEventParams('/events/e1/night?track=a', '/events/e1')).toBeNull();
  });
});

describe('what a tap in the bell does (sc-84453)', () => {
  it('pushes another event, from the popover too', () => {
    expect(bellOpens('/events/e2', '/events/e1', 'popover')).toEqual({ push: '/events/e2' });
  });

  it("sets the open page's params for the same event from the popover", () => {
    expect(bellOpens('/events/e1?area=guests', '/events/e1', 'popover')).toEqual({
      setParams: { area: 'guests', filter: undefined, since: undefined },
    });
  });

  it("pushes the same event from the phone's bell screen", () => {
    expect(bellOpens('/events/e1', '/events/e1', 'screen')).toEqual({ push: '/events/e1' });
  });
});

describe('a move or cancel notice opens Tell on its consultation (sc-37133)', () => {
  it("opens the enquiry's page at the consultation it names", () => {
    expect(appPlace('/app/enquiries/q1?tell=c1')).toBe('/enquiries/q1?tell=c1');
    expect(appPlace('/app/enquiries/q1')).toBe('/enquiries/q1');
  });

  it("carries the notice's words to the page, and only for a consultation it opens at", () => {
    expect(withNotice('/enquiries/q1?tell=c1', 'Kemi moved a consultation: 14 Nov')).toBe(
      '/enquiries/q1?tell=c1&notice=Kemi%20moved%20a%20consultation%3A%2014%20Nov',
    );
    expect(withNotice('/enquiries/q1', 'A consultation is yours')).toBe('/enquiries/q1');
    expect(withNotice('/events/e1', 'Anything')).toBe('/events/e1');
    expect(withNotice('/enquiries/q1?tell=c1', null)).toBe('/enquiries/q1?tell=c1');
  });
});
