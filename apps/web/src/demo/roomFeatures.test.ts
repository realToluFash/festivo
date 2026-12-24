import { describe, expect, it } from 'vitest';

import {
  FEATURE_KINDS,
  FW,
  KENJI,
  KIND_WORDS,
  NEAR_CM,
  ROTATIONS,
  SAMPLE_NEEDS,
  type Feature,
  areaNameError,
  brokenNeeds,
  checked,
  distanceWords,
  draftOf,
  gap,
  insideRoom,
  moved,
  newFeature,
  resized,
  sampleFeatures,
  seatEdge,
  theOf,
  toggledSpace,
  turned,
} from './roomFeatures.ts';
import { type Plan, planSummary, samplePlan, sampleTray } from './seating.ts';
import { movedInto } from './seatingNotes.ts';

const ROOM = { name: 'Main hall', w: 2400, l: 1800 };

function withFeatures(plan: Plan = samplePlan()): Plan {
  const items = plan.items.map((item) =>
    item.id === KENJI.table
      ? {
          ...item,
          chairs: item.chairs.map((chair, i) =>
            i === KENJI.chair ? { ...chair, space: true } : chair,
          ),
        }
      : item,
  );

  return { ...plan, items, features: sampleFeatures() };
}

function exit(x: number, y: number): Feature {
  return { id: 'e', kind: 'exit', name: '', shape: 'rect', w: 160, l: 30, x, y, rot: 0 };
}

describe('the six kinds (sc-4010)', () => {
  it('offers Stage, Dance floor, Bar, Exit, Pillar and Area in the AC’s order', () => {
    expect(FEATURE_KINDS.map((kind) => KIND_WORDS[kind])).toEqual([
      'Stage',
      'Dance floor',
      'Bar',
      'Exit',
      'Pillar',
      'Area',
    ]);
  });

  it('asks an Area for a name of at most 40 characters', () => {
    expect(areaNameError('')).toBe(FW.enterAreaName);
    expect(areaNameError('   ')).toBe(FW.enterAreaName);
    expect(areaNameError('a'.repeat(40))).toBeUndefined();
    expect(areaNameError('a'.repeat(41))).toBe(FW.areaTooLong);
  });

  it('says the Bar for a kind and the area’s own name for an Area', () => {
    const [, , bar] = sampleFeatures();
    const area = sampleFeatures()[6]!;

    expect(theOf(bar!)).toBe('the Bar');
    expect(theOf(area)).toBe('Cake table');
  });

  it('lands at the centre of a room with nothing in it', () => {
    const plan: Plan = { room: ROOM, items: [], sections: [] };
    const { feature, centre } = newFeature('stage', '', plan);

    expect(centre).toBe(true);
    expect([feature.x, feature.y]).toEqual([1200, 900]);
  });

  it('lands at the nearest free spot on a 50 cm grid when the centre is taken', () => {
    const plan = withFeatures();
    const { feature, centre } = newFeature('bar', '', plan);

    expect(centre).toBe(false);
    expect(feature.x % 50).toBe(0);
    expect(feature.y % 50).toBe(0);
    expect(insideRoom(feature, ROOM)).toBe(true);
  });

  it('never counts a feature as a table, a seat or a guest', () => {
    const plain = samplePlan();
    const featured: Plan = { ...plain, features: sampleFeatures() };

    expect(planSummary(featured, sampleTray())).toEqual(planSummary(plain, sampleTray()));
  });
});

