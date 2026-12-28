// Which arrangement the app wears: today's one, or the new one being tried out (proto/), and whether the screen is
// wide enough for the computer layout. The released app always uses 'old' until the new arrangement is agreed.
import { useSyncExternalStore } from 'react';

export type LayoutId = 'old' | 'new';
/** From this width the new arrangement uses its computer layout. */
export const WIDE_FROM = 900;

let state = { layout: 'old' as LayoutId, narrowOnly: false, wide: false, soft: false };
const listeners = new Set<() => void>();

function refresh(patch: Partial<typeof state> = {}): void {
  const next = { ...state, ...patch };
  next.wide = next.layout === 'new' && !next.narrowOnly && typeof window !== 'undefined' && window.innerWidth >= WIDE_FROM;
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
