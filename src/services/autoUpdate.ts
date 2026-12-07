// Updates that install themselves, switched in at a quiet moment so nothing you are typing is lost.
// - Web app (iPhone): the service worker fetches the new offline files in the background (see updater.ts).
// - Android app: the newest app files are downloaded from the web app's site into the phone's storage and
//   the app switches to them. Same app, same storage, so all data stays. Only when the Android shell itself
//   changed (a new APK is needed) does Android's own installer have to be confirmed with one tap.
import { compareVersions } from './version';
import { APP_VERSION, isNative } from './platform';
import { setUpdateProgress, switchOver } from './updateProgress';

// ---------- when is it safe to reload? ----------

let quietCheck: () => boolean = () => false;
let shownAt = Date.now();
let background = false;

/** The app tells us when nothing is open: a main tab, no sheet, no dialog. */
export function setQuietCheck(fn: () => boolean): void {
  quietCheck = fn;
}

/** Switch now if nothing is open and the app is in the background, or was opened in the last few seconds. */
export function canApplyNow(): boolean {
  if (!quietCheck()) return false;
  const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
  return background || hidden || Date.now() - shownAt < 15_000;
}

/** Android tells us when the app goes to the background or comes back (the page may not notice). */
export function appInBackground(isBackground: boolean): void {
  background = isBackground;
  if (!isBackground) shownAt = Date.now();
  appliers.forEach((fn) => fn());
}

const appliers = new Set<() => void>();

/** Register something to try again whenever a quiet moment may have come. */
export function onQuietMoment(fn: () => void): () => void {
  appliers.add(fn);
  return () => appliers.delete(fn);
}

let watching = false;
function watchVisibility() {
  if (watching || typeof document === 'undefined') return;
  watching = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') shownAt = Date.now();
    appliers.forEach((fn) => fn());
  });
}
watchVisibility();

// ---------- Android: new app files without reinstalling ----------

export interface WebManifest {
  version: string;
  build: string;
  minNative: string;
  /** hash: the file's fingerprint (a file with the same one is the same file, so it can be copied, not downloaded) */
  files: { path: string; size: number; hash?: string }[];
}

export type NativeUpdateState = 'none' | 'downloading' | 'ready' | 'needsApk' | 'error';

const KEY_TRYING = 'autoUpdate.trying';
const KEY_TRIES = 'autoUpdate.tries';
const KEY_BAD = 'autoUpdate.bad';
const KEY_CHECKED = 'autoUpdate.checkedAt';
const ROOT = 'web';
/** in each downloaded folder: every file's fingerprint */
const HASHES = 'files.json';
const PARALLEL = 6;

function ls(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function lsSet(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // storage blocked: updates still work, just without the safety notes
  }
}
function badVersions(): string[] {
  try {
    return JSON.parse(ls(KEY_BAD) ?? '[]') as string[];
  } catch {
    return [];
  }
}

export function siteUrl(repo: string): string {
  const [owner, name] = repo.split('/');
  return `https://${owner.toLowerCase()}.github.io/${name}/`;
}

/** Should the files of `m` replace the running ones? */
export function shouldUse(m: WebManifest, running: string, nativeVersion: string, bad: string[]): NativeUpdateState {
  if (compareVersions(m.version, running) <= 0) return 'none';
  if (compareVersions(nativeVersion, m.minNative) < 0) return 'needsApk';
  if (bad.includes(m.build)) return 'none';
  return 'ready';
}

let state: NativeUpdateState = 'none';
let pending: { build: string; version: string } | null = null;
const stateListeners = new Set<(s: NativeUpdateState) => void>();
function setState(s: NativeUpdateState) {
  state = s;
  stateListeners.forEach((fn) => fn(s));
}
export function onNativeUpdateState(fn: (s: NativeUpdateState) => void): () => void {
  stateListeners.add(fn);
  fn(state);
  return () => stateListeners.delete(fn);
}

