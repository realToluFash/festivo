import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { InvitationPreview, JoinOffer, Membership, OutsideEvent } from '@soirely/api-client';
import type { InvitationOutcome } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import type { WaitingInvitations } from '../invitations.ts';
import type { DomainOffer } from '../joinOffers.ts';
import {
  foundBy,
  matches,
  noOrganisationEnd,
  openerAfterTurn,
  switcherSession,
  tilesOf,
} from './orgSwitcher.ts';

const membership = (id: string, name: string): Membership =>
  ({ id, name, role: 'member' }) as unknown as Membership;
const IRE = membership('org-ire', 'Ire Events');
const CASA = membership('org-casa', 'Casa Lumen');
const ALAMEDA = membership('org-alameda', 'Celebraciones Alameda');

const invitation = {
  id: 'inv-alameda',
  organisation: { id: ALAMEDA.id, name: ALAMEDA.name },
  invitedBy: { name: 'Kemi Adeyemi' },
  role: 'member',
  expiresAt: '2026-11-20T12:00:00Z',
  email: 'folake@ire.events',
  signedInAs: 'folake@ire.events',
} as unknown as InvitationPreview;

function waiting(outcomes: Record<string, InvitationOutcome> = {}): WaitingInvitations {
  return { invitations: [invitation], outcomes, answer: () => Promise.resolve({ kind: 'failed' }) };
}

const noOffer: DomainOffer = {
  organisation: null,
  domain: null,
  asked: false,
  managed: null,
  ask: () => Promise.resolve(),
  dismiss: () => Promise.resolve(),
};

function session(
  overrides: Partial<Parameters<typeof switcherSession>[0]> = {},
): ReturnType<typeof switcherSession> {
  return switcherSession({
    organisations: [IRE, CASA],
    current: IRE,
    waiting: waiting(),
    answeredHere: new Set(),
    offer: noOffer,
    offerRefused: false,
    expanded: null,
    role: (role) => `role:${role}`,
    ...overrides,
  });
}

const kinds = (shown: ReturnType<typeof switcherSession>) =>
  tilesOf(shown, '').map((tile) =>
    tile.kind === 'place' ? `${tile.place.name}${tile.current ? '*' : ''}` : tile.kind,
  );

describe('the switcher in the signed-in app', () => {
  it('shows your organisations, the current one marked, then the invitations, then Create', () => {
    expect(kinds(session())).toEqual(['Ire Events*', 'Casa Lumen', 'invitation', 'create']);
    expect(session().places[0]?.role).toBe('role:member');
  });

  it('marks none current while access is paused', () => {
    expect(kinds(session({ current: null }))).toEqual([
      'Ire Events',
      'Casa Lumen',
      'invitation',
      'create',
    ]);
  });

  it('keeps an invitation joined while it is open as its invitation, not a second tile', () => {
    const joined = session({
      organisations: [IRE, CASA, ALAMEDA],
      waiting: waiting({ [invitation.id]: { kind: 'accepted', organisationId: ALAMEDA.id } }),
      answeredHere: new Set([invitation.id]),
    });

    expect(kinds(joined)).toEqual(['Ire Events*', 'Casa Lumen', 'joined', 'create']);
  });

  it('shows the organisation joined before it opened as a place, and the invitation gone', () => {
    const earlier = session({
      organisations: [IRE, CASA, ALAMEDA],
      waiting: waiting({ [invitation.id]: { kind: 'accepted', organisationId: ALAMEDA.id } }),
    });

    expect(kinds(earlier)).toEqual([
      'Ire Events*',
      'Casa Lumen',
      'Celebraciones Alameda',
      'create',
    ]);
  });

  it('keeps an answer that did not reach us waiting', () => {
    expect(kinds(session({ waiting: waiting({ [invitation.id]: { kind: 'failed' } }) }))).toEqual([
      'Ire Events*',
      'Casa Lumen',
      'invitation',
      'create',
    ]);
  });

  it('offers the organisation at your domain: open, asked, or refused', () => {
    const offer = (asked: boolean): DomainOffer => ({
      ...noOffer,
      organisation: { id: 'org-weddings', name: 'Ire Weddings' } as JoinOffer,
      domain: 'ire.events',
      asked,
    });

    expect(session({ offer: offer(false) }).offer?.status).toBe('open');
    expect(session({ offer: offer(true) }).offer?.status).toBe('asked');
    expect(session({ offer: offer(false), offerRefused: true }).offer?.status).toBe('unavailable');
    expect(session({ offer: offer(false) }).offer?.domain).toBe('ire.events');
  });
});

const read = (...path: string[]) => readFileSync(join(import.meta.dirname, '..', ...path), 'utf8');

