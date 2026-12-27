import type { MenuNeeds } from '@soirely/api-client';
import { useEffect, useMemo, useState } from 'react';

import { DietarySection } from '../routes/app/events/DietaryNeeds.tsx';
import { DW, needsOf } from './dietaryNeeds.ts';
import { type DietaryStart, ARRIVING } from './dietarySample.ts';
import type { EvCourse } from './menuCourses.ts';
import './dietaryNeeds.css';

export interface DietaryView {
  needs: MenuNeeds | null;
  failed: boolean;
  staleAt: string | null;
  retrying: boolean;
  onRetry: () => void;
  firstOpen: readonly string[];
  arrived: boolean;
  onArrive: () => void;
}

const RETRY_MS = 700;

type Read = 'loading' | 'failed' | 'stale' | 'loaded';

const firstRead = (first: DietaryStart | null | undefined): Read => {
  if (first?.loading) return 'loading';
  if (first?.fails === 'first') return 'failed';
  if (first?.fails === 'refresh') return 'stale';
  return 'loaded';
};

/** The section's figures from the live menu, so a dish edited on this page changes them at once. */
export function useDietaryView(
  first: DietaryStart | null | undefined,
  courses: readonly EvCourse[],
): DietaryView | null {
  const [people, setPeople] = useState(first?.people ?? []);
  const named = first?.names ?? false;
  const needs = useMemo(() => needsOf(people, courses, named), [people, courses, named]);
  const [read, setRead] = useState<Read>(() => firstRead(first));
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (!retrying) return;
    const timer = window.setTimeout(() => {
      setRead('loaded');
      setRetrying(false);
    }, RETRY_MS);

    return () => window.clearTimeout(timer);
  }, [retrying]);

  if (first == null) return null;

  return {
    needs: read === 'loading' || read === 'failed' ? null : needs,
    failed: read === 'failed',
    staleAt: read === 'stale' ? first.readAt : null,
    retrying,
    onRetry: () => setRetrying(true),
    firstOpen: first.open,
    arrived: people.includes(ARRIVING),
    onArrive: () => {
      setPeople([ARRIVING, ...people]);
      setRead('loaded');
    },
  };
}

export function DemoDietarySection({ view }: { view: DietaryView | null }) {
  if (view == null) return null;

  return (
    <DietarySection
      needs={view.needs}
      failed={view.failed}
      staleAt={view.staleAt}
      retrying={view.retrying}
      onRetry={view.onRetry}
      firstOpen={view.firstOpen}
    >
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
