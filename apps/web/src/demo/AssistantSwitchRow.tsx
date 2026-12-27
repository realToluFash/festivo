import { useEffect, useId, useRef, useState } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { Switch } from '../components/GeneralParts.tsx';
import { RowWords, Tag } from '../components/SettingsParts.tsx';
import { Sparkle } from './AssistantPanel.tsx';
import {
  ASSISTANT_SAVE_MS,
  ASSISTANT_WORDS as A,
  assistantAnswer,
  assistantFailedLine,
  assistantNotOffered,
  assistantPressed,
  assistantRow,
  assistantSettled,
  assistantStart,
  notOfferedLine,
} from './dataControl.ts';
import type { Viewer } from './settings.ts';

/** Control › Assistant (sc-3991): the switch is the whole control, the row opens nothing, and the latest flip is the one saved. Where the organisation's country is not served (sc-159250) nobody has a switch, and the row says why. */
export function AssistantSwitchRow({ viewer, state }: { viewer: Viewer; state: string }) {
  const notOffered = assistantNotOffered(state);
  if (notOffered != null) {
    return (
      <li className="dc-assistant">
        <div className="desk-row">
          <span className="dc-lead" aria-hidden="true">
            <Sparkle size={22} />
          </span>
          <RowWords
            title={A.title}
            lines={[
              <span key="line" lang={notOffered.lang}>
                {notOfferedLine(notOffered)}
              </span>,
            ]}
          />
          <Tag kind="ended" word={A.off} />
        </div>
      </li>
    );
  }

  return <AssistantSwitch viewer={viewer} state={state} />;
}

/** The owner's switch, or an admin's word for it, when the organisation's country is served. */
function AssistantSwitch({ viewer, state }: { viewer: Viewer; state: string }) {
  const id = useId();
  const [save, setSave] = useState(() => assistantStart(state, viewer.owns));
  const timer = useRef<number | null>(null);
  const row = assistantRow(save.canChange);
  const refused = viewer.owns && !save.canChange;
  const words = { on: A.on, off: A.off };
  const told = [`${id}-line`, save.failed ? `${id}-failed` : null].filter(Boolean).join(' ');

  useEffect(
    () => () => {
      if (timer.current != null) window.clearTimeout(timer.current);
    },
    [],
  );

  function press(next: boolean): void {
    setSave((now) => assistantPressed(now, next));
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(
      () => setSave((now) => assistantSettled(now, assistantAnswer(state))),
      ASSISTANT_SAVE_MS,
    );
  }

  return (
    <li className="dc-assistant">
      <div className="desk-row">
        <span className="dc-lead" aria-hidden="true">
          <Sparkle size={22} />
        </span>
        <RowWords
          title={row.title}
          lines={[
            <span key="line" id={`${id}-line`}>
              {row.line}
            </span>,
            ...(row.note == null ? [] : [row.note]),
          ]}
        />
        {row.canChange ? (
          <Switch on={save.shown} label={row.title} words={words} told={told} onChange={press} />
        ) : (
          <Tag kind={save.shown ? 'yes' : 'ended'} word={save.shown ? A.on : A.off} />
        )}
      </div>
      <div className="dc-assistant-said" aria-live="polite">
        {save.failed && (
          <p id={`${id}-failed`} className="dc-status is-refused">
            <Glyph name="alert" size={16} weight={2.2} />
            <span>{assistantFailedLine(save.saved)}</span>
          </p>
        )}
        {refused && <p className="visually-hidden">{A.ownerOnly}</p>}
      </div>
    </li>
  );
}
