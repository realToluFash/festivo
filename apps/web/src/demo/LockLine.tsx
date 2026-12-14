import { Glyph } from '../components/Glyph.tsx';

/** sc-4009: the line a field fired during service reads, under it or in place of its controls. */
export function LockLine({ id, words }: { id?: string | undefined; words: string }) {
  return (
    <p id={id} className="mn-fired">
      <Glyph name="lock" size={15} weight={2.2} />
      {words}
    </p>
  );
}
