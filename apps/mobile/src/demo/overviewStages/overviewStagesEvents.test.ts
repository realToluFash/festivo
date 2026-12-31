import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { OVERVIEW_STAGES_BOARDS } from './OverviewStagesBoards.ts';
import { EVENTS_HREF, doorHref, eventHref, stagesHref } from './overviewStagesRules.ts';
import { eventOf } from './overviewStagesVisit.ts';

describe('Events and back, inside a visit', () => {
  it('tells a fresh start from a way back in by the link', () => {
    const frame = readFileSync(join(import.meta.dirname, 'StageFrame.tsx'), 'utf8');
    const hrefs = OVERVIEW_STAGES_BOARDS.map((one) => one.href);

    expect(eventHref(eventOf('day'))).toBe('/demo/overview-stages?event=evt-wed-4');
    expect(EVENTS_HREF).toBe('/demo/overview-stages-events');
    expect(stagesHref('day')).not.toContain('event=');
    expect(hrefs.filter((href) => href.includes('event='))).toEqual([]);
    expect(hrefs).toContain(doorHref('settings', 'dayThreeKinds'));
    expect(frame).toContain("import { useBehind } from './useBehind.ts';");
    expect(frame).not.toContain('backToEvents');
  });
});
