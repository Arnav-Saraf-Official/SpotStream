import { json } from '@sveltejs/kit';
import { getSystemStatus } from '$server';
import type { RequestHandler } from './$types';

/**
 * Public system status for client apps on the LAN.
 *
 * Same shape as SystemStatus, but with the sensitive fields nulled out:
 *  - hotspot.password  (the WiFi password must never leave localhost)
 *  - library.rootPath  (exposes the host's filesystem layout)
 *
 * Nulling (not omitting) keeps the response assignable to the shared
 * SystemStatus type. The full status (with password) is only available
 * on /api/v1/system, which the server blocks for non-localhost clients.
 */
export const GET: RequestHandler = async () => {
  const full = getSystemStatus();

  return json({
    success: true,
    data: {
      ...full,
      hotspot: { ...full.hotspot, password: null },
      library: { ...full.library, rootPath: null },
    },
    timestamp: new Date().toISOString(),
  });
};
