import { withBoldText } from '../../../src/demo/boldText/BoldTextSwitch.tsx';
import { SettingsRoute } from '../../../src/demo/settings/Route.tsx';

function DemoPlanScreen() {
  return <SettingsRoute section={null} plan />;
}

export default withBoldText(DemoPlanScreen);
