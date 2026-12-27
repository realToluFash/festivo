import { useEffect } from 'react';
import { useNavigate } from 'react-router';

import { BEING_DELETED } from './api.ts';

const PAGE = '/delete-account';

/** Any sign-in to an account being deleted ends on the page that says when it is gone (sc-206806). */
export function useBeingDeleted(): void {
  const navigate = useNavigate();

  useEffect(() => {
    const told = (event: Event) => {
      // The page's own flow answers a sign-in made on it.
      if (window.location.pathname === PAGE) return;
      const goneBy = (event as CustomEvent<string | null>).detail;
      void navigate(PAGE, { replace: true, state: { goneBy } });
    };
    window.addEventListener(BEING_DELETED, told);

    return () => window.removeEventListener(BEING_DELETED, told);
  }, [navigate]);
}
