import { InSpanish } from '../InSpanish.tsx';
import { SettingsRoute } from '../settings/Route.tsx';

/** The real Settings page in Spanish: every word from es.json, as the app shows it. */
export function BoldTextSpanish() {
  return (
    <InSpanish>
      <SettingsRoute section={null} />
    </InSpanish>
  );
}
