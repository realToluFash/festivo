import { type SeatingGuest, type SeatingPlan } from '@soirely/api-client';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import '../../../i18n/index.ts';
import { LayersContext } from '../../../layers.ts';
import { AutoSeatBlock, ProposalTray } from './AutoSeat.tsx';
import { TRAY_SAID, inProposal } from './autoSeat.ts';
import { TablesView } from './SeatingCards.tsx';
import { SeatTray } from './SeatingSeat.tsx';
import { TableDrawing } from './SeatingTables.tsx';

function guest(id: string, name: string, over: Partial<SeatingGuest> = {}): SeatingGuest {
  return {
    id,
    fullName: name,
    leadId: null,
    position: 0,
    reply: 'coming',
    groupId: null,
    groupName: 'Work',
    seat: null,
    ...over,
  };
}

function table(id: string, name: string) {
  return {
    id,
    name,
    sectionId: null,
    shape: 'round' as const,
    seats: 4,
    widthCm: 180,
    lengthCm: 180,
    endSeats: 0,
    rotation: 0,
    xCm: 300,
    yCm: 300,
    unusableSeats: [],
    wheelchairSpaces: [],
    version: 1,
    changedBy: null,
    seated: [],
  };
}

const GUESTS = [
  guest('ada', 'Ada Obi'),
  guest('chidi', 'Chidi Obi', { leadId: 'ada' }),
  guest('bola', 'Bola Ade'),
  guest('ife', 'Ifeanyi Okafor'),
];

function plan(proposal: SeatingPlan['proposal'], guests = GUESTS): SeatingPlan {
  return {
    id: 'p',
    roomName: null,
    widthCm: 2400,
    lengthCm: 1800,
    version: 1,
    changedBy: null,
    sharing: { sharedAt: null, shareBy: null },
    sections: [],
    tables: [table('t1', 'Table 1'), table('t4', 'Table 4')],
    rows: [],
    singleSeats: [],
    features: [],
    withoutSection: { tables: 2, rows: 0, singleSeats: 0, seats: 8 },
    guests,
    proposal,
    counts: { sections: 0, tables: 2, rows: 0, singleSeats: 0, seatedGuests: 0 },
  };
}

const PROPOSAL: NonNullable<SeatingPlan['proposal']> = {
  by: 'Amara Nwosu',
  at: '2026-11-03T20:14:00+01:00',
  tables: [
    {
      tableId: 't1',
      changed: false,
      seats: [
        { seat: 1, guestId: 'ada' },
        { seat: 2, guestId: 'chidi' },
      ],
    },
    { tableId: 't4', changed: true, seats: [{ seat: 1, guestId: 'bola' }] },
  ],
  leftOver: [{ guestId: 'ife', size: 1, reason: 'exit' }],
};

const EVERYONE = new Set(['ada', 'bola', 'ife']);

function acts() {
  return { onPropose: vi.fn(), onAccept: vi.fn(), onDiscard: vi.fn() };
}

