import { Glyph } from '../../../components/Glyph.tsx';

export function WhyNot({
  id,
  words,
  testId = 'messages-closed',
}: {
  id?: string;
  words: string;
  testId?: string;
}) {
  return (
    <p id={id} className="mg-why" data-testid={testId}>
      <Glyph name="info" size={16} weight={2.2} />
      <span>{words}</span>
    </p>
  );
}
