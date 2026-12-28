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
import { showPresses } from '../src/services/press';
import { layoutState, setLayout, setNarrowOnly, setSoft, useLayoutState, type LayoutId } from '../src/ui/layout';
import { seed, type Who } from './seed';

const get = (k: string) => localStorage.getItem(k);

let root: ReturnType<typeof createRoot> | null = null;
let run = 0;
function show() {
  root ??= createRoot(document.getElementById('root')!);
  root.render(<App key={++run} />);
}

function Bar() {
  const { layout, narrowOnly, soft } = useLayoutState();
  const [who, setWho] = useState<Who>((get('mt-proto.who') as Who) ?? 'busy');
  const pick = (l: LayoutId) => {
    localStorage.setItem('mt-proto.layout', l);
    setLayout(l);
    window.scrollTo(0, 0);
  };
  const soften = () => {
    localStorage.setItem('mt-proto.soft', soft ? '' : '1');
    setSoft(!soft);
  };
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
        <button aria-pressed={layout === 'old'} onClick={() => pick('old')}>
          Today
        </button>
        <button aria-pressed={layout === 'new'} onClick={() => pick('new')}>
          New
        </button>
      </div>
      <div className="pseg">
        <button aria-pressed={who === 'busy'} onClick={() => start('busy')}>
          Full
        </button>
        <button aria-pressed={who === 'new'} onClick={() => start('new')}>
          Empty
        </button>
      </div>
      <button aria-pressed={soft} className="psoft" disabled={layout === 'old'} onClick={soften}>
        Softer look
      </button>
      <button className="pwide" aria-pressed={narrowOnly} onClick={() => setNarrowOnly(!layoutState().narrowOnly)}>
        Phone layout
      </button>
      <span className="pnote">Made-up money. Change anything; Full puts it all back.</span>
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
  if ((await mainDb.profiles.count()) === 0) await seed('busy');
  setSoft(get('mt-proto.soft') === '1');
  setLayout((get('mt-proto.layout') as LayoutId) ?? 'new');
  createRoot(document.getElementById('protobar')!).render(<Bar />);
  keepTheme();
  show();
}
