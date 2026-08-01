import { json } from '@sveltejs/kit';
import { startHotspot, stopHotspot, getHotspotStatus, isAvailable } from '$server/hotspot-bridge';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
  if (!isAvailable()) {
    return json({
      success: true,
      data: {
        available: false,
        active: false,
        ssid: null,
        password: null,
        ip: null,
        connectedClients: 0,
        message: 'Hotspot manager only available on Windows',
      },
      timestamp: new Date().toISOString(),
    });
  }

  const status = await getHotspotStatus();

  return json({
    success: true,
    data: {
      available: true,
      ...status,
    },
    timestamp: new Date().toISOString(),
  });
};

export const POST: RequestHandler = async ({ request }) => {
  if (!isAvailable()) {
    return json(
      {
        success: false,
        error: { code: 'NOT_AVAILABLE', message: 'Hotspot manager only available on Windows' },
        timestamp: new Date().toISOString(),
      },
      { status: 400 },
    );
  }

  try {
    const body = await request.json();
    const { action, ssid, password } = body;

    if (action === 'start') {
      const status = await startHotspot(ssid, password);

      // Return success:false if the hotspot failed to start
      if (!status.active) {
        return json(
          {
            success: false,
            error: { code: 'HOTSPOT_ERROR', message: status.error ?? 'Hotspot failed to start' },
            data: { available: true, ...status },
            timestamp: new Date().toISOString(),
          },
          { status: 500 },
        );
      }

      return json({
        success: true,
        data: { available: true, ...status },
        timestamp: new Date().toISOString(),
      });
    }

    if (action === 'stop') {
      const status = await stopHotspot();
      return json({
        success: true,
        data: { available: true, ...status },
        timestamp: new Date().toISOString(),
      });
    }

    return json(
      {
        success: false,
        error: { code: 'INVALID_ACTION', message: 'Action must be "start" or "stop"' },
        timestamp: new Date().toISOString(),
      },
      { status: 400 },
    );
  } catch (err) {
    return json(
      {
        success: false,
        error: {
          code: 'HOTSPOT_ERROR',
          message: err instanceof Error ? err.message : 'Unknown error',
        },
        timestamp: new Date().toISOString(),
      },
      { status: 500 },
    );
  }
};