describe('a feature’s panel (sc-4010)', () => {
  const bar = sampleFeatures()[2]!;

  it('takes 30 cm up to the room’s own width and length', () => {
    expect(checked(bar, { ...draftOf(bar), w: '30', l: '30' }, ROOM).errors).toEqual({});
    expect(checked(bar, { ...draftOf(bar), w: '29' }, ROOM).errors.w).toBe(
      'Enter a width from 30 cm to 2,400 cm.',
    );
    expect(checked(bar, { ...draftOf(bar), l: '1801' }, ROOM).errors.l).toBe(
      'Enter a length from 30 cm to 1,800 cm.',
    );
    expect(checked(bar, { ...draftOf(bar), w: 'wide' }, ROOM).errors.w).toBeDefined();
  });

  it('refuses a size that would push the feature outside the room, under Rotation', () => {
    const { errors, next } = checked(bar, { ...draftOf(bar), w: '2400' }, ROOM);

    expect(next).toBeNull();
    expect(errors.rot).toBe('The Bar would sit outside the room. Move it in first.');
  });

  it('needs a name on an Area and leaves it optional elsewhere', () => {
    const area = sampleFeatures()[6]!;

    expect(checked(area, { ...draftOf(area), name: '' }, ROOM).errors.name).toBe(FW.enterAreaName);
    expect(checked(bar, { ...draftOf(bar), name: '' }, ROOM).errors).toEqual({});
  });

  it('turns in 15° steps from 0° to 345°, and R refuses at a wall', () => {
    expect(ROTATIONS[0]).toBe(0);
    expect(ROTATIONS.at(-1)).toBe(345);
    expect(ROTATIONS).toHaveLength(24);
    expect(turned(bar, ROOM, false)?.rot).toBe(15);
    expect(turned(bar, ROOM, true)?.rot).toBe(345);

    const atWall: Feature = { ...bar, x: 150, y: 1000 };

    expect(turned(atWall, ROOM, false)).toBeNull();
  });

  it('moves and resizes inside the room only', () => {
    expect(moved(bar, ROOM, [-500, -500])).toMatchObject({ x: 150, y: 40 });
    expect(resized(bar, ROOM, [bar.x + 10, bar.y + 10]).w).toBe(30);
    expect(resized(bar, ROOM, [bar.x + 5000, bar.y]).w).toBe(bar.w);
  });
});

describe('near an exit is within 5 m, edge to edge (sc-4010)', () => {
  const square = (x0: number): readonly [number, number][] => [
    [x0, 0],
    [x0 + 100, 0],
    [x0 + 100, 100],
    [x0, 100],
  ];

  it('measures edge to edge, and 0 where the two meet', () => {
    expect(gap(square(0), square(600))).toBeCloseTo(500);
    expect(gap(square(0), square(50))).toBe(0);
  });

  it('keeps a seat at exactly 5 m and breaks it at 5.01 m', () => {
    const plan = withFeatures();
    const t9 = plan.items.find((item) => item.id === 't9')!;
    const right = Math.max(...seatEdge(t9, 0).map(([x]) => x));
    const at = (cm: number) => ({ ...plan, features: [exit(right + cm + 80, t9.y)] });

    expect(brokenNeeds(at(NEAR_CM), { 'Sofia Rossi': { access: ['near_exit'] } })).toEqual([]);
    expect(
      brokenNeeds(at(NEAR_CM + 1), { 'Sofia Rossi': { access: ['near_exit'] } })[0]?.words,
    ).toBe('Needs a seat near an exit · nearest exit 5.1 m from Table 9');
  });

  it('rounds up, to 0.1 m under 10 m and to a whole metre from 10 m', () => {
    expect(distanceWords(501, 'metric')).toBe('5.1 m');
    expect(distanceWords(717, 'metric')).toBe('7.2 m');
    expect(distanceWords(1001, 'metric')).toBe('11 m');
    expect(distanceWords(900, 'metric')).toBe('9 m');
    expect(distanceWords(501, 'us')).toBe('17 ft');
  });
});

