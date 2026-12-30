// The try-out's stand-in for the family sharing service: a made-up family of two, answered inside the page. Nothing
// is ever sent anywhere.
import { buildBackup } from '../src/services/backup';
import { demoHousehold } from '../src/services/demo';
import { packBackup, SYNC_URL, type SyncLink } from '../src/services/sync';

export const FAMILY_LINK: SyncLink = { groupId: 'g', deviceId: 'alex-phone', token: 'try-out', name: 'Alex’s phone' };

export function answerFamily(): void {
  const real = window.fetch.bind(window);
  const robin = demoHousehold();
  const family = {
    groupId: 'g',
    deviceId: FAMILY_LINK.deviceId,
    isOwner: true,
    max: 10,
    devices: [
      {
        id: FAMILY_LINK.deviceId,
        name: FAMILY_LINK.name,
        joinedAt: 1,
        owner: true,
        me: true,
        backupAt: Date.now(),
        canView: false,
      },
      {
        id: robin.deviceId,
        name: robin.name,
        joinedAt: 2,
        owner: false,
        me: false,
        backupAt: robin.updatedAt,
        canView: true,
        viewers: null,
      },
    ],
  };
  const answer = async (path: string): Promise<object> => {
    if (path.startsWith('/sync')) return { now: Date.now(), accounts: [], entries: [], me: FAMILY_LINK.deviceId };
    if (path.startsWith('/view/')) {
      const b = await buildBackup();
      const bank = {
        id: 'robin-bank',
        profileId: robin.profiles[0].id,
        name: 'Euro account',
        type: 'bank',
        group: 'Bank',
        currency: 'EUR',
        openingBalance: 2400,
        openingDate: '2026-01-01',
        includeInNetWorth: true,
        archived: false,
        order: 0,
      };
      b.data = {
        profiles: robin.profiles.map((p) => ({ ...p, name: 'Robin' })),
        categories: robin.categories,
        txs: robin.txs,
        accounts: [bank],
        kv: [
          {
            key: 'settings',
            value: { defaultCurrency: 'EUR', activeProfileId: robin.profiles[0].id, theme: 'light', guideSeen: true },
          },
          { key: 'householdTypes', value: robin.choices },
        ],
      };
      return { name: robin.name, updatedAt: robin.updatedAt, parts: await packBackup(JSON.stringify(b)) };
    }
    if (path === '/backup') return { updatedAt: Date.now() };
    if (path === '/backups') return { backups: family.devices.map((d) => ({ id: d.id, at: d.backupAt, size: 1 })) };
    if (path === '/entries') return { done: [], refused: [] };
    return family;
  };
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith(SYNC_URL)) return real(input, init);
    return new Response(JSON.stringify({ ok: true, ...(await answer(url.slice(SYNC_URL.length))) }));
  };
}
