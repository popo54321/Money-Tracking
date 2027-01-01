import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import '@fontsource-variable/nunito/wght.css';
import '@fontsource-variable/inter/wght.css';
import '../src/styles/themes.css';
import '../src/styles/base.css';
import '../src/styles/skins.css';
import '../src/styles/newlayout.css';
import './proto.css';
import App from '../src/App';
import { mainDb } from '../src/db/db';
import { updateSettings } from '../src/db/repo';
import { showPresses } from '../src/services/press';
import { layoutState, setLayout, setNarrowOnly, useLayoutState } from '../src/ui/layout';
import { answerFamily } from './family';
import { seed, type Who } from './seed';

/** change it when the made-up money changes */
const SEED = 'household';
const get = (k: string) => localStorage.getItem(k);

let root: ReturnType<typeof createRoot> | null = null;
let run = 0;
function show() {
  root ??= createRoot(document.getElementById('root')!);
  root.render(<App key={++run} />);
}

function Bar() {
  const { narrowOnly, soft } = useLayoutState();
  const [who, setWho] = useState<Who>((get('mt-proto.who') as Who) ?? 'busy');
  const soften = () => void updateSettings({ softLook: !soft });
  const start = async (w: Who) => {
    localStorage.setItem('mt-proto.who', w);
    setWho(w);
    for (const k of Object.keys(localStorage)) if (/^(fold|mt:last|nl)[.:]/.test(k)) localStorage.removeItem(k);
    // the app closes first, so it never sees the money half changed
    root?.unmount();
    root = null;
    await seed(w);
    show();
  };
  return (
    <div className="pbar" role="toolbar" aria-label="Try-out controls">
      <div className="pseg">
        <button aria-pressed={who === 'busy'} onClick={() => start('busy')}>
          Family
        </button>
        <button aria-pressed={who === 'alone'} onClick={() => start('alone')}>
          No family
        </button>
        <button aria-pressed={who === 'new'} onClick={() => start('new')}>
          Empty
        </button>
      </div>
      <button aria-pressed={soft} className="psoft" onClick={soften}>
        Softer look
      </button>
      <button className="pwide" aria-pressed={narrowOnly} onClick={() => setNarrowOnly(!layoutState().narrowOnly)}>
        Phone layout
      </button>
      <span className="pnote">Made-up money. Change anything; Family puts it all back.</span>
    </div>
  );
}

/** The page's viewer writes its own light or dark on the page. The app's own setting (Settings, Look) wins here. */
function keepTheme() {
  const root = document.documentElement;
  const put = async () => {
    const theme = ((await mainDb.kv.get('settings'))?.value as { theme?: string } | undefined)?.theme ?? 'system';
    const want = theme === 'system' ? null : theme;
    if (root.getAttribute('data-theme') === want) return;
    if (want) root.setAttribute('data-theme', want);
    else root.removeAttribute('data-theme');
  };
  new MutationObserver(() => void put()).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
}

export async function boot() {
  showPresses();
  // an earlier try-out's money, kept by this browser, has no family in it: start again once
  if (get('mt-proto.seed') !== SEED || (await mainDb.profiles.count()) === 0) {
    localStorage.setItem('mt-proto.who', 'busy');
    await seed('busy');
    localStorage.setItem('mt-proto.seed', SEED);
  }
  setLayout('new');
  answerFamily();
  createRoot(document.getElementById('protobar')!).render(<Bar />);
  keepTheme();
  // for proto/tools/overlap.cjs: change the look without walking through Settings
  Object.assign(window, { mtLook: updateSettings });
  show();
}
