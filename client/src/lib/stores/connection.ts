import { writable } from 'svelte/store';
import type { SystemStatus } from '@spotstream/shared';

/** The host server URL */
export const hostUrl = writable(window.location.origin);

/** Whether connected to the host */
export const connected = writable(false);

/** Last system status from host */
export const systemStatus = writable<SystemStatus | null>(null);

/** Update the host URL and test connectivity */
export async function connect(url: string): Promise<boolean> {
  hostUrl.set(url);
  try {
    // Use the public /api/v1/status endpoint — /api/v1/system is admin-only
    // (it contains the hotspot password) and returns 403 from non-localhost.
    const res = await fetch(`${url}/api/v1/status`);
    const json = await res.json();
    if (json.success) {
      systemStatus.set(json.data);
      connected.set(true);
      return true;
    }
  } catch {
    // Ignore
  }
  connected.set(false);
  return false;
}
