import { Glyph } from '../components/Glyph.tsx';
import '../components/SettingsParts.css';

/** sc-150613's line: announced when the planner chose the country, plain when the page opened on it from the browser. */
export function NotAvailableLine({
  id,
  line,
  announce,
}: {
  id: string;
  line: string;
  announce: boolean;
}) {
  return (
    <p id={id} className="desk-error" role={announce ? 'alert' : undefined}>
      <Glyph name="alert" size={15} weight={2.2} />
      {line}
    </p>
  );
}
