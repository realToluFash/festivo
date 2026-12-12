import { APP_STATES, HSW_STATE_WHAT } from './HowServiceWentModel.ts';

export const HSW_BOARDS = APP_STATES.map((state) => ({
  title: `How service went · ${state}`,
  what: HSW_STATE_WHAT[state],
  href: `/demo/how-service-went?state=${state}`,
}));
