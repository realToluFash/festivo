import { useState } from 'react';
import type { LayoutChangeEvent, LayoutRectangle } from 'react-native';

type Laid<Part extends string> = Readonly<Partial<Record<Part, LayoutRectangle>>>;

/** Where some parts of a page stand, each in its own parent, once they are laid out. */
export function useLaid<Part extends string>(): [
  Laid<Part>,
  (part: Part) => (event: LayoutChangeEvent) => void,
] {
  const [laid, setLaid] = useState({} as Laid<Part>);

  return [
    laid,
    (part) =>
      ({ nativeEvent: { layout } }) =>
        setLaid((was) => {
          const before = was[part];

          return before != null && before.y === layout.y && before.height === layout.height
            ? was
            : { ...was, [part]: layout };
        }),
  ];
}
