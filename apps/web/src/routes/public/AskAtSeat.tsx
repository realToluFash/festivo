import { type AskChoice, type SeatAsk, type ServiceGuestRead, askChoices } from '@soirely/domain';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../components/Glyph.tsx';
import { itemName } from '../app/events/howItsGoingRead.ts';
import { type AnswerPress, answerLine, seatAskKey } from './useAnswer.ts';

export function AnswerRefused({ line }: { line: string | null }) {
  if (line == null) return null;

  return (
    <p className="flr-refused" role="alert">
      <Glyph name="slash" size={18} />
      <span>{line}</span>
    </p>
  );
}

/** One line for each run-out item, with its mark beside the words. */
export function RunOutLine({ item, asking }: { item: string; asking: boolean }) {
  const { t } = useTranslation();

  return (
    <p className="flr-run-out">
      <Glyph name={asking ? 'bubble' : 'clock'} size={15} />
      <span>{t(asking ? 'service.runOut.heldAsking' : 'service.runOut.held', { item })}</span>
    </p>
  );
}

/** An asked guest's choices at their seat, and an answer that stands with Change while it is theirs and every plate it changed is at To serve (sc-59426). */
export function AskedAt({
  asks,
  who,
  nameId,
  mayWrite,
  changing,
  setChanging,
  onAnswer,
}: {
  asks: SeatAsk[];
  who: string;
  nameId: string;
  mayWrite: boolean;
  changing: string | null;
  setChanging: (key: string | null) => void;
  onAnswer: (press: AnswerPress) => void;
}) {
  const { t } = useTranslation();
  const choices = (about: SeatAsk) => (
    <Choices
      about={about}
      who={who}
      nameId={nameId}
      onPick={(chosen) => {
        setChanging(null);
        onAnswer({ about, who, with: chosen });
      }}
    />
  );

  return asks.map((one) => {
    const key = seatAskKey(one);
    if (one.answer == null)
      return (
        <div key={key} className="flr-ask">
          <RunOutLine item={itemName(t, one.item.name)} asking />
          {mayWrite && choices(one)}
        </div>
      );

    return (
      <div key={key} className="flr-ask">
        <p className="flr-now">
          <Glyph name="tick" size={16} />
          <span>{answerLine(t, one, one.answer.with)}</span>
        </p>
        {mayWrite && changing === key && (
          <>
            {choices(one)}
            <button
              type="button"
              className="flr-button"
              aria-label={t('service.ask.cancelSaid', { name: who })}
              onClick={() => setChanging(null)}
            >
              {t('service.ask.cancel')}
            </button>
          </>
        )}
        {mayWrite && changing !== key && one.answer.changeable && (
          <button
            type="button"
            className="flr-button"
            aria-label={t('service.ask.changeSaid', { name: who })}
            onClick={() => setChanging(key)}
          >
            {t('service.ask.change')}
          </button>
        )}
      </div>
    );
  });
}

function Choices({
  about,
  who,
  nameId,
  onPick,
}: {
  about: SeatAsk;
  who: string;
  nameId: string;
  onPick: (chosen: string | null) => void;
}) {
  const { t } = useTranslation();

  return (
    <div role="radiogroup" aria-labelledby={nameId} className="flr-ask-choices">
      {askChoices(about).map((choice) => {
        const label =
          choice.with == null
            ? t('service.going.runOut.without', { item: itemName(t, about.item.name) })
            : t('service.going.runOut.serve', { item: itemName(t, choice.name) });
        if (choice.refused != null)
          return (
            <NotFor
              key={choice.with}
              label={label}
              name={choice.name}
              refused={choice.refused}
              guest={about.guest}
              who={who}
            />
          );

        return (
          <button
            key={choice.with ?? ''}
            type="button"
            role="radio"
            aria-checked={choice.now}
            aria-label={`${label}, ${who}`}
            className="flr-ask-choice"
            onClick={() => onPick(choice.with)}
          >
            <span>{label}</span>
            {choice.now && (
              <span className="flr-ask-now">
                <Glyph name="tick" size={16} />
                {t('service.ask.now')}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function NotFor({
  label,
  name,
  refused,
  guest,
  who,
}: {
  label: string;
  name: string | null;
  refused: NonNullable<AskChoice['refused']>;
  guest: ServiceGuestRead;
  who: string;
}) {
  const { t } = useTranslation();
  const other = guest.flags.allergenOther ?? '';
  const flag =
    refused.flag == null && other !== ''
      ? t('guestNeeds.otherAllergyOf', { what: other })
      : t(`guestNeeds.allergyName.${refused.flag ?? 'other'}`);

  return (
    <div className="flr-ask-no">
      <Glyph name="slash" size={18} />
      <div>
        <p className="flr-quiet">{label}</p>
        <p className="flr-ask-no-line">{t('service.going.runOut.notFor', { name: who, flag })}</p>
        {refused.notStated && (
          <p className="flr-quiet">
            {t('service.going.runOut.notStated', { item: itemName(t, name) })}
          </p>
        )}
      </div>
    </div>
  );
}
