// How pages are arranged: 'new' (tabs on a phone, a sidebar and columns on a computer) is what the app wears since
// 1.36.0 (main.tsx turns it on). 'old' is the one long page from before; only the checks in proto/ still use it, to
// prove that nothing went missing. Also here: whether the screen is big enough for the computer layout.
import { useSyncExternalStore } from 'react';

export type LayoutId = 'old' | 'new';
/** From this width the computer layout is used… */
export const WIDE_FROM = 900;
/** …unless the screen itself is this small one way: a phone turned on its side keeps its tabs. */
export const PHONE_SIDE = 600;

const bigScreen = () => Math.min(window.screen?.width || Infinity, window.screen?.height || Infinity) >= PHONE_SIDE;

let state = { layout: 'old' as LayoutId, narrowOnly: false, wide: false, soft: false };
const listeners = new Set<() => void>();

function refresh(patch: Partial<typeof state> = {}): void {
  const next = { ...state, ...patch };
  next.wide =
    next.layout === 'new' && !next.narrowOnly && typeof window !== 'undefined' && window.innerWidth >= WIDE_FROM && bigScreen();
  if ((Object.keys(next) as (keyof typeof state)[]).every((k) => next[k] === state[k])) return;
  state = next;
  const root = document.documentElement;
  root.classList.toggle('nl', state.layout === 'new');
  root.classList.toggle('wide', state.wide);
  root.classList.toggle('soft', state.layout === 'new' && state.soft);
  listeners.forEach((l) => l());
}
if (typeof window !== 'undefined') window.addEventListener('resize', () => refresh());

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const setLayout = (layout: LayoutId): void => refresh({ layout });
/** Show the phone layout even on a wide screen. */
export const setNarrowOnly = (narrowOnly: boolean): void => refresh({ narrowOnly });
/** The softer look for the Financial theme: warm ground, rounder shapes, pictures instead of initials. */
export const setSoft = (soft: boolean): void => refresh({ soft });
export const layoutState = () => state;
export const useLayoutState = () => useSyncExternalStore(subscribe, layoutState);
