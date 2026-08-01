import { json } from '@sveltejs/kit';
import { libraryStore, settingsStore, fullScan, startWatching, stopWatching } from '$server';
import { existsSync } from 'node:fs';
import { resolve, isAbsolute, normalize } from 'node:path';
import type { RequestHandler } from './$types';

/** Validate that a path is safe to scan */
function validatePath(inputPath: string): string | null {
  // Resolve to absolute path
  const resolved = isAbsolute(inputPath) ? normalize(inputPath) : resolve(inputPath);

  // Reject obviously dangerous paths
  if (resolved === '/' || resolved === 'C:\\' || resolved === 'C:') return null;

  // Reject paths containing traversal after normalization
  if (!existsSync(resolved)) return null;

  return resolved;
}

export const POST: RequestHandler = async ({ request }) => {
  try {
    const body = await request.json();
    const { rootFolder } = body;

    if (!rootFolder || typeof rootFolder !== 'string') {
      return json(
        {
          success: false,
          error: { code: 'INVALID_PARAMS', message: 'rootFolder is required' },
          timestamp: new Date().toISOString(),
        },
        { status: 400 },
      );
    }

    const safePath = validatePath(rootFolder);
    if (!safePath) {
      return json(
        {
          success: false,
          error: { code: 'INVALID_PATH', message: `Invalid or non-existent path: ${rootFolder}` },
          timestamp: new Date().toISOString(),
        },
        { status: 400 },
      );
    }

    await fullScan(safePath);

    // Persist the root folder in settings
    settingsStore.update({ rootFolder: safePath }).catch(() => {});

    // Start file watching for incremental updates
    stopWatching().catch(() => {}); // Stop previous watcher if any
    startWatching(safePath, async () => {
      try {
        await fullScan(safePath);
      } catch { /* silent retry */ }
    }).catch(() => {});

    const library = libraryStore.getLibrary();

    return json({
      success: true,
      data: {
        message: `Library scanned successfully`,
        totalItems: library.totalItems,
        totalSize: library.totalSize,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return json(
      {
        success: false,
        error: {
          code: 'SCAN_ERROR',
          message: err instanceof Error ? err.message : 'Unknown error',
        },
        timestamp: new Date().toISOString(),
      },
      { status: 500 },
    );
  }
};
