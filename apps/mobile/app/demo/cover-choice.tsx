import { useLocalSearchParams } from 'expo-router';

import { coverStateOf, opensAs } from '../../src/demo/coverChoice/coverChoiceRules.ts';
import { WhereItShows } from '../../src/demo/coverChoice/WhereItShows.tsx';
import { CoverEditorScreen } from '../../src/demo/coverEditor/CoverEditorScreen.tsx';
import { failsOf, handsOf } from '../../src/demo/coverEditor/coverEditorRules.ts';
import { NewEventDemo } from '../../src/demo/newEvent/NewEventDemo.tsx';
import { languageOf } from '../../src/demo/writeToGuests/writeWords.ts';

/** sc-190511's states, each on the uplifted screen the choice belongs to. */
export default function DemoCoverChoice() {
  const { state, words, photo, fails, n } =
    useLocalSearchParams<Partial<Record<'state' | 'words' | 'photo' | 'fails' | 'n', string>>>();
  const opens = opensAs(coverStateOf(state));
  const language = languageOf(words);
  const key = `${state ?? ''}.${language}.${n ?? ''}`;

  if (opens.on === 'page') return <WhereItShows />;
  if (opens.on === 'form')
    return (
      <NewEventDemo
        key={key}
        state={opens.state}
        language={language}
        from="events"
        at={undefined}
      />
    );

  return (
    <CoverEditorScreen
      key={key}
      state={opens.state}
      atEnd={false}
      hands={handsOf(photo, opens.state)}
      fails={failsOf(fails)}
      language={language}
    />
  );
}
