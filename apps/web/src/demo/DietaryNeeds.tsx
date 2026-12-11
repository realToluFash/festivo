import type { MenuNeeds } from '@soirely/api-client';
import { useMemo, useState } from 'react';

import { DietarySection } from '../routes/app/events/DietaryNeeds.tsx';
import { DW, needsOf } from './dietaryNeeds.ts';
import { type DietaryStart, ARRIVING } from './dietarySample.ts';
import type { EvCourse } from './menuCourses.ts';
import './dietaryNeeds.css';

export interface DietaryView {
  needs: MenuNeeds | null;
  firstOpen: readonly string[];
  arrived: boolean;
  onArrive: () => void;
}

/** The section's figures from the live menu, so a dish edited on this page changes them at once. */
export function useDietaryView(
  first: DietaryStart | null | undefined,
  courses: readonly EvCourse[],
): DietaryView | null {
  const [people, setPeople] = useState(first?.people ?? []);
  const named = first?.names ?? false;
  const needs = useMemo(() => needsOf(people, courses, named), [people, courses, named]);
  if (first == null) return null;

  return {
    needs: first.loading ? null : needs,
    firstOpen: first.open,
    arrived: people.includes(ARRIVING),
    onArrive: () => setPeople([ARRIVING, ...people]),
  };
}

export function DemoDietarySection({ view }: { view: DietaryView | null }) {
  if (view == null) return null;

  return (
    <DietarySection needs={view.needs} firstOpen={view.firstOpen}>
      <div className="dn-demo-only">
        <p className="dn-demo-label">{DW.demoOnly}</p>
        <button
          type="button"
          className="gs-pill is-secondary dn-arrive"
          disabled={view.arrived}
          onClick={view.onArrive}
        >
          {DW.replyComes}
        </button>
        <p className="dn-sub">{DW.replyNote}</p>
      </div>
    </DietarySection>
  );
}
