import { StyleSheet, View } from 'react-native';

import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../queue/QueueParts.tsx';
import { type Roll, TICKET, type Ticket } from './printModel.ts';
import { GLYPH } from './StationParts.tsx';

/** A millimetre of paper on screen, and a point of type at the same scale. */
const MM = 3.6;
const pt = (n: number) => Math.round(n * 0.3528 * MM);
const mm = (n: number) => n * MM;
const INK = tokens.colorPrintInk;

/** TrayTicket.dc.html: pure black on white, at least 10 pt, every line wrapping and none cut. */
export function TrayTicket({ ticket, roll }: { ticket: Ticket; roll: Roll }) {
  const wide = roll === '80';
  return (
    <View
      style={[styles.paper, { width: mm(wide ? 80 : 58), paddingHorizontal: mm(wide ? 4 : 5) }]}
      testID={`station.ticket.${ticket.label}`}
    >
      {ticket.asOf !== '' && (
        <View style={styles.asOf}>
          <Text size={pt(13)} weight="bold" style={styles.ink}>
            {ticket.asOf}
          </Text>
        </View>
      )}
      <Text size={pt(wide ? 22 : 18)} weight="bold" style={styles.ink}>
        {ticket.label}
      </Text>
      <View style={styles.head}>
        <Text size={pt(11)} style={styles.ink}>
          {ticket.byline}
        </Text>
        {ticket.flagged !== '' && (
          <View style={styles.flagLine}>
            <Glyph paths={GLYPH.flag} ink={INK} side={pt(11)} />
            <Text size={pt(11)} weight="bold" style={[styles.ink, styles.grow]}>
              {ticket.flagged}
            </Text>
          </View>
        )}
        <Text size={pt(11)} style={styles.ink}>
          {ticket.course}
        </Text>
        <Text size={pt(11)} style={styles.ink}>
          {ticket.started}
        </Text>
      </View>
      <View style={styles.rule} />
      {ticket.plates.map((p, i) => (
        <View key={p.seat}>
          {i > 0 && <Dashed />}
          <View style={styles.plate}>
            <Text size={pt(13)} weight="bold" style={styles.ink}>
              {p.seat}
            </Text>
            {p.flags.length > 0 && (
              <View style={styles.flags}>
                {p.flags.map((f) => (
                  <View key={f} style={styles.flagLine}>
                    <Glyph paths={GLYPH.flag} ink={INK} side={pt(11)} />
                    <Text size={pt(11)} weight="bold" style={[styles.ink, styles.grow]}>
                      {f}
                    </Text>
                  </View>
                ))}
                <Text size={pt(10)} style={styles.ink}>
                  {TICKET.dishFirst}
                </Text>
              </View>
            )}
            {p.items.map((it) => (
              <Text key={it} size={pt(11)} style={styles.ink}>
                {it}
              </Text>
            ))}
            {p.variant !== '' && (
              <Text size={pt(11)} style={styles.ink}>
                {p.variant}
              </Text>
            )}
          </View>
        </View>
      ))}
      <View style={[styles.rule, styles.ruleEnd]} />
    </View>
  );
}

/** A dashed rule: iOS draws a dashed border only on all four sides, so one edge of a taller box shows. */
function Dashed() {
  return (
    <View style={styles.dashClip}>
      <View style={styles.dash} />
    </View>
  );
}

const styles = StyleSheet.create({
  paper: {
    alignSelf: 'center',
    paddingTop: mm(6),
    paddingBottom: mm(8),
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  ink: { color: INK },
  grow: { flex: 1, minWidth: 0 },
  asOf: {
    alignSelf: 'stretch',
    borderWidth: mm(0.6),
    borderColor: INK,
    paddingVertical: mm(1.4),
    paddingHorizontal: mm(2),
    marginBottom: mm(3),
  },
  head: { marginTop: mm(1.6) },
  flagLine: { flexDirection: 'row', alignItems: 'flex-start', gap: mm(1.2) },
  rule: { height: mm(0.6), backgroundColor: INK, marginTop: mm(2.6) },
  ruleEnd: { marginTop: 0 },
  plate: { paddingVertical: mm(2.4), gap: mm(0.8) },
  flags: {
    gap: mm(0.4),
    paddingLeft: mm(2.2),
    borderLeftWidth: mm(1.2),
    borderLeftColor: INK,
    marginVertical: mm(0.6),
  },
  dashClip: { height: mm(0.3), overflow: 'hidden' },
  dash: { height: mm(2), borderWidth: mm(0.3), borderColor: INK, borderStyle: 'dashed' },
});
