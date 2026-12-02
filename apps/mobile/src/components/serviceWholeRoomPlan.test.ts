import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('./ServiceWholeRoom.tsx', import.meta.url), 'utf8');
const requests = readFileSync(new URL('./FloorRequests.tsx', import.meta.url), 'utf8');

describe("Service's whole room on the tablet (sc-4026)", () => {
  it('lays the plan out in the sorted sections, never in the order the read arrived in', () => {
    expect(source).toMatch(/const sections = roomSections\(read, locale\);/u);
    expect(source).toMatch(
      /sections\.map\(\(section\) =>[\s\S]*section\.tables\.map\(\(table\) =>/u,
    );
  });

  it('gives each table one button, and adds no key handling to the plan', () => {
    const plan = source.slice(source.indexOf('function Plan('), source.indexOf('function List('));

    expect(plan.match(/<Pressable\b/gu)).toHaveLength(1);
    expect(plan).toMatch(/accessibilityRole="button"/u);
    expect(source).not.toMatch(/onKey(Down|Press|Up)/u);
  });

  it('offers no Alerts and no request action without service.manage', () => {
    expect(source).toMatch(/openTable == null && read\.manage && \(\s*<Alerts/u);
    expect(source).toMatch(/const alerts = read\.manage && started \? roomAlerts\(read\) : \[\];/u);
    expect(source).toMatch(/room=\{\{ top, manage: read\.manage \}\}/u);
  });

  it('puts a request somebody closed first under Closed at this table, with why, and keeps why over a close and reopen', () => {
    expect(source).toMatch(/<ClosedRequests read=\{read\} table=\{table\} lines=\{lines\} \/>/u);
    expect(source).not.toMatch(/withoutNotClosed/u);
    expect(requests).toMatch(/shownOpenOn\(read, table\.key, lines, room != null\)/u);
    expect(requests).toMatch(
      /lines\?\.\[request\.id\] === 'notClosed' && \([\s\S]*?refusalWords\(t, request, 'notClosed', locale\)/u,
    );
  });

  it('reads out You’re on it, Done and Declined once each lands', () => {
    expect(source).toMatch(/answer === 'taken'\)\s*announce\(t\('service\.room\.said\.taken'/u);
    expect(source).toMatch(/closed\(request, answer, 'service\.room\.said\.done'\)/u);
    expect(source).toMatch(/closed\(request, answer, 'service\.room\.said\.declined'\)/u);
  });

  it('names a chef’s choice holding a guest, never its key, and lists people with commas', () => {
    const floor = readFileSync(new URL('./FloorScreen.tsx', import.meta.url), 'utf8');

    expect(floor).toMatch(
      /item == null \? key : \(item\.name \?\? t\('service\.floor\.chefsChoice'\)\)/u,
    );
    expect(source).toMatch(/held\.holding\s*\.map\(\(key\) =>\s*heldItem\(\s*t,/u);
    const words = readFileSync(new URL('../kit/floorRequestWords.ts', import.meta.url), 'utf8');
    expect(words).toMatch(
      /function peopleOf\([^)]*\): string \{\s*return listFormat\(locale, \{ type: 'unit', style: 'short' \}\)/u,
    );
  });

  it('lists a flagged guest with each owed plate that keeps them listed', () => {
    const flagged = source.slice(
      source.indexOf("t('service.floor.flaggedGuests')"),
      source.indexOf('<RequestsPart'),
    );
    expect(flagged).toMatch(/guest\.owed\.map\(\(plate\) =>[\s\S]*owedLine\(plate\)/u);
  });
});
