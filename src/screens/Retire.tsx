// "Will My Money Be Enough?": the retirement and money-health calculator, built in (public/retire, English only).
// It runs in its own frame and asks the app for a few things through window.mtCalcHost: the investments kept here
// (each on its own), and saving and sharing files, because an app's built-in browser can't do that by itself.
import { useLayoutEffect, useRef } from 'react';
import { Topbar } from '../components/ui';
import { calcHoldings, type CalcHolding } from '../domain/calcHoldings';
import { shareFile } from '../services/platform';
import { useApp, useData } from '../state/app';
import { useMyPhone } from '../state/me';
import { DEMO_CALC, isDemo } from '../services/demo';
import { isViewing } from '../db/db';

declare global {
  interface Window {
    mtCalcHost?: {
      saveFile: (blob: Blob, name: string) => Promise<void>;
      shareFile: (blob: Blob, name: string, text?: string) => Promise<void>;
      /** the investments kept in the app now; none while looking at another phone's money */
      holdings: () => CalcHolding[];
      /** the tour's example numbers: shown, never saved */
      demo: Record<string, string> | null;
    };
  }
}

export function Retire() {
  const { settings, skin, toast, currency, rates, today } = useApp();
  const data = useData();
  const me = useMyPhone();
  // the calculator keeps the host it finds when it opens, so the functions on it always look here for what's current
  const now = useRef({ toast, holdings: (): CalcHolding[] => [] });
  now.current = {
    toast,
    holdings: () =>
      isViewing() && !isDemo()
        ? []
        : calcHoldings(data.accounts, data.txs, data.categoryById, rates, currency, me?.id ?? null, today),
  };
  // before the frame starts loading
  useLayoutEffect(() => {
    const hand = async (blob: Blob, name: string, text?: string) => {
      const res = await shareFile(name, new Uint8Array(await blob.arrayBuffer()), blob.type || 'image/png', text);
      if (res === 'downloaded') now.current.toast(`💾 ${blob.type === 'application/json' ? 'Copy' : 'Picture'} saved`);
    };
    window.mtCalcHost = {
      saveFile: (b, n) => hand(b, n),
      shareFile: hand,
      holdings: () => now.current.holdings(),
      demo: isDemo() ? DEMO_CALC : null,
    };
    return () => {
      delete window.mtCalcHost;
    };
  }, []);
  // the calculator wears the app's theme, in the app's light or dark look
  const dark =
    settings.theme === 'dark' || (settings.theme === 'system' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  return (
    <div className="retire-screen">
      <Topbar title="🔭 Will my money be enough?" />
      <iframe
        className="retire-frame"
        src={`retire/index.html?look=${dark ? 'night' : 'cream'}&skin=${skin.id}`}
        title="Will my money be enough?"
      />
    </div>
  );
}
