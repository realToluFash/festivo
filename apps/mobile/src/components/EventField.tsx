import { type ReactNode, useEffect, useId, useRef } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { FieldError } from './Field.tsx';
import { fieldReshaped, useFocusedFieldWatch } from './focusedField.ts';
import { Text } from './Text.tsx';
import { tokens } from '../theme/tokens.ts';

/** A typed field as the event's boards draw it: the label and any Optional, the box, then its error or its help. */
export function EventField({
  label,
  optional,
  error = null,
  errorAttempt,
  help,
  linesQuiet = false,
  held = false,
  children,
  afterField,
}: {
  label: string;
  /** The word Optional, for a field that may be left empty. */
  optional?: string | undefined;
  error?: string | null;
  errorAttempt?: unknown;
  help?: string | undefined;
  /** The error and help lines are out of TalkBack's reach while focus moves to the field (sc-43907). */
  linesQuiet?: boolean;
  /** Hidden from TalkBack while the picker below is the only thing it may reach (sc-104673). */
  held?: boolean;
  children: ReactNode;
  afterField?: ReactNode;
}) {
  const field = useRef<ViewInstance>(null);
  const id = useId();
  const headID = `${id}-head`;
  const boxID = `${id}-box`;
  const linesID = `${id}-lines`;
  const afterID = `${id}-after`;
  const order = afterField == null ? undefined : [headID, boxID, linesID, afterID];
  const watch = useFocusedFieldWatch(field);
  useEffect(() => {
    if (error != null) fieldReshaped(field.current);
  }, [error]);

  return (
    <View ref={field} {...watch} style={styles.labelled} experimental_accessibilityOrder={order}>
      <View
        nativeID={headID}
        style={styles.fieldHead}
        accessible
        importantForAccessibility={held ? 'no-hide-descendants' : 'auto'}
        accessibilityLabel={optional == null ? label : `${label}, ${optional}`}
      >
        <Text size={14} weight="semibold" style={styles.label}>
          {label}
        </Text>
        {optional != null && (
          <Text size={14} weight="medium" style={[styles.secondary, styles.label]}>
            {` · ${optional}`}
          </Text>
        )}
      </View>
      <View nativeID={boxID}>{children}</View>
      <View
        nativeID={linesID}
        importantForAccessibility={linesQuiet || held ? 'no-hide-descendants' : 'auto'}
      >
        {error != null ? (
          <FieldError message={error} attempt={errorAttempt} />
        ) : (
          help != null && (
            <Text size={13.5} weight="medium" style={[styles.secondary, styles.hint]}>
              {help}
            </Text>
          )
        )}
      </View>
      {afterField != null && (
        <View nativeID={afterID} style={styles.afterField}>
          {afterField}
        </View>
      )}
    </View>
  );
}

const LABELLED_GAP = 7;

const styles = StyleSheet.create({
  secondary: { color: tokens.colorInkSecondary },
  fieldHead: { flexDirection: 'row', flexWrap: 'wrap' },
  labelled: { gap: LABELLED_GAP },
  afterField: { marginTop: tokens.spaceLg - LABELLED_GAP },
  label: { lineHeight: 14 * 1.3 },
  hint: { lineHeight: 13.5 * 1.4 },
});
