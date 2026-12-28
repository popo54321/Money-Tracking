// A long page's parts. Today's arrangement stacks them one under another, exactly as before. The new one shows them
// as tabs on a phone (the tab is remembered) and side by side on a computer. Every part stays on the page while
// another is open, so nothing typed is lost and the tour can still find it.
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLayoutState } from '../ui/layout';

export interface Pane {
  id: string;
  label: string;
  /** a short count or word on the tab, e.g. "2" or "1 over" */
  badge?: string | number | null;
  /** the badge needs attention */
  warn?: boolean;
  /** computer: 1 is the wide column, 2 the narrow one */
  col?: 1 | 2;
  /** what to say when the part has nothing in it */
  empty?: string;
  body: ReactNode;
}

const KEY = (id: string) => `nl.tab.${id}`;
const REVEAL = 'mt-reveal';

/** Open a page's tab the next time it shows (a link that leads to one part of it). */
export function openPane(page: string, pane: string): void {
  try {
    localStorage.setItem(KEY(page), pane);
  } catch {
    // it opens on its first tab
  }
}

/** Bring the tab holding this element to the front (the tour points at things on any tab). */
export function revealPane(selector: string): void {
  if (selector) window.dispatchEvent(new CustomEvent(REVEAL, { detail: selector }));
}

export function Panes({ id, panes, order }: { id: string; panes: Pane[]; order?: string[] }) {
  const { layout, wide } = useLayoutState();
  const [picked, setPicked] = useState<string | null>(() => {
    try {
      return localStorage.getItem(KEY(id));
    } catch {
      return null;
    }
  });
  const box = useRef<HTMLDivElement>(null);
  const tabs = order ? order.map((o) => panes.find((p) => p.id === o)).filter((p): p is Pane => !!p) : panes;
  const active = tabs.find((p) => p.id === picked) ?? tabs[0];
  const pick = (p: string) => {
    openPane(id, p);
    setPicked(p);
  };
  useEffect(() => {
    const onReveal = (e: Event) => {
      const sel = (e as CustomEvent<string>).detail;
      const all = [...(box.current?.querySelectorAll<HTMLElement>(':scope > .pane') ?? [])];
      if (all.some((el) => !el.hidden && el.querySelector(sel))) return;
      const hit = all.find((el) => el.querySelector(sel));
      if (hit) setPicked(hit.dataset.pane!);
    };
    window.addEventListener(REVEAL, onReveal);
    return () => window.removeEventListener(REVEAL, onReveal);
  }, []);

  if (layout === 'old')
    return (
      <>
        {panes.map((p) => (
          <Fragment key={p.id}>{p.body}</Fragment>
        ))}
      </>
    );
  if (wide)
    return (
      <div className="cols" ref={box}>
        {([1, 2] as const).map((c) => (
          <div key={c} className={`col col${c}`}>
            {tabs
              .filter((p) => (p.col ?? 1) === c)
              .map((p) => (
                <section key={p.id} className="wpane">
                  <h2 className="wpane-title">{p.label}</h2>
                  <div className="pane-body" data-empty={p.empty}>
                    {p.body}
                  </div>
                </section>
              ))}
          </div>
        ))}
      </div>
    );
  return (
    <div ref={box} className="panes">
      <div className="ptabs" role="tablist">
        {tabs.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            id={`pt-${id}-${p.id}`}
            aria-selected={p === active}
            aria-controls={`pp-${id}-${p.id}`}
            className={p === active ? 'on' : ''}
            onClick={() => pick(p.id)}
          >
            {p.label}
            {p.badge ? <span className={`pbadge ${p.warn ? 'warn' : ''}`}>{p.badge}</span> : null}
          </button>
        ))}
      </div>
      {tabs.map((p) => (
        <div
          key={p.id}
          className="pane pane-body"
          role="tabpanel"
          id={`pp-${id}-${p.id}`}
          aria-labelledby={`pt-${id}-${p.id}`}
          data-pane={p.id}
          data-empty={p.empty}
          hidden={p !== active}
        >
          {p.body}
        </div>
      ))}
    </div>
  );
}

/** A box only the new arrangement has, to lay parts out side by side. Today's arrangement gets the parts alone. */
export function NewBox({ className, children }: { className: string; children: ReactNode }) {
  return useLayoutState().layout === 'new' ? <div className={className}>{children}</div> : <>{children}</>;
}
