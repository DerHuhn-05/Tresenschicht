import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './api';
import { App } from './App';
import { AppProvider } from './state/app';
import { ReviewLink } from './screens/ReviewLink';
import { startReporting } from './lib/perf';
import { captureSharedProfile } from './lib/share';
import './styles/tokens.css';
import './styles/app.css';

const root = createRoot(document.getElementById('root')!);
const params = new URLSearchParams(location.search);

if (params.get('review') && params.get('t')) {
  // Prüfseite aus der E-Mail: eigenständig, ohne Anmeldung
  root.render(<StrictMode><ReviewLink id={params.get('review')!} token={params.get('t')!} /></StrictMode>);
} else {
  // geteiltes Profil (?add=…) merken, auch wenn erst noch angemeldet werden muss
  captureSharedProfile();
  api.currentUser().then((user) =>
    root.render(
      <StrictMode>
        <AppProvider initialUser={user}>
          <App />
        </AppProvider>
      </StrictMode>
    )
  );
}

// Ladezeiten echter Nutzer: einmal je Sitzung, anonym
startReporting((data) => api.reportPerf(data));

if ('serviceWorker' in navigator && import.meta.env.PROD && location.protocol === 'https:' && !import.meta.env.VITE_SINGLE) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// Kein Zoomen per Zwei-Finger-Geste (iOS ignoriert user-scalable), nur auf der Karte
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, (e) => {
    if (!(e.target as Element | null)?.closest?.('.map')) e.preventDefault();
  }, { passive: false });
}
document.addEventListener('touchmove', (e) => {
  if (e.touches.length > 1 && !(e.target as Element | null)?.closest?.('.map')) e.preventDefault();
}, { passive: false });
