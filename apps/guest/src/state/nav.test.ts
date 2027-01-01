import { StackRouter } from 'expo-router/build/react-navigation/routers/StackRouter.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { checkAgain } from './checkAgain.ts';
import { START } from './model.ts';
import {
  backTo,
  backToInvitation,
  enter,
  go,
  guestHref,
  keepTab,
  openFromList,
  openSent,
  startAt,
} from './nav.ts';
import { change, guestState } from './store.ts';
import { wayBack } from './wayBack.ts';

const stack = vi.hoisted(() => ({
  push: (_href: string): void => undefined,
  replace: (_href: string): void => undefined,
  dismissTo: (_href: string): void => undefined,
  dismissAll: (): void => undefined,
  canDismiss: (): boolean => false,
  setParams: (_params: object): void => undefined,
}));

vi.mock('expo-router', () => ({ router: stack }));

const ROUTE = '[screen]';
const routes = StackRouter({});
type State = Parameters<typeof routes.getStateForAction>[0];
type Action = Parameters<typeof routes.getStateForAction>[1];

const options = {
  routeNames: [ROUTE],
  routeParamList: {},
  // As app/_layout.tsx's dangerouslySingular.
  routeGetIdList: {
    [ROUTE]: ({ params }: { params?: Record<string, unknown> | undefined }) =>
      `${String(params?.['screen'])}.${String(params?.['of'] ?? '')}`,
  },
};
let held: State;

function run(action: Action): void {
  const next = routes.getStateForAction(held, action, options);
  if (typeof next !== 'object' || next == null) throw new Error(`${action.type} was not handled`);
  held = next.state as State;
}

function to(href: string): { name: string; params: Record<string, string> } {
  const { pathname, searchParams } = new URL(href, 'https://guest.test');

  return {
    name: ROUTE,
    params: { screen: pathname.slice(1), ...Object.fromEntries(searchParams) },
  };
}

const shown = (): string[] =>
  held.routes.slice(0, held.index + 1).map(({ params }) => {
    const { screen, ...rest } = params as Record<string, string>;

    return [screen, ...Object.values(rest)].join(' ');
  });

beforeEach(() => {
  held = {
    type: 'stack',
    key: 'stack',
    stale: false,
    routeKeySeq: 1,
    index: 0,
    routeNames: [ROUTE],
    routes: [{ key: 'first', ...to(String(guestHref('list'))) }],
  } as State;
  stack.push = (href) => run({ type: 'PUSH', payload: to(href) });
  stack.replace = (href) => run({ type: 'REPLACE', payload: to(href) });
  stack.dismissTo = (href) => run({ type: 'POP_TO', payload: to(href) });
  stack.dismissAll = () => run({ type: 'POP_TO_TOP' });
  stack.canDismiss = () => held.index > 0;
  stack.setParams = (params) =>
    run({
      type: 'SET_PARAMS',
      payload: { params },
      source: held.routes[held.index]?.key,
    } as Action);
});

