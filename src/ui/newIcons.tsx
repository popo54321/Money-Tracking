// Pictures for the new arrangement in the Financial theme: drawn icons for the places, and pictures for the tools
// where today's version has signs such as ÷ and ◫.
import { useApp } from '../state/app';
import { useLayoutState } from './layout';
import type { TileKey } from './skins';

/** The softer look is on, and the theme is the plain Financial one that has signs and initials today. */
export function useSoftPlain(): boolean {
  const { layout, soft } = useLayoutState();
  return useApp().skin.plain && layout === 'new' && soft;
}

export const TOOL_PICTURES: Record<TileKey, string> = {
  convert: '💱',
  entries: '🔎',
  recurring: '🔁',
  monthClose: '📋',
  retire: '🔭',
  guide: '💡',
  budget: '🧭',
  wealth: '📈',
  goals: '🎯',
  bills: '🍽️',
  trips: '🧳',
  debts: '🤝',
  categories: '🏷️',
  settings: '⚙️',
};

const PATHS = {
  home: 'M4 11.5 12 5l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-4V15h-5v5.5h-4A1.5 1.5 0 0 1 4 19z',
  accounts:
    'M4 8.5A2.5 2.5 0 0 1 6.5 6H17v3M4 8.5V17a2.5 2.5 0 0 0 2.5 2.5h12A1.5 1.5 0 0 0 20 18v-7.5A1.5 1.5 0 0 0 18.5 9h-12A2.5 2.5 0 0 1 4 8.5M16 14.2h.6',
  summary: 'M5 20v-7M12 20V5M19 20v-10',
  more: 'M5 6h5v5H5zM14 6h5v5h-5zM5 14.5h5v5H5zM14 14.5h5v5h-5z',
};
export type PlaceKey = keyof typeof PATHS;

export function PlaceIcon({ name }: { name: PlaceKey }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