describe('Auto-seat by group (sc-4019)', () => {
  it('asks first, saying how many it will seat and whose proposal it replaces', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const done = acts();

    render(
      <LayersContext.Provider value={{ stack: [], push() {}, pop() {}, host }}>
        <AutoSeatBlock plan={plan(PROPOSAL)} acts={done} />
      </LayersContext.Provider>,
    );
    expect(screen.getByText('Proposed by Amara Nwosu · 20:14.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Auto-seat by group' }));

    const ask = within(host);
    expect(
      ask.getByText('Seat 4 guests who are coming without a seat. Nobody already seated moves.'),
    ).toBeTruthy();
    expect(ask.getByText('This replaces the proposal by Amara Nwosu · 20:14.')).toBeTruthy();
    fireEvent.click(ask.getByRole('button', { name: 'Propose' }));
    expect(done.onPropose).toHaveBeenCalledOnce();
    host.remove();
  });

  it('is off with nobody to seat yet stays in Tab’s order, described by the tray’s own line, and opens no ask', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const done = acts();
    render(
      <LayersContext.Provider value={{ stack: [], push() {}, pop() {}, host }}>
        <AutoSeatBlock
          plan={plan(null, [
            guest('ada', 'Ada Obi', { seat: { kind: 'table', id: 't1', seat: 1 } }),
          ])}
          acts={done}
        />
      </LayersContext.Provider>,
    );
    const button = screen.getByRole('button', { name: 'Auto-seat by group' });

    expect(button).toHaveProperty('disabled', false);
    expect(button.tabIndex).toBe(0);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.hasAttribute('data-off')).toBe(true);
    expect(button.getAttribute('aria-describedby')).toBe(TRAY_SAID);

    fireEvent.click(button);
    expect(host.childElementCount).toBe(0);
    expect(done.onPropose).not.toHaveBeenCalled();
    host.remove();
  });

  it('keeps the focus when Propose’s answer turns it off (sc-134435)', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const done = acts();
    const view = render(
      <LayersContext.Provider value={{ stack: [], push() {}, pop() {}, host }}>
        <AutoSeatBlock plan={plan(null, [guest('ada', 'Ada Obi')])} acts={done} />
      </LayersContext.Provider>,
    );
    const button = screen.getByRole('button', { name: 'Auto-seat by group' });
    button.focus();
    fireEvent.click(button);
    fireEvent.click(within(host).getByRole('button', { name: 'Propose' }));
    expect(done.onPropose).toHaveBeenCalledOnce();
    button.focus();

    view.rerender(
      <LayersContext.Provider value={{ stack: [], push() {}, pop() {}, host }}>
        <AutoSeatBlock
          plan={plan(null, [
            guest('ada', 'Ada Obi', { seat: { kind: 'table', id: 't1', seat: 1 } }),
          ])}
          acts={done}
        />
      </LayersContext.Provider>,
    );
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(button);
    host.remove();
  });

  it('accepts or discards everything, counting the guests proposed', () => {
    const done = acts();

    render(<AutoSeatBlock plan={plan(PROPOSAL)} acts={done} />);
    fireEvent.click(screen.getByRole('button', { name: 'Accept all (3 guests)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard all' }));

    expect(done.onAccept).toHaveBeenCalledWith(null);
    expect(done.onDiscard).toHaveBeenCalledWith(null);
  });

  it('lists each table’s parties with Accept and Discard, and a changed table with Run Auto-seat again', () => {
    const done = acts();

    render(
      <ProposalTray
        plan={plan(PROPOSAL)}
        matching={EVERYONE}
        acts={done}
        picked={null}
        onPick={() => {}}
      />,
    );

    expect(screen.getByText('Proposed · 3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Accept Table 1' }));
    expect(done.onAccept).toHaveBeenCalledWith(['t1']);
    expect(
      screen.getByText('Table 4 has changed since this was proposed. Run Auto-seat again.'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Accept Table 4' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Run Auto-seat again' }));
    expect(done.onPropose).toHaveBeenCalledOnce();
  });

  it('names each party left over and why, and leaves the proposal’s parties out of the rest', () => {
    render(
      <ProposalTray
        plan={plan(PROPOSAL)}
        matching={EVERYONE}
        acts={acts()}
        picked={null}
        onPick={() => {}}
      />,
    );

    expect(screen.getByText('Left over · 1')).toBeTruthy();
    expect(
      screen.getByText('Not placed: Needs a seat near an exit, and none is free'),
    ).toBeTruthy();
    expect([...inProposal(plan(PROPOSAL))].sort()).toEqual(['ada', 'bola', 'ife']);
  });

  it('narrows Proposed and Left over by the tray’s search, and says nobody matches only when no list does', () => {
    const seating = plan(PROPOSAL);
    const tray = (search: string) => (
      <SeatTray
        plan={seating}
        filter={{ search, groups: [], unsure: false }}
        onFilter={() => {}}
        picked={null}
        onPick={() => {}}
        readOnly={false}
        leaveOut={inProposal(seating)}
        proposalTray={acts()}
      />
    );
    const { rerender } = render(tray('Ifeanyi'));

    expect(screen.queryByText('Proposed · 3')).toBeNull();
    expect(screen.getByText('Left over · 1')).toBeTruthy();
    expect(screen.queryByText('Nobody without a seat matches this search.')).toBeNull();

    rerender(tray('Ada'));
    expect(screen.getByText('Proposed · 3')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Accept Table 1' })).toBeTruthy();
    expect(screen.queryByText('Bola Ade')).toBeNull();
    expect(screen.queryByText('Left over · 1')).toBeNull();

    rerender(tray('Zed'));
    expect(screen.queryByText('Proposed · 3')).toBeNull();
    expect(screen.getByText('Nobody without a seat matches this search.')).toBeTruthy();
  });

  it('draws a dashed amber edge round a table with seats proposed, and outlines its name where the name sits off the table', () => {
    const seating = plan(PROPOSAL);
    const room = (at: SeatingPlan, id: string, s: number) => (
      <svg>
        <TableDrawing
          plan={at}
          table={at.tables.find((one) => one.id === id)!}
          s={s}
          ox={0}
          oy={0}
          chosen={false}
          chosenSeat={null}
          outside={false}
          onChoose={() => {}}
          onChair={() => {}}
        />
      </svg>
    );
    const { container, rerender } = render(room(seating, 't1', 1));
    const drawn = () => container.querySelector('[data-table]')!;

    expect(drawn().querySelectorAll('.st-proposed-edge:not(.is-name)')).toHaveLength(1);
    expect(drawn().querySelector('.st-name.is-proposed')?.textContent).toBe('Table 1');
    expect(drawn().querySelector('.st-proposed-edge.is-name')).toBeNull();
    expect(drawn().getAttribute('aria-label')).toContain(', seats proposed by Auto-seat');

    rerender(room(seating, 't1', 0.2));
    expect(drawn().querySelector('.st-proposed-edge.is-name')).not.toBeNull();

    const settled = plan({
      ...PROPOSAL,
      tables: PROPOSAL.tables.filter((one) => one.tableId !== 't1'),
    });
    rerender(room(settled, 't1', 1));
    expect(drawn().querySelector('.st-proposed-edge')).toBeNull();
    expect(drawn().querySelector('.st-name.is-proposed')).toBeNull();
    expect(drawn().getAttribute('aria-label')).not.toContain('Auto-seat');
  });

  it('says who a proposed chair on the room is proposed for, in place of Empty', () => {
    render(
      <svg>
        <TableDrawing
          plan={plan(PROPOSAL)}
          table={plan(PROPOSAL).tables[0]!}
          s={1}
          ox={0}
          oy={0}
          chosen
          chosenSeat={null}
          outside={false}
          onChoose={() => {}}
          onChair={() => {}}
        />
      </svg>,
    );

    expect(
      screen.getByRole('button', { name: /^Table 1, Seat 1, Proposed: Ada Obi/ }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Table 1, Seat 3, Empty/ })).toBeTruthy();
  });

  it('marks a proposed table’s card in the Tables view and says so in its name', () => {
    const seating = plan({
      ...PROPOSAL,
      tables: PROPOSAL.tables.filter((one) => one.tableId === 't1'),
    });
    const { container } = render(
      <TablesView
        plan={seating}
        section={null}
        onSection={() => {}}
        lit={() => false}
        picking={false}
        moving={null}
        readOnly={false}
        onCard={() => {}}
        onChair={() => {}}
      />,
    );
    const card = (id: string) => container.querySelector(`[data-card="${id}"] .st-card`)!;

    expect(card('t1').classList.contains('is-proposed')).toBe(true);
    expect(card('t4').classList.contains('is-proposed')).toBe(false);
    expect(
      screen.getByRole('button', { name: /^Table 1, .*, seats proposed by Auto-seat$/ }),
    ).toBeTruthy();
  });
});