describe('Today’s openers', () => {
  it('are the product’s, with no slot left for the demo to fill', () => {
    const shell = read('components', 'todayShell.ts');

    expect(shell).not.toMatch(/OrgOpener\?|OpenerAt/u);
    expect(read('demo', 'demoShell.ts')).toMatch(/useOrgOpener,/u);
    expect(read('components', 'TodayLanding.tsx')).toMatch(/useOrgOpener: useFrameOrgOpener/u);
  });

  it('register with the frame, so a turned tablet hangs the switcher from the opener drawn in its place', () => {
    const registers =
      /useEffect\(\(\) => register\??\.?\(ref, primary\), \[register, ref, primary\]\);/u;
    const frame = read('components', 'AppFrame.tsx');

    expect(read('demo', 'OrgSwitcher.tsx')).toMatch(registers);
    expect(frame).toMatch(registers);
    expect(frame).toMatch(/<RegisterOpener\.Provider value=\{registerOpener\}>/u);
  });

  it('leave Now working in ‹name›. to the frame, said once however often the notice is drawn (sc-46032)', () => {
    const frame = read('components', 'AppFrame.tsx');

    expect(frame.match(/useReadOut\(/gu)).toHaveLength(1);
    expect(frame).toMatch(/<SaysOnce words=\{switchedRead \? switched : null\} \/>/u);
    expect(frame).not.toMatch(/<ReadOut\b/u);
  });

  it('leave the iPad sidebar’s switcher out for someone in no organisation', () => {
    expect(read('components', 'TodaySidebar.tsx')).toMatch(
      /\{org && \(children \?\? <SidebarOrg \/>\)\}/u,
    );
    expect(read('demo', 'settings', 'Frame.tsx')).toMatch(/org=\{shell\.viewer !== 'noOrg'\}/u);
  });
});

describe('openerAfterTurn', () => {
  const drawn = { current: 'upright pill' };
  const gone = { current: null };

  it('keeps the opener that opened it while it is still drawn', () => {
    const sidebar = { current: 'sidebar head' };

    expect(openerAfterTurn(sidebar, [drawn])).toBe(sidebar);
  });

  it('hangs from the opener drawn in its place once the turn took its opener away', () => {
    expect(openerAfterTurn(gone, [{ current: null }, drawn])).toBe(drawn);
  });

  it('keeps the opener when nothing is drawn in its place', () => {
    expect(openerAfterTurn(gone, [{ current: null }])).toBe(gone);
  });
});

describe('a search across the organisations and the events from outside (sc-68438)', () => {
  const many = Array.from({ length: 16 }, (_, n) => membership(`org-${n}`, `Studio ${n}`));
  const held = (id: string, name: string) => ({ id, name }) as unknown as OutsideEvent;
  const WEDDING = held('ev-1', 'Ìrè wedding');
  const LAUNCH = held('ev-2', 'Studio launch');

  it('keeps only the events whose name holds what is typed, and counts them with the tiles', () => {
    const found = foundBy(session({ organisations: many }), [WEDDING, LAUNCH], 'ire');

    expect(found.held).toEqual([WEDDING]);
    expect(found.none).toBe(false);
    expect(found.count).toBe(1);
  });

  it('says nothing was found only when neither an organisation nor an event matches', () => {
    expect(foundBy(session({ organisations: many }), [WEDDING], 'zzz')).toEqual({
      held: [],
      none: true,
      count: 0,
    });
  });

  it('lists every event while the switcher has no search', () => {
    expect(foundBy(session(), [WEDDING, LAUNCH], 'ire').held).toEqual([WEDDING, LAUNCH]);
  });
});

describe('the switcher, for a managed account (sc-73668)', () => {
  const refused: InvitationOutcome = {
    kind: 'managed',
    organisation: 'Ire Events',
    message: 'Your ire.events address is managed by Ire Events, so you can only be a member there.',
  };

  it('lists an invitation the account cannot accept, though nothing was pressed in this opening', () => {
    expect(kinds(session({ waiting: waiting({ [invitation.id]: refused }) }))).toEqual([
      'Ire Events*',
      'Casa Lumen',
      'invitation',
      'create',
    ]);
  });

  it('puts the banner under the invitation opened, and under none while it is closed', () => {
    const outcomes = { [invitation.id]: refused };

    expect(session({ waiting: waiting(outcomes) }).managed).toBeUndefined();
    expect(session({ waiting: waiting(outcomes), expanded: invitation.id }).managed).toBe(
      invitation.id,
    );
  });
});

describe('You are not in an organisation, managed (sc-563)', () => {
  it('reads the banner in place of Start your own, and neither until the API has said', () => {
    const managed = {
      organisation: { id: IRE.id, name: IRE.name },
      message:
        'Your ire.events address is managed by Ire Events, so you can only be a member there.',
    } as unknown as NonNullable<DomainOffer['managed']>;

    expect(noOrganisationEnd(undefined)).toBeNull();
    expect(noOrganisationEnd(null)).toBe('start');
    expect(noOrganisationEnd(managed)).toBe('managed');
  });
});

describe('a search that ignores accents, case and the curly apostrophe (sc-7579)', () => {
  it('finds a name typed either way', () => {
    expect(matches('Adébáyò Ọlọ́run', 'Adebayo')).toBe(true);
    expect(matches('Adébáyò Ọlọ́run', 'adebayo')).toBe(true);
    expect(matches('Adébáyò Ọlọ́run', 'Adébáyò')).toBe(true);
    expect(matches('François Dubois', 'francois')).toBe(true);
    expect(matches('João Silva', 'joao')).toBe(true);
    expect(matches('Siobhán O’Brien', "o'brien")).toBe(true);
    expect(matches("Siobhán O'Brien", 'O’Brien')).toBe(true);
    expect(matches('João Silva', 'maria')).toBe(false);
  });
});
