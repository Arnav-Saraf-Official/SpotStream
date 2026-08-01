import { json } from '@sveltejs/kit';
import { HostSettingsSchema } from '@spotstream/shared';
import { libraryStore, settingsStore } from '$server';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
  // Ensure persisted settings are loaded from disk
  await settingsStore.load();
  const stored = settingsStore.getAll();
  // Overlay current library root path if set at runtime
  const runtimeRootPath = libraryStore.getRootPath();
  const settings = { ...stored, rootFolder: runtimeRootPath ?? stored.rootFolder };

  return json({
    success: true,
    data: settings,
    timestamp: new Date().toISOString(),
  });
};

export const POST: RequestHandler = async ({ request }) => {
  try {
    const body = await request.json();
    const parsed = HostSettingsSchema.safeParse(body);

    if (!parsed.success) {
      return json(
        {
          success: false,
          error: { code: 'INVALID_SETTINGS', message: parsed.error.message },
          timestamp: new Date().toISOString(),
        },
        { status: 400 },
      );
    }

    const updated = await settingsStore.update(parsed.data);

    return json({
      success: true,
      data: updated,
      timestamp: new Date().toISOString(),
    });
  } catch {
    return json(
      {
        success: false,
        error: { code: 'PARSE_ERROR', message: 'Invalid request body' },
        timestamp: new Date().toISOString(),
      },
      { status: 400 },
    );
  }
};