describe('what Back finds', () => {
  it('is the list with the invitation beside it, after an answer on a tablet on its side', () => {
    for (const step of ['answer', 'who', 'check', 'sent'] as const) go(step, { of: 'ireti' });
    backToInvitation('ireti', { beside: true, open: false });

    expect(shown()).toEqual(['list ireti']);
    expect(held.routes[0]?.params).toEqual({ screen: 'list', chosen: 'ireti' });
  });

  it('is the list, after an answer begun on its side and finished upright', () => {
    for (const step of ['answer', 'check', 'sent'] as const) go(step, { of: 'wedding' });
    backToInvitation('wedding', { beside: false, open: false });

    expect(shown()).toEqual(['list', 'invitation wedding']);
  });

  it('is what the invitation was opened from, where it is under the answer', () => {
    go('codes');
    for (const step of ['invitation', 'answer', 'sent'] as const) go(step, { of: 'ireti' });
    backToInvitation('ireti', { beside: false, open: true, tab: 'messages' });

    expect(shown()).toEqual(['list', 'codes', 'invitation ireti messages']);
  });

  it('is the list, once an invitation is saved, with it beside the list on a tablet on its side', () => {
    for (const step of ['save', 'save-contact', 'saved'] as const) go(step);
    openFromList('ireti', { beside: true });
    expect(shown()).toEqual(['list ireti']);

    for (const step of ['save', 'save-contact', 'saved'] as const) go(step);
    openFromList('ireti', { beside: false });
    expect(shown()).toEqual(['list', 'invitation ireti']);
  });

  it('is the save page under the web page, after an answer sent without saving', () => {
    startAt('save');
    go('web', { of: 'ireti' });
    for (const step of ['answer', 'who', 'check'] as const) go(step, { of: 'ireti', web: '1' });
    backTo('web', { of: 'ireti' });

    expect(shown()).toEqual(['save', 'web ireti']);
  });

  it('is nothing, once signed out', () => {
    go('profile');
    startAt('welcome');

    expect(shown()).toEqual(['welcome']);
  });

  it('is nothing, once the profile is deleted', () => {
    for (const step of ['profile', 'data', 'delete'] as const) go(step);
    startAt('deleted');

    expect(shown()).toEqual(['deleted']);
  });

  it('is nothing, once signed in again', () => {
    startAt('welcome');
    go('open-profile');
    startAt('list');

    expect(shown()).toEqual(['list']);
  });

  it('is nothing, on the invitation still waiting to be saved', () => {
    startAt('welcome');
    for (const step of ['open-profile', 'recover', 'recover-passkey'] as const) go(step);
    startAt('recovered', { then: 'list' });
    enter(true);

    expect(shown()).toEqual(['save']);
  });

  it('is the list, under what a notification was opened for', () => {
    startAt('signed-out');
    go('recover', { then: 'changed' });
    go('recover-passkey', { then: 'changed' });
    startAt('recovered', { then: 'changed' });

    expect(shown()).toEqual(['recovered changed']);
    enter(false, 'changed');
    expect(shown()).toEqual(['list', 'changed']);
  });

  it('is nothing where there was only one screen', () => {
    startAt('welcome');

    expect(shown()).toEqual(['welcome']);
  });

  it('keeps the steps under a screen that is not open', () => {
    go('profile');
    backTo('deleted');

    expect(shown()).toEqual(['list', 'deleted']);
  });

  it('is the invitation, and no answer step, once an answer is sent', () => {
    go('invitation', { of: 'ireti' });
    for (const step of ['answer', 'who', 'check'] as const) go(step, { of: 'ireti' });
    openSent('ireti', { beside: false, open: true });
    expect(shown()).toEqual(['list', 'invitation ireti', 'sent ireti']);

    startAt('list');
    for (const step of ['answer', 'who', 'check'] as const) go(step, { of: 'ireti' });
    openSent('ireti', { beside: true, open: false });
    expect(shown()).toEqual(['list ireti', 'sent ireti']);
  });

  it('is only the list, once an invitation withdrawn while offline is gone', () => {
    change(() => ({ ...START, link: 'cold', withdrawing: 'ireti' }));
    go('codes');
    go('invitation', { of: 'ireti', tab: 'messages' });
    checkAgain('ireti');

    expect(guestState().saved).not.toContain('ireti');
    expect(shown()).toEqual(['list', 'codes', 'withdrawn']);
    backTo('list');
    expect(shown()).toEqual(['list']);
  });
});

describe('the tab asked for', () => {
  it('opens again after another was chosen by hand', () => {
    go('web', { of: 'ireti' });
    go('invitation', { of: 'ireti', tab: 'messages' });
    keepTab('invitation');
    expect(shown().at(-1)).toBe('invitation ireti invitation');

    run({ type: 'POP', payload: { count: 1 } });
    go('invitation', { of: 'ireti', tab: 'messages' });
    expect(shown().at(-1)).toBe('invitation ireti messages');
  });
});

describe('the back button', () => {
  const named = () => wayBack(held.routes, held.routes[held.index]?.key ?? '', 'profile');

  it('names the screen it opens', () => {
    go('profile');
    go('notifications');
    expect(named()).toBe('Profile');

    startAt('list');
    go('invitation', { of: 'ireti' });
    expect(named()).toBe('Invitations');
    go('notifications');
    expect(named()).toBe('Back');

    startAt('notifications');
    expect(named()).toBe('Profile');
  });
});
