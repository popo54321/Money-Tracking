/** localStorage that always works: a plain in-memory one when the viewer blocks it. */
export function store(): void {
  try {
    localStorage.setItem('mt-proto', '1');
  } catch {
    const m = new Map<string, string>();
    const mem = {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, String(v)),
      removeItem: (k: string) => void m.delete(k),
      clear: () => m.clear(),
      key: (i: number) => [...m.keys()][i] ?? null,
      get length() {
        return m.size;
      },
    };
    try {
      Object.defineProperty(window, 'localStorage', { value: mem, configurable: true });
    } catch {
      // the app copes without it
    }
  }
}
