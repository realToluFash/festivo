import { AskDialog } from '../serviceNext/AskDialog.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import type { StationActs } from './stationActs.ts';
import { type Dish, nameOfDish } from './stationEvening.ts';

/** Run out lasts for the rest of the event, so it is asked first. */
export function RunOutDialog({
  dish,
  asked,
  needs,
  acts,
}: {
  dish: Dish;
  /** Which asking this is. */
  asked: number;
  needs: number;
  acts: StationActs;
}) {
  const { t } = useSpeech();
  const still = needs > 0 ? `${t('station.runOut.stillNeed', { count: needs })} ` : '';

  return (
    <AskDialog
      asked={asked}
      title={t('station.runOut.question', { item: nameOfDish(dish) })}
      lines={[`${still}${t('station.runOut.lead')}`]}
      go={t('station.runOut.confirm')}
      stay={t('station.runOut.cancel')}
      onGo={acts.runOut}
      onStay={acts.keepDish}
      testID="station.question"
    />
  );
}
