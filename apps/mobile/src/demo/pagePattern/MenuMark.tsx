import Svg, { Path } from 'react-native-svg';

import { Glyph, type GlyphName } from '../../components/Glyph.tsx';

export type MenuGlyph = GlyphName | 'share';

const SHARE = ['M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8', 'm16 6-4-4-4 4', 'M12 2v13'];

/** An action's mark in the page's menu: the kit's glyph, or the share arrow the kit does not have yet. */
export function MenuMark({ name, size, ink }: { name: MenuGlyph; size: number; ink: string }) {
  if (name !== 'share') return <Glyph name={name} size={size} ink={ink} />;

  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={ink}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {SHARE.map((d) => (
        <Path key={d} d={d} />
      ))}
    </Svg>
  );
}
