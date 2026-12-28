import { formattingLocale } from '@soirely/domain';
import { getLocales } from 'expo-localization';
import { type ReactNode, useRef, useState } from 'react';
import type { ViewInstance } from 'react-native';

import { useShell } from '../../components/settingsShell.ts';
import { EditScreen } from '../events/EventEdits.tsx';
import type { EditPart } from '../events/EventsModel.ts';
import type { SampleEvent } from '../events/EventsSample.ts';
import { replyBySaved } from '../events/ReplyBy.ts';
import { WORDS } from './overviewStagesRules.ts';
import { type Told, owedOf } from './overviewStagesSample.ts';

export type OpenForm = (part: EditPart, from: ViewInstance | null) => void;

/** An event's forms, over whichever of its pages opened them. */
export function useEventForms(
  told: Told,
  setTold: (change: (last: Told) => Told) => void,
): { openForm: OpenForm; forms: ReactNode } {
  const { tell } = useShell();
  const opener = useRef<ViewInstance | null>(null);
  const [form, setForm] = useState<{ part: EditPart; round: number; open: boolean } | null>(null);
  const locale = formattingLocale('en', getLocales()[0]?.languageTag);
  const now = new Date(told.now);

  const openForm: OpenForm = (part, from) => {
    opener.current = from;
    setForm((last) => ({ part, round: (last?.round ?? 0) + 1, open: true }));
  };
  const close = () => setForm((last) => (last == null ? null : { ...last, open: false }));
  const saved = (next: SampleEvent, moved?: string) => {
    setTold((last) => ({ ...last, event: next, replyBy: moved ?? last.replyBy }));
    close();
    tell(moved == null ? WORDS.saved : replyBySaved(moved, next.timeZone, locale, now));
  };
  const savedReplyBy = (date: string | null) => {
    setTold((last) => ({ ...last, replyBy: date }));
    close();
    tell(replyBySaved(date, told.event.timeZone, locale, now));
  };

  return {
    openForm,
    forms: form != null && (
      <EditScreen
        key={`${form.part}:${form.round}`}
        part={form.part}
        open={form.open}
        event={told.event}
        start={null}
        locale={locale}
        opener={opener}
        onClose={close}
        onSaved={saved}
        replyBy={told.replyBy}
        noReply={owedOf(told.guests)}
        now={now}
        onReplyBy={savedReplyBy}
      />
    ),
  };
}
