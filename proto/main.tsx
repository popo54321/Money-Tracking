// The try-out: the real app with made-up money that can be changed, and a bar to switch between today's arrangement
// and the new one. It never touches a real phone's data: it keeps its own database name, and no updates or sync run.
import { store } from './storage';
store();

async function start() {
  // some viewers give the page no storage: keep everything in memory then
  try {
    await new Promise<void>((ok, no) => {
      const r = indexedDB.open('mt-proto-check');
      r.onsuccess = () => (r.result.close(), ok());
      r.onerror = () => no(r.error);
      setTimeout(() => no(new Error('slow')), 2500);
    });
  } catch {
    const f = await import('fake-indexeddb');
    for (const k of ['indexedDB', 'IDBKeyRange'] as const) Object.defineProperty(window, k, { value: f[k], configurable: true });
  }
  await (await import('./boot')).boot();
}
start().catch((e) => {
  document.getElementById('root')!.textContent = `The try-out could not start: ${String(e?.message ?? e)}`;
});
