import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (name: string) => readFileSync(join(import.meta.dirname, name), 'utf8');

const link = read('StaffLinkScreen.tsx');
const roster = read('StaffRosterList.tsx');
const card = read('BriefingCard.tsx');
const live = read('../MakeLive.tsx');
const page = read('../messages/EventMessages.tsx');

const between = (source: string, from: string, to: string) =>
  source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from)));

describe("a person's staff link while messages are stopped (sc-156159)", () => {
  it('reads notice, Text the link, refusal, Share link, Copy link, in that order', () => {
    const order = [
      'testID="staffLink.stop.notice"',
      'testID="staffLink.text"',
      'testID="staffLink.stop.refused"',
      'testID="staffLink.share"',
      'testID="staffLink.copy"',
    ].map((id) => link.indexOf(id));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(link).toContain("useStopRefusal('copyWorks')");
  });

  it('refuses Text the link at once when the stop is known, with no check asked', () => {
    const ask = between(link, 'async function askText(', 'async function text(');
    expect(ask.indexOf('if (stop != null)')).toBeLessThan(ask.indexOf('api.checkStaffLinkText'));
    expect(ask).toMatch(/if \(stop != null\) \{\s+setStopPress\(\(n\) => n \+ 1\);\s+return;/);
  });

  it("closes the check and shows the refusal when the check's Text is refused", () => {
    const text = between(link, 'async function text(', 'const back =');
    expect(text).toMatch(
      /if \(refusedByStop\(error\)\) \{\s+setTextCheck\(null\);\s+setStopPress\(\(n\) => n \+ 1\);/,
    );
  });
});

describe('the roster and the briefing while messages are stopped (sc-156159)', () => {
  it('refuses Text links to {n} before its check, and in the race closes the check', () => {
    const ask = between(roster, 'async function askBulk(', 'async function textAll(');
    expect(ask.indexOf("refuse('bulk')")).toBeLessThan(ask.indexOf('api.checkStaffLinkTexts'));
    const send = between(roster, 'async function textAll(', 'async function recordUnpriced(');
    expect(send).toMatch(
      /if \(refusedByStop\(error\)\) \{\s+setBulkCheck\(null\);\s+refuse\('bulk'\);/,
    );
  });

  it('puts the bulk refusal straight under Text links to {n}', () => {
    const bulk = roster.indexOf('testID="staff.bulk"');
    const refused = roster.indexOf("refusedAt('bulk', 'staff.stop.refused')");
    expect(bulk).toBeGreaterThan(0);
    expect(refused).toBeGreaterThan(bulk);
    expect(refused).toBeLessThan(roster.indexOf('testID="staff.allSent"'));
  });

  it("refuses the briefing's sends before their check, and in the race closes it", () => {
    const ask = between(roster, 'async function askBrief(', 'async function sendBrief(');
    expect(ask.indexOf('refuse(stopAt(scope))')).toBeLessThan(ask.indexOf('setBriefBusy'));
    const send = between(roster, 'async function sendBrief(', 'function closeSide(');
    expect(send).toMatch(
      /if \(refusedByStop\(error\)\) \{\s+setBrief\(null\);\s+refuse\(stopAt\(brief\.scope\)\);/,
    );
  });

  it("puts one person's Send again refusal under their row's buttons", () => {
    const again = roster.indexOf('testID={`staff.briefing.${entry.id}.again`}');
    const refused = roster.indexOf('refusedAt(`row.${entry.id}`');
    expect(refused).toBeGreaterThan(again);
  });

  it('draws the notice above the send buttons and the refusal between them and Copy link', () => {
    const notice = card.indexOf(
      '<MessagesStopNotice timeZone={timeZone} testID="briefing.stop.notice" />',
    );
    const send = card.indexOf('testID="briefing.send"');
    const changed = card.indexOf('testID="briefing.changed"');
    const refused = card.indexOf('{stopRefused}');
    const copy = card.indexOf('testID="briefing.copy"');
    expect(notice).toBeGreaterThan(0);
    expect(notice).toBeLessThan(send);
    expect(refused).toBeGreaterThan(changed);
    expect(refused).toBeLessThan(copy);
    expect(roster).toContain("useStopRefusal('copyWorks')");
    expect(roster).toContain('timeZone={when.timeZone}');
  });

  it("writes every notice's time in the event's zone, as the cancelled lines beside it are", () => {
    for (const source of [page, link, card, live])
      expect(source).not.toMatch(/<MessagesStopNotice\s+testID/);
    expect(link).toContain('setZone(event.timeZone);');
    expect(link).toContain('timeZone={zone}');
    expect(live).toContain('timeZone={event.timeZone}');
  });
});

describe("Make live's offer while messages are stopped (sc-156159)", () => {
  it('refuses Send at once when the stop is known', () => {
    const confirm = between(live, 'const confirm = () =>', 'const sheet =');
    expect(confirm).toMatch(
      /if \(stop != null\) setStopPress\(\(n\) => n \+ 1\);\s+else void send\(asking\);/,
    );
  });

  it('keeps the offer open with the refusal when the send is refused in the race', () => {
    const send = between(live, 'async function send(', 'const start =');
    expect(send).toContain('stopped = refusedByStop(error);');
    expect(send).toMatch(
      /if \(stopped\) \{\s+setAsking\(\{ \.\.\.offer, sending: false, failed: false \}\);\s+setStopPress/,
    );
  });

  it('reads notice, cost, then the refusal, ending at not yet invited', () => {
    const notice = live.indexOf('testID="events.makeLive.stop.notice"');
    const cost = live.indexOf('<OfferCost offer={asking} />');
    const refused = live.indexOf('testID="events.makeLive.stop.refused"');
    expect(notice).toBeGreaterThan(0);
    expect(notice).toBeLessThan(cost);
    expect(cost).toBeLessThan(refused);
    expect(live).toContain("useStopRefusal('notInvited')");
  });
});