describe('the two broken notes (sc-4010)', () => {
  it('breaks Sofia’s exit need and Elena’s wheelchair need, and keeps Inês’s and Kenji’s', () => {
    const words = brokenNeeds(withFeatures(), SAMPLE_NEEDS).map((one) => one.words);

    expect(words).toEqual([
      'Needs a seat near an exit · nearest exit 7.2 m from Table 9',
      'Needs space for a wheelchair · Seated in a chair at Table 6',
    ]);
  });

  it('says no exits are drawn when the room has none', () => {
    const plan = { ...withFeatures(), features: [] };

    expect(brokenNeeds(plan, { 'Sofia Rossi': { access: ['near_exit'] } })[0]?.words).toBe(
      'Needs a seat near an exit · No exits are drawn',
    );
  });

  it('updates when an exit moves or is deleted', () => {
    const plan = withFeatures();
    const near: Plan = {
      ...plan,
      features: (plan.features ?? []).map((one) =>
        one.id === 'f5' ? { ...one, x: 1800, y: 1020 } : one,
      ),
    };
    const gone: Plan = {
      ...plan,
      features: (plan.features ?? []).filter((one) => one.id !== 'f5'),
    };

    expect(brokenNeeds(near, { 'Sofia Rossi': { access: ['near_exit'] } })).toEqual([]);
    expect(brokenNeeds(gone, { 'Inês Costa': { access: ['near_exit'] } })).toHaveLength(1);
  });

  it('updates when a guest moves to a table by an exit', () => {
    const plan = withFeatures();

    expect(
      brokenNeeds(movedInto(plan, 'Sofia Rossi', 't10'), {
        'Sofia Rossi': { access: ['near_exit'] },
      }),
    ).toEqual([]);
  });

  it('has nothing to break for a guest without a seat', () => {
    expect(brokenNeeds(withFeatures(), { 'Marta Silva': { access: ['near_exit'] } })).toEqual([]);
  });
});

describe('wheelchair spaces (sc-4010)', () => {
  it('toggles an empty chair to a space and back, and it still counts as a seat', () => {
    const plan = withFeatures();
    const made = toggledSpace(plan, 't10', 0);
    const back = toggledSpace(made.plan, 't10', 0);

    expect(made.words).toBe('Seat 1 at Table 10 is now a wheelchair space.');
    expect(made.plan.items.find((item) => item.id === 't10')?.chairs[0]?.space).toBe(true);
    expect(planSummary(made.plan, sampleTray()).free).toBe(planSummary(plan, sampleTray()).free);
    expect(back.plan.items.find((item) => item.id === 't10')?.chairs[0]?.space).toBeUndefined();
  });

  it('keeps an unusable chair unusable either way', () => {
    const plan = withFeatures();
    const item = plan.items.find((one) => one.chairs.some((chair) => chair.state === 'unusable'))!;
    const index = item.chairs.findIndex((chair) => chair.state === 'unusable');
    const made = toggledSpace(plan, item.id, index);
    const back = toggledSpace(made.plan, item.id, index);
    const chairOf = (p: Plan) => p.items.find((one) => one.id === item.id)?.chairs[index];

    expect(chairOf(made.plan)).toMatchObject({ state: 'unusable', space: true });
    expect(chairOf(back.plan)?.state).toBe('unusable');
  });

  it('ignores the access codes the room cannot check', () => {
    expect(brokenNeeds(withFeatures(), { 'Inês Costa': { access: ['step_free'] } })).toEqual([]);
  });

  it('refuses while a guest is seated there', () => {
    const { refused, words } = toggledSpace(withFeatures(), 't6', 0);

    expect(refused).toBe(true);
    expect(words).toBe('Elena Rossi is in this seat. Move them first.');
  });

  it('mends Elena’s note once she sits in a space', () => {
    const plan = withFeatures();
    const moved: Plan = {
      ...plan,
      items: plan.items.map((item) =>
        item.id === 't6'
          ? {
              ...item,
              chairs: item.chairs.map((chair, i) => (i === 0 ? { ...chair, space: true } : chair)),
            }
          : item,
      ),
    };

    expect(brokenNeeds(moved, { 'Elena Rossi': { access: ['wheelchair_space'] } })).toEqual([]);
  });
});
