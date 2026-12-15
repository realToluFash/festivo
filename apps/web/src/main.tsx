// First, so a stylesheet a route imports wins a tie with the base, in the build as in dev (sc-14445).
import './styles.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';

import { startColourScheme } from './colourScheme.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { StartFailed } from './components/StartFailed.tsx';
import { router } from './routes/index.tsx';
import { pageStartLanguage, startWords } from './startLanguage.ts';
import { tryStart } from './startUp.ts';

async function start(): Promise<void> {
  const root = document.getElementById('root');

  if (root == null) {
    throw new Error('No #root element. index.html and main.tsx disagree.');
  }

  startColourScheme();

  const shown = createRoot(root);
  const open = (): void =>
    shown.render(
      <StrictMode>
        <ErrorBoundary>
          <RouterProvider router={router} />
        </ErrorBoundary>
      </StrictMode>,
    );

  if (await tryStart()) {
    open();
    return;
  }

  const language = pageStartLanguage();
  document.documentElement.lang = language;

  shown.render(
    <StrictMode>
      <StartFailed
        words={startWords(language)}
        lang={language}
        tryAgain={async () => {
          if (!(await tryStart())) return false;

          open();
          return true;
        }}
      />
    </StrictMode>,
  );
}

void start();
