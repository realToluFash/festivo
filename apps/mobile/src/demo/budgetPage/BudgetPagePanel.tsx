import { type ReactNode, type Ref, useEffect, useRef } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SETTLED_MS } from '../../components/Screen.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { LayerBody, Over, useKeysAtFoot } from '../writeToGuests/WriteLayer.tsx';
import { SheetBar } from '../writeToGuests/WriteParts.tsx';
import { focusOn } from './focusOn.ts';

const WIDE = 540;

/** One panel for Mark paid and Due now: a sheet on a phone, centred on an upright iPad, at the side of one on its side. */
export function BudgetPagePanel({
  title,
  about,
  back,
  waits = false,
  onClose,
  foot,
  children,
  testID,
}: {
  title: string;
  about?: string | undefined;
  back: string;
  /** A save is on its way: nothing closes it. */
  waits?: boolean;
  onClose: () => void;
  foot?: ReactNode;
  children: ReactNode;
  testID: string;
}) {
  const layout = useShellLayout();
  const insets = useSafeAreaInsets();
  const phone = layout === 'phone';
  const typing = useKeysAtFoot() > 0 && phone;
  const close = waits ? () => undefined : onClose;
  const gutter = phone
    ? tokens.spaceXxl
    : layout === 'landscape'
      ? tokens.spaceXxl
      : tokens.space3xl;
  const low = phone || layout === 'landscape' ? Math.max(insets.bottom, tokens.spaceLg) : 20;
  const stacked = useStacked();

  return (
    <Over
      form="panel"
      dialog={WIDE}
      beside="clear"
      onClose={close}
      head={
        <SheetBar
          title={title}
          titled={typing}
          back={back}
          onBack={close}
          waits={waits}
          stacked={stacked}
          gutter={gutter}
          testID={`${testID}.bar`}
        />
      }
      testID={testID}
    >
      <LayerBody
        hugs={layout !== 'landscape'}
        foot={foot == null ? Math.max(low, 44) : tokens.spaceXl}
        testID={`${testID}.body`}
      >
        <View style={[styles.body, { paddingHorizontal: gutter }]}>
          <PanelTitle key={title} title={title} about={about} hidden={typing} />
          {children}
        </View>
      </LayerBody>
      {foot != null && (
        <View
          style={[
            styles.foot,
            { paddingHorizontal: gutter, paddingBottom: typing ? tokens.spaceLg : low },
          ]}
        >
          {foot}
        </View>
      )}
    </Over>
  );
}

function PanelTitle({
  title,
  about,
  hidden,
}: {
  title: string;
  about: string | undefined;
  hidden: boolean;
}) {
  const heading = useRef<ViewInstance>(null);
  useEffect(() => {
    const move = setTimeout(() => focusOn(heading.current), SETTLED_MS);

    return () => clearTimeout(move);
  }, []);

  return (
    <View style={styles.title}>
      {!hidden && <PanelHeading ref={heading}>{title}</PanelHeading>}
      {about != null && (
        <Words size={15} line={1.4} ink={tokens.colorInkSecondary} figures accessible>
          {about}
        </Words>
      )}
    </View>
  );
}

function PanelHeading({ children, ref }: { children: string; ref: Ref<ViewInstance> }) {
  return (
    <View
      ref={ref}
      accessible
      accessibilityRole="header"
      accessibilityLabel={children}
      tabIndex={-1}
      style={styles.heading}
    >
      <Words size={22} line={1.25} weight="bold" tracking={-0.015}>
        {children}
      </Words>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: 14, paddingTop: 4 },
  title: { gap: 4, paddingHorizontal: 4 },
  heading: { alignSelf: 'flex-start', borderRadius: tokens.radiusField, outlineWidth: 0 },
  foot: { paddingTop: tokens.spaceLg, borderTopWidth: 1, borderTopColor: BOARD.colorLine },
});
