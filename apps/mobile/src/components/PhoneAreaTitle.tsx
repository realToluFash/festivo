import type { Ref } from 'react';

import { useWindowDimensions } from '../layout/useWindowDimensions.ts';
import { frameTitleSize } from '../layout/textSize.ts';
import { tokens } from '../theme/tokens.ts';
import type { TextHandle } from './Text.tsx';
import { BodyTitle } from './Title.tsx';

const style = { paddingTop: 14, marginBottom: -tokens.spaceHair };

export function PhoneAreaTitle({ label, ref }: { label: string; ref?: Ref<TextHandle> }) {
  const { width, height } = useWindowDimensions();

  return (
    <BodyTitle
      size={frameTitleSize(false, Math.min(width, height))}
      accessibilityRole="header"
      ref={ref}
      style={style}
    >
      {label}
    </BodyTitle>
  );
}
