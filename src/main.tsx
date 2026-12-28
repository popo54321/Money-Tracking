import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/nunito/wght.css';
import '@fontsource-variable/inter/wght.css';
import './styles/themes.css';
import './styles/base.css';
import './styles/skins.css';
import './styles/newlayout.css';
import App from './App';
import { ensureSeeded, migrate } from './db/seed';
import { registerServiceWorker } from './services/updater';
import { keepInstallPrompt, showPresses } from './services/press';
import { setLayout } from './ui/layout';

setLayout('new');
showPresses();
keepInstallPrompt();

async function start() {
  try {
    await navigator.storage?.persist?.();
  } catch {
    // not supported everywhere
  }
  // a tour that was cut short (app closed) leaves the calculator's own numbers aside: put them back
  (await import('./services/demo')).restoreCalc();
  await ensureSeeded();
  await migrate();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  registerServiceWorker();
}

start().catch((e) => {
  document.getElementById('root')!.innerHTML =
    '<div style="padding:24px;font-family:sans-serif"><h2>Something went wrong</h2><p>' + String(e?.message ?? e) + '</p></div>';
});
