import { Glyph } from './Glyph.tsx';
import './firedLine.css';

export function FiredLine({ id, words }: { id?: string; words: string }) {
  return (
    <p id={id} className="mn-fired">
      <Glyph name="lock" size={15} weight={2.2} />
      {words}
    </p>
  );
}
