// @vitest-environment jsdom
import type { ComponentProps, ReactNode } from 'react';
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { EditScreen } from '../events/EventEdits.tsx';
import type { OverviewPageScreen } from '../overviewHome/OverviewHomeScreen.tsx';
import { StagePage } from './StagePage.tsx';
import type { StageState } from './overviewStagesRules.ts';
import { TOLD } from './overviewStagesSample.ts';
import { arrive, eventOf, listedIn, visitNow } from './overviewStagesVisit.ts';

const drawn = vi.hoisted(() => ({
  page: null as unknown,
  form: null as unknown,
  tells: [] as string[],
  href: null as string | null,
}));

vi.mock('expo-router', () => ({
  router: { push: (href: string) => (drawn.href = href) },
}));
vi.mock('expo-localization', () => ({ getLocales: () => [{ languageTag: 'en-GB' }] }));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: 'phone', tell: (words: string) => drawn.tells.push(words) }),
}));
vi.mock('../events/Route.tsx', () => ({
  EventsShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../events/EventEdits.tsx', () => ({
  EditScreen: (props: ComponentProps<typeof EditScreen>) => {
    drawn.form = props.open ? props : null;

    return null;
  },
}));
vi.mock('../overviewHome/OverviewHomeScreen.tsx', () => ({
  OverviewPageScreen: (props: ComponentProps<typeof OverviewPageScreen>) => {
    drawn.page = props;

    return null;
  },
}));

let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(drawn, { page: null, form: null, tells: [], href: null });
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

const page = () => drawn.page as ComponentProps<typeof OverviewPageScreen>;
const form = () => drawn.form as ComponentProps<typeof EditScreen>;
const draw = (state: StageState) => {
  arrive(state, null);
  act(() => root.render(<StagePage page="about" state={state} />));
};
const press = (row: keyof NonNullable<ReturnType<typeof page>['ways']>) =>
  act(() => page().ways?.[row]?.(null));

describe('the forms behind This event (sc-190512)', () => {
  it.each([
    ['people-hosts', 'hosts'],
    ['people-add-host', 'hosts'],
    ['allDates', 'dates'],
    ['about-reply-by', 'replyBy'],
    ['about-venue', 'venue'],
    ['about-name', 'name'],
    ['about-type', 'type'],
    ['about-currency', 'currency'],
  ] as const)('opens from %s: %s', (row, part) => {
    draw('planning');
    press(row);

    expect([form().part, form().event.id]).toEqual([part, eventOf('planning')]);
  });

  it('says what was saved on the page, on Events and on the Overview, and changes nothing else', () => {
    draw('planning');
    const { guests, unseated } = TOLD.planning;
    press('about-name');
    act(() => form().onSaved({ ...form().event, name: 'Adaeze & Tunde, at last' }));

    expect(drawn.form).toBeNull();
    expect(drawn.tells).toEqual(['Saved']);
    expect(page().shown.event.name).toBe('Adaeze & Tunde, at last');
    expect(page().shown.event.team).toHaveLength(5);
    const left = listedIn(visitNow()).find(({ told }) => told.event.id === eventOf('planning'));
    expect(left?.told).toMatchObject({
      event: { name: 'Adaeze & Tunde, at last' },
      guests,
      unseated,
    });
  });

  it('moves the reply date alone', () => {
    draw('planning');
    press('about-reply-by');
    act(() => form().onReplyBy?.('2026-10-30'));

    expect(page().shown.event.replyBy).toBe('Fri 30 Oct');
    expect(visitNow().events[eventOf('planning')]?.told.event).toBe(TOLD.planning.event);
  });

  it('gives a member who only views no form, and the People page no team to change', () => {
    draw('canView');

    expect(page().shown.edits).toBe(false);
    for (const row of ['allDates', 'about-venue', 'people-hosts'] as const)
      expect(page().ways?.[row]).toBeUndefined();
    press('people-team');
    expect(drawn.href).toBe('/demo/overview-stages-to?what=people');
  });

  it('opens on its own event when its link is opened alone', () => {
    arrive('planning', null);
    act(() => root.render(<StagePage page="people" state="small" />));

    expect(page().shown.event.name).toBe(TOLD.small.event.name);
    expect(visitNow().events[eventOf('small')]).toBeDefined();
  });
});
