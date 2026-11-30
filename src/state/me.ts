// This phone's id in the family (none when not linked), for owned-together accounts.
import { useLiveQuery } from 'dexie-react-hooks';
import { mainDb } from '../db/db';

export function useMyPhone(): { id: string; name: string } | null {
  const link = useLiveQuery(
    async () => (await mainDb.kv.get('syncLink'))?.value as { deviceId?: string; token?: string; name?: string } | undefined,
    [],
  );
  return link?.token && link.deviceId ? { id: link.deviceId, name: link.name ?? 'You' } : null;
}

/** Can this phone change amounts on an account owned together? (Only its owner, when it says so.) */
export function canChangeAmounts(a: { shared?: { mine: boolean }; coOwn?: { editors: 'owner' | 'all' } }): boolean {
  return !a.coOwn || a.coOwn.editors === 'all' || !a.shared || a.shared.mine;
}
