import { WhatsAppTapLine, WhatsAppTapMessage } from '../../components/messages/WhatsAppTap.tsx';
import { W } from './MessagesWords.ts';
import { DayRule } from './Stream.tsx';
import { type TapItem, lineWords } from './TapStates.ts';

export function tapParts(items: readonly TapItem[]) {
  return items.map((item, index) => {
    const key = `tap.${index}`;

    switch (item.kind) {
      case 'today':
        return <DayRule key={key} text={W.today} />;
      case 'line':
        return <WhatsAppTapLine key={key} line={lineWords(item)} />;
      case 'message':
        return (
          <WhatsAppTapMessage
            key={key}
            lines={item.lines}
            receipt={
              item.receipt.mark == null
                ? undefined
                : { mark: item.receipt.mark, word: item.receipt.word }
            }
          />
        );
      default:
        return (
          <WhatsAppTapMessage key={key} lines={[]} receipt={{ word: item.word, mark: item.mark }} />
        );
    }
  });
}
