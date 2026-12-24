import { type RefObject, useEffect, useState } from 'react';
import type { LayoutChangeEvent, ViewInstance } from 'react-native';

import { focusedField, watchFocusedField, watchFocusedFieldReshaped } from '../focusedField.ts';
import { useKeysCover } from '../keyboardWatch.ts';
import { useWindowOrigin } from '../Screen.tsx';
import { headGivesWay } from './seatingHeadRoom.ts';

export function useSeatingKeyboard(frame: RefObject<ViewInstance | null>, on: boolean) {
  const keys = useKeysCover(frame, useWindowOrigin(), { on });
  const [headerHeight, setHeaderHeight] = useState(0);
  const [bannerHeight, setBannerHeight] = useState(0);
  const [fieldHeight, setFieldHeight] = useState(0);
  const room = on ? keys.room : null;
  const typing = room != null;
  useEffect(() => {
    if (!typing) return undefined;
    let watching = true;
    const measureField = () => {
      const field = focusedField();
      field?.measureInWindow((_x, _y, _width, height) => {
        if (watching && focusedField() === field) setFieldHeight(height);
      });
    };
    measureField();
    const unwatchFocus = watchFocusedField(measureField);
    const unwatchReshaped = watchFocusedFieldReshaped(measureField);
    return () => {
      watching = false;
      unwatchFocus();
      unwatchReshaped();
    };
  }, [typing]);

  return {
    measureFrame: keys.measure,
    cover: typing ? keys.cover : 0,
    hideHeader: headGivesWay(room, headerHeight + bannerHeight, fieldHeight),
    measureHeader: (event: LayoutChangeEvent) => {
      const { height } = event.nativeEvent.layout;
      if (height > 0) setHeaderHeight(height);
    },
    measureBanner: (event: LayoutChangeEvent) => setBannerHeight(event.nativeEvent.layout.height),
  };
}