async function fetchManifest(repo: string): Promise<WebManifest> {
  const res = await fetch(`${siteUrl(repo)}version.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`site answered ${res.status}`);
  return (await res.json()) as WebManifest;
}

/**
 * Runs once at start-up, in whichever app files are running. Keeps files that started fine
 * (so they are used next time too), notes files that never started, and tidies old downloads.
 */
export async function confirmRunningFiles(): Promise<void> {
  if (!isNative()) return;
  const { WebView } = await import('@capacitor/core');
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  let trying: { build: string; version: string } | null = null;
  try {
    trying = JSON.parse(ls(KEY_TRYING) ?? 'null');
  } catch {
    trying = null;
  }
  if (trying && trying.version !== APP_VERSION) {
    // switched to new files but they never started: try once more, then leave them alone
    const tries = Number(ls(KEY_TRIES) ?? '0') + 1;
    lsSet(KEY_TRIES, String(tries));
    if (tries >= 2) {
      lsSet(KEY_BAD, JSON.stringify([...badVersions(), trying.build]));
      lsSet(KEY_TRYING, null);
      lsSet(KEY_TRIES, null);
    }
  } else if (trying) {
    lsSet(KEY_TRYING, null);
    lsSet(KEY_TRIES, null);
  }
  const { path } = await WebView.getServerBasePath();
  const inUse = folderInUse(path);
  if (inUse) await WebView.persistServerBasePath();
  try {
    const { files } = await Filesystem.readdir({ path: ROOT, directory: Directory.Data });
    for (const f of files) {
      if (!canRemoveDownload(f.name, inUse, APP_VERSION)) continue;
      await Filesystem.rmdir({ path: `${ROOT}/${f.name}`, directory: Directory.Data, recursive: true }).catch(() => undefined);
    }
  } catch {
    // nothing downloaded yet
  }
}

/** The downloaded folder the app is running from ("1.5.1-abc"), or null when it runs its own built-in files. */
export function folderInUse(basePath: string): string | null {
  // Android may report the folder with a slash at the end ("…/web/1.5.1-abc/")
  const m = basePath.replace(/\/+$/, '').match(new RegExp(`/${ROOT}/([^/]+)$`));
  return m ? m[1] : null;
}

/**
 * Old downloads are tidied away, but never the folder in use, and never one that is newer than
 * the running version (it may be about to be used).
 */
export function canRemoveDownload(name: string, inUse: string | null, running: string): boolean {
  return name !== inUse && compareVersions(name, running) <= 0;
}

/** Android: look for newer app files, download them in the background, and switch at a quiet moment. */
export async function checkNativeUpdate(repo: string, force = false): Promise<NativeUpdateState> {
  if (!isNative() || state === 'downloading') return state;
  if (pending) {
    tryApplyNative();
    return 'ready';
  }
  const last = Number(ls(KEY_CHECKED) ?? '0');
  if (!force && Date.now() - last < 30 * 60_000) return state;
  lsSet(KEY_CHECKED, String(Date.now()));
  try {
    const { App } = await import('@capacitor/app');
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
    const m = await fetchManifest(repo);
    const native = (await App.getInfo()).version;
    const verdict = shouldUse(m, APP_VERSION, native, badVersions());
    if (verdict !== 'ready') {
      setState(verdict);
      return verdict;
    }
    setState('downloading');
    const dir = `${ROOT}/${m.build}`;
    const site = siteUrl(repo);
    // Android's download ignores "recursive", so make every folder first (an existing folder is fine)
    const folders = new Set([dir, ...m.files.map((f) => `${dir}/${f.path}`.replace(/\/[^/]*$/, ''))]);
    for (const folder of [...folders].sort())
      await Filesystem.mkdir({ path: folder, directory: Directory.Data, recursive: true }).catch(() => undefined);
    // the files in use now, with their fingerprints: any file that hasn't changed is copied, not downloaded
    const { WebView } = await import('@capacitor/core');
    const prev = folderInUse((await WebView.getServerBasePath()).path);
    let prevHashes: Record<string, string> = {};
    if (prev) {
      try {
        const r = await Filesystem.readFile({
          path: `${ROOT}/${prev}/${HASHES}`,
          directory: Directory.Data,
          encoding: Encoding.UTF8,
        });
        prevHashes = JSON.parse(typeof r.data === 'string' ? r.data : '{}') as Record<string, string>;
      } catch {
        prevHashes = {};
      }
    }
    // progress by size, so a big file counts for more than a small one
    const total = m.files.reduce((s, f) => s + (f.size || 0), 0) || 1;
    let done = 0;
    setUpdateProgress({ phase: 'downloading', done, total, version: m.version });
    const one = async (f: WebManifest['files'][number]) => {
      const path = `${dir}/${f.path}`;
      const have = await Filesystem.stat({ path, directory: Directory.Data }).catch(() => null);
      if (!(have && have.size === f.size)) {
        let copied = false;
        if (prev && f.hash && prevHashes[f.path] === f.hash) {
          copied = await Filesystem.copy({
            from: `${ROOT}/${prev}/${f.path}`,
            to: path,
            directory: Directory.Data,
            toDirectory: Directory.Data,
          })
            .then(() => Filesystem.stat({ path, directory: Directory.Data }))
            .then((s) => s.size === f.size)
            .catch(() => false);
        }
        if (!copied) {
          await Filesystem.downloadFile({
            url: `${site}${f.path}?b=${m.build}`,
            path,
            directory: Directory.Data,
            recursive: true,
          });
          const got = await Filesystem.stat({ path, directory: Directory.Data });
          if (got.size !== f.size) throw new Error(`${f.path} did not download fully`);
        }
      }
      done += f.size || 0;
      setUpdateProgress({ phase: 'downloading', done, total, version: m.version });
    };
    // several at a time: most of the wait is each request's round trip, not the size
    const queue = m.files.slice();
    const worker = async () => {
      while (queue.length) await one(queue.shift()!);
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
    // note the fingerprints, so the next update can copy from these files
    await Filesystem.writeFile({
      path: `${dir}/${HASHES}`,
      directory: Directory.Data,
      encoding: Encoding.UTF8,
      data: JSON.stringify(Object.fromEntries(m.files.filter((f) => f.hash).map((f) => [f.path, f.hash]))),
    }).catch(() => undefined);
    setUpdateProgress(null);
    // the site may have moved on to an even newer version while we downloaded: start again next time
    if ((await fetchManifest(repo)).build !== m.build) throw new Error('the site changed during the download');
    pending = { build: m.build, version: m.version };
    setState('ready');
    tryApplyNative();
    return 'ready';
  } catch {
    setUpdateProgress(null);
    setState('error');
    lsSet(KEY_CHECKED, null);
    return 'error';
  }
}

/** Switch to the downloaded files now if nothing is open; otherwise wait for the next quiet moment. */
export function tryApplyNative(now = false): void {
  if (!pending || (!now && !canApplyNow())) return;
  const next = pending;
  pending = null;
  void (async () => {
    const { WebView } = await import('@capacitor/core');
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const { uri } = await Filesystem.getUri({ path: `${ROOT}/${next.build}`, directory: Directory.Data });
    lsSet(KEY_TRYING, JSON.stringify(next));
    // reloads the app from the new files; the new files keep themselves once they start (confirmRunningFiles)
    // a plain folder path: no file:// and no slash at the end (Android adds one for folders)
    await switchOver(next.version, () =>
      WebView.setServerBasePath({ path: decodeURIComponent(uri.replace(/^file:\/\//, '')).replace(/\/+$/, '') }),
    );
  })().catch(() => {
    pending = next;
  });
}

onQuietMoment(() => tryApplyNative());

// ---------- a screen's file is missing: repair instead of showing an error ----------

const KEY_REPAIRED = 'autoUpdate.repairedAt';

/** True for the browser's "could not load that part of the app" errors. */
export function isMissingFileError(e: unknown): boolean {
  const msg = String((e as Error)?.message ?? e);
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk/i.test(
    msg,
  );
}

/**
 * Android: go back to the app's own built-in files (the downloaded copy is broken), forget that copy, and let
 * the next check download a good one. Web: reload once to pick up the current files.
 * Returns false when a repair was already tried a moment ago, so the error is shown instead of looping.
 */
export async function repairMissingFiles(): Promise<boolean> {
  const last = Number(ls(KEY_REPAIRED) ?? '0');
  if (Date.now() - last < 60_000) return false;
  lsSet(KEY_REPAIRED, String(Date.now()));
  if (!isNative()) {
    location.reload();
    return true;
  }
  const { WebView } = await import('@capacitor/core');
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const { path } = await WebView.getServerBasePath();
  const inUse = folderInUse(path);
  if (!inUse) {
    location.reload();
    return true;
  }
  lsSet(KEY_BAD, JSON.stringify([...badVersions(), inUse]));
  lsSet(KEY_CHECKED, null);
  await Filesystem.rmdir({ path: `${ROOT}/${inUse}`, directory: Directory.Data, recursive: true }).catch(() => undefined);
  await WebView.setServerAssetPath({ path: 'public' });
  return true;
}
